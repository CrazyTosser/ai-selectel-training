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
  assert.equal(
    respawnLabel({ alive: false, respawnIn: 2.44 }),
    'Возрождение: 2.4с'
  )
  assert.equal(respawnLabel({ alive: false }), 'Возрождение: 0.0с')
})
