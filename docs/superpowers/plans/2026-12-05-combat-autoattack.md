# Combat / Auto-Attack Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Добавить серверно-авторитетную автострельбу пулями, урон с критом и бронёй, смерть и возрождение через 3 секунды.

**Architecture:** Клиент уже отправляет точку курсора через `MOVE`; сервер хранит её как прицел, выпускает пули по кулдауну от `attackSpeed`, тикает их в `Room.step`, считает попадания и смерть. Клиент только рисует `state.bullets`, мёртвых игроков и таймер респавна.

**Tech Stack:** Node.js, socket.io 4, Express 5, Vite 7, `node:test`, ES modules.

**Spec:** `docs/superpowers/specs/2026-12-05-combat-autoattack-design.md`

## Global Constraints

- Plain JS, ES modules, без TypeScript и новых зависимостей.
- Стиль: single quotes, без точек с запятой, 2 пробела.
- Интерфейс на русском.
- `BULLET_SPEED = 720`, `BULLET_RADIUS = 5`, `RESPAWN_DELAY = 3`.
- `attackSpeed` — выстрелов в секунду; интервал `1 / max(attackSpeed, 0.05)`; не чаще одного выстрела за тик.
- `attackRange` — путь пули от дула; пуля спавнится на `PLAYER_RADIUS + BULLET_RADIUS` от центра.
- Урон: `max(0, damage * (crit ? 2 : 1) - armor)`.
- Протокол только дополняется: новые поля в `state`, существующие события не меняются.
- Палитра UI только из `.opencode/skills/ui-design/SKILL.md`: `#9399b2` (труп), `#f38ba8` (статус смерти), `#cdd6f4`, `#a6e3a1`, `#f38ba8`.
- Существующие тесты должны остаться зелёными.

## Review Focus

- **Нет прицела или игрок мёртв** — выстрелов быть не должно. Тесты: Task 1 (до `MOVE`), Task 3 (после смерти/респавна).
- **Своя пуля и мёртвая цель** — не наносят урон. Тесты: Task 2 (владелец), Task 3 (мёртвый).
- **Броня ≥ урона** — урон 0, HP не отрицательный, пуля всё равно исчезает. Тест: Task 2.
- **Апгрейд `maxHp` у мёртвого** — растёт только `maxHp`, `hp` остаётся 0. Тест: Task 3.
- **Респавн** — точка в пределах карты, сброшены прицел и кулдаун, прогресс сохранён. Тест: Task 3.

---

### Task 1: Константы боя и автострельба

**Files:**
- Modify: `shared/src/constants.js`
- Modify: `server/src/room.js`
- Test: `server/test/room.test.js`

**Interfaces:**
- Consumes: существующие `Room.join`, `Room.setTarget`, `Room.step`.
- Produces: `BULLET_SPEED`, `BULLET_RADIUS`, `RESPAWN_DELAY` из `@game/shared`; `room.bullets: Bullet[]`; `room.fire(player): boolean`; поля игрока `alive`, `respawnTimer`, `aimX`, `aimY`, `lastAimX`, `lastAimY`, `hasAim`, `fireCooldown`.
- `Bullet`: `{ id, ownerId, x, y, vx, vy, radius, damage, crit, rangeLeft }`.
- Snapshot bullets: `[{ id, x, y, radius, ownerId }]`.

- [ ] **Step 1: Добавить константы в `shared/src/constants.js`**

```js
export const BULLET_SPEED = 720
export const BULLET_RADIUS = 5
export const RESPAWN_DELAY = 3
```

- [ ] **Step 2: Написать падающие тесты автострельбы**

Добавить в `server/test/room.test.js` импорт `BULLET_RADIUS` и два теста:

```js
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
```

- [ ] **Step 3: Прогнать тесты и убедиться, что падают**

Run: `npm test -w @game/server`
Expected: FAIL — `room.bullets` отсутствует / `BULLET_RADIUS` не экспортируется.

- [ ] **Step 4: Реализовать состояние прицела и выстрел в `server/src/room.js`**

Добавить импорты `BULLET_RADIUS`, `BULLET_SPEED`, `RESPAWN_DELAY`.

В конструктор добавить `this.bullets = []` и `this._bulletId = 0`.

В `join` добавить поля:

```js
alive: true,
respawnTimer: 0,
aimX: x,
aimY: y,
lastAimX: 0,
lastAimY: 0,
hasAim: false,
fireCooldown: 0
```

В `setTarget` после установки `targetX/targetY`:

```js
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
```

Метод `aimDirection(player)`:

- Если `hasAim === false` — `null`.
- Если расстояние от игрока до `aimX/aimY` больше `PLAYER_RADIUS` — нормализованный вектор на `aimX/aimY`.
- Иначе — `{ x: player.lastAimX, y: player.lastAimY }`.

Метод `fire(player)`:

- Получить направление; если `null` — вернуть `false`.
- Создать пулю на `player.x + dir.x * (PLAYER_RADIUS + BULLET_RADIUS)`, `vx/vy = dir * BULLET_SPEED`, `damage = player.damage`, `crit = player.crit`, `rangeLeft = player.attackRange`.
- Выставить `player.fireCooldown = 1 / Math.max(player.attackSpeed, 0.05)`.
- Вернуть `true`.

В цикле `step` для живого игрока после движения/сбора/регена:

```js
player.fireCooldown -= dt
if (player.fireCooldown <= 0) this.fire(player)
```

В `snapshot()` добавить:

```js
bullets: this.bullets.map((bullet) => ({
  id: bullet.id,
  x: round(bullet.x),
  y: round(bullet.y),
  radius: bullet.radius,
  ownerId: bullet.ownerId
}))
```

- [ ] **Step 5: Прогнать серверные тесты**

Run: `npm test -w @game/server`
Expected: PASS, все старые и два новых теста.

- [ ] **Step 6: Коммит**

```bash
git add shared/src/constants.js server/src/room.js server/test/room.test.js
git commit -m "feat(server): add auto-attack bullets"
```

---

### Task 2: Полёт пуль, попадания, крит и броня

**Files:**
- Modify: `server/src/room.js`
- Test: `server/test/room.test.js`

**Interfaces:**
- Consumes: `room.bullets`, `room.fire(player)` из Task 1.
- Produces: `room.updateBullets(dt)`, `room.applyBulletHit(target, bullet): { dealt, crit }`.
- `applyBulletHit` уменьшает `target.hp` и возвращает фактический урон и флаг крита.

- [ ] **Step 1: Написать падающие тесты полёта и урона**

Добавить в `server/test/room.test.js` хелпер и тесты:

```js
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
```

- [ ] **Step 2: Прогнать тесты и убедиться, что падают**

Run: `npm test -w @game/server`
Expected: FAIL — пули не двигаются, урон не применяется.

- [ ] **Step 3: Реализовать движение и попадания**

Метод `applyBulletHit(target, bullet)`:

```js
const isCrit = this.rng() < clamp(bullet.crit, 0, 1)
const raw = bullet.damage * (isCrit ? 2 : 1)
const dealt = Math.max(0, raw - target.armor)
target.hp = Math.max(0, target.hp - dealt)
return { dealt, crit: isCrit }
```

Метод `updateBullets(dt)`:

- Для каждой пули: сдвинуть на `vx * dt`, `vy * dt`; уменьшить `rangeLeft` на `Math.hypot(vx * dt, vy * dt)`.
- Удалить, если `rangeLeft <= 0`, `x < 0`, `x > MAP_WIDTH`, `y < 0`, `y > MAP_HEIGHT`.
- Иначе перебрать живых игроков, кроме `bullet.ownerId`; при расстоянии меньше `PLAYER_RADIUS + bullet.radius` вызвать `applyBulletHit` и удалить пулю (одно попадание на пулю).

В конце `step` вызвать `this.updateBullets(dt)`.

- [ ] **Step 4: Прогнать тесты**

Run: `npm test -w @game/server`
Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add server/src/room.js server/test/room.test.js
git commit -m "feat(server): resolve bullet hits, crit and armor"
```

---

### Task 3: Смерть, респавн и снапшот

**Files:**
- Modify: `server/src/room.js`
- Test: `server/test/room.test.js`

**Interfaces:**
- Consumes: `applyBulletHit`, `RESPAWN_DELAY` из Task 2.
- Produces: `room.kill(player)`, `room.respawn(player)`; snapshot игрока с `alive` и `respawnIn`.

- [ ] **Step 1: Написать падающие тесты смерти и респавна**

```js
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
  assert.equal(room.bullets.some((bullet) => bullet.ownerId === 'p2'), false)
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
```

Убедиться, что в импорт теста добавлены `MAP_HEIGHT`, `MAP_WIDTH`, `RESPAWN_DELAY`.

- [ ] **Step 2: Прогнать тесты и убедиться, что падают**

Run: `npm test -w @game/server`
Expected: FAIL — смерти и `alive/respawnIn` нет.

- [ ] **Step 3: Реализовать смерть и респавн**

В `applyBulletHit` после уменьшения HP:

```js
if (target.hp <= 0) this.kill(target)
```

Метод `kill(player)`:

- `alive = false`, `hp = 0`, `respawnTimer = RESPAWN_DELAY`.
- `targetX/targetY` = текущие `x/y`, `fireCooldown = 0`.

Метод `respawn(player)`:

- Случайная точка в тех же границах, что `join` (использовать `this.rng()`).
- Выставить `x/y`, `targetX/targetY`, `aimX/aimY` = точка спавна.
- `lastAimX/Y = 0`, `hasAim = false`, `hp = maxHp`, `alive = true`, `respawnTimer = 0`, `fireCooldown = 0`.

В `step` в начале цикла по игрокам:

```js
if (!player.alive) {
  player.respawnTimer -= dt
  if (player.respawnTimer <= 0) this.respawn(player)
  continue
}
```

В `pickUpgrade` для `maxHp`:

```js
player.maxHp += choice.value
if (player.alive) player.hp += choice.value
```

В `snapshot()` игрока добавить `alive: player.alive` и `respawnIn: round(player.respawnTimer)`.

- [ ] **Step 4: Прогнать тесты**

Run: `npm test -w @game/server`
Expected: PASS.

- [ ] **Step 5: Коммит**

```bash
git add server/src/room.js server/test/room.test.js
git commit -m "feat(server): add death and respawn"
```

---

### Task 4: Сокетная проверка трансляции пуль

**Files:**
- Test: `server/test/socket.test.js`

**Interfaces:**
- Consumes: `state.bullets` из Task 1, сервер из `createGameServer`.
- Produces: интеграционный тест; код сервера не меняется.

- [ ] **Step 1: Написать интеграционный тест**

Добавить в `server/test/socket.test.js` (импортировать `MOVE` из `@game/shared` при необходимости):

```js
test('bullets from one client are visible to both', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const a = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  const b = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  try {
    await Promise.all([waitFor(a, 'connect'), waitFor(b, 'connect')])
    await Promise.all([join(a, 'Аня'), join(b, 'Боря')])
    await waitFor(a, 'state', (s) => s.players.length === 2)

    const pa = server.room.players.get(a.id)
    const pb = server.room.players.get(b.id)
    server.room.resources = []
    Object.assign(pa, {
      x: 1000,
      y: 1000,
      targetX: 1000,
      targetY: 1000,
      speed: 0,
      attackRange: 300
    })
    Object.assign(pb, {
      x: 1500,
      y: 1000,
      targetX: 1500,
      targetY: 1000,
      speed: 0
    })

    const waitA = waitFor(a, 'state', (s) => s.bullets?.length > 0)
    const waitB = waitFor(b, 'state', (s) => s.bullets?.length > 0)
    a.emit(MOVE, { x: 1700, y: 1000 })
    const [seenByA, seenByB] = await Promise.all([waitA, waitB])

    assert.ok(seenByA.bullets.some((bullet) => bullet.ownerId === a.id))
    assert.ok(seenByB.bullets.some((bullet) => bullet.ownerId === a.id))
  } finally {
    a.disconnect()
    b.disconnect()
    await server.stop()
  }
})
```

- [ ] **Step 2: Прогнать тест**

Run: `npm test -w @game/server`
Expected: PASS.

- [ ] **Step 3: Коммит**

```bash
git add server/test/socket.test.js
git commit -m "test(server): broadcast bullets to all clients"
```

---

### Task 5: Клиент — труп, таймер респавна и тесты

**Files:**
- Modify: `client/src/render.js`
- Modify: `client/src/ui.js`
- Modify: `client/index.html`
- Test: `client/test/status.test.js` (create)

**Interfaces:**
- Consumes: snapshot игрока с `alive` и `respawnIn` из Task 3.
- Produces: `playerVisual(player, selfId): { color, alpha }` из `render.js`; `respawnLabel(player): string` из `ui.js`.

- [ ] **Step 1: Написать падающие тесты**

Создать `client/test/status.test.js`:

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { playerVisual } from '../src/render.js'
import { respawnLabel } from '../src/ui.js'

test('dead player visual is muted steel', () => {
  assert.deepEqual(playerVisual({ id: 'p1', alive: false }, 'p1'), {
    color: '#9399b2',
    alpha: 0.35
  })
})

test('alive players keep self/other colors', () => {
  assert.deepEqual(playerVisual({ id: 'p1', alive: true }, 'p1'), {
    color: '#a6e3a1',
    alpha: 1
  })
  assert.deepEqual(playerVisual({ id: 'p2', alive: true }, 'p1'), {
    color: '#f38ba8',
    alpha: 1
  })
  assert.equal(playerVisual({ id: 'p1' }, 'p1').alpha, 1)
})

test('respawn label only appears while dead', () => {
  assert.equal(respawnLabel({ alive: true, respawnIn: 0 }), '')
  assert.equal(respawnLabel({ alive: false, respawnIn: 2.44 }), 'Возрождение: 2.4с')
  assert.equal(respawnLabel({ alive: false }), 'Возрождение: 0.0с')
})
```

- [ ] **Step 2: Прогнать тесты и убедиться, что падают**

Run: `npm test -w @game/client`
Expected: FAIL — `playerVisual` и `respawnLabel` не экспортируются.

- [ ] **Step 3: Реализовать `playerVisual` и отрисовку**

В `client/src/render.js` добавить `DEAD_COLOR = '#9399b2'` и экспорт:

```js
export const playerVisual = (player, selfId) => {
  if (player.alive === false) {
    return { color: DEAD_COLOR, alpha: 0.35 }
  }
  return {
    color: player.id === selfId ? SELF_COLOR : OTHER_COLOR,
    alpha: 1
  }
}
```

В `drawPlayer` использовать `playerVisual`: обернуть круг и имя в `ctx.save()/ctx.restore()`, выставить `ctx.globalAlpha = visual.alpha`, `ctx.fillStyle = visual.color`. HP-бар рисовать только если `player.id === selfId && player.alive !== false`.

- [ ] **Step 4: Реализовать `respawnLabel` и HUD**

В `client/src/ui.js` добавить экспорт:

```js
export const respawnLabel = (player) => {
  if (!player || player.alive !== false) return ''
  const seconds = Number.isFinite(player.respawnIn)
    ? Math.max(0, player.respawnIn)
    : 0
  return `Возрождение: ${seconds.toFixed(1)}с`
}
```

В `createUI` найти `#hud-status`; в `renderStatsHud`:

```js
const statusText = respawnLabel(selfPlayer)
if (hudStatus) {
  hudStatus.textContent = statusText
  hudStatus.style.display = statusText ? 'block' : 'none'
}
```

В `client/index.html` внутри `#stats-hud` после XP-бара добавить:

```html
<div
  id="hud-status"
  style="margin-top: 4px; color: #f38ba8; display: none"
></div>
```

- [ ] **Step 5: Прогнать клиентские тесты и сборку**

Run: `npm test -w @game/client`
Expected: PASS.

Run: `npm run build`
Expected: успешная сборка Vite.

- [ ] **Step 6: Коммит**

```bash
git add client/src/render.js client/src/ui.js client/index.html client/test/status.test.js
git commit -m "feat(client): show dead players and respawn countdown"
```

---

### Task 6: Полная верификация

**Files:**
- No code changes expected.

**Interfaces:**
- Consumes: все предыдущие задачи.

- [ ] **Step 1: Прогнать все тесты**

Run: `npm test`
Expected: PASS, серверные и клиентские тесты, включая новые.

- [ ] **Step 2: Линт**

Run: `npm run lint`
Expected: без ошибок.

- [ ] **Step 3: Сборка**

Run: `npm run build`
Expected: успешная сборка.

- [ ] **Step 4: Живая проверка**

Run: `npm run dev`
Проверить в двух вкладках: пули летят в сторону курсора, частота растёт от `attackSpeed`, крит и броня влияют на урон, после смерти виден таймер, через 3 секунды игрок возрождается с полным HP и сохранённым уровнем. Затем `npm run stop`.
