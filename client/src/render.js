import { PLAYER_RADIUS } from '@game/shared'
import { cameraFor } from './camera.js'

const BACKGROUND_COLOR = '#11111b'
const GRID_COLOR = '#1e1e2e'
const SELF_COLOR = '#a6e3a1'
const OTHER_COLOR = '#f38ba8'
const DEAD_COLOR = '#9399b2'
const RESOURCE_COLOR = '#f9e2af'
const NAME_COLOR = '#cdd6f4'
const HP_BG = '#1e1e2e'
const HP_FULL = '#a6e3a1'
const HP_LOW = '#f38ba8'
const GRID_SIZE = 200

export const playerVisual = (player, selfId) => {
  if (player.alive === false) {
    return { color: DEAD_COLOR, alpha: 0.35 }
  }
  return {
    color: player.id === selfId ? SELF_COLOR : OTHER_COLOR,
    alpha: 1
  }
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

const hexToRgb = (hex) => {
  const value = hex.slice(1)
  return {
    r: parseInt(value.slice(0, 2), 16),
    g: parseInt(value.slice(2, 4), 16),
    b: parseInt(value.slice(4, 6), 16)
  }
}

const lerpColor = (from, to, t) => {
  const a = hexToRgb(from)
  const b = hexToRgb(to)
  const ratio = clamp(t, 0, 1)
  const channel = (start, end) => Math.round(start + (end - start) * ratio)
  return `rgb(${channel(a.r, b.r)}, ${channel(a.g, b.g)}, ${channel(a.b, b.b)})`
}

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

  const drawHpBar = (screenX, screenY, hp, maxHp, width) => {
    let safeHp = hp
    let safeMaxHp = maxHp
    if (!Number.isFinite(safeMaxHp) || safeMaxHp <= 0) {
      safeHp = 1
      safeMaxHp = 1
    }
    if (!Number.isFinite(safeHp)) safeHp = 0

    const ratio = clamp(safeHp / safeMaxHp, 0, 1)
    const fillColor = ratio <= 0.3 ? HP_LOW : lerpColor(HP_LOW, HP_FULL, ratio)
    const barHeight = 4
    const x = screenX - width / 2
    const y = screenY + PLAYER_RADIUS + 6

    ctx.fillStyle = HP_BG
    ctx.fillRect(x, y, width, barHeight)

    ctx.fillStyle = fillColor
    ctx.fillRect(x, y, width * ratio, barHeight)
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

    const visual = playerVisual(player, selfId)

    ctx.save()
    ctx.globalAlpha = visual.alpha

    ctx.fillStyle = visual.color
    ctx.beginPath()
    ctx.arc(screenX, screenY, PLAYER_RADIUS, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = NAME_COLOR
    ctx.font = '14px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(player.name, screenX, screenY - PLAYER_RADIUS - 8)

    ctx.restore()

    if (player.id === selfId && player.alive !== false) {
      drawHpBar(screenX, screenY, player.hp, player.maxHp, PLAYER_RADIUS * 2)
    }
  }

  const drawResources = (resources) => {
    if (!Array.isArray(resources)) return

    resources.forEach((resource) => {
      const screenX = resource.x - camera.x
      const screenY = resource.y - camera.y
      const radius = resource.radius ?? 8

      if (
        screenX + radius < 0 ||
        screenX - radius > canvas.width ||
        screenY + radius < 0 ||
        screenY - radius > canvas.height
      ) {
        return
      }

      ctx.fillStyle = RESOURCE_COLOR
      ctx.beginPath()
      ctx.arc(screenX, screenY, radius, 0, Math.PI * 2)
      ctx.fill()
    })
  }

  const drawBullets = (bullets, selfId) => {
    if (!Array.isArray(bullets)) return

    bullets.forEach((bullet) => {
      const screenX = bullet.x - camera.x
      const screenY = bullet.y - camera.y
      const radius = bullet.radius ?? 4

      if (
        screenX + radius < 0 ||
        screenX - radius > canvas.width ||
        screenY + radius < 0 ||
        screenY - radius > canvas.height
      ) {
        return
      }

      ctx.fillStyle = bullet.ownerId === selfId ? SELF_COLOR : OTHER_COLOR
      ctx.beginPath()
      ctx.arc(screenX, screenY, radius, 0, Math.PI * 2)
      ctx.fill()
    })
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

    drawResources(state?.resources)
    drawBullets(state?.bullets, selfId)
    players.forEach((player) => drawPlayer(player, selfId))
  }

  const getCamera = () => camera

  return { render, getCamera }
}
