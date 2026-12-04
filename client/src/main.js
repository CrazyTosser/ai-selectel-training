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
const ui = createUI({ onSendChat: () => {} })
let latestState = null
let selfId = null
let started = false

net.onState((state) => {
  latestState = state
  ui.update(state, selfId)
})

const loop = () => {
  renderer.render(latestState, selfId)
  requestAnimationFrame(loop)
}

window.addEventListener('keydown', (e) => {
  const target = e.target
  const tag = target?.tagName
  const isEditable =
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target?.isContentEditable

  if (
    e.code === 'KeyL' &&
    started &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !isEditable &&
    !ui.isChatFocused()
  ) {
    ui.toggleLevelUp()
  }
})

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
      attachInput(canvas, renderer.getCamera, net.sendMove)
      requestAnimationFrame(loop)
    }
  } catch (error) {
    errorBox.textContent = error.message
    submitButton.disabled = false
  }
})
