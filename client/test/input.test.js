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
  const input = attach(
    () => ({ x: 0, y: 0 }),
    (x, y) => moves.push([x, y])
  )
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
  assert.deepEqual(moves, [[400, 200]])
})

test('no sends before the camera exists', () => {
  const moves = []
  const input = attach(
    () => null,
    (x, y) => moves.push([x, y])
  )
  input.dispatch({ target: { id: 'game' }, clientX: 10, clientY: 10 })
  assert.equal(moves.length, 0)
})
