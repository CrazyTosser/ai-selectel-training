import test from 'node:test'
import assert from 'node:assert/strict'
import { io as ioClient } from 'socket.io-client'
import {
  CHAT,
  CHAT_HISTORY,
  CHAT_HISTORY_LIMIT,
  CHAT_MAX_LENGTH,
  JOIN,
  LEAVE,
  MOVE,
  MOVE_STOP,
  PLAYER_SPEED,
  STATE,
  TICK_RATE,
  UPGRADE_PICK,
  WELCOME
} from '@game/shared'
import { createGameServer } from '../src/server.js'

const waitFor = (socket, event, predicate = () => true) => {
  if (event === 'connect' && socket.connected) return Promise.resolve()

  return new Promise((resolve, reject) => {
    let timer = null
    const handler = (payload) => {
      if (!predicate(payload)) return
      clearTimeout(timer)
      socket.off(event, handler)
      resolve(payload)
    }
    timer = setTimeout(() => {
      socket.off(event, handler)
      reject(new Error(`timeout: ${event}`))
    }, 3000)
    socket.on(event, handler)
  })
}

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
    assert.deepEqual(
      afterLeave.players.map((p) => p.name),
      ['Аня']
    )
    assert.ok(!afterLeave.players.some((p) => p.id === b.id))
  } finally {
    a.disconnect()
    b.disconnect()
    await server.stop()
  }
})

test('leave removes the player and ignores later move', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const c = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  const d = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  try {
    await Promise.all([waitFor(c, 'connect'), waitFor(d, 'connect')])
    await Promise.all([join(c, 'Лена'), join(d, 'Игорь')])
    const state = await waitFor(d, 'state', (s) => s.players.length === 2)
    assert.deepEqual(state.players.map((p) => p.name).sort(), ['Игорь', 'Лена'])

    c.emit('leave')
    const left = await waitFor(d, 'state', (s) => s.players.length === 1)
    assert.deepEqual(
      left.players.map((p) => p.name),
      ['Игорь']
    )

    c.emit('move', { x: 10, y: 10 })
    await waitFor(d, 'state')
    const afterMove = await waitFor(d, 'state')
    assert.ok(!afterMove.players.some((p) => p.id === c.id))
    assert.deepEqual(
      afterMove.players.map((p) => p.name),
      ['Игорь']
    )
  } finally {
    c.disconnect()
    d.disconnect()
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
    c.emit('join', { name: '' })
    const empty = await waitFor(c, 'error')
    assert.equal(empty.message, error.message)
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

test('move:stop halts a player that was heading to a far target', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const socket = ioClient(`http://localhost:${port}`, {
    transports: ['websocket']
  })
  try {
    await waitFor(socket, 'connect')
    const welcome = await join(socket, 'Маша')
    const id = welcome.id

    const initial = await waitFor(
      socket,
      'state',
      (s) => s.players.length === 1
    )
    const start = initial.players[0]
    socket.emit('move', { x: 3900, y: 3900 })
    const moving = await waitFor(socket, 'state', (s) => {
      const p = s.players.find((q) => q.id === id)
      return p && Math.hypot(p.x - start.x, p.y - start.y) > 1
    })

    socket.emit(MOVE_STOP)
    const samples = []
    const onSample = (s) => samples.push(s.players.find((q) => q.id === id))
    socket.on('state', onSample)
    await new Promise((resolve) => setTimeout(resolve, 250))
    socket.off('state', onSample)

    assert.ok(samples.length >= 5, `samples after stop: ${samples.length}`)
    for (const sample of samples) {
      assert.ok(
        Math.hypot(
          sample.x - moving.players[0].x,
          sample.y - moving.players[0].y
        ) <=
          PLAYER_SPEED + 0.5,
        'player kept drifting after move:stop'
      )
    }
  } finally {
    socket.disconnect()
    await server.stop()
  }
})

test('upgrade:pick applies a pending choice from state', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const url = `http://localhost:${port}`
  const socket = ioClient(url, { autoConnect: false })

  try {
    const states = []
    socket.on(STATE, (s) => states.push(s))
    const connected = new Promise((resolve) => socket.on('connect', resolve))
    socket.connect()
    await connected
    socket.emit(JOIN, { name: 'Вася' })
    await new Promise((resolve) => socket.on(WELCOME, resolve))

    server.room.grantXp(socket.id, 50)
    // wait for next state tick
    await new Promise((r) => setTimeout(r, 80))
    const pendingIndex = states.findIndex((s) => s.players[0]?.pendingUpgrade)
    assert.ok(pendingIndex >= 0)
    const choice = states[pendingIndex].players[0].pendingUpgrade.choices[0]

    socket.emit(UPGRADE_PICK, { choiceId: choice.id })
    await new Promise((r) => setTimeout(r, 80))
    const after = states
      .slice(pendingIndex + 1)
      .reverse()
      .find((s) => s.players[0] && !s.players[0].pendingUpgrade)
    assert.ok(after)
  } finally {
    socket.disconnect()
    await server.stop()
  }
})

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

test('chat ignores spoofed sender fields and messages after leave', async () => {
  const server = createGameServer()
  const port = await server.start(0)
  const a = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  const b = ioClient(`http://localhost:${port}`, { transports: ['websocket'] })
  try {
    await Promise.all([waitFor(a, 'connect'), waitFor(b, 'connect')])
    await Promise.all([join(a, 'Аня'), join(b, 'Боря')])
    await waitFor(b, 'state', (s) => s.players.length === 2)

    const seen = waitFor(b, CHAT)
    a.emit(CHAT, { text: 'hi', name: 'Hacker', playerId: 'fake' })
    const message = await seen
    assert.equal(message.name, 'Аня')
    assert.equal(message.playerId, a.id)

    a.emit(LEAVE)
    await waitFor(b, 'state', (s) => s.players.length === 1)
    const received = []
    b.on(CHAT, (m) => received.push(m))
    a.emit(CHAT, { text: 'после выхода' })
    await new Promise((resolve) => setTimeout(resolve, 100))
    assert.deepEqual(received, [])
  } finally {
    a.disconnect()
    b.disconnect()
    await server.stop()
  }
})
