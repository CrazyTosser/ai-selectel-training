# Курсор всегда управляет персонажем (HUD) — план реализации

> **Для агентных исполнителей:** ОБЯЗАТЕЛЬНЫЙ СКИЛЛ: используй `subagent-driven-development` (рекомендуется) или `executing-plans`, чтобы выполнять план по задачам. Шаги отмечай чекбоксами (`- [ ]`).

**Goal:** Мышь управляет персонажем в любой точке экрана: курсор над HUD (панели, чат, окно левелапа) не прерывает отслеживание.

**Architecture:** `input.js` слушает `mousemove` на `window` и всегда шлёт `MOVE` с мировой координатой курсора — без проверки `event.target`. Stop-логика и её клиентская обвязка (`net.sendStop`, импорт `MOVE_STOP`) удаляются. Серверный примитив `move:stop` (`room.stop`, обработчик в `server.js`) остаётся как проверенная возможность и не меняется.

**Tech Stack:** plain JS (ES modules), node:test, Vite.

**Spec:** `docs/superpowers/specs/2026-12-04-hud-cursor-tracking-design.md`

## Global Constraints

- Стиль: одинарные кавычки, без точек с запятой, отступ 2 пробела (Prettier).
- ES modules, без TypeScript, plain JS.
- TDD: сначала падающий тест, потом код.
- Серверную часть и её тесты (26) не менять — они обязаны остаться зелёными.

## Review Focus

- Курсор уходит за пределы окна браузера (mousemove перестаёт приходить) — персонаж доходит до последней цели и стоит там. Ожидаемо; в node без DOM не тестируется.
- Фокус в поле чата: набор текста не генерирует mousemove → персонаж идёт к последней точке и останавливается; клик по полю даёт короткий рывок. Принято в дизайне, тестом не покрывается.

---

### Task 1: Всегда шлём MOVE с курсора

**Files:**
- Modify: `client/src/input.js` (полная замена тела)
- Modify: `client/src/main.js:40`
- Modify: `client/src/net.js` (импорт и `sendStop`)
- Test: `client/test/input.test.js` (переписать)

**Interfaces:**
- Consumes: `screenToWorld(clientX, clientY, camera)` из `client/src/camera.js` (существует, менять не нужно).
- Produces: `attachInput(getCamera, sendMove, source = globalThis.window)` — на каждый `mousemove`: если камера готова → `sendMove(world.x, world.y)`.
- `net.sendMove(x, y)` без изменений; `net.sendStop` удаляется из API.

- [ ] **Step 1: Закоммитить спек и план**

```bash
git add docs/superpowers/specs/2026-12-04-hud-cursor-tracking-design.md docs/superpowers/plans/2026-12-05-hud-cursor-tracking.md
git commit -m "docs: add HUD cursor tracking spec and plan"
```

- [ ] **Step 2: Переписать `client/test/input.test.js` под новое поведение**

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { attachInput } from '../src/input.js'

const attach = (getCamera, sendMove) => {
  let handler = null
  const source = {
    addEventListener: (_type, fn) => {
      handler = fn
    }
  }
  attachInput(getCamera, sendMove, source)
  return { dispatch: (event) => handler?.(event) }
}

test('mousemove over the canvas sends a world target', () => {
  const moves = []
  const input = attach(() => ({ x: 0, y: 0 }), (x, y) => moves.push([x, y]))
  input.dispatch({ target: { id: 'game' }, clientX: 100, clientY: 50 })
  assert.deepEqual(moves, [[100, 50]])
})

test('mousemove over the HUD still sends a world target', () => {
  const moves = []
  const input = attach(
    () => ({ x: 100, y: 50 }),
    (x, y) => moves.push([x, y])
  )
  input.dispatch({ target: { id: 'leaderboard' }, clientX: 300, clientY: 150 })
  assert.deepEqual(moves, [[200, 100]])
})

test('no sends before the camera exists', () => {
  const moves = []
  const input = attach(() => null, (x, y) => moves.push([x, y]))
  input.dispatch({ target: { id: 'game' }, clientX: 10, clientY: 10 })
  assert.equal(moves.length, 0)
})
```

- [ ] **Step 3: Запустить клиентские тесты — убедиться в RED**

Run: `npm run test -w @game/client`

Expected: 3 падения с `TypeError: getCamera.addEventListener is not a function` — старая сигнатура ждёт canvas первым аргументом. Это ожидаемый RED: нового API ещё нет.

- [ ] **Step 4: Реализовать `attachInput` и прокинуть вызов**

`client/src/input.js` — полная замена:

```js
import { screenToWorld } from './camera.js'

export const attachInput = (getCamera, sendMove, source = globalThis.window) => {
  source.addEventListener('mousemove', (event) => {
    const camera = getCamera()
    if (!camera) return

    const world = screenToWorld(event.clientX, event.clientY, camera)
    sendMove(world.x, world.y)
  })
}
```

`client/src/main.js` (строка с attachInput): `attachInput(renderer.getCamera, net.sendMove)` — параметр `sendStop` больше не передаётся.

`client/src/net.js`:
- убрать `MOVE_STOP` из импорта `@game/shared`;
- удалить функцию `sendStop`;
- вернуть `{ connect, onState, sendMove, sendUpgradePick, disconnect }`.

- [ ] **Step 5: Запустить клиентские тесты — убедиться в GREEN**

Run: `npm run test -w @game/client`

Expected: 3/3 pass.

- [ ] **Step 6: Полная верификация**

Run: `npm test && npm run lint && npm run build`
Run: `grep -rn "sendStop\|MOVE_STOP" client/ || echo "clean"`

Expected: сервер 26/26, клиент 3/3, линт без ошибок, сборка exit 0, grep — `clean` (в клиенте не осталось упоминаний).

- [ ] **Step 7: Закоммитить реализацию**

```bash
git add client/src/input.js client/src/main.js client/src/net.js client/test/input.test.js
git commit -m "feat(client): keep cursor steering over HUD"
```
