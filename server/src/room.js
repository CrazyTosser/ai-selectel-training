import {
  BULLET_RADIUS,
  BULLET_SPEED,
  MAP_HEIGHT,
  MAP_WIDTH,
  PLAYER_BASE_STATS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  RARITY_WEIGHTS,
  RESOURCE_COUNT,
  RESOURCE_RADIUS,
  RESPAWN_DELAY,
  STAT_BONUSES,
  TICK_RATE,
  XP_MAX,
  XP_MIN,
  XP_PER_LEVEL
} from '@game/shared'

const MIN_X = PLAYER_RADIUS
const MAX_X = MAP_WIDTH - PLAYER_RADIUS
const MIN_Y = PLAYER_RADIUS
const MAX_Y = MAP_HEIGHT - PLAYER_RADIUS

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

const round = (value) => Math.round(value * 10) / 10

const xpForLevel = (level) => level * XP_PER_LEVEL

export class Room {
  constructor({ rng = Math.random } = {}) {
    this.rng = rng
    this.players = new Map()
    this.resources = []
    this.bullets = []
    this._resourceId = 0
    this._upgradeId = 0
    this._bulletId = 0
    this.spawnResources()
  }

  randomBetween(min, max) {
    return min + this.rng() * (max - min)
  }

  spawnResource() {
    const radius = RESOURCE_RADIUS
    const minX = RESOURCE_RADIUS
    const maxX = MAP_WIDTH - RESOURCE_RADIUS
    const minY = RESOURCE_RADIUS
    const maxY = MAP_HEIGHT - RESOURCE_RADIUS
    const x = this.randomBetween(minX, maxX)
    const y = this.randomBetween(minY, maxY)
    return {
      id: `r${++this._resourceId}`,
      x,
      y,
      radius
    }
  }

  spawnResources() {
    this.resources = []
    for (let i = 0; i < RESOURCE_COUNT; i += 1) {
      this.resources.push(this.spawnResource())
    }
  }

  join(id, name) {
    const existing = this.players.get(id)
    if (existing) return existing

    const x = clamp(MIN_X + this.rng() * (MAX_X - MIN_X), MIN_X, MAX_X)
    const y = clamp(MIN_Y + this.rng() * (MAX_Y - MIN_Y), MIN_Y, MAX_Y)
    const player = {
      id,
      name,
      x,
      y,
      targetX: x,
      targetY: y,
      speed: PLAYER_SPEED,
      ...PLAYER_BASE_STATS,
      xpToNext: XP_PER_LEVEL,
      pendingUpgrade: null,
      pendingLevels: 0,
      alive: true,
      respawnTimer: 0,
      aimX: x,
      aimY: y,
      lastAimX: 0,
      lastAimY: 0,
      hasAim: false,
      fireCooldown: 0
    }
    // ensure base stats from constants are the source of truth for defaults
    player.level = PLAYER_BASE_STATS.level
    player.xp = PLAYER_BASE_STATS.xp
    player.hp = PLAYER_BASE_STATS.hp
    player.maxHp = PLAYER_BASE_STATS.maxHp
    player.damage = PLAYER_BASE_STATS.damage
    player.regen = PLAYER_BASE_STATS.regen
    player.armor = PLAYER_BASE_STATS.armor
    player.attackRange = PLAYER_BASE_STATS.attackRange
    player.attackSpeed = PLAYER_BASE_STATS.attackSpeed
    player.loot = PLAYER_BASE_STATS.loot
    player.crit = PLAYER_BASE_STATS.crit
    player.pickupRange = PLAYER_BASE_STATS.pickupRange
    this.players.set(id, player)
    return player
  }

  leave(id) {
    this.players.delete(id)
  }

  setTarget(id, x, y) {
    const player = this.players.get(id)
    if (!player) return
    if (!Number.isFinite(x) || !Number.isFinite(y)) return

    player.targetX = clamp(x, MIN_X, MAX_X)
    player.targetY = clamp(y, MIN_Y, MAX_Y)

    player.aimX = clamp(x, MIN_X, MAX_X)
    player.aimY = clamp(y, MIN_Y, MAX_Y)
    const aimDx = player.aimX - player.x
    const aimDy = player.aimY - player.y
    const aimDistance = Math.hypot(aimDx, aimDy)
    if (aimDistance > PLAYER_RADIUS) {
      player.lastAimX = aimDx / aimDistance
      player.lastAimY = aimDy / aimDistance
      player.hasAim = true
    }
  }

  stop(id) {
    const player = this.players.get(id)
    if (!player) return

    player.targetX = player.x
    player.targetY = player.y
  }

  aimDirection(player) {
    if (player.hasAim === false) return null

    const dx = player.aimX - player.x
    const dy = player.aimY - player.y
    const distance = Math.hypot(dx, dy)
    if (distance > PLAYER_RADIUS) {
      return { x: dx / distance, y: dy / distance }
    }

    return { x: player.lastAimX, y: player.lastAimY }
  }

  fire(player) {
    const dir = this.aimDirection(player)
    if (!dir) return false

    const bullet = {
      id: `b${++this._bulletId}`,
      ownerId: player.id,
      x: player.x + dir.x * (PLAYER_RADIUS + BULLET_RADIUS),
      y: player.y + dir.y * (PLAYER_RADIUS + BULLET_RADIUS),
      vx: dir.x * BULLET_SPEED,
      vy: dir.y * BULLET_SPEED,
      radius: BULLET_RADIUS,
      damage: player.damage,
      crit: player.crit,
      rangeLeft: player.attackRange
    }

    this.bullets.push(bullet)
    player.fireCooldown = 1 / Math.max(player.attackSpeed, 0.05)
    return true
  }

  kill(player) {
    player.alive = false
    player.hp = 0
    player.respawnTimer = RESPAWN_DELAY
    player.targetX = player.x
    player.targetY = player.y
    player.fireCooldown = 0
  }

  respawn(player) {
    const x = clamp(MIN_X + this.rng() * (MAX_X - MIN_X), MIN_X, MAX_X)
    const y = clamp(MIN_Y + this.rng() * (MAX_Y - MIN_Y), MIN_Y, MAX_Y)
    player.x = x
    player.y = y
    player.targetX = x
    player.targetY = y
    player.aimX = x
    player.aimY = y
    player.lastAimX = 0
    player.lastAimY = 0
    player.hasAim = false
    player.hp = player.maxHp
    player.alive = true
    player.respawnTimer = 0
    player.fireCooldown = 0
  }

  applyBulletHit(target, bullet) {
    const isCrit = this.rng() < clamp(bullet.crit, 0, 1)
    const raw = bullet.damage * (isCrit ? 2 : 1)
    const dealt = Math.max(0, raw - target.armor)
    target.hp = Math.max(0, target.hp - dealt)
    if (target.hp <= 0) this.kill(target)
    return { dealt, crit: isCrit }
  }

  updateBullets(dt) {
    const remaining = []

    for (const bullet of this.bullets) {
      const dx = bullet.vx * dt
      const dy = bullet.vy * dt
      bullet.x += dx
      bullet.y += dy
      bullet.rangeLeft -= Math.hypot(dx, dy)

      if (
        bullet.rangeLeft <= 0 ||
        bullet.x < 0 ||
        bullet.x > MAP_WIDTH ||
        bullet.y < 0 ||
        bullet.y > MAP_HEIGHT
      ) {
        continue
      }

      let hit = false
      for (const player of this.players.values()) {
        if (player.id === bullet.ownerId) continue
        if (player.alive === false) continue
        const distance = Math.hypot(player.x - bullet.x, player.y - bullet.y)
        if (distance < PLAYER_RADIUS + bullet.radius) {
          this.applyBulletHit(player, bullet)
          hit = true
          break
        }
      }

      if (!hit) remaining.push(bullet)
    }

    this.bullets = remaining
  }

  rollRarity() {
    const total = Object.values(RARITY_WEIGHTS).reduce((sum, n) => sum + n, 0)
    let roll = this.rng() * total
    for (const [rarity, weight] of Object.entries(RARITY_WEIGHTS)) {
      roll -= weight
      if (roll < 0) return rarity
    }
    return 'common'
  }

  rollStat(exclude = new Set()) {
    const stats = Object.keys(STAT_BONUSES).filter((stat) => !exclude.has(stat))
    const index = Math.floor(this.rng() * stats.length)
    return stats[index]
  }

  createChoice(exclude = new Set()) {
    const stat = this.rollStat(exclude)
    const rarity = this.rollRarity()
    const value = STAT_BONUSES[stat][rarity]
    return {
      id: `up_${++this._upgradeId}`,
      stat,
      rarity,
      value
    }
  }

  createPendingUpgrade() {
    const used = new Set()
    const choices = []
    for (let i = 0; i < 3; i += 1) {
      const choice = this.createChoice(used)
      used.add(choice.stat)
      choices.push(choice)
    }
    return { choices }
  }

  ensurePendingUpgrade(player) {
    if (!player.pendingUpgrade && player.pendingLevels > 0) {
      player.pendingUpgrade = this.createPendingUpgrade()
      player.pendingLevels -= 1
    }
  }

  grantXp(playerId, amount) {
    const player =
      typeof playerId === 'string' ? this.players.get(playerId) : playerId
    if (!player) return
    player.xp += amount
    while (player.xp >= xpForLevel(player.level)) {
      player.xp -= xpForLevel(player.level)
      player.level += 1
      player.pendingLevels += 1
    }
    player.xpToNext = xpForLevel(player.level)
    this.ensurePendingUpgrade(player)
  }

  pickUpgrade(playerId, choiceId) {
    const player = this.players.get(playerId)
    if (!player || !player.pendingUpgrade) return false
    const choice = player.pendingUpgrade.choices.find((c) => c.id === choiceId)
    if (!choice) return false

    if (choice.stat === 'maxHp') {
      player.maxHp += choice.value
      if (player.alive) player.hp += choice.value
    } else {
      player[choice.stat] += choice.value
    }

    player.xpToNext = xpForLevel(player.level)

    if (player.pendingLevels > 0) {
      player.pendingUpgrade = this.createPendingUpgrade()
      player.pendingLevels -= 1
    } else {
      player.pendingUpgrade = null
    }

    return true
  }

  collectResources(player) {
    for (let i = 0; i < this.resources.length; i += 1) {
      const resource = this.resources[i]
      const dx = player.x - resource.x
      const dy = player.y - resource.y
      const distance = Math.hypot(dx, dy)
      const pickupDistance =
        PLAYER_RADIUS + resource.radius + (player.pickupRange || 0)

      if (distance < pickupDistance) {
        const baseXp = Math.round(XP_MIN + this.rng() * (XP_MAX - XP_MIN))
        const gainedXp = Math.round(baseXp * (player.loot || 1))
        this.grantXp(player.id, gainedXp)
        this.resources[i] = this.spawnResource()
      }
    }
  }

  step(dt = 1 / TICK_RATE) {
    for (const player of this.players.values()) {
      if (!player.alive) {
        player.respawnTimer -= dt
        if (player.respawnTimer <= 0) this.respawn(player)
        continue
      }

      const dx = player.targetX - player.x
      const dy = player.targetY - player.y
      const distance = Math.hypot(dx, dy)
      const stepDistance = player.speed

      if (distance <= stepDistance) {
        player.x = player.targetX
        player.y = player.targetY
      } else {
        player.x += (dx / distance) * stepDistance
        player.y += (dy / distance) * stepDistance
      }

      player.x = clamp(player.x, MIN_X, MAX_X)
      player.y = clamp(player.y, MIN_Y, MAX_Y)

      this.collectResources(player)

      player.hp = Math.min(player.maxHp, player.hp + player.regen * dt)

      player.fireCooldown -= dt
      if (player.fireCooldown <= 0) this.fire(player)
    }

    this.updateBullets(dt)
  }

  snapshot() {
    return {
      players: [...this.players.values()].map((player) => ({
        id: player.id,
        name: player.name,
        x: round(player.x),
        y: round(player.y),
        level: player.level,
        xp: player.xp,
        xpToNext: xpForLevel(player.level),
        hp: round(player.hp),
        maxHp: player.maxHp,
        damage: player.damage,
        regen: player.regen,
        armor: player.armor,
        attackRange: player.attackRange,
        attackSpeed: player.attackSpeed,
        loot: player.loot,
        crit: player.crit,
        pickupRange: player.pickupRange,
        speed: player.speed,
        pendingUpgrade: player.pendingUpgrade,
        alive: player.alive,
        respawnIn: round(player.respawnTimer)
      })),
      resources: this.resources.map((resource) => ({
        id: resource.id,
        x: round(resource.x),
        y: round(resource.y),
        radius: resource.radius
      })),
      bullets: this.bullets.map((bullet) => ({
        id: bullet.id,
        x: round(bullet.x),
        y: round(bullet.y),
        radius: bullet.radius,
        ownerId: bullet.ownerId
      }))
    }
  }
}
