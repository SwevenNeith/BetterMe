import { createClient } from '@supabase/supabase-js'

function projectUrl(value) {
  return String(value || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/$/, '')
}

const url = projectUrl(import.meta.env.VITE_FLASHCARDS_SUPABASE_URL)
const anonKey = String(import.meta.env.VITE_FLASHCARDS_SUPABASE_ANON_KEY || '').trim()

export const flashcardsConfigured = Boolean(url && anonKey)

/**
 * Client public du projet Supabase « Flashcards ».
 * Session isolée de BetterMe : lecture avec la clé anon, sans toucher au compte BetterMe.
 */
export const supabaseFlashcards = flashcardsConfigured
  ? createClient(url, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'sb-flashcards-anon',
      },
    })
  : null
