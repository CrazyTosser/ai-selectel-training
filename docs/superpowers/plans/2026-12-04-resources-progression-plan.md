# Resources & Roguelike Progression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить ресурсы (XP-орбы) на карту и server-authoritative roguelike-прокачку с HUD и модалкой выбора апгрейда.

**Architecture:** Расширяем `shared` константами/событием, в `server/src/room.js` добавляем ресурсы, XP/level/статы и выбор апгрейда (чистая игровая логика, тестируемая node:test), в `server/src/server.js` пробрасываем `UPGRADE_PICK`. Клиент только отображает `state` и отправляет выбор; визуал по `ui-design`.

**Tech Stack:** Plain JS (ES modules), socket.io, Vitest/Node test (`node --test`), Vite.

**Spec:** `docs/superpowers/specs/2026-12-04-resources-progression-design.md`

## Global Constraints

- Сервер авторитетен: подбор ресурса, XP, level-up, применение апгрейда — только на сервере.
- Без боевой системы (нет пуль/урона/смерти/респауна); статы хранятся как данные.
- `size` не использовать; вместо него `pickupRange`.
- Цвета/раскладка только из `.opencode/skills/ui-design/SKILL.md` (ресурс `#f9e2af`, акцент `#89b4fa`, панели/кнопки редкостей как в skill).
- Протокол/снапшот — аддитивные изменения (не ломать существующие поля `id,name,x,y`).
- `Room.step()` должен оставаться совместимым с вызовом без аргументов (существующие тесты).

## Review Focus

- Подбор ресурса должен работать на границе радиуса (`PLAYER_RADIUS + RESOURCE_RADIUS + pickupRange`) и не пропускать ресурс при быстром движении по тиковой модели (ожидание: при пересечении на тике ресурс подбирается).
- Левелап при большом XP (несколько уровней за раз) не должен терять уровни/апгрейды (ожидание: очередь апгрейдов показывается по одному).
- `UPGRADE_PICK` с неверным/чужим/повторным `choiceId` не должен ломать state или применять бонус (ожидание: игнор).
- Клиент не должен падать на state без `resources`/progression полей (ожидание: дефолты).
- Модалка level-up показывается по `pendingUpgrade` из state и не привязана к демо-клавише `L`.

---

### Task 1: Shared constants and protocol

**Files:**
- Modify: `shared/src/constants.js`
- Modify: `shared/src/protocol.js`
- Test: `server/test/room.test.js` (smoke import/use in later tasks) / verification via node

**Interfaces:**
- Produces (constants): `RESOURCE_COUNT=200`, `RESOURCE_RADIUS=8`, `XP_MIN=5`, `XP_MAX=14`, `XP_PER_LEVEL=50`, `RARITY_WEIGHTS={common:60,uncommon:30,rare:10}`, `STAT_BONUSES` (table below), `PLAYER_BASE_STATS`.
- Produces (protocol): `UPGRADE_PICK = 'upgrade:pick'`.

**Exact values:**
```js
export const RESOURCE_COUNT = 200
export const RESOURCE_RADIUS = 8
export const XP_MIN = 5
export const XP_MAX = 14
export const XP_PER_LEVEL = 50

export const RARITY_WEIGHTS = { common: 60, uncommon: 30, rare: 10 }

export const PLAYER_BASE_STATS = {
  level: 1,
  xp: 0,
  hp: 100,
  maxHp: 100,
  damage: 10,
  regen: 0,
  armor: 0,
  attackRange: 120,
  attackSpeed: 1,
  loot: 1,
  crit: 0.05,
  pickupRange: 0
}

export const STAT_BONUSES = {
  speed: { common: 0.15, uncommon: 0.3, rare: 0.5 },
  maxHp: { common: 10, uncommon: 20, rare: 35 },
  damage: { common: 2, uncommon: 4, rare: 7 },
  regen: { common: 0.3, uncommon: 0.7, rare: 1.2 },
  armor: { common: 1, uncommon: 2, rare: 4 },
  attackRange: { common: 10, uncommon: 20, rare: 35 },
  attackSpeed: { common: 0.05, uncommon: 0.1, rare: 0.18 },
  loot: { common: 0.05, uncommon: 0.1, rare: 0.2 },
  crit: { common: 0.02, uncommon: 0.04, rare: 0.07 },
  pickupRange: { common: 8, uncommon: 16, rare: 28 }
}
```

- [ ] **Step 1: Add constants to `shared/src/constants.js`**

Append the exact exports above (keep existing exports).

- [ ] **Step 2: Add protocol event to `shared/src/protocol.js`**

Add: `export const UPGRADE_PICK = 'upgrade:pick'`

- [ ] **Step 3: Verify shared exports load**

Run: `cd /root/game && node -e "import('@game/shared').then(m=>{console.log(m.RESOURCE_COUNT,m.UPGRADE_PICK,m.STAT_BONUSES.pickupRange.rare)})"`
Expected: `200 upgrade:pick 28`

- [ ] **Step 4: Run tests/lint**

Run: `cd /root/game && npm run lint && npm test`
Expected: PASS (existing tests still green).

- [ ] **Step 5: Commit**

```bash
git add shared/src/constants.js shared/src/protocol.js
git commit -m "feat(shared): add resource and progression constants"
```

### Task 2: Room resources, pickup, XP

**Files:**
- Modify: `server/src/room.js`
- Modify: `server/test/room.test.js`

**Interfaces:**
- Consumes: Task 1 constants.
- Produces: `Room` generates `RESOURCE_COUNT` resources; `step()` collects resources and grants XP; `snapshot()` returns `{ players, resources }`; players include progression fields.

**Behavior to lock:**
- Resource shape: `{ id, x, y, radius: RESOURCE_RADIUS }` with unique string id.
- Spawn within map bounds `[RESOURCE_RADIUS, MAP_WIDTH-RESOURCE_RADIUS]` same for Y.
- Player default fields on join: `level=1,xp=0,hp=100,maxHp=100,damage=10,regen=0,armor=0,attackRange=120,attackSpeed=1,loot=1,crit=0.05,pickupRange=0,speed=PLAYER_SPEED,pendingUpgrade=null,xpToNext=XP_PER_LEVEL`.
- Pickup when `distance(player, resource) < PLAYER_RADIUS + resource.radius + player.pickupRange`.
- XP gain = integer in `[XP_MIN, XP_MAX]` (use injected `rng()` returning [0,1) for testability; default `Math.random`).
- Collected resource is replaced immediately by a new resource (count stays `RESOURCE_COUNT`).
- Movement uses `player.speed` (not hardcoded PLAYER_SPEED).

- [ ] **Step 1: Write failing room tests for resources/progression**

Add to `server/test/room.test.js`:
```js
test('room spawns configured resources and exposes them in snapshot', () => {
  const room = new Room({ rng: () => 0.5 })
  const snap = room.snapshot()
  assert.equal(snap.resources.length, 200)
  assert.equal(typeof snap.resources[0].id, 'string')
  assert.equal(snap.resources[0].radius, 8)
})

test('player collects resource, gains xp, and resource respawns', () => {
  const room = new Room({ rng: () => 0 }) // deterministic: xpMin and predictable positions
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
  assert.equal(after.resources.some((r) => r.id === resource.id), false)
})

test('pickup uses player radius + resource radius + pickupRange boundary', () => {
  const room = new Room({ rng: () => 0 })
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /root/game && node --test server/test/room.test.js`
Expected: FAIL (Room does not accept options / no resources / xp undefined).

- [ ] **Step 3: Implement resources + pickup in `server/src/room.js`**

Implement:
- `constructor({ rng = Math.random } = {})` stores rng, resources array/map, id counter.
- helpers: `randomBetween(min,max)`, `spawnResource()`, `spawnResources()`, `xpForLevel(level)=level*XP_PER_LEVEL`.
- extend `join()` to create player with full default stats (`speed: PLAYER_SPEED`, `xpToNext: XP_PER_LEVEL`, `pendingUpgrade: null`, `pendingLevels: 0` internal ok but not required in snapshot).
- `step(dt = 1 / TICK_RATE)`: move using `player.speed`; then collect resources; then apply regen (`player.hp = Math.min(player.maxHp, player.hp + player.regen * dt)`). Keep no-arg call working.
- pickup uses distance < `PLAYER_RADIUS + resource.radius + (player.pickupRange || 0)`; grant `Math.round(XP_MIN + rng() * (XP_MAX - XP_MIN)) * (player.loot || 1)` rounded to integer; call `grantXp`.
- snapshot includes `resources` and all player progression fields (`xpToNext: xpForLevel(player.level)`).

Do not implement upgrade choice picking yet beyond storing xp/level.

- [ ] **Step 4: Run room tests**

Run: `cd /root/game && node --test server/test/room.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/room.js server/test/room.test.js
git commit -m "feat(server): add map resources and xp pickup"
```

### Task 3: Level-up choices and upgrade application

**Files:**
- Modify: `server/src/room.js`
- Modify: `server/test/room.test.js`

**Interfaces:**
- Produces: `grantXp`/level-up creates `pendingUpgrade` with 3 choices; `pickUpgrade(playerId, choiceId)` validates and applies.
- Choice shape: `{ id, stat, rarity, value }` where `stat` in `STAT_BONUSES` keys, rarity per weights.

**Behavior to lock:**
- Level threshold: while `xp >= level * XP_PER_LEVEL` => `xp -= level * XP_PER_LEVEL; level += 1; queue level-up`.
- On level-up, if no `pendingUpgrade`, create one with 3 random choices; remaining levels stay queued.
- Each choice rolls rarity using `RARITY_WEIGHTS` and picks a stat from pool (allow duplicates across choices? prefer avoid duplicates in same offer; if pool exhausted not possible).
- `pickUpgrade` ignores unknown player/choice; on valid pick applies value:
  - `maxHp`: `maxHp += value; hp += value`
  - `speed`: `speed += value`
  - other numeric stats: `player[stat] += value`
- After valid pick: if queued levels remain, create next pendingUpgrade; else `pendingUpgrade = null`.
- `pendingUpgrade` and `xpToNext` included in snapshot.

- [ ] **Step 1: Write failing tests for level-up and pickUpgrade**

Add tests:
```js
test('gaining enough xp creates a pending upgrade with 3 choices', () => {
  const room = new Room({ rng: () => 0 }) // common, first stats deterministically
  const p = room.join('p1', 'Вася')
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
  room.grantXp('p1', 120) // level 1 needs 50, level 2 needs 100 => reaches level 3 with 20 xp left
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
```

- [ ] **Step 2: Run tests to verify RED**

Run: `cd /root/game && node --test server/test/room.test.js`
Expected: FAIL (grantXp/pickUpgrade missing).

- [ ] **Step 3: Implement level-up/choice/apply in `room.js`**

Implement:
- `grantXp(playerId, amount)` (public, used by pickup and tests).
- `xpToNext(level)` helper.
- internal `queueLevelUp(player)`, `ensurePendingUpgrade(player)`, `rollRarity()`, `rollStat(exclude)`, `createChoice()` with id like `up_${++counter}`.
- `pickUpgrade(playerId, choiceId)` returns boolean.
- apply rule: for `maxHp` increase both maxHp and hp by value; for others `player[stat] += value`.
- include `pendingUpgrade` and `xpToNext` in snapshot player.

Keep randomness isolated via `this.rng`.

- [ ] **Step 4: Run room tests**

Run: `cd /root/game && node --test server/test/room.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/room.js server/test/room.test.js
git commit -m "feat(server): add level-up choices and stat upgrades"
```

### Task 4: Server socket wiring for upgrade pick

**Files:**
- Modify: `server/src/server.js`
- Modify: `server/test/socket.test.js` (create if needed)

**Interfaces:**
- Consumes: `UPGRADE_PICK` from shared, `room.pickUpgrade`.
- Produces: socket handler for `UPGRADE_PICK` that validates joined player and applies pick.

- [ ] **Step 1: Write failing socket test**

Create `server/test/socket.test.js`:
```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { io as clientIo } from 'socket.io-client'
import { JOIN, STATE, UPGRADE_PICK, WELCOME } from '@game/shared'
import { createGameServer } from '../src/server.js'

test('upgrade:pick applies a pending choice from state', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const url = `http://localhost:${port}`
  const socket = clientIo(url, { autoConnect: false })

  try {
    const states = []
    socket.on(STATE, (s) => states.push(s))
    await new Promise((resolve) => socket.on('connect', resolve))
    socket.connect()
    socket.emit(JOIN, { name: 'Вася' })
    await new Promise((resolve) => socket.on(WELCOME, resolve))

    server.room.grantXp(socket.id, 50)
    // wait for next state tick
    await new Promise((r) => setTimeout(r, 80))
    const withPending = [...states].reverse().find((s) => s.players[0]?.pendingUpgrade)
    assert.ok(withPending)
    const choice = withPending.players[0].pendingUpgrade.choices[0]

    socket.emit(UPGRADE_PICK, { choiceId: choice.id })
    await new Promise((r) => setTimeout(r, 80))
    const after = [...states].reverse().find((s) => s.players[0] && !s.players[0].pendingUpgrade)
    assert.ok(after)
  } finally {
    socket.disconnect()
    await server.stop()
  }
})
```

- [ ] **Step 2: Run test to verify RED**

Run: `cd /root/game && node --test server/test/socket.test.js`
Expected: FAIL (no handler / event not exported usage ok but server ignores).

- [ ] **Step 3: Implement socket handler in `server/src/server.js`**

- Import `UPGRADE_PICK`.
- On socket: listen `UPGRADE_PICK` payload; if not joined return; call `room.pickUpgrade(socket.id, payload?.choiceId)`.
- Keep existing behavior unchanged.

- [ ] **Step 4: Run server tests**

Run: `cd /root/game && npm run test -w @game/server`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/server.js server/test/socket.test.js
git commit -m "feat(server): handle upgrade pick events"
```

### Task 5: Client net + HUD + level-up modal

**Files:**
- Modify: `client/src/net.js`
- Modify: `client/src/ui.js`
- Modify: `client/src/main.js`
- Modify: `client/index.html`
- Modify: `client/src/render.js` (only if needed for resource radius default)

**Interfaces:**
- Consumes: `STATE` with `resources` and player progression fields; `UPGRADE_PICK`.
- Produces: `net.sendUpgradePick(choiceId)`, real HUD panel, state-driven level-up modal.

- [ ] **Step 1: Add net API**

In `client/src/net.js`:
- import `UPGRADE_PICK`.
- add `sendUpgradePick(choiceId)` that emits only when joined.
- return it from `createNet()`.

- [ ] **Step 2: Update HTML HUD**

In `client/index.html` add a HUD panel (ui-design `.hud-panel`) for self stats, e.g. top-left:
```html
<div id="stats-hud" class="hud-panel" style="position:fixed; top:16px; left:16px; min-width:180px; display:none;">
  <div id="hud-level">Level: 1</div>
  <div id="hud-hp">HP: 100/100</div>
  <div id="hud-xp-text">XP: 0/50</div>
  <div style="margin-top:6px; height:8px; background:#181825; border:1px solid #45475a; border-radius:999px; overflow:hidden;">
    <div id="hud-xp-bar" style="height:100%; width:0%; background:#89b4fa;"></div>
  </div>
</div>
```
Keep leaderboard top-center and chat bottom-left (no overlap).

- [ ] **Step 3: Rework `ui.js` to real state-driven modal/HUD**

Implement:
- `createUI({ onSendChat, onPickUpgrade })`
- `update(state, selfId)`: update leaderboard (existing) + stats HUD from self player (`level,hp,maxHp,xp,xpToNext` with defaults).
- `openLevelUp(choices)` renders buttons from choices (not hardcoded LEVELUP_CHOICES). Each button: class `levelup-btn ${rarity}`, text like `${labelForStat(choice.stat)} +${formatValue(choice) } (${rarity})`, click => `onPickUpgrade?.(choice.id)`.
- `syncLevelUp(selfPlayer)`: if `selfPlayer?.pendingUpgrade?.choices?.length` open modal with those choices; else close.
- remove `toggleLevelUp` demo API (and `L` usage in main). Export `showGameHud, update, isChatFocused`.
- label map for stats (RU): speed Скорость, maxHp Макс. HP, damage Урон, regen Реген, armor Броня, attackRange Дальность, attackSpeed Скор. атаки, loot Добыча, crit Крит, pickupRange Радиус сбора.

- [ ] **Step 4: Wire in `main.js`**

- pass `onPickUpgrade: (choiceId) => net.sendUpgradePick(choiceId)` to `createUI`.
- on state: `latestState = state; ui.update(state, selfId);`
- remove demo `L` key handler.
- keep movement/join/render loop unchanged.

- [ ] **Step 5: Lint/build/tests**

Run: `cd /root/game && npm run lint && npm test && npm run build`
Expected: PASS.

- [ ] **Step 6: Manual smoke (note for verifier)**

Run: `cd /root/game && npm run dev` then open client, join, move over yellow dots; verify XP/Level/HUD updates and level-up modal appears with 3 rarity-colored buttons; pick one and confirm stat applies.

- [ ] **Step 7: Commit**

```bash
git add client/src/net.js client/src/ui.js client/src/main.js client/index.html client/src/render.js
git commit -m "feat(client): add resources HUD and level-up selection"
```

### Task 6: Final verification

**Files:**
- Verify only

- [ ] **Step 1: Full verification**

Run: `cd /root/game && npm run lint && npm test && npm run build`
Expected: PASS.

- [ ] **Step 2: Spec sanity checks**

Run: `cd /root/game && grep -n "UPGRADE_PICK" shared/src/protocol.js server/src/server.js client/src/net.js`
Expected: present in all three.

Run: `cd /root/game && grep -n "resources" server/src/room.js client/src/render.js | head`
Expected: resources handled on server and rendered on client.

- [ ] **Step 3: Confirm working tree clean except intentional files**

Run: `cd /root/game && git status --short`
Expected: clean.
