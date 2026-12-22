import { createEmptyMindMapData } from '../../constants/notes/mindMap.js'
import { normalizeMindMapData } from '../../utils/notes/mindMapGraph.js'

const TABLE = 'mindmaps'
const LIST_COLUMNS = 'id, titre, folder_id, vault_id, is_pinned, created_at, updated_at'
const LIST_COLUMNS_NO_PIN = 'id, titre, folder_id, vault_id, created_at, updated_at'
const LIST_COLUMNS_LEGACY = 'id, titre, created_at, updated_at'
const FULL_COLUMNS = 'id, user_id, titre, folder_id, vault_id, is_pinned, data, created_at, updated_at'
const FULL_COLUMNS_NO_PIN = 'id, user_id, titre, folder_id, vault_id, data, created_at, updated_at'
const FULL_COLUMNS_LEGACY = 'id, user_id, titre, data, created_at, updated_at'

function missingTableError(error) {
  const message = String(error?.message || error?.code || '')
  if (/is_pinned/i.test(message)) {
    return new Error(
      'Les Mind Maps peuvent être épinglées. Exécute scripts/migrate-mindmaps-pinned.sql dans Supabase.',
    )
  }
  if (/folder_id|vault_id/i.test(message)) {
    return new Error(
      'Les Mind Maps doivent être rangées dans l’arborescence. Exécute scripts/migrate-mindmaps-sidebar.sql dans Supabase.',
    )
  }
  if (/mindmaps|schema cache|does not exist|42P01/i.test(message)) {
    return new Error(
      'La table des cartes mentales est absente. Exécute scripts/create-mindmaps.sql dans Supabase.',
    )
  }
  return error instanceof Error ? error : new Error(message || 'Erreur carte mentale')
}

function isMissingPlacementColumn(error) {
  return /folder_id|vault_id/i.test(String(error?.message || ''))
}

function isMissingPinColumn(error) {
  return /is_pinned/i.test(String(error?.message || ''))
}

function mapListRow(row) {
  return {
    id: row.id,
    titre: row.titre || 'Sans titre',
    folderId: row.folder_id ?? null,
    vaultId: row.vault_id ?? null,
    isPinned: Boolean(row.is_pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function mapRow(row) {
  if (!row) return null
  return {
    id: row.id,
    userId: row.user_id || null,
    titre: row.titre || 'Sans titre',
    folderId: row.folder_id ?? null,
    vaultId: row.vault_id ?? null,
    isPinned: Boolean(row.is_pinned),
    data: normalizeMindMapData(row.data),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 */
export async function listMindMaps(supabase, userId) {
  let { data, error } = await supabase
    .from(TABLE)
    .select(LIST_COLUMNS)
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
  if (error && isMissingPinColumn(error)) {
    const withoutPin = await supabase
      .from(TABLE)
      .select(LIST_COLUMNS_NO_PIN)
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
    data = withoutPin.data
    error = withoutPin.error
  }
  if (error && isMissingPlacementColumn(error)) {
    const fallback = await supabase
      .from(TABLE)
      .select(LIST_COLUMNS_LEGACY)
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
    data = fallback.data
    error = fallback.error
  }
  if (error) throw missingTableError(error)
  return (data || []).map(mapListRow)
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} id
 */
export async function getMindMap(supabase, userId, id) {
  let { data, error } = await supabase
    .from(TABLE)
    .select(FULL_COLUMNS)
    .eq('user_id', userId)
    .eq('id', id)
    .maybeSingle()
  if (error && isMissingPinColumn(error)) {
    const withoutPin = await supabase
      .from(TABLE)
      .select(FULL_COLUMNS_NO_PIN)
      .eq('user_id', userId)
      .eq('id', id)
      .maybeSingle()
    data = withoutPin.data
    error = withoutPin.error
  }
  if (error && isMissingPlacementColumn(error)) {
    const fallback = await supabase
      .from(TABLE)
      .select(FULL_COLUMNS_LEGACY)
      .eq('user_id', userId)
      .eq('id', id)
      .maybeSingle()
    data = fallback.data
    error = fallback.error
  }
  if (error) throw missingTableError(error)
  return mapRow(data)
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {{ titre?: string, data?: object }} [payload]
 */
export async function createMindMap(supabase, userId, payload = {}) {
  const titre = String(payload.titre || 'Sans titre').trim() || 'Sans titre'
  const data = normalizeMindMapData(payload.data || createEmptyMindMapData())
  const rowPayload = {
    user_id: userId,
    titre,
    data,
    folder_id: payload.folderId ?? payload.folder_id ?? null,
    vault_id: payload.vaultId ?? payload.vault_id ?? null,
  }
  let { data: row, error } = await supabase.from(TABLE).insert(rowPayload).select(FULL_COLUMNS_NO_PIN).single()
  if (error && isMissingPlacementColumn(error)) {
    throw missingTableError(error)
  }
  if (error) throw missingTableError(error)
  return mapRow(row)
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} id
 * @param {{ titre?: string, data?: object }} patch
 */
export async function updateMindMap(supabase, userId, id, patch) {
  const next = { updated_at: new Date().toISOString() }
  if (patch.titre != null) next.titre = String(patch.titre).trim() || 'Sans titre'
  if (patch.data != null) next.data = normalizeMindMapData(patch.data)
  if (patch.folderId !== undefined || patch.folder_id !== undefined) {
    next.folder_id = patch.folderId ?? patch.folder_id ?? null
  }
  if (patch.isPinned !== undefined || patch.is_pinned !== undefined) {
    next.is_pinned = Boolean(patch.isPinned ?? patch.is_pinned)
  }
  let { data, error } = await supabase
    .from(TABLE)
    .update(next)
    .eq('user_id', userId)
    .eq('id', id)
    .select(FULL_COLUMNS)
    .single()
  if (error && isMissingPinColumn(error)) {
    if (next.is_pinned !== undefined) throw missingTableError(error)
    const withoutPinPatch = { ...next }
    delete withoutPinPatch.is_pinned
    const withoutPin = await supabase
      .from(TABLE)
      .update(withoutPinPatch)
      .eq('user_id', userId)
      .eq('id', id)
      .select(FULL_COLUMNS_NO_PIN)
      .single()
    data = withoutPin.data
    error = withoutPin.error
  }
  if (error && isMissingPlacementColumn(error)) {
    const fallbackPatch = { ...next }
    delete fallbackPatch.folder_id
    delete fallbackPatch.is_pinned
    const fallback = await supabase
      .from(TABLE)
      .update(fallbackPatch)
      .eq('user_id', userId)
      .eq('id', id)
      .select(FULL_COLUMNS_LEGACY)
      .single()
    data = fallback.data
    error = fallback.error
  }
  if (error) throw missingTableError(error)
  return mapRow(data)
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} id
 */
export async function duplicateMindMap(supabase, userId, id) {
  const source = await getMindMap(supabase, userId, id)
  if (!source) throw new Error('Carte introuvable')
  return createMindMap(supabase, userId, {
    titre: `Copie de ${source.titre}`,
    data: source.data,
    folderId: source.folderId,
    vaultId: source.vaultId,
  })
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} id
 */
export async function deleteMindMap(supabase, userId, id) {
  const { error } = await supabase.from(TABLE).delete().eq('user_id', userId).eq('id', id)
  if (error) throw missingTableError(error)
}
