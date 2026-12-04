import { MAP_HEIGHT, MAP_WIDTH } from '@game/shared'
import { createGameServer } from './server.js'

const PORT = Number(process.env.PORT) || 3000

const { start } = createGameServer({
  onJoin: (name) => {
    console.log(`[server] join: ${name}`)
  }
})

const port = await start(PORT)

console.log(
  `[server] listening on http://localhost:${port} (map ${MAP_WIDTH}x${MAP_HEIGHT})`
)
