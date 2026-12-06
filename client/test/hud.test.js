import test from 'node:test'
import assert from 'node:assert/strict'
import { chatLineText, normalizeChatText } from '../src/ui.js'

test('chat line uses the Name: text format', () => {
  assert.equal(chatLineText({ name: 'Аня', text: 'привет' }), 'Аня: привет')
})

test('chat input normalizes whitespace and rejects non-strings', () => {
  assert.equal(normalizeChatText('  привет  '), 'привет')
  assert.equal(normalizeChatText('   '), '')
  assert.equal(normalizeChatText(null), '')
  assert.equal(normalizeChatText(42), '')
})
