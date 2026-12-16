import { normalizeDateISO } from './todoCalendar.js'

export const TODO_STEP_LIMIT = 30

/**
 * @param {Array<{ todo_item_id?: string, id?: string, nom?: string, sort_order?: number }>|null|undefined} rows
 * @returns {Map<string, Array<{ id: string, nom: string, sort_order: number }>>}
 */
export function groupTodoSteps(rows) {
  const map = new Map()
  for (const row of rows ?? []) {
    if (!row?.todo_item_id || !row.id) continue
    const nom = String(row.nom ?? '').trim()
    if (!nom) continue
    const list = map.get(row.todo_item_id) ?? []
    list.push({
      id: row.id,
      nom,
      sort_order: Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : list.length,
    })
    map.set(row.todo_item_id, list)
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.sort_order - b.sort_order || a.nom.localeCompare(b.nom, 'fr'))
  }
  return map
}

/**
 * @param {Array<{ step_id?: string, completion_date?: string }>|null|undefined} rows
 * @returns {Set<string>}
 */
export function buildStepDoneKeySet(rows) {
  const keys = new Set()
  for (const row of rows ?? []) {
    const date = normalizeDateISO(row?.completion_date)
    if (!row?.step_id || !date) continue
    keys.add(`${row.step_id}:${date}`)
  }
  return keys
}

/**
 * @param {object[]} items
 * @param {Map<string, Array<{ id: string, nom: string, sort_order: number }>>} grouped
 */
/**
 * @template T
 * @param {T[]} list
 * @param {number} from
 * @param {number} to
 * @returns {T[]}
 */
export function moveListItem(list, from, to) {
  if (!Array.isArray(list) || from === to) return list
  if (from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}

export function attachTodoSteps(items, grouped) {
  return (items ?? []).map((item) => {
    const steps = grouped?.get(item.id) ?? []
    if (!steps.length) return { ...item, steps: [] }
    return { ...item, steps }
  })
}

/**
 * @param {Array<{ id?: string|null, nom?: string }>|null|undefined} steps
 */
export function normalizeTodoStepDrafts(steps) {
  const cleaned = []
  for (const step of steps ?? []) {
    const nom = String(step?.nom ?? '').trim()
    if (!nom) continue
    cleaned.push({
      id: step?.id ? String(step.id) : null,
      nom: nom.slice(0, 120),
    })
  }
  return cleaned.slice(0, TODO_STEP_LIMIT)
}
