import { MAP_HEIGHT, MAP_WIDTH } from '@game/shared'

console.log(`[client] started (map ${MAP_WIDTH}x${MAP_HEIGHT})`)

const canvas = document.querySelector('#game')
const ctx = canvas.getContext('2d')

function draw() {
  canvas.width = window.innerWidth
  canvas.height = window.innerHeight
  ctx.fillStyle = '#1e1e2e'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#89b4fa'
  ctx.font = '20px sans-serif'
  ctx.fillText('Game scaffold', 24, 40)
}

window.addEventListener('resize', draw)
draw()
