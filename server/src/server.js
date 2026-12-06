import { createServer } from 'node:http'
import express from 'express'
import { Server } from 'socket.io'
import {
  CHAT,
  CHAT_HISTORY,
  CHAT_HISTORY_LIMIT,
  CHAT_MAX_LENGTH,
  ERROR,
  JOIN,
  LEAVE,
  MOVE,
  MOVE_STOP,
  NAME_MAX_LENGTH,
  STATE,
  TICK_RATE,
  UPGRADE_PICK,
  WELCOME
} from '@game/shared'
import { Room } from './room.js'

export const createGameServer = ({ onJoin, onConnect, onDisconnect } = {}) => {
  const app = express()
  const httpServer = createServer(app)
  const io = new Server(httpServer, {
    cors: { origin: 'http://localhost:5173' }
  })
  const room = new Room()
  const joined = new Map()
  const chatHistory = []
  let chatId = 0
  let tickTimer = null

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  io.on('connection', (socket) => {
    joined.set(socket.id, false)
    onConnect?.(socket.id)

    socket.on(JOIN, (payload) => {
      if (joined.get(socket.id)) return
      const name = typeof payload?.name === 'string' ? payload.name.trim() : ''

      if (name.length < 1 || name.length > NAME_MAX_LENGTH) {
        socket.emit(ERROR, {
          message: 'Имя должно быть от 1 до 16 символов'
        })
        return
      }

      joined.set(socket.id, name)
      room.join(socket.id, name)
      socket.emit(WELCOME, { id: socket.id })
      socket.emit(STATE, room.snapshot())
      socket.emit(CHAT_HISTORY, chatHistory.slice())
      onJoin?.(name)
    })

    socket.on(MOVE, (payload) => {
      if (!joined.get(socket.id)) return
      room.setTarget(socket.id, payload?.x, payload?.y)
    })

    socket.on(MOVE_STOP, () => {
      if (!joined.get(socket.id)) return
      room.stop(socket.id)
    })

    socket.on(UPGRADE_PICK, (payload) => {
      if (!joined.get(socket.id)) return
      room.pickUpgrade(socket.id, payload?.choiceId)
    })

    socket.on(CHAT, (payload) => {
      const name = joined.get(socket.id)
      if (!name) return
      const text = typeof payload?.text === 'string' ? payload.text.trim() : ''
      if (!text) return

      const message = {
        id: `c${++chatId}`,
        playerId: socket.id,
        name,
        text: text.slice(0, CHAT_MAX_LENGTH)
      }
      chatHistory.push(message)
      if (chatHistory.length > CHAT_HISTORY_LIMIT) chatHistory.shift()
      io.emit(CHAT, message)
    })

    const leave = () => {
      joined.delete(socket.id)
      room.leave(socket.id)
    }

    socket.on(LEAVE, leave)
    socket.on('disconnect', () => {
      leave()
      onDisconnect?.(socket.id)
    })
  })

  const start = (port = 0) =>
    new Promise((resolve, reject) => {
      if (tickTimer) {
        resolve(httpServer.address().port)
        return
      }

      const onError = (error) => reject(error)
      httpServer.once('error', onError)

      httpServer.listen(port, () => {
        httpServer.off('error', onError)
        tickTimer = setInterval(() => {
          room.step()
          io.emit(STATE, room.snapshot())
        }, 1000 / TICK_RATE)
        resolve(httpServer.address().port)
      })
    })

  const stop = () =>
    new Promise((resolve) => {
      if (tickTimer) {
        clearInterval(tickTimer)
        tickTimer = null
      }

      io.close(() => {
        if (!httpServer.listening) {
          resolve()
          return
        }
        httpServer.close(() => resolve())
      })
    })

  return { app, httpServer, io, room, start, stop }
}
