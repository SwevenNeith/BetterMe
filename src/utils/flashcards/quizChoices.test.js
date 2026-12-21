import assert from 'node:assert/strict'
import test from 'node:test'
import { answersMatch, cashAnswerAllowed, isCultureGeneraleDomain } from './quizChoices.js'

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

test('une description trop longue passe en Carré, pas en Cash', () => {
  const short = { name: 'Barrister', description: 'Avocat plaidant.' }
  const long = {
    name: 'Barrister',
    description: 'Type d’avocat de haut niveau exerçant son métier dans un pays du Common law.',
  }
  assert.equal(cashAnswerAllowed(short, 'description'), true)
  assert.equal(cashAnswerAllowed(long, 'description'), false)
  assert.equal(cashAnswerAllowed(long, 'name'), true)
  assert.equal(cashAnswerAllowed(long, 'icon'), false)
})
