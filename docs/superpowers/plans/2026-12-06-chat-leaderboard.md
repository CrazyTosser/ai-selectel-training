# Chat and Leaderboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a server-broadcast chat with rolling history and a live top-10 leaderboard of alive players by total XP.

**Architecture:** Shared constants/protocol define chat limits and events. The Socket.IO server validates chat, stamps the sender's name, keeps the last 50 messages and emits `chat:history` to new players. The client renders chat messages and computes the leaderboard from the existing 60 Hz `state` snapshot, throttled to once per second.

**Tech Stack:** Node.js, Express, Socket.IO, Vite, HTML5 Canvas, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-06-chat-leaderboard-design.md`

## Global Constraints

- Plain JS with ES modules, no TypeScript.
- Single quotes, no semicolons, 2-space indent.
- Server is authoritative for the sender name; never trust a client-supplied name.
- Chat: max 120 characters after trim, history of 50 messages, empty messages ignored.
- Leaderboard: top 10 alive players by total XP, refreshed at most once per 1000 ms.
- UI palette from `ui-design`: panels `rgba(17, 17, 27, 0.75)` with border `rgba(69, 71, 90, 0.6)`; text `#cdd6f4`; own chat `#a6e3a1`; leaderboard self row `#f9e2af`; other leaderboard rows `#cdd6f4`.
- Layout: chat bottom-left, leaderboard top-right (user override of the skill's top-center layout).
- UI strings in Russian.

## Review Focus

- A chat event before `JOIN` or after `LEAVE` must be ignored, not crash the server.
- Whitespace-only or non-string chat text must not be broadcast.
- Chat text longer than 120 characters must be truncated, and history must never exceed 50 entries.
- A new player must receive history oldest-first with no duplicates, and the sender must not see a local echo plus a server copy.
- Leaderboard must exclude dead players, cap at 10, and color only the current player's row yellow; names and messages must be inserted with `textContent` (no HTML injection).

---

### Task 1: Shared chat contract and server broadcast with history

**Files:**
- Modify: `shared/src/constants.js`
- Modify: `shared/src/protocol.js`
- Modify: `server/src/server.js`
- Test: `server/test/socket.test.js`

**Interfaces:**
- Consumes: `Room` join state via the existing `joined` map, `room.players` unchanged.
- Produces:
  - `CHAT = 'chat'`, `CHAT_HISTORY = 'chat:history'`
  - `CHAT_MAX_LENGTH = 120`, `CHAT_HISTORY_LIMIT = 50`
  - Server → all clients: `CHAT` payload `{ id: string, playerId: string, name: string, text: string }`
  - Server → joining client: `CHAT_HISTORY` payload `Array<{ id, playerId, name, text }>`

- [ ] **Step 1: Add the shared constants and protocol events**

In `shared/src/constants.js` append:

```js
export const CHAT_MAX_LENGTH = 120
export const CHAT_HISTORY_LIMIT = 50
```

In `shared/src/protocol.js` append:

```js
export const CHAT = 'chat'
export const CHAT_HISTORY = 'chat:history'
```

- [ ] **Step 2: Write failing server tests**

In `server/test/socket.test.js`, extend the `@game/shared` import with `CHAT`, `CHAT_HISTORY`, `CHAT_MAX_LENGTH`, `CHAT_HISTORY_LIMIT`, then append:

```js
test('chat broadcasts to all players with server-side name and replays history', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const a = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  const b = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  const c = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  try {
    await Promise.all([waitFor(a, 'connect'), waitFor(b, 'connect')])
    const historyA = waitFor(a, CHAT_HISTORY)
    await Promise.all([join(a, 'Аня'), join(b, 'Боря')])
    assert.deepEqual(await historyA, [])

    const seenByA = waitFor(a, CHAT)
    const seenByB = waitFor(b, CHAT)
    a.emit(CHAT, { text: '  привет  ' })
    const [messageA, messageB] = await Promise.all([seenByA, seenByB])
    assert.equal(messageA.text, 'привет')
    assert.equal(messageA.name, 'Аня')
    assert.equal(messageA.playerId, a.id)
    assert.deepEqual(messageB, messageA)

    await waitFor(c, 'connect')
    const historyC = waitFor(c, CHAT_HISTORY)
    await join(c, 'Вера')
    const history = await historyC
    assert.equal(history.length, 1)
    assert.equal(history[0].text, 'привет')
    assert.equal(history[0].name, 'Аня')
  } finally {
    a.disconnect()
    b.disconnect()
    c.disconnect()
    await server.stop()
  }
})

test('chat ignores pre-join and empty messages and truncates long text', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const a = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  try {
    await waitFor(a, 'connect')
    a.emit(CHAT, { text: 'до входа' })
    const historyA = waitFor(a, CHAT_HISTORY)
    await join(a, 'Аня')
    assert.deepEqual(await historyA, [])

    const received = []
    a.on(CHAT, (message) => received.push(message))
    const longMessage = waitFor(
      a,
      CHAT,
      (message) => message.text.length === CHAT_MAX_LENGTH
    )
    a.emit(CHAT, { text: '   ' })
    a.emit(CHAT, { text: 42 })
    a.emit(CHAT, { text: 'x'.repeat(CHAT_MAX_LENGTH + 5) })
    await longMessage
    await new Promise((resolve) => setTimeout(resolve, 50))
    assert.equal(received.length, 1)
  } finally {
    a.disconnect()
    await server.stop()
  }
})

test('chat history keeps the last CHAT_HISTORY_LIMIT messages', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const a = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  const b = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  try {
    await waitFor(a, 'connect')
    await join(a, 'Аня')
    const last = CHAT_HISTORY_LIMIT + 4
    const lastSeen = waitFor(a, CHAT, (message) => message.text === `m${last}`)
    for (let i = 0; i <= last; i += 1) {
      a.emit(CHAT, { text: `m${i}` })
    }
    await lastSeen

    await waitFor(b, 'connect')
    const historyB = waitFor(b, CHAT_HISTORY)
    await join(b, 'Боря')
    const history = await historyB
    assert.equal(history.length, CHAT_HISTORY_LIMIT)
    assert.equal(history[0].text, 'm5')
    assert.equal(history.at(-1).text, `m${last}`)
  } finally {
    a.disconnect()
    b.disconnect()
    await server.stop()
  }
})
```

- [ ] **Step 3: Run the server tests to verify they fail**

Run: `npm test -w @game/server`
Expected: FAIL — `chat:history` never arrives and/or the new chat tests time out.

- [ ] **Step 4: Implement server-side chat**

In `server/src/server.js`:

1. Extend the `@game/shared` import with `CHAT`, `CHAT_HISTORY`, `CHAT_MAX_LENGTH`, `CHAT_HISTORY_LIMIT`.
2. Inside `createGameServer`, next to `joined`, add:

```js
const chatHistory = []
let chatId = 0
```

3. In the `JOIN` handler replace `joined.set(socket.id, true)` with `joined.set(socket.id, name)`.
4. After the existing `socket.emit(STATE, room.snapshot())` in `JOIN`, add:

```js
socket.emit(CHAT_HISTORY, chatHistory.slice())
```

5. Add this handler after the `UPGRADE_PICK` handler:

```js
socket.on(CHAT, (payload) => {
  const name = joined.get(socket.id)
  if (!name) return
  const text = typeof payload?.text === 'string' ? payload.text.trim() : ''
  if (!text) return

  const message = {
    id: `c${++chatId}`,
    playerId: socket.id,
    name,
    text: text.slice(0, CHAT_MAX_LENGTH)
  }
  chatHistory.push(message)
  if (chatHistory.length > CHAT_HISTORY_LIMIT) chatHistory.shift()
  io.emit(CHAT, message)
})
```

- [ ] **Step 5: Run the server tests to verify they pass**

Run: `npm test -w @game/server`
Expected: PASS — all existing tests plus the three new chat tests.

- [ ] **Step 6: Commit**

```bash
git add shared/src/constants.js shared/src/protocol.js server/src/server.js server/test/socket.test.js
git commit -m "feat(server): add chat broadcast and history"
```

---

### Task 2: Client chat transport and rendering

**Files:**
- Modify: `client/src/net.js`
- Modify: `client/src/main.js`
- Modify: `client/src/ui.js`
- Test: `client/test/hud.test.js` (create)

**Interfaces:**
- Consumes: `CHAT`, `CHAT_HISTORY` from Task 1.
- Produces:
  - `sendChat(text: string): void`
  - `onChat(handler: (message: { id, playerId, name, text }) => void): () => void`
  - `onChatHistory(handler: (messages: Array<{ id, playerId, name, text }>) => void): () => void`
  - `createUI(...)` also returns `addChatMessage(message, selfId)` and `setChatHistory(messages, selfId)`
  - `normalizeChatText(value: unknown): string`
  - `chatLineText(message: { name?: string, text?: string }): string`

- [ ] **Step 1: Write failing client tests**

Create `client/test/hud.test.js`:

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { chatLineText, normalizeChatText } from '../src/ui.js'

test('chat line uses the Name: text format', () => {
  assert.equal(chatLineText({ name: 'Аня', text: 'привет' }), 'Аня: привет')
})

test('chat input normalizes whitespace and rejects non-strings', () => {
  assert.equal(normalizeChatText('  привет  '), 'привет')
  assert.equal(normalizeChatText('   '), '')
  assert.equal(normalizeChatText(null), '')
  assert.equal(normalizeChatText(42), '')
})
```

- [ ] **Step 2: Run the client tests to verify they fail**

Run: `npm test -w @game/client`
Expected: FAIL — `chatLineText` / `normalizeChatText` are not exported.

- [ ] **Step 3: Add the chat transport in `client/src/net.js`**

1. Extend the `@game/shared` import with `CHAT`, `CHAT_HISTORY`.
2. Add `const chatHandlers = new Set()` and `const chatHistoryHandlers = new Set()` next to `stateHandlers`.
3. Inside `getSocket()`, after the `STATE` listener, add:

```js
socket.on(CHAT, (message) => {
  chatHandlers.forEach((handler) => handler(message))
})
socket.on(CHAT_HISTORY, (messages) => {
  chatHistoryHandlers.forEach((handler) => handler(messages))
})
```

4. Add subscription helpers next to `onState`:

```js
const onChat = (handler) => {
  chatHandlers.add(handler)
  return () => chatHandlers.delete(handler)
}

const onChatHistory = (handler) => {
  chatHistoryHandlers.add(handler)
  return () => chatHistoryHandlers.delete(handler)
}
```

5. Add the sender next to `sendUpgradePick`:

```js
const sendChat = (text) => {
  if (!joined) return
  getSocket().emit(CHAT, { text })
}
```

6. Include `sendChat`, `onChat`, `onChatHistory` in the returned object.

- [ ] **Step 4: Render chat in `client/src/ui.js`**

1. Above `createUI`, add:

```js
export const normalizeChatText = (value) =>
  typeof value === 'string' ? value.trim() : ''

export const chatLineText = (message) =>
  `${message?.name ?? ''}: ${message?.text ?? ''}`
```

2. Inside `createUI`, replace `addChatMessage` with:

```js
const addChatMessage = (message, selfId) => {
  if (!chatMessages) return
  const line = document.createElement('div')
  line.style.color = message?.playerId === selfId ? SELF_COLOR : OTHER_COLOR
  line.textContent = chatLineText(message)
  chatMessages.appendChild(line)
  chatMessages.scrollTop = chatMessages.scrollHeight
}

const setChatHistory = (messages, selfId) => {
  if (!chatMessages) return
  chatMessages.innerHTML = ''
  const list = Array.isArray(messages) ? messages : []
  list.forEach((message) => addChatMessage(message, selfId))
}
```

3. Replace the `chatForm` submit handler with:

```js
if (chatForm) {
  chatForm.addEventListener('submit', (event) => {
    event.preventDefault()
    const text = normalizeChatText(chatInput?.value)
    if (!text) return
    onSendChat?.(text)
    if (chatInput) chatInput.value = ''
  })
}
```

4. Return `addChatMessage` and `setChatHistory` alongside the existing methods.

The client must not call `addChatMessage` locally on submit — the server echo is the single source of truth, so there are no duplicate own messages.

- [ ] **Step 5: Wire chat in `client/src/main.js`**

1. Change the `createUI` call to pass the real sender: `onSendChat: net.sendChat`.
2. After `let selfId = null`, add:

```js
net.onChat((message) => ui.addChatMessage(message, selfId))
net.onChatHistory((messages) => ui.setChatHistory(messages, selfId))
```

- [ ] **Step 6: Run the client tests to verify they pass**

Run: `npm test -w @game/client`
Expected: PASS — new chat helper tests and existing tests.

- [ ] **Step 7: Commit**

```bash
git add client/src/net.js client/src/main.js client/src/ui.js client/test/hud.test.js
git commit -m "feat(client): wire chat transport and rendering"
```

---

### Task 3: Live leaderboard by total XP

**Files:**
- Modify: `shared/src/constants.js`
- Modify: `client/index.html`
- Modify: `client/src/ui.js`
- Test: `client/test/hud.test.js`

**Interfaces:**
- Consumes: `state.players` with `{ id, name, level, xp, alive }`.
- Produces:
  - `LEADERBOARD_SIZE = 10`, `LEADERBOARD_INTERVAL = 1000`
  - `totalXp(player): number`
  - `leaderboardEntries(players, selfId): Array<player & { totalXp: number }>`
  - `leaderboardColor(playerId, selfId): string`
  - `leaderboardLabel(entry): string`

- [ ] **Step 1: Add shared leaderboard constants**

In `shared/src/constants.js` append:

```js
export const LEADERBOARD_SIZE = 10
export const LEADERBOARD_INTERVAL = 1000
```

- [ ] **Step 2: Write failing leaderboard tests**

Append to `client/test/hud.test.js` (extend the import with `totalXp`, `leaderboardEntries`, `leaderboardColor`):

```js
test('totalXp includes xp from completed levels', () => {
  assert.equal(totalXp({ level: 1, xp: 10 }), 10)
  assert.equal(totalXp({ level: 2, xp: 5 }), 55)
  assert.equal(totalXp({ level: 3, xp: 0 }), 150)
})

test('leaderboard keeps alive players sorted by total xp and caps at ten', () => {
  const players = [
    { id: 'dead', name: 'Dead', alive: false, level: 9, xp: 49 },
    { id: 'self', name: 'Self', alive: true, level: 1, xp: 40 },
    { id: 'high', name: 'High', alive: true, level: 2, xp: 0 },
    ...Array.from({ length: 11 }, (_, i) => ({
      id: `p${i}`,
      name: `P${i}`,
      alive: true,
      level: 1,
      xp: i
    }))
  ]
  const entries = leaderboardEntries(players, 'self')
  assert.equal(entries.length, 10)
  assert.equal(entries[0].id, 'high')
  assert.equal(entries[1].id, 'self')
  assert.ok(!entries.some((entry) => entry.id === 'dead'))
})

test('leaderboard highlights only the current player in yellow', () => {
  assert.equal(leaderboardColor('self', 'self'), '#f9e2af')
  assert.equal(leaderboardColor('other', 'self'), '#cdd6f4')
})
```

- [ ] **Step 3: Run the client tests to verify they fail**

Run: `npm test -w @game/client`
Expected: FAIL — leaderboard helpers are not exported.

- [ ] **Step 4: Implement leaderboard helpers and rendering in `client/src/ui.js`**

1. Add the import at the top:

```js
import {
  LEADERBOARD_INTERVAL,
  LEADERBOARD_SIZE,
  XP_PER_LEVEL
} from '@game/shared'
```

2. Above `createUI`, add:

```js
export const LEADERBOARD_SELF_COLOR = '#f9e2af'
export const LEADERBOARD_OTHER_COLOR = '#cdd6f4'

export const totalXp = (player) => {
  const level = Number.isFinite(player?.level) ? player.level : 1
  const xp = Number.isFinite(player?.xp) ? player.xp : 0
  return (XP_PER_LEVEL * (level - 1) * level) / 2 + xp
}

export const leaderboardEntries = (players, selfId) =>
  (Array.isArray(players) ? players : [])
    .filter((player) => player?.alive !== false)
    .map((player) => ({ ...player, totalXp: totalXp(player) }))
    .sort(
      (a, b) =>
        b.totalXp - a.totalXp ||
        (b.level ?? 0) - (a.level ?? 0) ||
        String(a.name ?? '').localeCompare(String(b.name ?? ''))
    )
    .slice(0, LEADERBOARD_SIZE)

export const leaderboardColor = (playerId, selfId) =>
  playerId === selfId ? LEADERBOARD_SELF_COLOR : LEADERBOARD_OTHER_COLOR

export const leaderboardLabel = (entry) =>
  `${entry?.name ?? ''} — ${entry?.totalXp ?? 0} XP`
```

3. Replace `renderLeaderboard` with:

```js
let lastLeaderboardAt = 0

const renderLeaderboard = (players, selfId) => {
  if (!leaderboardList) return
  const now = Date.now()
  if (now - lastLeaderboardAt < LEADERBOARD_INTERVAL) return
  lastLeaderboardAt = now

  leaderboardList.innerHTML = ''
  leaderboardEntries(players, selfId).forEach((entry) => {
    const item = document.createElement('li')
    item.textContent = leaderboardLabel(entry)
    item.style.color = leaderboardColor(entry.id, selfId)
    leaderboardList.appendChild(item)
  })
}
```

The first call renders immediately; later calls are throttled to one per second.

- [ ] **Step 5: Move the leaderboard panel to the top-right in `client/index.html`**

Change the `#leaderboard` inline style from:

```html
top: 16px;
left: 50%;
transform: translateX(-50%);
width: 240px;
```

to:

```html
top: 16px;
right: 16px;
width: 240px;
```

Keep the `hud-panel` class, header «Лидеры» and `#leaderboard-list` unchanged.

- [ ] **Step 6: Run the client tests to verify they pass**

Run: `npm test -w @game/client`
Expected: PASS — all chat and leaderboard helper tests plus existing tests.

- [ ] **Step 7: Commit**

```bash
git add shared/src/constants.js client/index.html client/src/ui.js client/test/hud.test.js
git commit -m "feat(client): add live top-10 XP leaderboard"
```

---

### Task 4: Update game rules and run full verification

**Files:**
- Modify: `GAME.md`

**Interfaces:**
- Consumes: completed chat and leaderboard behavior from Tasks 1–3.
- Produces: documentation matching the shipped behavior.

- [ ] **Step 1: Update `GAME.md`**

Replace the current «Чат» and «Лидерборд» sections with:

```md
### Чат
Общий текстовый чат между всеми игроками. Поле ввода внизу слева, отправка по
Enter. Сообщения видны всем в формате «Имя: текст». Пустые сообщения не
отправляются, длина — до 120 символов, на экране хранятся последние 50 сообщений.
Автопрокрутка вниз.

### Лидерборд
Таблица топ-10 живых игроков по суммарному XP. Расположена справа сверху,
обновляется раз в секунду. Своя строка подсвечена жёлтым.
```

- [ ] **Step 2: Run the full test suite**

Run: `npm test`
Expected: PASS for `@game/server` and `@game/client`.

- [ ] **Step 3: Run lint and production build**

Run: `npm run lint`
Expected: no errors (warnings allowed only if they already existed).

Run: `npm run build`
Expected: Vite build succeeds and writes `client/dist`.

- [ ] **Step 4: Manual two-tab verification**

Run: `npm run dev`, open two browser tabs, join with different names.

Expected:
- Chat message from tab A appears in both tabs as «Имя: текст», own lines green.
- Empty input does nothing; Enter sends; long text is capped.
- A third tab opened after messages shows the recent history.
- Leaderboard is top-right, lists alive players only, top 10, self row yellow, and updates about once per second.
- Dead player disappears from the leaderboard and returns after respawn.

- [ ] **Step 5: Commit**

```bash
git add GAME.md
git commit -m "docs: document chat and XP leaderboard"
```

---

## Self-Review

- **Spec coverage:** chat protocol/history/validation → Task 1; chat transport/format/autoscroll/no echo → Task 2; leaderboard filter/sort/limit/throttle/yellow self/layout → Task 3; docs and verification → Task 4.
- **Step scan:** every step names exact files, signatures, values and a checkable command or assertion; no TBD placeholders.
- **Type consistency:** `CHAT`/`CHAT_HISTORY` payloads are `{ id, playerId, name, text }` everywhere; `addChatMessage(message, selfId)` and `setChatHistory(messages, selfId)` match main’s calls; `leaderboardEntries` returns players plus `totalXp`; `leaderboardColor`/`leaderboardLabel` consume those entries.
- **Review Focus:** pre-join, empty/non-string, truncation and history cap are server tests; history ordering is a server test; dead/top-10/yellow are client tests; `textContent` usage is pinned in the implementation steps for chat and leaderboard.
