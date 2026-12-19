import { createClient } from '@supabase/supabase-js'

function projectUrl(value) {
  return String(value || '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/$/, '')
}

// Clé anon publique, comme le client BetterMe : le .env local n’est pas déployé.
const url = projectUrl(
  import.meta.env.VITE_FLASHCARDS_SUPABASE_URL || 'https://frdokmjekqfeqzbrlleq.supabase.co',
)
const anonKey = String(
  import.meta.env.VITE_FLASHCARDS_SUPABASE_ANON_KEY ||
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZyZG9rbWpla3FmZXF6YnJsbGVxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyMTk4NzcsImV4cCI6MjA4ODc5NTg3N30.2fK_ml6I-E642_sNJzoAs07vFnbwtnuyNt8EE-YSgvk',
).trim()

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
