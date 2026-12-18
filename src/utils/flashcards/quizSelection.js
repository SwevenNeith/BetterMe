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

function isDue(card, todayIso) {
  const due = revisionOf(card)?.due_date
  return Boolean(due && String(due) <= todayIso)
}

/**
 * @param {object[]} cards
 * @param {{ count: number, revisionsOnly: boolean, todayIso: string }} options
 */
export function pickQuizCards(cards, { count, revisionsOnly, todayIso }) {
  const eligible = (cards || []).filter((card) => cardFields(card).length >= 2)
  const limit = Math.max(0, Math.min(QUIZ_QUESTION_LIMIT, Math.floor(Number(count) || 0)))
  if (!limit) return []

  const due = eligible.filter((card) => isDue(card, todayIso))
  if (revisionsOnly) {
    return shuffle(due)
      .sort((a, b) => (revisionOf(a)?.maitrise || 0) - (revisionOf(b)?.maitrise || 0))
      .slice(0, limit)
  }

  const fresh = eligible.filter((card) => !revisionOf(card)?.due_date)
  const targetDue = Math.floor(limit * 0.7)
  const targetNew = limit - targetDue
  const sortedDue = shuffle(due).sort(
    (a, b) => (revisionOf(a)?.maitrise || 0) - (revisionOf(b)?.maitrise || 0),
  )
  let selected = [...sortedDue.slice(0, targetDue), ...shuffle(fresh).slice(0, targetNew)]
  if (selected.length < limit) {
    const chosen = new Set(selected.map((card) => card.id))
    const rest = shuffle(eligible.filter((card) => !chosen.has(card.id)))
    selected = [...selected, ...rest.slice(0, limit - selected.length)]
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
