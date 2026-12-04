const SELF_COLOR = '#a6e3a1'
const OTHER_COLOR = '#cdd6f4'

const LEVELUP_CHOICES = [
  { label: '+Скорость', rarity: 'common' },
  { label: '+Урон', rarity: 'uncommon' },
  { label: '+Крит', rarity: 'rare' }
]

export const createUI = ({ onSendChat } = {}) => {
  const leaderboard = document.querySelector('#leaderboard')
  const leaderboardList = document.querySelector('#leaderboard-list')
  const chat = document.querySelector('#chat')
  const chatMessages = document.querySelector('#chat-messages')
  const chatForm = document.querySelector('#chat-form')
  const chatInput = document.querySelector('#chat-input')
  const levelupOverlay = document.querySelector('#levelup-overlay')
  const levelupChoices = document.querySelector('#levelup-choices')

  const renderLeaderboard = (players, selfId) => {
    if (!leaderboardList) return
    leaderboardList.innerHTML = ''

    const top = [...(Array.isArray(players) ? players : [])]
      .sort(
        (a, b) =>
          (b?.level ?? 0) - (a?.level ?? 0) ||
          String(a?.name ?? '').localeCompare(String(b?.name ?? ''))
      )
      .slice(0, 5)

    top.forEach((player) => {
      const item = document.createElement('li')
      item.textContent = `${player?.name ?? ''}${player?.level != null ? ' — ' + player.level : ''}`
      item.style.color = player?.id === selfId ? SELF_COLOR : OTHER_COLOR
      leaderboardList.appendChild(item)
    })
  }

  const addChatMessage = ({ self, text }) => {
    if (!chatMessages) return
    const message = document.createElement('div')
    message.style.color = self ? SELF_COLOR : OTHER_COLOR
    message.textContent = text
    chatMessages.appendChild(message)
    chatMessages.scrollTop = chatMessages.scrollHeight
  }

  const openLevelUp = () => {
    if (!levelupOverlay || !levelupChoices) return
    levelupChoices.innerHTML = ''
    LEVELUP_CHOICES.forEach(({ label, rarity }) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = `levelup-btn ${rarity}`
      button.textContent = `${label} (${rarity})`
      button.addEventListener('click', () => {
        closeLevelUp()
      })
      levelupChoices.appendChild(button)
    })
    levelupOverlay.style.display = 'flex'
  }

  const closeLevelUp = () => {
    if (!levelupOverlay) return
    levelupOverlay.style.display = 'none'
  }

  const toggleLevelUp = () => {
    if (!levelupOverlay) return
    if (levelupOverlay.style.display === 'flex') {
      closeLevelUp()
      return
    }
    openLevelUp()
  }

  const isLevelUpOpen = () => levelupOverlay?.style.display === 'flex'

  const isChatFocused = () => document.activeElement === chatInput

  const showGameHud = () => {
    if (leaderboard) leaderboard.style.display = 'block'
    if (chat) chat.style.display = 'block'
  }

  const update = (state, selfId) => {
    renderLeaderboard(state?.players, selfId)
  }

  if (chatForm) {
    chatForm.addEventListener('submit', (event) => {
      event.preventDefault()
      const text = chatInput?.value.trim() ?? ''
      if (!text) return
      addChatMessage({ self: true, text })
      onSendChat?.(text)
      if (chatInput) chatInput.value = ''
    })
  }

  return { showGameHud, update, toggleLevelUp, isLevelUpOpen, isChatFocused }
}
