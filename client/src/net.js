import { io } from 'socket.io-client'
import { ERROR, JOIN, MOVE, STATE, WELCOME } from '@game/shared'

export const createNet = (url = 'http://localhost:3000') => {
  let socket = null
  const stateHandlers = new Set()

  const getSocket = () => {
    if (socket) return socket

    socket = io(url, { autoConnect: false })
    socket.on(STATE, (state) => {
      stateHandlers.forEach((handler) => handler(state))
    })

    return socket
  }

  const connect = (name) =>
    new Promise((resolve, reject) => {
      const current = getSocket()
      let settled = false

      const settle = () => {
        if (settled) return false
        settled = true
        current.off(WELCOME, onWelcome)
        current.off(ERROR, onError)
        current.off('connect_error', onConnectError)
        current.off('connect', onConnect)
        return true
      }

      const onWelcome = (payload) => {
        settle()
        resolve(payload)
      }

      const onError = (payload) => {
        settle()
        reject(
          new Error(payload?.message || 'Не удалось присоединиться к игре')
        )
      }

      const onConnectError = () => {
        settle()
        reject(new Error('Не удалось подключиться к серверу'))
      }

      const onConnect = () => {
        current.emit(JOIN, { name })
      }

      current.on(WELCOME, onWelcome)
      current.on(ERROR, onError)
      current.on('connect_error', onConnectError)

      if (current.connected) {
        current.emit(JOIN, { name })
      } else {
        current.on('connect', onConnect)
        current.connect()
      }
    })

  const onState = (handler) => {
    stateHandlers.add(handler)
    return () => stateHandlers.delete(handler)
  }

  const sendMove = (x, y) => {
    getSocket().emit(MOVE, { x, y })
  }

  const disconnect = () => {
    if (!socket) return
    socket.disconnect()
    socket = null
  }

  return { connect, onState, sendMove, disconnect }
}
