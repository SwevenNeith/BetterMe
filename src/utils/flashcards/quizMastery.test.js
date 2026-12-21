import assert from 'node:assert/strict'
import test from 'node:test'
import { nextRevision } from './quizMastery.js'

test('une réussite monte la maîtrise et compte les jours depuis aujourd’hui', () => {
  assert.deepEqual(nextRevision({ mastery: 0, correct: true, todayIso: '2026-12-21' }), {
    mastery: 1,
    dueDate: '2026-12-22',
  })
  assert.deepEqual(nextRevision({ mastery: 1, correct: true, todayIso: '2026-12-21' }), {
    mastery: 2,
    dueDate: '2026-12-26',
  })
  assert.deepEqual(nextRevision({ mastery: 2, correct: true, todayIso: '2026-12-21' }), {
    mastery: 3,
    dueDate: '2026-12-31',
  })
  assert.deepEqual(nextRevision({ mastery: 3, correct: true, todayIso: '2026-12-21' }), {
    mastery: 4,
    dueDate: '2027-01-10',
  })
  assert.deepEqual(nextRevision({ mastery: 4, correct: true, todayIso: '2026-12-21' }), {
    mastery: 5,
    dueDate: '2027-01-20',
  })
})

test('une carte déjà à 5 reste à 5 et revient dans 30 jours', () => {
  assert.deepEqual(nextRevision({ mastery: 5, correct: true, todayIso: '2026-12-21' }), {
    mastery: 5,
    dueDate: '2027-01-20',
  })
})

test('un échec baisse la maîtrise, et une carte à 5 repasse à 4 pour 20 jours', () => {
  assert.deepEqual(nextRevision({ mastery: 5, correct: false, todayIso: '2026-12-21' }), {
    mastery: 4,
    dueDate: '2027-01-10',
  })
  assert.deepEqual(nextRevision({ mastery: 3, correct: false, todayIso: '2026-12-21' }), {
    mastery: 2,
    dueDate: '2026-12-26',
  })
  assert.deepEqual(nextRevision({ mastery: 1, correct: false, todayIso: '2026-12-21' }), {
    mastery: 1,
    dueDate: '2026-12-22',
  })
})
