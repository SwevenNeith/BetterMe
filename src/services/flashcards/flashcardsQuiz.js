import { supabaseFlashcards, flashcardsConfigured } from '../../lib/supabaseFlashcards.js'
import { parseCardProgress, pickQuizCards } from '../../utils/flashcards/quizSelection.js'

const SETUP_MESSAGE =
  'Le projet Flashcards n’est pas relié. Ajoute les variables VITE_FLASHCARDS_SUPABASE_URL et VITE_FLASHCARDS_SUPABASE_ANON_KEY, puis relance BetterMe.'

const CARD_SELECT = 'id, name, description, icon, category, domain, Categories(name), Revision(maitrise, due_date)'

function client() {
  if (!flashcardsConfigured || !supabaseFlashcards) throw new Error(SETUP_MESSAGE)
  return supabaseFlashcards
}

function explain(error, action) {
  const message = String(error?.message || '')
  const code = String(error?.code || '')
  if (code === '42501' || /permission|row-level security|jwt/i.test(message)) {
    return `Supabase refuse d’${action}. Dans le projet Flashcards, autorise le rôle anon sur Quizz, Revision et Statistiques.`
  }
  return message || `Impossible d’${action}.`
}

function todayIso() {
  return new Date().toISOString()
}

/**
 * @returns {Promise<{ domains: object[], categories: object[] }>}
 */
export async function listQuizCatalog() {
  const db = client()
  const [domainsResult, categoriesResult] = await Promise.all([
    db.from('Domaines').select('id, name'),
    db.from('Categories').select('id, name, domain'),
  ])
  if (domainsResult.error) throw new Error(explain(domainsResult.error, 'charger les domaines'))
  if (categoriesResult.error) throw new Error(explain(categoriesResult.error, 'charger les catégories'))
  const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'fr', { sensitivity: 'base' })
  return {
    domains: (domainsResult.data ?? []).slice().sort(byName),
    categories: (categoriesResult.data ?? []).slice().sort(byName),
  }
}

function isQuizFinished(quiz) {
  return parseCardProgress(quiz?.answer)?.done === true
}

/**
 * Quizz encore jouables. Ceux déjà terminés sont retirés de la table,
 * sauf celui encore affiché à l’écran (`keepId`).
 * @param {string} [keepId]
 * @returns {Promise<object[]>}
 */
export async function listActiveQuizzes(keepId = '') {
  const { data, error } = await client()
    .from('Quizz')
    .select('id, position, score, domain, category, answer, review, Domaines(name), Categories(name)')
    .order('id', { ascending: false })
  if (error) throw new Error(explain(error, 'lire les quizz en cours'))
  const rows = data ?? []
  const finishedIds = rows
    .filter((quiz) => isQuizFinished(quiz) && quiz.id !== keepId)
    .map((quiz) => quiz.id)
  if (finishedIds.length) {
    const { error: deleteError } = await client().from('Quizz').delete().in('id', finishedIds)
    if (deleteError) throw new Error(explain(deleteError, 'supprimer les quizz terminés'))
  }
  return rows.filter((quiz) => !isQuizFinished(quiz))
}

/**
 * Cartes dont la date de révision (`due_date`) est atteinte ou dépassée.
 * @param {string[]} domainIds
 * @returns {Promise<Record<string, number>>}
 */
export async function countDueRevisions(domainIds) {
  const today = new Date().toISOString()
  const entries = await Promise.all(
    domainIds.map(async (domainId) => {
      const { count, error } = await client()
        .from('Revision')
        .select('flashcard, Flashcards!inner(domain)', { count: 'exact', head: true })
        .eq('Flashcards.domain', domainId)
        .not('due_date', 'is', null)
        .lte('due_date', today)
      if (error) throw new Error(explain(error, 'compter les révisions'))
      return [domainId, count ?? 0]
    }),
  )
  return Object.fromEntries(entries)
}

/**
 * @param {{ domainId: string, categoryIds?: string[] }} scope
 */
export async function countQuizScope({ domainId, categoryIds = [] }) {
  const db = client()
  let cardsQuery = db.from('Flashcards').select('id', { count: 'exact', head: true }).eq('domain', domainId)
  let dueQuery = db
    .from('Revision')
    .select('flashcard, Flashcards!inner(domain, category)', { count: 'exact', head: true })
    .eq('Flashcards.domain', domainId)
    .lte('due_date', todayIso())

  if (categoryIds.length) {
    cardsQuery = cardsQuery.in('category', categoryIds)
    dueQuery = dueQuery.in('Flashcards.category', categoryIds)
  }

  const [cardsResult, dueResult] = await Promise.all([cardsQuery, dueQuery])
  if (cardsResult.error) throw new Error(explain(cardsResult.error, 'compter les cartes'))
  if (dueResult.error) throw new Error(explain(dueResult.error, 'compter les révisions'))
  return {
    cards: cardsResult.count ?? 0,
    due: dueResult.count ?? 0,
  }
}

async function listDomainCards(domainId) {
  const { data, error } = await client().from('Flashcards').select(CARD_SELECT).eq('domain', domainId)
  if (error) throw new Error(explain(error, 'charger les cartes'))
  return data ?? []
}

/**
 * @param {{ domainId: string, categoryIds?: string[], count: number, revisionsOnly: boolean }} options
 */
export async function startQuiz({ domainId, categoryIds = [], count, revisionsOnly }) {
  const pool = await listDomainCards(domainId)
  const scoped = categoryIds.length ? pool.filter((card) => categoryIds.includes(card.category)) : pool
  const cards = pickQuizCards(scoped, { count, revisionsOnly, todayIso: todayIso() })
  if (!cards.length) {
    throw new Error(
      revisionsOnly
        ? 'Aucune révision due dans cette sélection.'
        : 'Aucune carte jouable dans cette sélection. Une carte doit avoir au moins deux informations (nom, image ou description).',
    )
  }

  const { data, error } = await client()
    .from('Quizz')
    .insert([
      {
        domain: domainId,
        category: categoryIds.length === 1 ? categoryIds[0] : null,
        flashcards: cards.map((card) => card.id),
        position: `1/${cards.length}`,
        score: 0,
        to_review: [],
        answer: '',
        options: false,
        review: Boolean(revisionsOnly),
        questions100: false,
      },
    ])
    .select('id')
    .single()

  if (error) throw new Error(explain(error, 'enregistrer le quizz'))
  return { id: data.id, cards, pool }
}

function parseIdList(value) {
  if (Array.isArray(value)) return value.map((id) => String(id)).filter(Boolean)
  if (typeof value !== 'string' || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed.map((id) => String(id)).filter(Boolean)
  } catch {
    /* liste texte */
  }
  return value
    .replace(/[\[\]"]/g, '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
}

/**
 * @param {string} quizzId
 */
export async function loadQuiz(quizzId) {
  const db = client()
  const { data: quiz, error } = await db
    .from('Quizz')
    .select('id, position, score, domain, category, flashcards, to_review, answer, review, Domaines(name), Categories(name)')
    .eq('id', quizzId)
    .single()
  if (error) throw new Error(explain(error, 'reprendre le quizz'))

  const ids = parseIdList(quiz.flashcards)
  if (!ids.length) throw new Error('Ce quizz ne contient aucune carte.')

  const { data: cards, error: cardsError } = await db.from('Flashcards').select(CARD_SELECT).in('id', ids)
  if (cardsError) throw new Error(explain(cardsError, 'charger les cartes du quizz'))

  const byId = new Map((cards ?? []).map((card) => [card.id, card]))
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean)
  const domainId = ordered[0]?.domain || quiz.domain
  const { data: pool, error: poolError } = await db.from('Flashcards').select(CARD_SELECT).eq('domain', domainId)
  if (poolError) throw new Error(explain(poolError, 'charger les propositions'))

  const position = String(quiz.position || '1/1').split('/')
  const index = Math.max(0, (parseInt(position[0], 10) || 1) - 1)

  return {
    quiz,
    cards: ordered,
    pool: pool ?? ordered,
    index: Math.min(index, Math.max(0, ordered.length - 1)),
    score: Number(quiz.score) || 0,
    missedIds: parseIdList(quiz.to_review),
  }
}

/**
 * @param {string} quizzId
 * @param {{ score: number, missedIds: string[], position: string, answer: string }} progress
 */
export async function saveQuizProgress(quizzId, { score, missedIds, position, answer }) {
  const { error } = await client()
    .from('Quizz')
    .update({
      score: Number(score.toFixed(2)),
      to_review: missedIds,
      position,
      answer,
    })
    .eq('id', quizzId)
  if (error) throw new Error(explain(error, 'enregistrer la progression'))
}

const MASTERY_INTERVAL_DAYS = { 1: 1, 2: 3, 3: 7, 4: 14, 5: 30 }

function formatLocalDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Enregistre le score, met à jour les révisions, puis retire le quizz en cours.
 * @param {{ quizzId: string, domainId: string, categoryId: string | null, score: number, maxScore: number, cards: object[], missedIds: string[] }} payload
 */
export async function finishQuiz({ quizzId, domainId, categoryId, score, maxScore, cards, missedIds }) {
  const db = client()
  const missed = new Set(missedIds)
  const scoreLabel = `${Number(score.toFixed(1))}/${maxScore}`
  const reviewLabel = cards
    .filter((card) => missed.has(card.id))
    .map((card) => card.name)
    .join(', ')

  const { error: statsError } = await db.from('Statistiques').insert([
    {
      date: new Date().toISOString(),
      domain: domainId,
      category: categoryId,
      score: scoreLabel,
      to_review: reviewLabel,
    },
  ])
  if (statsError) throw new Error(explain(statsError, 'enregistrer les statistiques'))

  const today = new Date()
  today.setHours(12, 0, 0, 0)

  const updates = cards.map((card) => {
    const current = Array.isArray(card.Revision) ? card.Revision[0]?.maitrise || 0 : card.Revision?.maitrise || 0
    const mastery = missed.has(card.id) ? Math.max(0, current - 1) : Math.min(5, current + 1)
    const due = new Date(today)
    if (mastery > 0) due.setDate(due.getDate() + (MASTERY_INTERVAL_DAYS[mastery] || 1))
    return db
      .from('Revision')
      .update({ maitrise: mastery, due_date: formatLocalDate(due) })
      .eq('flashcard', card.id)
  })

  const results = await Promise.all(updates)
  const failed = results.find((result) => result.error)
  if (failed?.error) throw new Error(explain(failed.error, 'mettre à jour les révisions'))

  const { error: deleteError } = await db.from('Quizz').delete().eq('id', quizzId)
  if (deleteError) throw new Error(explain(deleteError, 'clôturer le quizz'))
}
