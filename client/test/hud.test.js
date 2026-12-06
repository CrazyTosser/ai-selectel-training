import test from 'node:test'
import assert from 'node:assert/strict'
import {
  chatLineText,
  leaderboardColor,
  leaderboardEntries,
  normalizeChatText,
  totalXp
} from '../src/ui.js'

test('chat line uses the Name: text format', () => {
  assert.equal(chatLineText({ name: 'Аня', text: 'привет' }), 'Аня: привет')
})

test('chat input normalizes whitespace and rejects non-strings', () => {
  assert.equal(normalizeChatText('  привет  '), 'привет')
  assert.equal(normalizeChatText('   '), '')
  assert.equal(normalizeChatText(null), '')
  assert.equal(normalizeChatText(42), '')
})

test('totalXp includes xp from completed levels', () => {
  assert.equal(totalXp({ level: 1, xp: 10 }), 10)
  assert.equal(totalXp({ level: 2, xp: 5 }), 55)
  assert.equal(totalXp({ level: 3, xp: 0 }), 150)
})

test('leaderboard keeps alive players sorted by total xp and caps at ten', () => {
  const players = [
    { id: 'dead', name: 'Dead', alive: false, level: 9, xp: 49 },
    { id: 'self', name: 'Self', alive: true, level: 1, xp: 40 },
    { id: 'high', name: 'High', alive: true, level: 2, xp: 0 },
    ...Array.from({ length: 11 }, (_, i) => ({
      id: `p${i}`,
      name: `P${i}`,
      alive: true,
      level: 1,
      xp: i
    }))
  ]
  const entries = leaderboardEntries(players, 'self')
  assert.equal(entries.length, 10)
  assert.equal(entries[0].id, 'high')
  assert.equal(entries[1].id, 'self')
  assert.ok(!entries.some((entry) => entry.id === 'dead'))
})

test('leaderboard highlights only the current player in yellow', () => {
  assert.equal(leaderboardColor('self', 'self'), '#f9e2af')
  assert.equal(leaderboardColor('other', 'self'), '#cdd6f4')
})
