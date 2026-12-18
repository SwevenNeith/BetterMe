import { flashcardsConfigured, supabaseFlashcards } from '../../lib/supabaseFlashcards.js'

const SETUP_MESSAGE =
  'Le projet Flashcards n’est pas relié. Ajoute VITE_FLASHCARDS_SUPABASE_URL et VITE_FLASHCARDS_SUPABASE_ANON_KEY dans le fichier .env, puis relance BetterMe.'

function byFrenchName(a, b) {
  return String(a?.name || '').localeCompare(String(b?.name || ''), 'fr', { sensitivity: 'base' })
}

function explainReadError(error) {
  const msg = String(error?.message || '')
  const code = String(error?.code || '')
  if (
    code === '42501' ||
    code === 'PGRST301' ||
    /permission|row-level security|jwt/i.test(msg)
  ) {
    return 'Supabase refuse la lecture. Dans le projet Flashcards, autorise le rôle anon à lire les tables Domaines, Categories et Flashcards.'
  }
  if (code === 'PGRST205' || /does not exist|schema cache/i.test(msg)) {
    return 'Une table Flashcards est introuvable (Domaines, Categories ou Flashcards).'
  }
  return msg || 'Impossible de charger les flashcards.'
}

/**
 * @returns {Promise<{ domains: object[], categories: object[], cards: object[] }>}
 */
export async function listFlashcardLibrary() {
  if (!flashcardsConfigured || !supabaseFlashcards) {
    throw new Error(SETUP_MESSAGE)
  }

  const [domainsResult, categoriesResult, cardsResult] = await Promise.all([
    supabaseFlashcards.from('Domaines').select('id, name, description, icon'),
    supabaseFlashcards.from('Categories').select('id, name, description, icon, domain'),
    supabaseFlashcards.from('Flashcards').select('id, name, description, icon, category, domain'),
  ])

  const failed = [domainsResult, categoriesResult, cardsResult].find((result) => result.error)
  if (failed?.error) throw new Error(explainReadError(failed.error))

  return {
    domains: (domainsResult.data ?? []).slice().sort(byFrenchName),
    categories: (categoriesResult.data ?? []).slice().sort(byFrenchName),
    cards: (cardsResult.data ?? []).slice().sort(byFrenchName),
  }
}
