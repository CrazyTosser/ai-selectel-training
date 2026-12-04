import { MAP_HEIGHT, MAP_WIDTH } from '@game/shared'

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

const axisOffset = (playerPos, viewportSize, mapSize) => {
  if (viewportSize >= mapSize) {
    return (mapSize - viewportSize) / 2
  }

  return clamp(playerPos - viewportSize / 2, 0, mapSize - viewportSize)
}

export const cameraFor = (player, viewport) => ({
  x: axisOffset(player.x, viewport.width, MAP_WIDTH),
  y: axisOffset(player.y, viewport.height, MAP_HEIGHT)
})

export const screenToWorld = (screenX, screenY, camera) => ({
  x: screenX + camera.x,
  y: screenY + camera.y
})
