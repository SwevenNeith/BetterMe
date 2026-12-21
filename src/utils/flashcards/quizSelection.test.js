import assert from 'node:assert/strict'
import test from 'node:test'
import { cardFields, pickQuizCards, pointsPerPrompt, quizFieldQueue } from './quizSelection.js'

test('une carte à trois champs vaut deux questions de 0,5', () => {
  assert.equal(pointsPerPrompt(3), 0.5)
  assert.equal(pointsPerPrompt(2), 1)
  assert.equal(pointsPerPrompt(1), 0)
})

test('en Culture Générale, le titre est montré et jamais demandé', () => {
  const card = {
    name: 'Niue',
    icon: 'https://example.test/niue.png',
    description: 'Alofi',
  }
  for (let i = 0; i < 12; i += 1) {
    const queue = quizFieldQueue(card, { culture: true })
    assert.equal(queue[0], 'name')
    assert.deepEqual(queue.slice(1).sort(), ['description', 'icon'])
  }
  assert.deepEqual(quizFieldQueue({ name: 'Niue', description: 'Alofi' }, { culture: true }), [
    'name',
    'description',
  ])
})

test('le nom, l’image et la description comptent comme champs jouables', () => {
  assert.deepEqual(
    cardFields({ name: 'Akali', icon: 'https://example.test/a.png', description: '<b>Soin</b>' }),
    ['name', 'icon', 'description'],
  )
  assert.deepEqual(cardFields({ name: 'France', icon: null, description: '<div><br></div>' }), ['name'])
})

function playable(id, due, mastery = 1) {
  return {
    id,
    name: id,
    description: `${id} desc`,
    Revision: { due_date: due, maitrise: mastery },
  }
}

test('le mode révisions prend d’abord les cartes dues, puis les dates les plus proches', () => {
  const cards = [
    playable('due', '2020-01-01', 2),
    playable('new', null, 0),
    playable('soon', '2026-12-22', 1),
    playable('later', '2999-01-01', 1),
  ]
  const onlyDue = pickQuizCards(cards, { count: 1, revisionsOnly: true, todayIso: '2026-12-21' })
  assert.deepEqual(onlyDue.map((card) => card.id), ['due'])

  const filled = pickQuizCards(cards, { count: 3, revisionsOnly: true, todayIso: '2026-12-21' })
  assert.deepEqual(
    filled.map((card) => card.id).sort(),
    ['due', 'later', 'soon'],
  )
})

test('un quizz mixte prend 80 % de révisions et 20 % de nouvelles cartes', () => {
  const cards = [
    ...Array.from({ length: 8 }, (_, index) => playable(`due-${index}`, '2020-01-01', 1)),
    ...Array.from({ length: 4 }, (_, index) => playable(`new-${index}`, null, 0)),
    playable('later', '2999-01-01', 3),
  ]
  const picked = pickQuizCards(cards, { count: 10, revisionsOnly: false, todayIso: '2026-12-21' })
  const ids = picked.map((card) => card.id)
  assert.equal(ids.filter((id) => id.startsWith('due-')).length, 8)
  assert.equal(ids.filter((id) => id.startsWith('new-')).length, 2)
  assert.equal(ids.includes('later'), false)
})

test('sans carte due, le quizz mixte prend les dates les plus proches', () => {
  const cards = [
    playable('soon', '2026-12-22', 2),
    playable('mid', '2026-12-25', 2),
    playable('later', '2027-02-01', 2),
    playable('new-a', null, 0),
    playable('new-b', null, 0),
  ]
  const picked = pickQuizCards(cards, { count: 5, revisionsOnly: false, todayIso: '2026-12-21' })
  const ids = picked.map((card) => card.id)
  assert.equal(ids.includes('soon'), true)
  assert.equal(ids.includes('mid'), true)
  assert.equal(ids.includes('later'), true)
  assert.equal(ids.filter((id) => id.startsWith('new-')).length, 2)
})
