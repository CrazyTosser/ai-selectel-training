import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BULLET_RADIUS,
  MAP_HEIGHT,
  MAP_WIDTH,
  PLAYER_RADIUS,
  PLAYER_SPEED,
  RESPAWN_DELAY
} from '@game/shared'
import { Room } from '../src/room.js'

test('join spawns inside the map with target at spawn', () => {
  const room = new Room()
  const player = room.join('p1', 'Вася')
  assert.equal(player.name, 'Вася')
  assert.ok(player.x >= PLAYER_RADIUS && player.x <= MAP_WIDTH - PLAYER_RADIUS)
  assert.ok(player.y >= PLAYER_RADIUS && player.y <= MAP_HEIGHT - PLAYER_RADIUS)
  assert.deepEqual(
    { x: player.targetX, y: player.targetY },
    { x: player.x, y: player.y }
  )
})

test('step moves exactly PLAYER_SPEED toward the target', () => {
  const room = new Room()
  room.join('p1', 'Вася')
  room.setTarget('p1', 2000, 2000)
  const before = room.snapshot().players[0]
  room.step()
  const after = room.snapshot().players[0]
  const moved = Math.hypot(after.x - before.x, after.y - before.y)
  assert.ok(Math.abs(moved - PLAYER_SPEED) < 0.2)
})

test('step stops at the target instead of overshooting', () => {
  const room = new Room()
  room.join('p1', 'Вася')
  room.setTarget('p1', 1000, 1000)
  for (let i = 0; i < 2000; i += 1) room.step()
  const p = room.snapshot().players[0]
  assert.deepEqual({ x: p.x, y: p.y }, { x: 1000, y: 1000 })
})

test('target and position are clamped to the map edges', () => {
  const room = new Room()
  room.join('p1', 'Вася')
  room.setTarget('p1', -500, MAP_HEIGHT + 500)
  for (let i = 0; i < 2000; i += 1) room.step()
  const p = room.snapshot().players[0]
  assert.equal(p.x, PLAYER_RADIUS)
  assert.equal(p.y, MAP_HEIGHT - PLAYER_RADIUS)
})

test('setTarget ignores unknown players and non-finite values', () => {
  const room = new Room()
  const player = room.join('p1', 'Вася')
  room.setTarget('ghost', 10, 10)
  room.setTarget('p1', Number.NaN, 10)
  room.step()
  const after = room.snapshot().players[0]
  assert.equal(room.snapshot().players.length, 1)
  assert.equal(after.x, Math.round(player.x * 10) / 10)
  assert.equal(after.y, Math.round(player.y * 10) / 10)
})

test('repeated join keeps the existing player unchanged', () => {
  const room = new Room()
  const first = room.join('p1', 'Вася')
  room.setTarget('p1', first.x + 1000, first.y)
  room.step()
  const once = room.snapshot().players[0]
  const again = room.join('p1', 'Петя')
  assert.equal(again.name, 'Вася')
  assert.equal(room.snapshot().players[0].x, once.x)
  assert.equal(room.snapshot().players.length, 1)
})

test('leave removes the player and snapshot rounds coordinates', () => {
  const room = new Room()
  room.join('p1', 'Вася')
  room.setTarget('p1', 1000, 1000)
  room.step()
  const p = room.snapshot().players[0]
  assert.equal(p.x, Math.round(p.x * 10) / 10)
  room.leave('p1')
  assert.deepEqual(room.snapshot().players, [])
})

test('room spawns configured resources and exposes them in snapshot', () => {
  const room = new Room({ rng: () => 0.5 })
  const snap = room.snapshot()
  assert.equal(snap.resources.length, 200)
  assert.equal(typeof snap.resources[0].id, 'string')
  assert.equal(snap.resources[0].radius, 8)
})

test('player collects resource, gains xp, and resource respawns', () => {
  let calls = 0
  const rng = () => {
    calls += 1
    // resource[0] at center; all other resources/join/spawn replacements far away
    return calls <= 2 ? 0.5 : 0.01
  }
  const room = new Room({ rng }) // deterministic: xpMin and predictable positions
  room.join('p1', 'Вася')
  const resource = room.snapshot().resources[0]
  // place player on resource
  room.players.get('p1').x = resource.x
  room.players.get('p1').y = resource.y
  room.players.get('p1').targetX = resource.x
  room.players.get('p1').targetY = resource.y
  room.step()
  const after = room.snapshot()
  const player = after.players[0]
  assert.equal(player.xp, 5)
  assert.equal(after.resources.length, 200)
  assert.equal(
    after.resources.some((r) => r.id === resource.id),
    false
  )
})

test('pickup uses player radius + resource radius + pickupRange boundary', () => {
  let calls = 0
  const rng = () => {
    calls += 1
    // resource[0] at center; all other resources/join/spawn replacements far away
    return calls <= 2 ? 0.5 : 0.01
  }
  const room = new Room({ rng })
  room.join('p1', 'Вася')
  const resource = room.snapshot().resources[0]
  const p = room.players.get('p1')
  p.pickupRange = 10
  p.x = resource.x + (20 + 8 + 10) - 0.1
  p.y = resource.y
  p.targetX = p.x
  p.targetY = p.y
  room.step()
  assert.equal(room.snapshot().players[0].xp, 5)
})

test('resources spawn within RESOURCE_RADIUS bounds', () => {
  const room = new Room({ rng: () => 0 })
  const snap = room.snapshot()
  for (const r of snap.resources) {
    assert.equal(r.x, 8)
    assert.equal(r.y, 8)
  }
})

test('player collects multiple resources in range in one step', () => {
  const room = new Room({ rng: () => 0.5 }) // all resources at center
  room.join('p1', 'Вася')
  const snap = room.snapshot()
  const r0 = snap.resources[0]
  const p = room.players.get('p1')
  p.x = r0.x
  p.y = r0.y
  p.targetX = p.x
  p.targetY = p.y
  room.step()
  const after = room.snapshot().players[0]
  assert.equal(after.xp > 5, true)
  assert.equal(after.level > 1, true)
  assert.equal(room.snapshot().resources.length, 200)
})

test('gaining enough xp creates a pending upgrade with 3 choices', () => {
  const room = new Room({ rng: () => 0 }) // common, first stats deterministically
  room.join('p1', 'Вася')
  room.grantXp('p1', 50)
  const player = room.snapshot().players[0]
  assert.equal(player.level, 2)
  assert.equal(player.xp, 0)
  assert.equal(player.pendingUpgrade.choices.length, 3)
  assert.equal(player.pendingUpgrade.choices[0].rarity, 'common')
})

test('pickUpgrade applies stat and clears pendingUpgrade', () => {
  const room = new Room({ rng: () => 0 })
  room.join('p1', 'Вася')
  room.grantXp('p1', 50)
  const before = room.snapshot().players[0]
  const choice = before.pendingUpgrade.choices[0]
  const ok = room.pickUpgrade('p1', choice.id)
  const after = room.snapshot().players[0]
  assert.equal(ok, true)
  assert.equal(after.pendingUpgrade, null)
  assert.equal(after[choice.stat], (before[choice.stat] ?? 0) + choice.value)
})

test('invalid pickUpgrade does not change player', () => {
  const room = new Room({ rng: () => 0 })
  room.join('p1', 'Вася')
  room.grantXp('p1', 50)
  const before = room.snapshot().players[0]
  assert.equal(room.pickUpgrade('p1', 'nope'), false)
  const after = room.snapshot().players[0]
  assert.deepEqual(after.pendingUpgrade, before.pendingUpgrade)
  assert.equal(after.speed, before.speed)
})

test('large xp gain queues level-ups one at a time', () => {
  const room = new Room({ rng: () => 0 })
  room.join('p1', 'Вася')
  room.grantXp('p1', 170) // level 1 needs 50, level 2 needs 100 => reaches level 3 with 20 xp left
  let player = room.snapshot().players[0]
  assert.equal(player.level, 3)
  assert.equal(player.xp, 20)
  assert.ok(player.pendingUpgrade)
  const first = player.pendingUpgrade.choices[0].id
  room.pickUpgrade('p1', first)
  player = room.snapshot().players[0]
  assert.ok(player.pendingUpgrade) // second queued level
  const second = player.pendingUpgrade.choices[0].id
  assert.notEqual(second, first)
  room.pickUpgrade('p1', second)
  player = room.snapshot().players[0]
  assert.equal(player.pendingUpgrade, null)
})

test('maxHp upgrade increases both maxHp and hp by the same amount', () => {
  const room = new Room({ rng: () => 0 })
  room.join('p1', 'Вася')
  room.grantXp('p1', 50)
  const beforePlayer = room.players.get('p1')
  const beforeMaxHp = beforePlayer.maxHp
  const beforeHp = beforePlayer.hp
  const choice = beforePlayer.pendingUpgrade.choices.find(
    (c) => c.stat === 'maxHp'
  )
  assert.ok(choice, 'expected a maxHp choice')
  const ok = room.pickUpgrade('p1', choice.id)
  const after = room.snapshot().players[0]
  assert.equal(ok, true)
  assert.equal(after.maxHp, beforeMaxHp + choice.value)
  assert.equal(after.hp, beforeHp + choice.value)
  assert.equal(after.pendingUpgrade, null)
})

test('stop pins the target to the current position so step no longer moves', () => {
  const room = new Room({ rng: () => 0.5 })
  const player = room.join('p1', 'Вася')
  room.setTarget('p1', 2000, 2000)
  room.step()
  const frozen = { x: player.x, y: player.y }
  room.stop('p1')
  for (let i = 0; i < 100; i += 1) room.step()
  assert.deepEqual({ x: player.x, y: player.y }, frozen)
})

test('stop ignores unknown players', () => {
  const room = new Room({ rng: () => 0.5 })
  room.stop('ghost')
  assert.equal(room.snapshot().players.length, 0)
})

test('regen heals hp over time and clamps to maxHp', () => {
  const room = new Room({ rng: () => 0.99 })
  room.join('p1', 'Вася')
  room.resources = []
  const p = room.players.get('p1')
  p.regen = 2
  p.hp = 90
  p.maxHp = 100
  p.targetX = p.x
  p.targetY = p.y

  room.step(0.5) // +1 hp
  assert.equal(room.snapshot().players[0].hp, 91)

  room.step(10) // would add +20, but must clamp to maxHp
  assert.equal(room.snapshot().players[0].hp, 100)
})

test('auto fire creates a bullet toward the cursor only after MOVE', () => {
  const room = new Room({ rng: () => 0.5 })
  room.resources = []
  room.join('p1', 'Вася')
  const p = room.players.get('p1')
  p.x = 1000
  p.y = 1000
  p.targetX = 1000
  p.targetY = 1000
  p.speed = 0

  room.step()
  assert.equal(room.bullets.length, 0)

  room.setTarget('p1', 1100, 1000)
  room.step()
  assert.equal(room.bullets.length, 1)

  const bullet = room.bullets[0]
  assert.equal(bullet.ownerId, 'p1')
  assert.equal(bullet.radius, BULLET_RADIUS)
  assert.ok(bullet.x > p.x)
  assert.ok(Math.abs(bullet.y - p.y) < 1)

  const snap = room.snapshot().bullets[0]
  assert.equal(snap.id, bullet.id)
  assert.equal(snap.ownerId, 'p1')
  assert.equal(snap.radius, BULLET_RADIUS)
})

test('attackSpeed sets the firing interval', () => {
  const room = new Room({ rng: () => 0.5 })
  room.resources = []
  room.join('p1', 'Вася')
  const p = room.players.get('p1')
  p.x = 1000
  p.y = 1000
  p.targetX = 1000
  p.targetY = 1000
  p.speed = 0
  p.attackSpeed = 1
  p.attackRange = 10000
  room.setTarget('p1', 1100, 1000)

  room.step(0.5)
  assert.equal(room.bullets.length, 1)
  room.step(0.5)
  assert.equal(room.bullets.length, 1)
  room.step(0.5)
  assert.equal(room.bullets.length, 2)

  p.attackSpeed = 2
  p.fireCooldown = 0
  room.step(0.5)
  room.step(0.5)
  assert.equal(room.bullets.length, 4)
})

const setupDuel = ({ crit = 0.99, damage = 10, armor = 0 } = {}) => {
  const room = new Room({ rng: () => 0.99 })
  room.resources = []
  room.join('p1', 'Аня')
  room.join('p2', 'Боря')
  const a = room.players.get('p1')
  const b = room.players.get('p2')
  Object.assign(a, {
    x: 1000,
    y: 1000,
    targetX: 1000,
    targetY: 1000,
    speed: 0,
    regen: 0,
    damage,
    crit,
    armor: 0,
    attackSpeed: 1,
    attackRange: 300,
    fireCooldown: 0,
    aimX: 1100,
    aimY: 1000,
    hasAim: true
  })
  Object.assign(b, {
    x: 1100,
    y: 1000,
    targetX: 1100,
    targetY: 1000,
    speed: 0,
    regen: 0,
    armor,
    hp: 100,
    maxHp: 100
  })
  room.rng = () => 0.99
  return { room, a, b }
}

test('bullet hit subtracts armor from damage', () => {
  const { room, a, b } = setupDuel({ armor: 4 })
  room.rng = () => 0.99
  assert.equal(room.fire(a), true)
  room.step(0.1)
  assert.equal(b.hp, 94)
  assert.equal(room.bullets.length, 0)
})

test('critical hit doubles damage before armor', () => {
  const { room, a, b } = setupDuel({ armor: 3 })
  room.rng = () => 0
  room.fire(a)
  room.step(0.1)
  assert.equal(b.hp, 83)
})

test('armor cannot make damage negative', () => {
  const { room, a, b } = setupDuel({ damage: 5, armor: 10 })
  room.rng = () => 0.99
  room.fire(a)
  room.step(0.1)
  assert.equal(b.hp, 100)
  assert.equal(room.bullets.length, 0)
})

test('owner is immune to their own bullet', () => {
  const { room, a } = setupDuel()
  a.hasAim = true
  room.fire(a)
  room.step(1)
  assert.equal(a.hp, 100)
})

test('bullet disappears after attackRange', () => {
  const { room, a, b } = setupDuel()
  a.attackRange = 50
  room.fire(a)
  room.step(0.1)
  assert.equal(b.hp, 100)
  assert.equal(room.bullets.length, 0)
})

test('lethal hit kills, freezes progress and respawns with full hp', () => {
  const { room, a, b } = setupDuel()
  room.rng = () => 0.99
  b.hp = 5
  b.level = 5
  b.xp = 12
  b.maxHp = 130
  room.fire(a)
  room.step(0.1)

  assert.equal(b.alive, false)
  assert.equal(b.hp, 0)
  assert.equal(b.respawnTimer, RESPAWN_DELAY)
  const deadSnap = room.snapshot().players.find((p) => p.id === 'p2')
  assert.equal(deadSnap.alive, false)
  assert.equal(deadSnap.respawnIn, RESPAWN_DELAY)

  a.hasAim = false
  room.step(RESPAWN_DELAY)
  assert.equal(b.alive, true)
  assert.equal(b.hp, 130)
  assert.equal(b.level, 5)
  assert.equal(b.xp, 12)
  assert.equal(b.hasAim, false)
  assert.equal(b.fireCooldown, 0)
  assert.ok(b.x >= PLAYER_RADIUS && b.x <= MAP_WIDTH - PLAYER_RADIUS)
  assert.ok(b.y >= PLAYER_RADIUS && b.y <= MAP_HEIGHT - PLAYER_RADIUS)
})

test('dead player does not move, shoot or collect resources', () => {
  const { room, b } = setupDuel()
  b.alive = false
  b.hp = 0
  b.respawnTimer = 10
  b.x = 500
  b.y = 500
  b.targetX = 3000
  b.targetY = 3000
  b.aimX = 3000
  b.aimY = 3000
  b.hasAim = true
  b.fireCooldown = 0
  b.xp = 7

  room.step(0.1)
  assert.equal(b.x, 500)
  assert.equal(b.y, 500)
  assert.equal(b.xp, 7)
  assert.equal(
    room.bullets.some((bullet) => bullet.ownerId === 'p2'),
    false
  )
})

test('dead player cannot be hit by bullets', () => {
  const { room, a, b } = setupDuel()
  b.alive = false
  b.hp = 50
  b.respawnTimer = 10
  room.fire(a)
  room.step(0.1)
  assert.equal(b.hp, 50)
})

test('maxHp upgrade while dead keeps hp at zero until respawn', () => {
  const { room, b } = setupDuel()
  b.alive = false
  b.hp = 0
  b.maxHp = 100
  b.pendingUpgrade = {
    choices: [{ id: 'up_dead', stat: 'maxHp', rarity: 'common', value: 10 }]
  }
  assert.equal(room.pickUpgrade('p2', 'up_dead'), true)
  assert.equal(b.maxHp, 110)
  assert.equal(b.hp, 0)
})
