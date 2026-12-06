export const MAP_WIDTH = 4000
export const MAP_HEIGHT = 4000

export const TICK_RATE = 60
export const PLAYER_SPEED = 3
export const PLAYER_RADIUS = 20
export const NAME_MAX_LENGTH = 16

export const BULLET_SPEED = 720
export const BULLET_RADIUS = 5
export const RESPAWN_DELAY = 3

export const RESOURCE_COUNT = 200
export const RESOURCE_RADIUS = 8
export const XP_MIN = 5
export const XP_MAX = 14
export const XP_PER_LEVEL = 50

export const RARITY_WEIGHTS = { common: 60, uncommon: 30, rare: 10 }

export const PLAYER_BASE_STATS = {
  level: 1,
  xp: 0,
  hp: 100,
  maxHp: 100,
  damage: 10,
  regen: 0,
  armor: 0,
  attackRange: 120,
  attackSpeed: 1,
  loot: 1,
  crit: 0.05,
  pickupRange: 0
}

export const STAT_BONUSES = {
  speed: { common: 0.15, uncommon: 0.3, rare: 0.5 },
  maxHp: { common: 10, uncommon: 20, rare: 35 },
  damage: { common: 2, uncommon: 4, rare: 7 },
  regen: { common: 0.3, uncommon: 0.7, rare: 1.2 },
  armor: { common: 1, uncommon: 2, rare: 4 },
  attackRange: { common: 10, uncommon: 20, rare: 35 },
  attackSpeed: { common: 0.05, uncommon: 0.1, rare: 0.18 },
  loot: { common: 0.05, uncommon: 0.1, rare: 0.2 },
  crit: { common: 0.02, uncommon: 0.04, rare: 0.07 },
  pickupRange: { common: 8, uncommon: 16, rare: 28 }
}

export const CHAT_MAX_LENGTH = 120
export const CHAT_HISTORY_LIMIT = 50

export const LEADERBOARD_SIZE = 10
export const LEADERBOARD_INTERVAL = 1000
