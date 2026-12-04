import {
  MAP_HEIGHT,
  MAP_WIDTH,
  PLAYER_RADIUS,
  PLAYER_SPEED
} from '@game/shared'

const MIN_X = PLAYER_RADIUS
const MAX_X = MAP_WIDTH - PLAYER_RADIUS
const MIN_Y = PLAYER_RADIUS
const MAX_Y = MAP_HEIGHT - PLAYER_RADIUS

const clamp = (value, min, max) => Math.min(Math.max(value, min), max)

const round = (value) => Math.round(value * 10) / 10

export class Room {
  constructor() {
    this.players = new Map()
  }

  join(id, name) {
    const existing = this.players.get(id)
    if (existing) return existing

    const x = clamp(MIN_X + Math.random() * (MAX_X - MIN_X), MIN_X, MAX_X)
    const y = clamp(MIN_Y + Math.random() * (MAX_Y - MIN_Y), MIN_Y, MAX_Y)
    const player = { id, name, x, y, targetX: x, targetY: y }
    this.players.set(id, player)
    return player
  }

  leave(id) {
    this.players.delete(id)
  }

  setTarget(id, x, y) {
    const player = this.players.get(id)
    if (!player) return
    if (!Number.isFinite(x) || !Number.isFinite(y)) return

    player.targetX = clamp(x, MIN_X, MAX_X)
    player.targetY = clamp(y, MIN_Y, MAX_Y)
  }

  step() {
    for (const player of this.players.values()) {
      const dx = player.targetX - player.x
      const dy = player.targetY - player.y
      const distance = Math.hypot(dx, dy)

      if (distance <= PLAYER_SPEED) {
        player.x = player.targetX
        player.y = player.targetY
      } else {
        player.x += (dx / distance) * PLAYER_SPEED
        player.y += (dy / distance) * PLAYER_SPEED
      }

      player.x = clamp(player.x, MIN_X, MAX_X)
      player.y = clamp(player.y, MIN_Y, MAX_Y)
    }
  }

  snapshot() {
    return {
      players: [...this.players.values()].map((player) => ({
        id: player.id,
        name: player.name,
        x: round(player.x),
        y: round(player.y)
      }))
    }
  }
}
