import {
  HABIT_ALL_WEEKDAY_IDS,
  HABIT_FREQUENCY,
  HABIT_STATUS,
  HABIT_VALUE_TYPE,
  normalizeHabitValueType,
} from '../../constants/habit/habitOptions.js'

const TABLE = 'habits'

const HABIT_COLUMNS =
  'id, user_id, nom, description, icone, couleur, type_valeur, unite, frequence, jours_actifs, date_debut, status, position, created_at, updated_at'
const HABIT_COLUMNS_NO_POSITION =
  'id, user_id, nom, description, icone, couleur, type_valeur, unite, frequence, jours_actifs, date_debut, status, created_at, updated_at'
const HABIT_COLUMNS_LEGACY =
  'id, user_id, nom, description, icone, couleur, type_valeur, unite, frequence, jours_actifs, date_debut, created_at, updated_at'

const MISSING_POSITION_MESSAGE =
  'Colonne position absente. Exécute scripts/migrate-habits-position.sql dans Supabase.'

function isMissingColumn(error, name) {
  const msg = String(error?.message ?? '')
  return error?.code === 'PGRST204' && msg.includes(name)
}

function isMissingStatusColumn(error) {
  return isMissingColumn(error, 'status')
}

function isMissingPositionColumn(error) {
  return isMissingColumn(error, 'position')
}

function compareHabitNames(a, b) {
  return (a.nom ?? '').localeCompare(b.nom ?? '', 'fr', { sensitivity: 'base' })
}

/**
 * Sans ordre personnalisé : alphabétique.
 * Dès qu’au moins une habitude a une position, cet ordre prime ; les nouvelles
 * (position vide) restent à la fin, entre elles par nom.
 */
function sortHabits(rows) {
  const list = [...(rows ?? [])]
  const hasCustomOrder = list.some((row) => normalizePosition(row.position) != null)
  if (!hasCustomOrder) return list.sort(compareHabitNames)
  return list.sort((a, b) => {
    const aPos = normalizePosition(a.position) ?? Number.MAX_SAFE_INTEGER
    const bPos = normalizePosition(b.position) ?? Number.MAX_SAFE_INTEGER
    if (aPos !== bPos) return aPos - bPos
    return compareHabitNames(a, b)
  })
}

function normalizePosition(value) {
  if (value == null || value === '') return null
  const position = Number(value)
  return Number.isInteger(position) ? position : null
}

function withDefaultStatus(row) {
  return {
    ...row,
    status: row?.status ?? HABIT_STATUS.ACTIF,
    position: normalizePosition(row?.position),
  }
}

function normalizeJoursActifs(frequence, joursActifs) {
  const raw = Array.isArray(joursActifs)
    ? [...new Set(joursActifs.map((n) => Number(n)).filter((n) => Number.isInteger(n)))]
    : []

  if (frequence === HABIT_FREQUENCY.DAILY) {
    return [...HABIT_ALL_WEEKDAY_IDS]
  }

  if (frequence === HABIT_FREQUENCY.WEEKLY) {
    const days = raw.filter((n) => n >= 1 && n <= 7)
    if (!days.length) {
      throw new Error('Sélectionne au moins un jour de la semaine.')
    }
    return days.sort((a, b) => a - b)
  }

  if (frequence === HABIT_FREQUENCY.MONTHLY) {
    const days = raw.filter((n) => n >= 1 && n <= 31)
    if (!days.length) {
      throw new Error('Sélectionne au moins un jour du mois.')
    }
    return days.sort((a, b) => a - b)
  }

  return raw
}

function normalizeHabitPayload(payload) {
  const nom = (payload.nom || '').trim()
  const description = (payload.description || '').trim() || null
  const iconeRaw = (payload.icone ?? '').trim()
  const icone = iconeRaw || null
  const couleur = (payload.couleur || '').trim() || '#ad81be'
  const type_valeur = normalizeHabitValueType(payload.type_valeur)
  const unite =
    type_valeur === HABIT_VALUE_TYPE.BOOLEAN ? null : (payload.unite || '').trim() || null
  const frequence = payload.frequence
  const date_debut = (payload.date_debut || '').trim()

  if (!nom) {
    throw new Error('Indique un nom pour l’habitude.')
  }
  if (!Object.values(HABIT_VALUE_TYPE).includes(type_valeur)) {
    throw new Error('Choisis un type de mesure.')
  }
  if (!Object.values(HABIT_FREQUENCY).includes(frequence)) {
    throw new Error('Choisis une fréquence.')
  }
  if (!date_debut) {
    throw new Error('Indique une date de début.')
  }

  const jours_actifs = normalizeJoursActifs(frequence, payload.jours_actifs)

  return {
    nom,
    description,
    icone,
    couleur,
    type_valeur,
    unite,
    frequence,
    jours_actifs,
    date_debut,
  }
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {{ status?: string|null, includeAll?: boolean }} [options]
 */
export async function listHabits(supabase, userId, options = {}) {
  const { status = HABIT_STATUS.ACTIF, includeAll = false } = options

  const columns = [HABIT_COLUMNS, HABIT_COLUMNS_NO_POSITION, HABIT_COLUMNS_LEGACY]
  let data = null
  let error = null

  for (const select of columns) {
    let query = supabase.from(TABLE).select(select).eq('user_id', userId)
    if (!includeAll && status && select !== HABIT_COLUMNS_LEGACY) {
      query = query.eq('status', status)
    }
    const result = await query
    data = result.data
    error = result.error
    if (!error) break
    const missingPosition = isMissingPositionColumn(error)
    const missingStatus = isMissingStatusColumn(error)
    if (!missingPosition && !missingStatus) break
    if (select === HABIT_COLUMNS_LEGACY) break
  }

  if (error) throw error

  return sortHabits((data ?? []).map(withDefaultStatus))
}

export async function listArchivedHabits(supabase, userId) {
  return listHabits(supabase, userId, { status: HABIT_STATUS.ARCHIVE })
}

export async function countArchivedHabits(supabase, userId) {
  const { count, error } = await supabase
    .from(TABLE)
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('status', HABIT_STATUS.ARCHIVE)

  if (error) {
    if (isMissingStatusColumn(error)) return 0
    throw error
  }

  return count ?? 0
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 */
export async function createHabit(supabase, userId, payload) {
  if (!userId) {
    throw new Error('Utilisateur non connecté.')
  }

  const row = normalizeHabitPayload(payload)
  const position = await nextCustomPosition(supabase, userId)

  const insertRow = {
    user_id: userId,
    status: HABIT_STATUS.ACTIF,
    ...row,
    ...(position == null ? {} : { position }),
  }

  let result = await supabase.from(TABLE).insert(insertRow).select(HABIT_COLUMNS).single()

  if (result.error && isMissingPositionColumn(result.error)) {
    result = await supabase
      .from(TABLE)
      .insert(insertRow)
      .select(HABIT_COLUMNS_NO_POSITION)
      .single()
  }

  if (result.error && isMissingStatusColumn(result.error)) {
    const { status: _status, ...withoutStatus } = insertRow
    result = await supabase.from(TABLE).insert(withoutStatus).select(HABIT_COLUMNS_LEGACY).single()
  }

  if (result.error) throw result.error
  if (!result.data?.id) {
    throw new Error('INSERT habits : aucune ligne créée (vérifie la policy RLS INSERT).')
  }

  return withDefaultStatus(result.data)
}

export async function updateHabit(supabase, userId, habitId, payload) {
  if (!userId || !habitId) {
    throw new Error('Habitude introuvable.')
  }

  const row = normalizeHabitPayload(payload)

  let result = await supabase
    .from(TABLE)
    .update(row)
    .eq('id', habitId)
    .eq('user_id', userId)
    .select(HABIT_COLUMNS)
    .single()

  if (result.error && isMissingPositionColumn(result.error)) {
    result = await supabase
      .from(TABLE)
      .update(row)
      .eq('id', habitId)
      .eq('user_id', userId)
      .select(HABIT_COLUMNS_NO_POSITION)
      .single()
  }

  if (result.error && isMissingStatusColumn(result.error)) {
    result = await supabase
      .from(TABLE)
      .update(row)
      .eq('id', habitId)
      .eq('user_id', userId)
      .select(HABIT_COLUMNS_LEGACY)
      .single()
  }

  if (result.error) throw result.error
  return withDefaultStatus(result.data)
}

/**
 * Enregistre l’ordre des onglets (0 = premier). Synchronisé via Supabase.
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string[]} orderedIds
 */
export async function reorderHabits(supabase, userId, orderedIds) {
  const ids = [...new Set((orderedIds ?? []).filter(Boolean))]
  if (!userId || !ids.length) return

  const results = await Promise.all(
    ids.map((id, index) =>
      supabase.from(TABLE).update({ position: index }).eq('id', id).eq('user_id', userId),
    ),
  )

  const missing = results.find((result) => isMissingPositionColumn(result.error))
  if (missing) throw new Error(MISSING_POSITION_MESSAGE)

  const failed = results.find((result) => result.error)
  if (failed?.error) throw failed.error
}

export async function deleteHabit(supabase, userId, habitId) {
  if (!userId || !habitId) return

  const { error } = await supabase.from(TABLE).delete().eq('id', habitId).eq('user_id', userId)

  if (error) throw error
}

export async function deleteHabits(supabase, userId, habitIds) {
  const ids = [...new Set((habitIds ?? []).filter(Boolean))]
  if (!userId || !ids.length) return

  const { error } = await supabase.from(TABLE).delete().eq('user_id', userId).in('id', ids)

  if (error) throw error
}

export async function setHabitsStatus(supabase, userId, habitIds, status) {
  const ids = [...new Set((habitIds ?? []).filter(Boolean))]
  if (!userId || !ids.length) return
  if (!Object.values(HABIT_STATUS).includes(status)) {
    throw new Error('Statut d’habitude invalide.')
  }

  const { error } = await supabase
    .from(TABLE)
    .update({ status })
    .eq('user_id', userId)
    .in('id', ids)

  if (error) {
    if (isMissingStatusColumn(error)) {
      throw new Error(
        'Colonne status absente. Exécute scripts/migrate-habits-status.sql dans Supabase.',
      )
    }
    throw error
  }
}

async function nextCustomPosition(supabase, userId) {
  const { data, error } = await supabase
    .from(TABLE)
    .select('position')
    .eq('user_id', userId)
    .eq('status', HABIT_STATUS.ACTIF)
    .not('position', 'is', null)
    .order('position', { ascending: false })
    .limit(1)

  if (error) {
    if (isMissingPositionColumn(error) || isMissingStatusColumn(error)) return null
    throw error
  }

  const current = normalizePosition(data?.[0]?.position)
  return current == null ? null : current + 1
}

async function clearHabitPositions(supabase, userId, habitIds) {
  const ids = [...new Set((habitIds ?? []).filter(Boolean))]
  if (!userId || !ids.length) return
  const { error } = await supabase
    .from(TABLE)
    .update({ position: null })
    .eq('user_id', userId)
    .in('id', ids)
  if (error && !isMissingPositionColumn(error)) throw error
}

async function appendHabitsToCustomOrder(supabase, userId, habitIds) {
  const ids = [...new Set((habitIds ?? []).filter(Boolean))]
  if (!userId || !ids.length) return

  const { data, error } = await supabase
    .from(TABLE)
    .select('id, position')
    .eq('user_id', userId)
    .eq('status', HABIT_STATUS.ACTIF)

  if (error) {
    if (isMissingPositionColumn(error) || isMissingStatusColumn(error)) return
    throw error
  }

  const rows = data ?? []
  const hasCustomOrder = rows.some((row) => normalizePosition(row.position) != null)
  if (!hasCustomOrder) return

  let next =
    Math.max(-1, ...rows.map((row) => normalizePosition(row.position) ?? -1)) + 1

  for (const id of ids) {
    const { error: updateError } = await supabase
      .from(TABLE)
      .update({ position: next })
      .eq('id', id)
      .eq('user_id', userId)
    if (updateError) {
      if (isMissingPositionColumn(updateError)) return
      throw updateError
    }
    next += 1
  }
}

export async function archiveHabits(supabase, userId, habitIds) {
  await setHabitsStatus(supabase, userId, habitIds, HABIT_STATUS.ARCHIVE)
  await clearHabitPositions(supabase, userId, habitIds)
}

export async function unarchiveHabits(supabase, userId, habitIds) {
  await setHabitsStatus(supabase, userId, habitIds, HABIT_STATUS.ACTIF)
  await appendHabitsToCustomOrder(supabase, userId, habitIds)
}
