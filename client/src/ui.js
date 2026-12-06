const SELF_COLOR = '#a6e3a1'
const OTHER_COLOR = '#cdd6f4'

const STAT_LABELS = {
  speed: 'Скорость',
  maxHp: 'Макс. HP',
  damage: 'Урон',
  regen: 'Реген',
  armor: 'Броня',
  attackRange: 'Дальность',
  attackSpeed: 'Скор. атаки',
  loot: 'Добыча',
  crit: 'Крит',
  pickupRange: 'Радиус сбора'
}

const labelForStat = (stat) => STAT_LABELS[stat] ?? stat

const formatValue = (choice) => {
  const value = choice?.value
  if (!Number.isFinite(value)) return '0'
  if (Number.isInteger(value)) return String(value)
  return String(Number(value.toFixed(2)))
}

export const respawnLabel = (player) => {
  if (!player || player.alive !== false) return ''
  const seconds = Number.isFinite(player.respawnIn)
    ? Math.max(0, player.respawnIn)
    : 0
  return `Возрождение: ${seconds.toFixed(1)}с`
}

export const normalizeChatText = (value) =>
  typeof value === 'string' ? value.trim() : ''

export const chatLineText = (message) =>
  `${message?.name ?? ''}: ${message?.text ?? ''}`

export const createUI = ({ onSendChat, onPickUpgrade } = {}) => {
  const leaderboard = document.querySelector('#leaderboard')
  const leaderboardList = document.querySelector('#leaderboard-list')
  const chat = document.querySelector('#chat')
  const chatMessages = document.querySelector('#chat-messages')
  const chatForm = document.querySelector('#chat-form')
  const chatInput = document.querySelector('#chat-input')
  const levelupOverlay = document.querySelector('#levelup-overlay')
  const levelupChoices = document.querySelector('#levelup-choices')
  const statsHud = document.querySelector('#stats-hud')
  const hudLevel = document.querySelector('#hud-level')
  const hudHp = document.querySelector('#hud-hp')
  const hudXpText = document.querySelector('#hud-xp-text')
  const hudXpBar = document.querySelector('#hud-xp-bar')
  const hudStatus = document.querySelector('#hud-status')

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

  const renderStatsHud = (selfPlayer) => {
    if (!statsHud) return
    if (!selfPlayer) {
      statsHud.style.display = 'none'
      return
    }

    const level = selfPlayer.level ?? 1
    const hp = Math.round(selfPlayer.hp ?? 100)
    const maxHp = selfPlayer.maxHp ?? 100
    const xp = selfPlayer.xp ?? 0
    const xpToNext = selfPlayer.xpToNext ?? 50
    const ratio = xpToNext > 0 ? Math.max(0, Math.min(1, xp / xpToNext)) : 0

    if (hudLevel) hudLevel.textContent = `Level: ${level}`
    if (hudHp) hudHp.textContent = `HP: ${hp}/${maxHp}`
    if (hudXpText) hudXpText.textContent = `XP: ${xp}/${xpToNext}`
    if (hudXpBar) hudXpBar.style.width = `${ratio * 100}%`

    const statusText = respawnLabel(selfPlayer)
    if (hudStatus) {
      hudStatus.textContent = statusText
      hudStatus.style.display = statusText ? 'block' : 'none'
    }

    statsHud.style.display = 'block'
  }

  const addChatMessage = (message, selfId) => {
    if (!chatMessages) return
    const line = document.createElement('div')
    line.style.color = message?.playerId === selfId ? SELF_COLOR : OTHER_COLOR
    line.textContent = chatLineText(message)
    chatMessages.appendChild(line)
    chatMessages.scrollTop = chatMessages.scrollHeight
  }

  const setChatHistory = (messages, selfId) => {
    if (!chatMessages) return
    chatMessages.innerHTML = ''
    const list = Array.isArray(messages) ? messages : []
    list.forEach((message) => addChatMessage(message, selfId))
  }

  let currentLevelUpKey = ''

  const openLevelUp = (choices) => {
    if (!levelupOverlay || !levelupChoices) return
    const list = Array.isArray(choices) ? choices : []
    const key = list.map((choice) => choice?.id ?? '').join('|')
    if (
      key &&
      key === currentLevelUpKey &&
      levelupOverlay.style.display === 'flex'
    ) {
      return
    }

    levelupChoices.innerHTML = ''
    list.forEach((choice) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = `levelup-btn ${choice?.rarity ?? 'common'}`
      button.textContent = `${labelForStat(choice?.stat)} +${formatValue(choice)} (${choice?.rarity ?? 'common'})`
      button.addEventListener('click', () => {
        onPickUpgrade?.(choice?.id)
      })
      levelupChoices.appendChild(button)
    })
    currentLevelUpKey = key
    levelupOverlay.style.display = 'flex'
  }

  const closeLevelUp = () => {
    if (!levelupOverlay) return
    levelupOverlay.style.display = 'none'
    if (levelupChoices) levelupChoices.innerHTML = ''
    currentLevelUpKey = ''
  }

  const syncLevelUp = (selfPlayer) => {
    const choices = selfPlayer?.pendingUpgrade?.choices
    if (Array.isArray(choices) && choices.length > 0) {
      openLevelUp(choices)
      return
    }
    closeLevelUp()
  }

  const isChatFocused = () => document.activeElement === chatInput

  const showGameHud = () => {
    if (leaderboard) leaderboard.style.display = 'block'
    if (chat) chat.style.display = 'block'
  }

  const update = (state, selfId) => {
    const players = Array.isArray(state?.players) ? state.players : []
    const selfPlayer = players.find((player) => player?.id === selfId) ?? null
    renderLeaderboard(players, selfId)
    renderStatsHud(selfPlayer)
    syncLevelUp(selfPlayer)
  }

  if (chatForm) {
    chatForm.addEventListener('submit', (event) => {
      event.preventDefault()
      const text = normalizeChatText(chatInput?.value)
      if (!text) return
      onSendChat?.(text)
      if (chatInput) chatInput.value = ''
    })
  }

  return {
    showGameHud,
    update,
    isChatFocused,
    addChatMessage,
    setChatHistory
  }
}
