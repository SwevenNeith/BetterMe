import assert from 'node:assert/strict'
import test from 'node:test'
import { TODO_FREQUENCY } from '../../constants/todo/todoOptions.js'
import {
  getOccurrenceProgressFraction,
  isTodoCompletedOnDate,
} from './todoCalendar.js'
import { buildStepDoneKeySet, groupTodoSteps, moveListItem, normalizeTodoStepDrafts } from './todoSteps.js'

test('les étapes groupées restent dans l’ordre', () => {
  const grouped = groupTodoSteps([
    { id: 'b', todo_item_id: 'todo', nom: 'Sudoku', sort_order: 1 },
    { id: 'a', todo_item_id: 'todo', nom: 'Wordle', sort_order: 0 },
  ])
  assert.deepEqual(
    grouped.get('todo').map((step) => step.nom),
    ['Wordle', 'Sudoku'],
  )
})

test('une tâche à étapes n’est faite que lorsque toutes les étapes le sont', () => {
  const keys = buildStepDoneKeySet([
    { step_id: 'a', completion_date: '2026-12-16' },
    { step_id: 'b', completion_date: '2026-12-16' },
  ])
  const item = {
    id: 'daily',
    frequence: TODO_FREQUENCY.DAILY,
    date_echeance: '2026-12-01',
    steps: [
      { id: 'a', nom: 'Wordle' },
      { id: 'b', nom: 'Sudoku' },
      { id: 'c', nom: 'Chess' },
    ],
    stepDoneKeys: keys,
  }

  assert.equal(isTodoCompletedOnDate(item, '2026-12-16', new Map()), false)
  assert.equal(getOccurrenceProgressFraction(item, '2026-12-16', new Map()), 2 / 3)

  keys.add('c:2026-12-16')
  assert.equal(isTodoCompletedOnDate(item, '2026-12-16', new Map()), true)
  assert.equal(getOccurrenceProgressFraction(item, '2026-12-16', new Map()), 1)
})

test('déplacer une étape conserve les autres', () => {
  assert.deepEqual(moveListItem(['Wordle', 'Sudoku', 'Chess'], 0, 2), ['Sudoku', 'Chess', 'Wordle'])
  assert.deepEqual(moveListItem(['Wordle', 'Sudoku', 'Chess'], 2, 0), ['Chess', 'Wordle', 'Sudoku'])
  assert.equal(moveListItem(['Wordle'], 0, 0)[0], 'Wordle')
})

test('les brouillons d’étapes ignorent les noms vides', () => {
  assert.deepEqual(normalizeTodoStepDrafts([{ id: null, nom: '  ' }, { id: 'a', nom: ' Wordle ' }]), [
    { id: 'a', nom: 'Wordle' },
  ])
})
