import { createServer } from 'node:http'
import express from 'express'
import { Server } from 'socket.io'
import { MAP_HEIGHT, MAP_WIDTH } from '@game/shared'

const PORT = Number(process.env.PORT) || 3000

const app = express()
const httpServer = createServer(app)
const io = new Server(httpServer, {
  cors: { origin: 'http://localhost:5173' }
})

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

io.on('connection', (socket) => {
  console.log(`[server] socket connected: ${socket.id}`)
  socket.on('disconnect', () => {
    console.log(`[server] socket disconnected: ${socket.id}`)
  })
})

httpServer.listen(PORT, () => {
  console.log(
    `[server] listening on http://localhost:${PORT} (map ${MAP_WIDTH}x${MAP_HEIGHT})`
  )
})
