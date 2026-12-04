import { screenToWorld } from './camera.js'

export const attachInput = (canvas, getCamera, sendMove) => {
  canvas.addEventListener('mousemove', (event) => {
    const camera = getCamera()
    if (!camera) return

    const world = screenToWorld(event.clientX, event.clientY, camera)
    sendMove(world.x, world.y)
  })
}
