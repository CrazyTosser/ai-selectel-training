import { attachInput } from './input.js'
import { createNet } from './net.js'
import { createRenderer } from './render.js'

const canvas = document.querySelector('#game')
const overlay = document.querySelector('#overlay')
const form = document.querySelector('#join')
const nameInput = document.querySelector('#name')
const submitButton = form.querySelector('button')
const errorBox = document.querySelector('#join-error')

const net = createNet()
const renderer = createRenderer(canvas)
let latestState = null
let selfId = null
let started = false

net.onState((state) => {
  latestState = state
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
