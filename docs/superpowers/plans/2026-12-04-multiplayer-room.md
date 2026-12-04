# Базовая мультиплеерная комната — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Игрок вводит имя, появляется на общей карте 4000×4000 и двигается к курсору мыши; все игроки видят друг друга через socket.io, сервер рассылает состояние 60 раз/сек.

**Architecture:** Сервер авторитетен: `Room` хранит игроков и цели движения, тик 60 Гц двигает их на `PLAYER_SPEED` и рассылает `STATE` всем. Клиент отправляет только мировую точку курсора (`MOVE`), рисует последний снапшот с камерой, следующей за своим игроком.

**Tech Stack:** Node 26, Express 5, socket.io 4 + socket.io-client 4, Vite 7, HTML5 Canvas, `node:test` для тестов.

**Spec:** `docs/superpowers/specs/2026-12-04-multiplayer-room-design.md`

## Global Constraints

- Plain JS, ES modules, без TypeScript; single quotes, без точек с запятой, 2 пробела (Prettier + precommit-хук).
- Интерфейс и сообщения игроку — на русском.
- Карта `MAP_WIDTH = 4000`, `MAP_HEIGHT = 4000`.
- `TICK_RATE = 60`, `PLAYER_SPEED = 3` (единицы за тик, 180 ед./с), `PLAYER_RADIUS = 20`, `NAME_MAX_LENGTH = 16`.
- Сервер 3000, клиент 5173; PM2-конфиг и `/health` не ломать.
- Константы и имена событий — только в `@game/shared`, без дублей в пакетах.
- Зависимости: добавить только `socket.io-client` (client) и `socket.io-client` в devDependencies server (для интеграционного теста).
- Тесты — встроенный `node:test`, без Jest/Vitest.
- Коммиты — по одному на задачу, через hook (`lint-staged`); пушить не нужно.

## Review Focus

Пять условий, которые спека подразумевает, но happy-path тесты не покрывают. Для каждого — тест в задаче, владеющей кодом:

1. Пустое имя, имя из пробелов и имя длиннее 16 символов не создают игрока и возвращают русский `ERROR` (Task 3).
2. Игрок у края карты не выходит за `[PLAYER_RADIUS, MAP − PLAYER_RADIUS]`, даже если цель за краем (Task 2).
3. За тик игрок проходит ровно `PLAYER_SPEED`, не телепортируется при близкой цели и не проскакивает её (Task 2).
4. Камера у края карты не показывает пустоту, а при вьюпорте больше карты центрирует её (Task 4).
5. `MOVE` до `JOIN` и после `LEAVE`/дисконнекта не создаёт фантомного игрока и не роняет сервер (Task 3).

## File Structure

**Создаются:**
- `server/src/room.js` — класс `Room`: игроки, движение к цели, снапшот; без socket.io.
- `server/src/server.js` — фабрика `createGameServer()`: Express, `/health`, socket.io, тик, обработчики.
- `server/test/room.test.js` — юнит-тесты комнаты.
- `server/test/socket.test.js` — интеграция двух клиентов через socket.io.
- `client/src/camera.js` — чистая математика камеры (экран ↔ мир).
- `client/test/camera.test.js` — юнит-тесты камеры.
- `client/src/net.js` — обёртка socket.io-client.
- `client/src/render.js` — отрисовка мира и камеры на canvas.
- `client/src/input.js` — мышь → мировая цель → `sendMove`.

**Изменяются:**
- `shared/src/constants.js` — `TICK_RATE`, `PLAYER_SPEED`, `PLAYER_RADIUS`, `NAME_MAX_LENGTH`.
- `shared/src/protocol.js` — `MOVE`, `WELCOME`, `STATE`, `ERROR`.
- `server/src/index.js` — тонкий бутстрап через `createGameServer()`.
- `server/package.json` — `test` script, `socket.io-client` в devDependencies.
- `client/src/main.js` — оверлей имени, подключение, render loop.
- `client/index.html` — форма входа поверх canvas.
- `client/package.json` — `socket.io-client`, `test` script.
- `package.json` — корневой `test` script.
- `AGENTS.md` — Key Files: новые модули комнаты и клиента.

---

### Task 1: Контракт `@game/shared`

**Files:**
- Modify: `shared/src/constants.js`
- Modify: `shared/src/protocol.js`

**Interfaces:**
- Consumes: существующие `MAP_WIDTH`, `MAP_HEIGHT`, `JOIN`, `LEAVE`.
- Produces: `TICK_RATE = 60`, `PLAYER_SPEED = 3`, `PLAYER_RADIUS = 20`, `NAME_MAX_LENGTH = 16`; события `MOVE = 'move'`, `WELCOME = 'welcome'`, `STATE = 'state'`, `ERROR = 'error'`. Все задачи импортируют их из `@game/shared`.

- [ ] **Step 1: Дополнить `shared/src/constants.js`**

Добавить после `MAP_HEIGHT`:

```js
export const TICK_RATE = 60
export const PLAYER_SPEED = 3
export const PLAYER_RADIUS = 20
export const NAME_MAX_LENGTH = 16
```

- [ ] **Step 2: Дополнить `shared/src/protocol.js`**

Оставить `JOIN`/`LEAVE`, добавить `MOVE`, `WELCOME`, `STATE`, `ERROR` со значениями `'move'`, `'welcome'`, `'state'`, `'error'`.

- [ ] **Step 3: Проверить импорт**

Run: `node --input-type=module -e "import('@game/shared').then(m => console.log(m.TICK_RATE, m.PLAYER_SPEED, m.PLAYER_RADIUS, m.NAME_MAX_LENGTH, m.MOVE, m.WELCOME, m.STATE, m.ERROR))"`
Expected: `60 3 20 16 move welcome state error`

- [ ] **Step 4: Commit**

```bash
git add shared/src/constants.js shared/src/protocol.js
git commit -m "feat: add room constants and events to shared"
```

---

### Task 2: Логика комнаты на сервере

**Files:**
- Create: `server/src/room.js`
- Create: `server/test/room.test.js`
- Modify: `server/package.json` (script `"test": "node --test"`)

**Interfaces:**
- Consumes: `MAP_WIDTH`, `MAP_HEIGHT`, `PLAYER_SPEED`, `PLAYER_RADIUS` из `@game/shared`.
- Produces: `export class Room` с методами:
  - `join(id, name) -> { id, name, x, y, targetX, targetY }` — при повторном `join` с тем же `id` возвращает существующего игрока без изменений (идемпотентно).
  - `leave(id) -> void`
  - `setTarget(id, x, y) -> void` — молча игнорирует неизвестного игрока и нечисловые `x`/`y`.
  - `step() -> void` — двигает каждого игрока к цели ровно на `PLAYER_SPEED`, останавливает в цели.
  - `snapshot() -> { players: [{ id, name, x, y }] }` — координаты округлены до 0.1.

- [ ] **Step 1: Написать падающие тесты `server/test/room.test.js`**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { MAP_HEIGHT, MAP_WIDTH, PLAYER_RADIUS, PLAYER_SPEED } from '@game/shared'
import { Room } from '../src/room.js'

test('join spawns inside the map with target at spawn', () => {
  const room = new Room()
  const player = room.join('p1', 'Вася')
  assert.equal(player.name, 'Вася')
  assert.ok(player.x >= PLAYER_RADIUS && player.x <= MAP_WIDTH - PLAYER_RADIUS)
  assert.ok(player.y >= PLAYER_RADIUS && player.y <= MAP_HEIGHT - PLAYER_RADIUS)
  assert.deepEqual({ x: player.targetX, y: player.targetY }, { x: player.x, y: player.y })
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
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `cd server && node --test`
Expected: FAIL — `Cannot find module '../src/room.js'`.

- [ ] **Step 3: Реализовать `server/src/room.js`**

Класс `Room` с `Map` игроков. `join`: случайная точка в `[PLAYER_RADIUS, MAP − PLAYER_RADIUS]`, цель = эта точка; повторный `id` возвращает существующую запись. `setTarget`: `Number.isFinite` для обоих значений, кламп. `step`: вектор к цели; если `distance <= PLAYER_SPEED` — встать в цель, иначе сдвиг на `PLAYER_SPEED`; позиция клампится по краям. `snapshot`: только `id`, `name`, `x`, `y`, округление до 0.1.

- [ ] **Step 4: Добавить `test` script в `server/package.json`**

```json
"test": "node --test"
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `cd server && node --test`
Expected: PASS, 0 failures.

- [ ] **Step 6: Commit**

```bash
git add server/src/room.js server/test/room.test.js server/package.json
git commit -m "feat: add server room simulation"
```

---

### Task 3: Транспорт socket.io и интеграция

**Files:**
- Create: `server/src/server.js`
- Create: `server/test/socket.test.js`
- Modify: `server/src/index.js`
- Modify: `server/package.json` (`socket.io-client` devDependency)

**Interfaces:**
- Consumes: `Room` из Task 2; события `JOIN`, `MOVE`, `LEAVE`, `WELCOME`, `STATE`, `ERROR`; `TICK_RATE`, `NAME_MAX_LENGTH`.
- Produces: `createGameServer() -> { app, httpServer, io, room, start(port = 0) -> Promise<number>, stop() -> Promise<void> }`; `start` резолвится фактическим портом (для теста `0` → эфемерный). `server/src/index.js` ничего не экспортирует — только стартует на `PORT`.
- Протокол: `JOIN { name }` → `WELCOME { id }` + `STATE`; ошибка → `ERROR { message }` (русский текст), игрок не создаётся; `MOVE { x, y }` до входа игнорируется; `STATE { players }` 60 раз/с всем.

- [ ] **Step 1: Написать падающий тест `server/test/socket.test.js`**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { io as ioClient } from 'socket.io-client'
import { TICK_RATE } from '@game/shared'
import { createGameServer } from '../src/server.js'

const waitFor = (socket, event, predicate = () => true) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout: ${event}`)), 3000)
    const handler = (payload) => {
      if (!predicate(payload)) return
      clearTimeout(timer)
      socket.off(event, handler)
      resolve(payload)
    }
    socket.on(event, handler)
  })

const join = async (client, name) => {
  client.emit('join', { name })
  return waitFor(client, 'welcome')
}

test('two clients see each other and move', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const a = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  const b = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  try {
    await Promise.all([waitFor(a, 'connect'), waitFor(b, 'connect')])
    await Promise.all([join(a, 'Аня'), join(b, 'Боря')])
    const state = await waitFor(a, 'state', (s) => s.players.length === 2)
    assert.deepEqual(state.players.map((p) => p.name).sort(), ['Аня', 'Боря'])
    const before = state.players.find((p) => p.name === 'Аня')
    a.emit('move', { x: 3900, y: 3900 })
    const moved = await waitFor(a, 'state', (s) => {
      const p = s.players.find((q) => q.name === 'Аня')
      return p && Math.hypot(p.x - before.x, p.y - before.y) > 1
    })
    assert.ok(moved.players.length === 2)
    b.disconnect()
    const left = await waitFor(a, 'state', (s) => s.players.length === 1)
    assert.equal(left.players[0].name, 'Аня')
    a.emit('move', { x: 10, y: 10 })
    const afterLeave = await waitFor(a, 'state', (s) => s.players.length === 1)
    assert.equal(afterLeave.players.length, 1)
  } finally {
    a.disconnect()
    b.disconnect()
    await server.stop()
  }
})

test('rejects empty and too long names, ignores move before join', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const c = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  try {
    await waitFor(c, 'connect')
    c.emit('move', { x: 10, y: 10 })
    c.emit('join', { name: '   ' })
    const error = await waitFor(c, 'error')
    assert.match(error.message, /имя/i)
    c.emit('join', { name: 'x'.repeat(17) })
    const long = await waitFor(c, 'error')
    assert.match(long.message, /16|длин/i)
    const state = await waitFor(c, 'state')
    assert.deepEqual(state.players, [])
    c.emit('join', { name: '  Аня  ' })
    const ok = await waitFor(c, 'welcome')
    const joined = await waitFor(c, 'state', (s) => s.players.length === 1)
    assert.equal(joined.players[0].name, 'Аня')
    assert.ok(ok.id)
  } finally {
    c.disconnect()
    await server.stop()
  }
})

test('state keeps arriving at the tick rate', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const d = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  try {
    await waitFor(d, 'connect')
    await join(d, 'Тик')
    const count = await new Promise((resolve) => {
      let seen = 0
      const started = Date.now()
      const onState = () => {
        seen += 1
        if (Date.now() - started >= 500) {
          d.off('state', onState)
          resolve(seen)
        }
      }
      d.on('state', onState)
    })
    assert.ok(count >= TICK_RATE * 0.25, `states in 500ms: ${count}`)
  } finally {
    d.disconnect()
    await server.stop()
  }
})
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `cd server && node --test`
Expected: FAIL — `Cannot find module '../src/server.js'`.

- [ ] **Step 3: Установить `socket.io-client` в devDependencies сервера**

Run: `npm install -D socket.io-client -w @game/server`
Expected: версия `^4.8.x` в `server/package.json`, lock обновлён.

- [ ] **Step 4: Реализовать `server/src/server.js`**

`createGameServer()` собирает `express()`, `createServer(app)`, `new Server(httpServer, { cors: { origin: 'http://localhost:5173' } })`, `app.get('/health', ...)`. На `connection`: в `Map` сокета хранить флаг входа; `JOIN` — `trim`, длина `1..NAME_MAX_LENGTH`, иначе `ERROR { message: 'Имя должно быть от 1 до 16 символов' }`; успех — `room.join`, `socket.emit(WELCOME, { id: socket.id })`, `socket.emit(STATE, room.snapshot())`; повторный `JOIN` после входа игнорировать. `MOVE` — только для вошедшего, `room.setTarget(socket.id, x, y)`. `LEAVE`/`disconnect` — `room.leave` + снять флаг. `start(port = 0)` — `httpServer.listen` + интервал `setInterval(() => { room.step(); io.emit(STATE, room.snapshot()) }, 1000 / TICK_RATE)`; резолвит `httpServer.address().port`. `stop()` — `clearInterval`, `io.close()`, `httpServer.close()` в промисе.

- [ ] **Step 5: Заменить `server/src/index.js` на бутстрап**

Импорт `createGameServer`, `PORT = Number(process.env.PORT) || 3000`, старт, лог `[server] listening on http://localhost:${PORT} (map 4000x4000)` и лог входа с именем.

- [ ] **Step 6: Убедиться, что все серверные тесты проходят**

Run: `cd server && node --test`
Expected: PASS, 0 failures (room + socket).

- [ ] **Step 7: Commit**

```bash
git add server/src/server.js server/src/index.js server/test/socket.test.js server/package.json package-lock.json
git commit -m "feat: expose game room over socket.io"
```

---

### Task 4: Математика камеры на клиенте

**Files:**
- Create: `client/src/camera.js`
- Create: `client/test/camera.test.js`
- Modify: `client/package.json` (script `"test": "node --test"`)

**Interfaces:**
- Consumes: `MAP_WIDTH`, `MAP_HEIGHT` из `@game/shared`.
- Produces: `cameraFor(player, viewport) -> { x, y }`, `screenToWorld(screenX, screenY, camera) -> { x, y }`; `player` — `{ x, y }`, `viewport` — `{ width, height }`.

- [ ] **Step 1: Написать падающий тест `client/test/camera.test.js`**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { MAP_HEIGHT, MAP_WIDTH } from '@game/shared'
import { cameraFor, screenToWorld } from '../src/camera.js'

test('camera centers on the player in the middle of the map', () => {
  const camera = cameraFor({ x: 2000, y: 2000 }, { width: 1000, height: 800 })
  assert.deepEqual(camera, { x: 1500, y: 1600 })
})

test('camera clamps at the map edges', () => {
  assert.deepEqual(cameraFor({ x: 0, y: 0 }, { width: 1000, height: 800 }), { x: 0, y: 0 })
  assert.deepEqual(
    cameraFor({ x: MAP_WIDTH, y: MAP_HEIGHT }, { width: 1000, height: 800 }),
    { x: MAP_WIDTH - 1000, y: MAP_HEIGHT - 800 }
  )
})

test('camera centers the map when the viewport is larger', () => {
  assert.deepEqual(cameraFor({ x: 2000, y: 2000 }, { width: 5000, height: 4500 }), {
    x: -500,
    y: -250
  })
})

test('screenToWorld round-trips the camera offset', () => {
  const camera = { x: 1500, y: 1600 }
  const world = screenToWorld(500, 400, camera)
  assert.deepEqual(world, { x: 2000, y: 2000 })
  assert.deepEqual(cameraFor(world, { width: 1000, height: 800 }), camera)
})
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `cd client && node --test`
Expected: FAIL — `Cannot find module '../src/camera.js'`.

- [ ] **Step 3: Реализовать `client/src/camera.js`**

`cameraFor`: по каждой оси, если `viewport >= размер карты` — `(размер карты - viewport) / 2`, иначе `clamp(player - viewport / 2, 0, размер карты - viewport)`. `screenToWorld`: экранная координата + смещение камеры.

- [ ] **Step 4: Добавить `test` script в `client/package.json`**

```json
"test": "node --test"
```

- [ ] **Step 5: Убедиться, что тест проходит**

Run: `cd client && node --test`
Expected: PASS, 0 failures.

- [ ] **Step 6: Commit**

```bash
git add client/src/camera.js client/test/camera.test.js client/package.json
git commit -m "feat: add client camera math"
```

---

### Task 5: Клиентский слой сети, отрисовки и ввода

**Files:**
- Create: `client/src/net.js`
- Create: `client/src/render.js`
- Create: `client/src/input.js`
- Modify: `client/src/main.js`
- Modify: `client/index.html`
- Modify: `client/package.json` (`socket.io-client`)

**Interfaces:**
- Consumes: `cameraFor`, `screenToWorld` из Task 4; `PLAYER_RADIUS`, `MAP_WIDTH`, `MAP_HEIGHT`, `NAME_MAX_LENGTH`, `JOIN`, `MOVE`, `WELCOME`, `STATE`, `ERROR`.
- Produces:
  - `createNet(url = 'http://localhost:3000') -> { connect(name) -> Promise<{ id }>, onState(cb), sendMove(x, y), disconnect() }`; один сокет на страницу, после `ERROR` сокет жив и повторный `connect` шлёт `JOIN` снова.
  - `createRenderer(canvas) -> { render(state, selfId), getCamera() }`; `getCamera()` — `null`, пока нет своего игрока в состоянии.
  - `attachInput(canvas, getCamera, sendMove) -> void`.

- [ ] **Step 1: Установить `socket.io-client` в клиент**

Run: `npm install socket.io-client -w @game/client`
Expected: `^4.8.x` в `client/package.json`.

- [ ] **Step 2: Реализовать `client/src/net.js`**

Лениво создавать `io(url, { autoConnect: false })`; `connect(name)` вешает обработчики `WELCOME`/`ERROR`/`connect_error`, при необходимости вызывает `socket.connect()`, затем `emit(JOIN, { name })` и возвращает промис (резолв на `WELCOME`, реджект на `ERROR`/`connect_error` с текстом). `onState` подписывается на `STATE`. `sendMove` шлёт `{ x, y }`.

- [ ] **Step 3: Реализовать `client/src/render.js`**

`render(state, selfId)`: canvas = размер окна; свой игрок по `selfId`; камера = `cameraFor(self, { width: canvas.width, height: canvas.height })`, сохранить её для `getCamera`; фон, сетка 200 px, для каждого игрока в кадре — круг `PLAYER_RADIUS`, имя над кругом, свой игрок другим цветом.

- [ ] **Step 4: Реализовать `client/src/input.js`**

`mousemove` на canvas → `screenToWorld(e.clientX, e.clientY, getCamera())`; если камера `null` — игнор; иначе `sendMove(world.x, world.y)`.

- [ ] **Step 5: Переписать `client/src/main.js` и `client/index.html`**

Форма `#join` с `input#name` (`maxlength="16"`), кнопкой «Играть» и `#join-error`; submit → `net.connect(name)`, на успех скрыть оверлей, `attachInput`, `requestAnimationFrame`-цикл с `renderer.render(latestState, id)`; на ошибку — текст в `#join-error`, кнопка снова активна. Canvas и оверлей — инлайновые стили, фон страницы тёмный.

- [ ] **Step 6: Проверить сборку, линт и формат**

Run: `npm run lint && npx prettier --check . && npm run build`
Expected: всё exit 0, `vite build` успешен.

- [ ] **Step 7: Проверить страницу в dev-режиме**

Run: `npm run dev`; затем `curl -fsS http://localhost:5173 | grep -o 'id="join"'`; `curl -fsS http://localhost:3000/health`; `npm run stop`.
Expected: форма и `{"status":"ok"}`; после stop порты свободны.

- [ ] **Step 8: Commit**

```bash
git add client/src/net.js client/src/render.js client/src/input.js client/src/main.js client/index.html client/package.json package-lock.json
git commit -m "feat: add multiplayer client"
```

---

### Task 6: Сквозная проверка и документация

**Files:**
- Modify: `package.json` (корневой `test` script)
- Modify: `AGENTS.md` (Key Files)
- Modify: `docs/superpowers/specs/2026-12-04-multiplayer-room-design.md` (статус «утверждён», если ещё нет)

**Interfaces:**
- Consumes: всё предыдущее.
- Produces: `npm test` в корне запускает тесты обоих пакетов.

- [ ] **Step 1: Добавить корневой `test` script**

```json
"test": "npm run test -w @game/server && npm run test -w @game/client"
```

- [ ] **Step 2: Обновить `AGENTS.md`, раздел Key Files**

Добавить `server/src/room.js` (игроки, движение, снапшот), `server/src/server.js` (Express + socket.io + тик 60 Гц), `client/src/net.js`/`render.js`/`input.js`; строку про `server/src/index.js` оставить как бутстрап.

- [ ] **Step 3: Полный прогон**

Run: `npm test && npm run lint && npx prettier --check . && npm run build`
Expected: все тесты PASS, lint/format/build exit 0.

- [ ] **Step 4: Прогон через PM2 и сокет-смоук**

Run: `npm run dev`, затем:
```bash
node --input-type=module -e "import { io } from 'socket.io-client'; const a = io('http://localhost:3000'); const b = io('http://localhost:3000'); let seen = new Set(); let done = false; const finish = () => { if (!done) { done = true; a.close(); b.close(); console.log('players seen:', [...seen].sort().join(',')) } }; a.on('connect', () => { a.emit('join', { name: 'Смоук1' }); setTimeout(() => b.emit('join', { name: 'Смоук2' }), 100) }); b.on('connect', () => {}); a.on('state', (s) => { s.players.forEach((p) => seen.add(p.name)); if (seen.size === 2) setTimeout(finish, 100) }); setTimeout(finish, 3000)"
```
Expected: `players seen: Смоук1,Смоук2`; в `npx pm2 logs game-server` строки о входе обоих; затем `npm run stop`, `ss -ltn | grep -E ':(3000|5173)\b' || echo "ports free"`.

- [ ] **Step 5: Commit**

```bash
git add package.json AGENTS.md docs/superpowers/specs/2026-12-04-multiplayer-room-design.md
git commit -m "chore: verify multiplayer room integration"
```

---

## Проверка вручную (после задач)

Открыть два окна `http://localhost:5173`, ввести разные имена, убедиться: оба видны друг другу, движение к курсору плавное, при уходе одного второй исчезает, у края карты камера не показывает пустоту.
