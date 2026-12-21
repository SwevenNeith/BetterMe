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

async function listAll(table, columns) {
  const pageSize = 1000
  const rows = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseFlashcards.from(table).select(columns).range(from, from + pageSize - 1)
    if (error) throw new Error(explainReadError(error))
    rows.push(...(data ?? []))
    if (!data || data.length < pageSize) break
  }
  return rows
}

/**
 * @returns {Promise<{ domains: object[], categories: object[], cards: object[] }>}
 */
export async function listFlashcardLibrary() {
  if (!flashcardsConfigured || !supabaseFlashcards) {
    throw new Error(SETUP_MESSAGE)
  }

  const [domains, categories, cards] = await Promise.all([
    listAll('Domaines', 'id, name, description, icon'),
    listAll('Categories', 'id, name, description, icon, domain'),
    listAll('Flashcards', 'id, name, description, icon, category, domain'),
  ])

  return {
    domains: domains.slice().sort(byFrenchName),
    categories: categories.slice().sort(byFrenchName),
    cards: cards.slice().sort(byFrenchName),
  }
}
