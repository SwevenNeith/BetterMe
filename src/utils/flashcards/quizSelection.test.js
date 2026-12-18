import assert from 'node:assert/strict'
import test from 'node:test'
import { cardFields, pickQuizCards, pointsPerPrompt } from './quizSelection.js'

test('une carte à trois champs vaut deux questions de 0,5', () => {
  assert.equal(pointsPerPrompt(3), 0.5)
  assert.equal(pointsPerPrompt(2), 1)
  assert.equal(pointsPerPrompt(1), 0)
})

test('le nom, l’image et la description comptent comme champs jouables', () => {
  assert.deepEqual(
    cardFields({ name: 'Akali', icon: 'https://example.test/a.png', description: '<b>Soin</b>' }),
    ['name', 'icon', 'description'],
  )
  assert.deepEqual(cardFields({ name: 'France', icon: null, description: '<div><br></div>' }), ['name'])
})

test('le mode révisions ne pioche que les cartes dues', () => {
  const cards = [
    { id: 'due', name: 'Due', description: 'Paris', Revision: { due_date: '2020-01-01', maitrise: 2 } },
    { id: 'new', name: 'Nouvelle', description: 'Rome', Revision: { due_date: null, maitrise: 0 } },
    { id: 'later', name: 'Plus tard', description: 'Oslo', Revision: { due_date: '2999-01-01', maitrise: 1 } },
  ]
  const picked = pickQuizCards(cards, { count: 10, revisionsOnly: true, todayIso: '2026-12-18T12:00:00.000Z' })
  assert.deepEqual(picked.map((card) => card.id), ['due'])
})
