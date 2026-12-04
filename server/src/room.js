import {
  MAP_HEIGHT,
  MAP_WIDTH,
  PLAYER_BASE_STATS,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  RESOURCE_COUNT,
  RESOURCE_RADIUS,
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
    this._resourceId = 0
    this.spawnResources()
  }

  randomBetween(min, max) {
    return min + this.rng() * (max - min)
  }

  spawnResource() {
    const radius = RESOURCE_RADIUS
    const minX = PLAYER_RADIUS
    const maxX = MAP_WIDTH - PLAYER_RADIUS
    const minY = PLAYER_RADIUS
    const maxY = MAP_HEIGHT - PLAYER_RADIUS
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
      pendingLevels: 0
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
  }

  grantXp(player, amount) {
    player.xp += amount
    while (player.xp >= xpForLevel(player.level)) {
      player.xp -= xpForLevel(player.level)
      player.level += 1
      player.pendingLevels += 1
    }
    player.xpToNext = xpForLevel(player.level)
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
        this.grantXp(player, gainedXp)
        this.resources[i] = this.spawnResource()
        break
      }
    }
  }

  step(dt = 1 / TICK_RATE) {
    for (const player of this.players.values()) {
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
    }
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
        pendingUpgrade: player.pendingUpgrade
      })),
      resources: this.resources.map((resource) => ({
        id: resource.id,
        x: round(resource.x),
        y: round(resource.y),
        radius: resource.radius
      }))
    }
  }
}
