import test from 'node:test'
import assert from 'node:assert/strict'
import { MAP_HEIGHT, MAP_WIDTH } from '@game/shared'
import { cameraFor, screenToWorld } from '../src/camera.js'

test('camera centers on the player in the middle of the map', () => {
  const camera = cameraFor({ x: 2000, y: 2000 }, { width: 1000, height: 800 })
  assert.deepEqual(camera, { x: 1500, y: 1600 })
})

test('camera clamps at the map edges', () => {
  assert.deepEqual(cameraFor({ x: 0, y: 0 }, { width: 1000, height: 800 }), {
    x: 0,
    y: 0
  })
  assert.deepEqual(
    cameraFor({ x: MAP_WIDTH, y: MAP_HEIGHT }, { width: 1000, height: 800 }),
    { x: MAP_WIDTH - 1000, y: MAP_HEIGHT - 800 }
  )
})

test('camera centers the map when the viewport is larger', () => {
  assert.deepEqual(
    cameraFor({ x: 2000, y: 2000 }, { width: 5000, height: 4500 }),
    {
      x: -500,
      y: -250
    }
  )
})

test('screenToWorld round-trips the camera offset', () => {
  const camera = { x: 1500, y: 1600 }
  const world = screenToWorld(500, 400, camera)
  assert.deepEqual(world, { x: 2000, y: 2000 })
  assert.deepEqual(cameraFor(world, { width: 1000, height: 800 }), camera)
})
