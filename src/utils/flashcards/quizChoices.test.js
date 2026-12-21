import assert from 'node:assert/strict'
import test from 'node:test'
import { answersMatch, isCultureGeneraleDomain } from './quizChoices.js'

test('une réponse Cash ignore accents, majuscules et ponctuation', () => {
  assert.equal(answersMatch('  Éléphant! ', 'elephant'), true)
  assert.equal(answersMatch('PARIS', 'Paris'), true)
  assert.equal(answersMatch('rome', 'Paris'), false)
  assert.equal(answersMatch('   ', 'Paris'), false)
})

test('le mode Cash ou Carré ne vaut que pour Culture Générale', () => {
  assert.equal(isCultureGeneraleDomain('Culture Générale'), true)
  assert.equal(isCultureGeneraleDomain('culture generale'), true)
  assert.equal(isCultureGeneraleDomain('Géographie'), false)
})
