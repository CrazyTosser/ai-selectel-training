import { io } from 'socket.io-client'
import {
  CHAT,
  CHAT_HISTORY,
  ERROR,
  JOIN,
  MOVE,
  STATE,
  UPGRADE_PICK,
  WELCOME
} from '@game/shared'

const CONNECT_TIMEOUT = 5000

export const createNet = (url = 'http://localhost:3000') => {
  let socket = null
  let joined = false
  let pending = null
  const stateHandlers = new Set()
  const chatHandlers = new Set()
  const chatHistoryHandlers = new Set()

  const getSocket = () => {
    if (socket) return socket

    socket = io(url, { autoConnect: false })
    socket.on(STATE, (state) => {
      stateHandlers.forEach((handler) => handler(state))
    })
    socket.on(CHAT, (message) => {
      chatHandlers.forEach((handler) => handler(message))
    })
    socket.on(CHAT_HISTORY, (messages) => {
      chatHistoryHandlers.forEach((handler) => handler(messages))
    })
    socket.on('disconnect', () => {
      joined = false
      if (pending) pending.fail('Соединение с сервером потеряно')
    })

    return socket
  }

  const connect = (name) =>
    new Promise((resolve, reject) => {
      const current = getSocket()

      const settle = () => {
        if (!pending) return false
        pending = null
        clearTimeout(timer)
        current.off(WELCOME, onWelcome)
        current.off(ERROR, onError)
        current.off('connect_error', onConnectError)
        current.off('connect', onConnect)
        return true
      }

      const fail = (message) => {
        if (!settle()) return
        reject(new Error(message))
      }

      const onWelcome = (payload) => {
        if (!settle()) return
        joined = true
        resolve(payload)
      }

      const onError = (payload) => {
        joined = false
        fail(payload?.message || 'Не удалось присоединиться к игре')
      }

      const onConnectError = () => {
        fail('Не удалось подключиться к серверу')
      }

      const onConnect = () => {
        current.emit(JOIN, { name })
      }

      const timer = setTimeout(() => {
        fail('Не удалось подключиться к серверу: истекло время ожидания')
      }, CONNECT_TIMEOUT)

      pending = { fail }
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

  const onChat = (handler) => {
    chatHandlers.add(handler)
    return () => chatHandlers.delete(handler)
  }

  const onChatHistory = (handler) => {
    chatHistoryHandlers.add(handler)
    return () => chatHistoryHandlers.delete(handler)
  }

  const sendMove = (x, y) => {
    if (!joined) return
    getSocket().emit(MOVE, { x, y })
  }

  const sendUpgradePick = (choiceId) => {
    if (!joined) return
    getSocket().emit(UPGRADE_PICK, { choiceId })
  }

  const sendChat = (text) => {
    if (!joined) return
    getSocket().emit(CHAT, { text })
  }

  const disconnect = () => {
    if (pending) pending.fail('Соединение с сервером потеряно')
    joined = false
    if (!socket) return
    socket.disconnect()
    socket = null
  }

  return {
    connect,
    onState,
    onChat,
    onChatHistory,
    sendMove,
    sendUpgradePick,
    sendChat,
    disconnect
  }
}
