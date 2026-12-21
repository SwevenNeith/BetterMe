import { flashcardsConfigured, supabaseFlashcards } from '../../lib/supabaseFlashcards.js'

const SETUP_MESSAGE =
  'Le projet Flashcards n’est pas relié. Ajoute les variables VITE_FLASHCARDS_SUPABASE_URL et VITE_FLASHCARDS_SUPABASE_ANON_KEY, puis relance BetterMe.'

function explain(error) {
  const message = String(error?.message || '')
  const code = String(error?.code || '')
  if (code === '42501' || /permission|row-level security|jwt/i.test(message)) {
    return 'Supabase refuse de lire les statistiques. Dans le projet Flashcards, autorise le rôle anon sur Statistiques.'
  }
  return message || 'Impossible de charger les statistiques.'
}

/**
 * Résultats de quizz déjà enregistrés.
 * @returns {Promise<object[]>}
 */
export async function listQuizStats() {
  if (!flashcardsConfigured || !supabaseFlashcards) throw new Error(SETUP_MESSAGE)
  const pageSize = 1000
  const rows = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseFlashcards
      .from('Statistiques')
      .select('date, domain, category, score, to_review, Domaines(name), Categories(name)')
      .order('date', { ascending: false })
      .range(from, from + pageSize - 1)
    if (error) throw new Error(explain(error))
    rows.push(...(data ?? []))
    if (!data || data.length < pageSize) break
  }
  return rows
}
