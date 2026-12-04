import { PLAYER_RADIUS } from '@game/shared'
import { cameraFor } from './camera.js'

const BACKGROUND_COLOR = '#11111b'
const GRID_COLOR = '#1e1e2e'
const PLAYER_COLOR = '#89b4fa'
const SELF_COLOR = '#a6e3a1'
const NAME_COLOR = '#cdd6f4'
const GRID_SIZE = 200

export const createRenderer = (canvas) => {
  const ctx = canvas.getContext('2d')
  let camera = null

  const resize = () => {
    const width = window.innerWidth
    const height = window.innerHeight

    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
  }

  const drawGrid = (view) => {
    ctx.strokeStyle = GRID_COLOR
    ctx.lineWidth = 1
    ctx.beginPath()

    const startX = Math.floor(view.x / GRID_SIZE) * GRID_SIZE
    for (let x = startX; x <= view.x + canvas.width; x += GRID_SIZE) {
      const screenX = x - view.x
      ctx.moveTo(screenX, 0)
      ctx.lineTo(screenX, canvas.height)
    }

    const startY = Math.floor(view.y / GRID_SIZE) * GRID_SIZE
    for (let y = startY; y <= view.y + canvas.height; y += GRID_SIZE) {
      const screenY = y - view.y
      ctx.moveTo(0, screenY)
      ctx.lineTo(canvas.width, screenY)
    }

    ctx.stroke()
  }

  const drawPlayer = (player, selfId) => {
    const screenX = player.x - camera.x
    const screenY = player.y - camera.y

    if (
      screenX + PLAYER_RADIUS < 0 ||
      screenX - PLAYER_RADIUS > canvas.width ||
      screenY + PLAYER_RADIUS < 0 ||
      screenY - PLAYER_RADIUS > canvas.height
    ) {
      return
    }

    ctx.fillStyle = player.id === selfId ? SELF_COLOR : PLAYER_COLOR
    ctx.beginPath()
    ctx.arc(screenX, screenY, PLAYER_RADIUS, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = NAME_COLOR
    ctx.font = '14px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(player.name, screenX, screenY - PLAYER_RADIUS - 8)
  }

  const render = (state, selfId) => {
    resize()

    const players = state?.players ?? []
    const self = players.find((player) => player.id === selfId)
    camera = self
      ? cameraFor(self, { width: canvas.width, height: canvas.height })
      : null

    ctx.fillStyle = BACKGROUND_COLOR
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    drawGrid(camera ?? { x: 0, y: 0 })

    if (!camera) return

    players.forEach((player) => drawPlayer(player, selfId))
  }

  const getCamera = () => camera

  return { render, getCamera }
}
