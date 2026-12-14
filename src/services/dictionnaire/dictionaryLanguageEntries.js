import { isDictionaryLanguage } from '../../constants/dictionnaire/dictionaryLanguages.js'

const TABLE = 'dictionary_language_entries'
const SELECT = 'id, user_id, language_code, word, transliteration, translation, created_at, updated_at'
const MISSING_TABLE =
  'Table dictionary_language_entries absente. Exécute scripts/migrate-dictionary-language-entries.sql dans Supabase.'

function trimRequired(value, message) {
  const trimmed = String(value ?? '').trim()
  if (!trimmed) throw new Error(message)
  return trimmed
}

function assertLanguage(code) {
  const id = String(code ?? '').trim()
  if (!isDictionaryLanguage(id)) throw new Error('Choisis une langue.')
  return id
}

function optionalText(value) {
  const trimmed = String(value ?? '').trim()
  return trimmed || null
}

function throwIfMissing(error) {
  const message = String(error?.message ?? '')
  if (
    error?.code === 'PGRST205' ||
    error?.code === '42P01' ||
    message.includes('dictionary_language_entries')
  ) {
    throw new Error(MISSING_TABLE)
  }
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 */
export async function listDictionaryLanguageEntries(supabase, userId) {
  if (!userId) return []

  const { data, error } = await supabase
    .from(TABLE)
    .select(SELECT)
    .eq('user_id', userId)
    .order('word', { ascending: true })

  if (error) {
    throwIfMissing(error)
    throw error
  }
  return data ?? []
}

function payloadFromInput(input) {
  return {
    language_code: assertLanguage(input?.language_code),
    word: trimRequired(input?.word, 'Indique le mot dans la langue.'),
    transliteration: optionalText(input?.transliteration),
    translation: trimRequired(input?.translation, 'Indique la traduction.'),
  }
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {object} input
 */
export async function createDictionaryLanguageEntry(supabase, userId, input) {
  if (!userId) throw new Error('Utilisateur non connecté.')

  const { data, error } = await supabase
    .from(TABLE)
    .insert({ user_id: userId, ...payloadFromInput(input) })
    .select(SELECT)
    .single()

  if (error) {
    throwIfMissing(error)
    if (error.code === '23505') throw new Error('Ce mot existe déjà pour cette langue.')
    throw error
  }
  return data
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} entryId
 * @param {object} input
 */
export async function updateDictionaryLanguageEntry(supabase, userId, entryId, input) {
  if (!userId || !entryId) throw new Error('Entrée introuvable.')

  const { data, error } = await supabase
    .from(TABLE)
    .update({ ...payloadFromInput(input), updated_at: new Date().toISOString() })
    .eq('id', entryId)
    .eq('user_id', userId)
    .select(SELECT)
    .single()

  if (error) {
    throwIfMissing(error)
    if (error.code === '23505') throw new Error('Ce mot existe déjà pour cette langue.')
    throw error
  }
  return data
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} entryId
 */
export async function deleteDictionaryLanguageEntry(supabase, userId, entryId) {
  if (!userId || !entryId) return

  const { error } = await supabase.from(TABLE).delete().eq('id', entryId).eq('user_id', userId)
  if (error) {
    throwIfMissing(error)
    throw error
  }
}
