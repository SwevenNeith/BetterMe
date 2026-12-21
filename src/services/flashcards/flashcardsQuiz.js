import { supabaseFlashcards, flashcardsConfigured } from '../../lib/supabaseFlashcards.js'
import { nextRevision } from '../../utils/flashcards/quizMastery.js'
import { cardFields, parseCardProgress, pickQuizCards, revisionOf, shuffle } from '../../utils/flashcards/quizSelection.js'

const SETUP_MESSAGE =
  'Le projet Flashcards n’est pas relié. Ajoute les variables VITE_FLASHCARDS_SUPABASE_URL et VITE_FLASHCARDS_SUPABASE_ANON_KEY, puis relance BetterMe.'

const CARD_SELECT =
  'id, name, description, icon, category, domain, Categories(name), Domaines(name), Revision(maitrise, due_date)'
const DAILY_QUIZ_SIZE = 20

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
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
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
 * sauf celui encore affiché à l’écran ou ouvert depuis une carte à revoir (`keepId`).
 * @param {string} [keepId]
 * @returns {Promise<object[]>}
 */
export async function listActiveQuizzes(keepId = '') {
  const { data, error } = await client()
    .from('Quizz')
    .select('id, position, score, domain, category, answer, review, questions100, Domaines(name), Categories(name)')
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

async function listCards(filter) {
  const pageSize = 1000
  const rows = []
  for (let from = 0; ; from += pageSize) {
    let query = client().from('Flashcards').select(CARD_SELECT).range(from, from + pageSize - 1)
    if (filter?.domainId) query = query.eq('domain', filter.domainId)
    if (filter?.domainIds?.length) query = query.in('domain', filter.domainIds)
    const { data, error } = await query
    if (error) throw new Error(explain(error, 'charger les cartes'))
    rows.push(...(data ?? []))
    if (!data || data.length < pageSize) break
  }
  return rows
}

async function listDomainCards(domainId) {
  return listCards({ domainId })
}

/**
 * Nombre total de cartes dont la révision est due.
 */
export async function countDueRevisionsTotal() {
  const { count, error } = await client()
    .from('Revision')
    .select('flashcard', { count: 'exact', head: true })
    .not('due_date', 'is', null)
    .lte('due_date', todayIso())
  if (error) throw new Error(explain(error, 'compter les révisions'))
  return count ?? 0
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
        ? 'Aucune carte jouable dans cette sélection.'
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

/**
 * Quizz du jour : jusqu’à 20 cartes dues, tous domaines confondus.
 */
export async function startDailyQuiz() {
  const pool = await listCards()
  const today = todayIso()
  const due = pool.filter((card) => {
    const dueDate = String(revisionOf(card)?.due_date || '').slice(0, 10)
    return cardFields(card).length >= 2 && dueDate && dueDate <= today
  })
  const cards = shuffle(due).slice(0, DAILY_QUIZ_SIZE)
  if (!cards.length) throw new Error('Aucune carte à réviser pour le moment.')

  const { data, error } = await client()
    .from('Quizz')
    .insert([
      {
        domain: cards[0].domain || null,
        category: null,
        flashcards: cards.map((card) => card.id),
        position: `1/${cards.length}`,
        score: 0,
        to_review: [],
        answer: '',
        options: false,
        review: true,
        questions100: true,
      },
    ])
    .select('id')
    .single()

  if (error) throw new Error(explain(error, 'enregistrer le quizz du jour'))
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
    .select('id, position, score, domain, category, flashcards, to_review, answer, review, questions100, Domaines(name), Categories(name)')
    .eq('id', quizzId)
    .single()
  if (error) throw new Error(explain(error, 'reprendre le quizz'))

  const ids = parseIdList(quiz.flashcards)
  if (!ids.length) throw new Error('Ce quizz ne contient aucune carte.')

  const { data: cards, error: cardsError } = await db.from('Flashcards').select(CARD_SELECT).in('id', ids)
  if (cardsError) throw new Error(explain(cardsError, 'charger les cartes du quizz'))

  const byId = new Map((cards ?? []).map((card) => [card.id, card]))
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean)
  const domainIds = [...new Set(ordered.map((card) => card.domain).filter(Boolean))]
  const pool = domainIds.length ? await listCards({ domainIds }) : ordered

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

  const today = todayIso()

  const updates = cards.map((card) => {
    const current = Array.isArray(card.Revision) ? card.Revision[0]?.maitrise || 0 : card.Revision?.maitrise || 0
    const next = nextRevision({
      mastery: current,
      correct: !missed.has(card.id),
      todayIso: today,
    })
    return db
      .from('Revision')
      .update({ maitrise: next.mastery, due_date: next.dueDate })
      .eq('flashcard', card.id)
  })

  const results = await Promise.all(updates)
  const failed = results.find((result) => result.error)
  if (failed?.error) throw new Error(explain(failed.error, 'mettre à jour les révisions'))

  const { error: deleteError } = await db.from('Quizz').delete().eq('id', quizzId)
  if (deleteError) throw new Error(explain(deleteError, 'clôturer le quizz'))
}
