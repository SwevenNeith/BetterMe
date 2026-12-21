import { plainText } from './sanitizeRichText.js'

export const QUIZ_QUESTION_LIMIT = 100

/**
 * @param {object | null | undefined} card
 */
export function revisionOf(card) {
  if (!card?.Revision) return null
  return Array.isArray(card.Revision) ? card.Revision[0] || null : card.Revision
}

/**
 * Champs jouables d’une carte : nom, image, description.
 * @param {object} card
 * @returns {Array<'name' | 'icon' | 'description'>}
 */
export function cardFields(card) {
  const fields = []
  if (plainText(card?.name)) fields.push('name')
  if (String(card?.icon || '').trim()) fields.push('icon')
  if (plainText(card?.description)) fields.push('description')
  return fields
}

/**
 * Ordre des faces d’une carte. En Culture Générale, le titre est toujours montré :
 * on demande seulement la description et/ou l’image.
 * @param {object} card
 * @param {{ culture?: boolean }} [options]
 * @returns {Array<'name' | 'icon' | 'description'>}
 */
export function quizFieldQueue(card, { culture = false } = {}) {
  const fields = cardFields(card)
  if (!culture) return shuffle(fields)
  const prompts = fields.filter((field) => field !== 'name')
  if (fields.includes('name') && prompts.length) return ['name', ...shuffle(prompts)]
  return shuffle(fields)
}

/**
 * Une carte vaut 1 point, partagé entre les questions qu’elle produit.
 * 3 champs → 2 questions à 0,5. 2 champs → 1 question à 1.
 * @param {number} fieldCount
 */
export function pointsPerPrompt(fieldCount) {
  const prompts = Math.max(0, fieldCount - 1)
  return prompts > 0 ? 1 / prompts : 0
}

export function promptForField(field) {
  if (field === 'icon') return 'Quelle est l’image ?'
  if (field === 'description') return 'Quelle est la description ?'
  return 'Quel est le nom ?'
}

export function shuffle(array) {
  const next = [...array]
  for (let i = next.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[next[i], next[j]] = [next[j], next[i]]
  }
  return next
}

function dateOnly(value) {
  const raw = String(value || '').trim()
  return raw ? raw.slice(0, 10) : ''
}

function isDue(card, today) {
  const due = dateOnly(revisionOf(card)?.due_date)
  return Boolean(due && due <= today)
}

function isNewCard(card) {
  return !dateOnly(revisionOf(card)?.due_date)
}

function byLowestMastery(cards) {
  return shuffle(cards).sort(
    (a, b) => (revisionOf(a)?.maitrise || 0) - (revisionOf(b)?.maitrise || 0),
  )
}

function byClosestDate(cards) {
  return [...cards].sort((a, b) =>
    dateOnly(revisionOf(a)?.due_date).localeCompare(dateOnly(revisionOf(b)?.due_date)),
  )
}

function takeUnchosen(cards, chosen, count) {
  if (count <= 0) return []
  return cards.filter((card) => !chosen.has(card.id)).slice(0, count)
}

/**
 * @param {object[]} cards
 * @param {{ count: number, revisionsOnly: boolean, todayIso: string }} options
 */
export function pickQuizCards(cards, { count, revisionsOnly, todayIso }) {
  const eligible = (cards || []).filter((card) => cardFields(card).length >= 2)
  const limit = Math.max(0, Math.min(QUIZ_QUESTION_LIMIT, Math.floor(Number(count) || 0)))
  if (!limit) return []

  const today = dateOnly(todayIso)
  const due = byLowestMastery(eligible.filter((card) => isDue(card, today)))
  const upcoming = byClosestDate(
    eligible.filter((card) => {
      const dueDate = dateOnly(revisionOf(card)?.due_date)
      return Boolean(dueDate && dueDate > today)
    }),
  )
  const fresh = shuffle(eligible.filter((card) => isNewCard(card)))

  if (revisionsOnly) {
    const selected = due.slice(0, limit)
    const chosen = new Set(selected.map((card) => card.id))
    if (selected.length < limit) {
      selected.push(...takeUnchosen(upcoming, chosen, limit - selected.length))
      selected.forEach((card) => chosen.add(card.id))
    }
    if (selected.length < limit) selected.push(...takeUnchosen(fresh, chosen, limit - selected.length))
    return shuffle(selected)
  }

  const dueTarget = Math.round(limit * 0.8)
  const newTarget = limit - dueTarget
  const selected = due.slice(0, dueTarget)
  const chosen = new Set(selected.map((card) => card.id))
  if (selected.length < dueTarget) {
    const fillers = takeUnchosen(upcoming, chosen, dueTarget - selected.length)
    selected.push(...fillers)
    fillers.forEach((card) => chosen.add(card.id))
  }
  const newcomers = takeUnchosen(fresh, chosen, newTarget)
  selected.push(...newcomers)
  newcomers.forEach((card) => chosen.add(card.id))
  if (selected.length < limit) {
    selected.push(...takeUnchosen(upcoming, chosen, limit - selected.length))
    selected.forEach((card) => chosen.add(card.id))
  }
  if (selected.length < limit) selected.push(...takeUnchosen(fresh, chosen, limit - selected.length))
  if (selected.length < limit) {
    selected.push(...takeUnchosen(byLowestMastery(eligible), chosen, limit - selected.length))
  }
  return shuffle(selected)
}

/**
 * Progression d’une carte en cours, stockée dans Quizz.answer.
 * @param {unknown} answer
 */
export function parseCardProgress(answer) {
  const raw = String(answer || '').trim()
  if (!raw.startsWith('{')) return null
  try {
    const data = JSON.parse(raw)
    if (data?.done === true) return { done: true, queue: [], answered: 0 }
    if (!Array.isArray(data?.queue)) return null
    return {
      done: false,
      queue: data.queue.filter((field) => field === 'name' || field === 'icon' || field === 'description'),
      answered: Math.max(0, Number(data.answered) || 0),
    }
  } catch {
    return null
  }
}
