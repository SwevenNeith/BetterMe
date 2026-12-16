import { getTodoOccurrenceKeyDate } from '../../utils/todo/todoCalendar.js'
import { setTodoCompletionForDate } from './todoItems.js'

const STEPS_TABLE = 'todo_item_steps'
const COMPLETIONS_TABLE = 'todo_item_step_completions'

const MISSING_TABLE_MESSAGE =
  'Les étapes de tâches ne sont pas encore en base. Exécute scripts/migrate-todo-item-steps.sql dans l’éditeur SQL Supabase.'

function isMissingStepsTable(error) {
  const msg = String(error?.message ?? '')
  const code = String(error?.code ?? '')
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('todo_item_steps') ||
    msg.includes('todo_item_step_completions')
  )
}

function throwStepsError(error) {
  if (isMissingStepsTable(error)) {
    throw new Error(MISSING_TABLE_MESSAGE)
  }
  throw error
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 */
export async function listTodoSteps(supabase, userId) {
  const { data, error } = await supabase
    .from(STEPS_TABLE)
    .select('id, todo_item_id, nom, sort_order')
    .eq('user_id', userId)
    .order('sort_order', { ascending: true })

  if (error) {
    if (isMissingStepsTable(error)) return []
    throw error
  }
  return data ?? []
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} startISO
 * @param {string} endISO
 */
export async function listTodoStepCompletionsInRange(supabase, userId, startISO, endISO) {
  const { data, error } = await supabase
    .from(COMPLETIONS_TABLE)
    .select('step_id, completion_date')
    .eq('user_id', userId)
    .gte('completion_date', startISO)
    .lte('completion_date', endISO)

  if (error) {
    if (isMissingStepsTable(error)) return []
    throw error
  }
  return data ?? []
}

/**
 * Remplace la liste d’étapes d’une tâche. Les coches des étapes conservées restent.
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string} todoItemId
 * @param {Array<{ id?: string|null, nom?: string }>} steps
 */
export async function saveTodoSteps(supabase, userId, todoItemId, steps) {
  if (!userId || !todoItemId) return

  const cleaned = []
  for (const step of steps ?? []) {
    const nom = String(step?.nom ?? '').trim()
    if (!nom) continue
    cleaned.push({ id: step?.id ? String(step.id) : null, nom: nom.slice(0, 120) })
  }
  if (cleaned.length > 30) {
    throw new Error('30 étapes maximum par tâche.')
  }

  const existingResult = await supabase
    .from(STEPS_TABLE)
    .select('id')
    .eq('user_id', userId)
    .eq('todo_item_id', todoItemId)

  if (existingResult.error) throwStepsError(existingResult.error)
  const existingIds = new Set((existingResult.data ?? []).map((row) => row.id))
  const keepIds = new Set(cleaned.map((step) => step.id).filter((id) => id && existingIds.has(id)))
  const removeIds = [...existingIds].filter((id) => !keepIds.has(id))

  if (removeIds.length) {
    const removed = await supabase
      .from(STEPS_TABLE)
      .delete()
      .eq('user_id', userId)
      .in('id', removeIds)
    if (removed.error) throwStepsError(removed.error)
  }

  for (let index = 0; index < cleaned.length; index += 1) {
    const step = cleaned[index]
    if (step.id && existingIds.has(step.id)) {
      const updated = await supabase
        .from(STEPS_TABLE)
        .update({ nom: step.nom, sort_order: index })
        .eq('id', step.id)
        .eq('user_id', userId)
      if (updated.error) throwStepsError(updated.error)
      continue
    }
    const inserted = await supabase.from(STEPS_TABLE).insert({
      user_id: userId,
      todo_item_id: todoItemId,
      nom: step.nom,
      sort_order: index,
    })
    if (inserted.error) throwStepsError(inserted.error)
  }
}

/**
 * Coche ou décoche une étape, puis aligne la tâche parente (faite seulement si toutes les étapes le sont).
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {object} item
 * @param {string} stepId
 * @param {string} dateISO
 * @param {boolean} done
 */
export async function setTodoStepDone(supabase, userId, item, stepId, dateISO, done) {
  if (!userId || !item?.id || !stepId) return

  const date = getTodoOccurrenceKeyDate(item, dateISO)
  if (!date) {
    throw new Error('Date d’occurrence invalide pour cette étape.')
  }

  if (done) {
    const { error } = await supabase.from(COMPLETIONS_TABLE).upsert(
      {
        user_id: userId,
        step_id: stepId,
        completion_date: date,
      },
      { onConflict: 'step_id,completion_date' },
    )
    if (error) throwStepsError(error)
  } else {
    const { error } = await supabase
      .from(COMPLETIONS_TABLE)
      .delete()
      .eq('user_id', userId)
      .eq('step_id', stepId)
      .eq('completion_date', date)
    if (error) throwStepsError(error)
  }

  const stepIds = (item.steps ?? []).map((step) => step.id).filter(Boolean)
  let doneCount = 0
  if (stepIds.length) {
    const { data, error } = await supabase
      .from(COMPLETIONS_TABLE)
      .select('step_id')
      .eq('user_id', userId)
      .eq('completion_date', date)
      .in('step_id', stepIds)
    if (error) throwStepsError(error)
    const doneIds = new Set((data ?? []).map((row) => row.step_id))
    doneCount = stepIds.filter((id) => doneIds.has(id)).length
  }

  const allDone = stepIds.length > 0 && doneCount === stepIds.length
  await setTodoCompletionForDate(
    supabase,
    userId,
    { ...item, quantite_cible: null },
    dateISO,
    allDone,
  )
}
