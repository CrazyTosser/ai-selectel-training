import { attachInput } from './input.js'
import { createNet } from './net.js'
import { createRenderer } from './render.js'
import { createUI } from './ui.js'

const canvas = document.querySelector('#game')
const overlay = document.querySelector('#overlay')
const form = document.querySelector('#join')
const nameInput = document.querySelector('#name')
const submitButton = form.querySelector('button')
const errorBox = document.querySelector('#join-error')

const net = createNet()
const renderer = createRenderer(canvas)
const ui = createUI({
  onSendChat: net.sendChat,
  onPickUpgrade: (choiceId) => net.sendUpgradePick(choiceId)
})
let latestState = null
let selfId = null
let started = false

net.onChat((message) => ui.addChatMessage(message, selfId))
net.onChatHistory((messages) => ui.setChatHistory(messages, selfId))

net.onState((state) => {
  latestState = state
  ui.update(state, selfId)
})

const loop = () => {
  renderer.render(latestState, selfId)
  requestAnimationFrame(loop)
}

form.addEventListener('submit', async (event) => {
  event.preventDefault()

  errorBox.textContent = ''
  submitButton.disabled = true

  try {
    const { id } = await net.connect(nameInput.value)
    selfId = id
    overlay.style.display = 'none'
    ui.showGameHud()
    ui.update(latestState, selfId)

    if (!started) {
      started = true
      attachInput(renderer.getCamera, net.sendMove)
      requestAnimationFrame(loop)
    }
  } catch (error) {
    errorBox.textContent = error.message
    submitButton.disabled = false
  }
})
