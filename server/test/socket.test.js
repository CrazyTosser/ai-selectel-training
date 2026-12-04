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
