<script setup>
import { computed, ref, watch } from 'vue'
import { supabase } from '../../lib/supabase.js'
import {
  BATTERY_ENTRY_KINDS,
  BATTERY_SOURCE_TYPES,
} from '../../constants/battery/battery.js'
import {
  addBatteryEntry,
  deleteBatteryEntry,
  listBatteryHistory,
  updateBatteryEntry,
} from '../../services/battery/batteryDays.js'
import { isHobbiesCategory } from '../../services/battery/batteryPlanToEdt.js'
import { wouldCreateImplicationCycle } from '../../utils/battery/batteryImplications.js'
import { ensureTimetableCategory } from '../../services/timetable/timetableEvents.js'
import { deleteTimetableEvent } from '../../services/todo/todoTimetableLink.js'
import { useTimetableCacheStore } from '../../stores/timetableCache.js'
import { addDaysISO } from '../../utils/habit/habitCalendar.js'
import { normalizeHhMm, validatePlannedSlot } from '../../utils/battery/batteryTime.js'
import {
  defaultPlanWeekMonday,
  slotEndFromStart,
  weekDayIsos,
} from '../../utils/battery/weekPlan.js'

defineOptions({ name: 'BatteryWeekPlanner' })

const props = defineProps({
  open: { type: Boolean, default: false },
  userId: { type: String, default: '' },
  activities: { type: Array, default: () => [] },
  categories: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'planned'])

const HOUR_START = 7
const HOUR_END = 22
const HOUR_PX = 34
const BLOCK_GAP_PX = 3
const hours = Array.from({ length: HOUR_END - HOUR_START + 1 }, (_, index) => HOUR_START + index)

const SUGGEST_LIMIT = 12
const SEARCH_LIMIT = 16

const search = ref('')
const dragging = ref(false)
const linkQuery = ref('')
const confirmDelete = ref(false)
const customCategoryName = ref('')
const weekMonday = ref(defaultPlanWeekMonday())
const blocks = ref([])
/** Entrées prévues de la semaine, y compris les implications sans horaire. */
const plannedEntries = ref([])
/** @type {import('vue').Ref<Record<string, number>>} */
const usageCount = ref({})
const loadingWeek = ref(false)
const saving = ref(false)
const errorMessage = ref('')
/** @type {import('vue').Ref<null | {
 *   label: string,
 *   activity: object | null,
 *   dayIso: string,
 *   start: string,
 *   end: string,
 *   categoryName: string,
 * }>} */
const draft = ref(null)

const weekDays = computed(() =>
  weekDayIsos(weekMonday.value).map((iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    const date = new Date(y, m - 1, d)
    return {
      iso,
      label: date.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }),
    }
  }),
)

const weekTitle = computed(() => {
  const first = weekDays.value[0]?.iso
  const last = weekDays.value[6]?.iso
  if (!first || !last) return ''
  const fmt = (iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
    })
  }
  return `${fmt(first)} – ${fmt(last)}`
})

const searchQuery = computed(() => search.value.trim())

const matchingActivities = computed(() => {
  const q = searchQuery.value.toLowerCase()
  const counts = usageCount.value
  const list = props.activities.filter((activity) => {
    if (!q) return true
    return String(activity.name || '').toLowerCase().includes(q)
  })
  list.sort((a, b) => {
    const diff = (counts[b.id] || 0) - (counts[a.id] || 0)
    if (diff) return diff
    return String(a.name || '').localeCompare(String(b.name || ''), 'fr')
  })
  return list.slice(0, q ? SEARCH_LIMIT : SUGGEST_LIMIT)
})

const showCustomChip = computed(() => {
  const q = searchQuery.value.toLowerCase()
  if (!q) return false
  return !props.activities.some((activity) => String(activity.name || '').trim().toLowerCase() === q)
})

const draftChildren = computed(() => {
  const parentId = draft.value?.id
  if (!parentId) return []
  return plannedEntries.value.filter((entry) => entry.implied_by_entry_id === parentId)
})

const linkQueryText = computed(() => linkQuery.value.trim())

const linkSuggestions = computed(() => {
  const q = linkQueryText.value.toLowerCase()
  const taken = new Set(draftChildren.value.map((entry) => entry.activity_id).filter(Boolean))
  if (draft.value?.activity?.id) taken.add(draft.value.activity.id)
  return props.activities
    .filter((activity) => !taken.has(activity.id))
    .filter((activity) => !q || String(activity.name || '').toLowerCase().includes(q))
    .slice(0, 6)
})

const showCustomLink = computed(() => {
  const q = linkQueryText.value.toLowerCase()
  if (!q || !draft.value?.id) return false
  return !props.activities.some((activity) => String(activity.name || '').trim().toLowerCase() === q)
})

const gridHeight = computed(() => hours.length * HOUR_PX)

function categoryOf(categoryId) {
  if (!categoryId) return null
  return props.categories.find((cat) => cat.id === categoryId) || null
}

function categoryByName(name) {
  const key = String(name || '').trim().toLowerCase()
  if (!key) return null
  return props.categories.find((cat) => String(cat.name || '').trim().toLowerCase() === key) || null
}

function categoryNameOf(activity) {
  return categoryOf(activity?.category_id)?.name || ''
}

function paintVars(color) {
  const raw = String(color || '').trim()
  const match = raw.match(/hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i)
  if (match) {
    const h = match[1]
    const s = Math.min(78, Number(match[2]))
    const l = Number(match[3])
    return {
      '--cat-h': h,
      '--cat-s': `${s}%`,
      '--cat-bg': `hsla(${h}, ${s}%, ${l}%, 0.34)`,
      '--cat': `hsl(${h}, ${s}%, ${Math.max(46, Math.min(58, l))}%)`,
      '--cat-ink': `hsl(${h}, ${Math.min(62, s)}%, 24%)`,
      '--cat-ink-dark': `hsl(${h}, 42%, 90%)`,
    }
  }
  if (raw) {
    return {
      '--cat-bg': `${raw}55`,
      '--cat': raw,
      '--cat-ink': '#2c3e50',
      '--cat-ink-dark': '#f4eef8',
    }
  }
  return {}
}

function chipStyle(activity) {
  return paintVars(categoryOf(activity?.category_id)?.color)
}

function pillStyle(cat, activeName) {
  if (!cat) return {}
  const color = cat.color || '#d5b5ea'
  const active =
    String(activeName || '').trim().toLowerCase() === String(cat.name || '').trim().toLowerCase()
  const bg = String(color).startsWith('hsl')
    ? color.replace(/hsl/i, 'hsla').replace(')', active ? ', 0.35)' : ', 0.15)')
    : active
      ? `${color}59`
      : `${color}26`
  return {
    backgroundColor: bg,
    color,
    border: `2px solid ${active ? color : 'transparent'}`,
    boxShadow: active ? `0 0 10px ${color}40` : 'none',
  }
}

function colorForBlock(block) {
  if (!block) return ''
  if (block.color) return block.color
  return (
    categoryOf(block.activity?.category_id)?.color ||
    categoryByName(block.categoryName)?.color ||
    ''
  )
}

function defaultCategoryName() {
  return props.categories[0]?.name || ''
}

const customCategoryColor = computed(
  () => categoryByName(customCategoryName.value)?.color || '',
)

function swatchStyle(name) {
  const color = categoryByName(name)?.color || ''
  return color ? { background: color } : {}
}

function resetPlanner() {
  search.value = ''
  linkQuery.value = ''
  confirmDelete.value = false
  customCategoryName.value = defaultCategoryName()
  draft.value = null
  errorMessage.value = ''
  weekMonday.value = defaultPlanWeekMonday()
}

function shiftWeek(delta) {
  weekMonday.value = addDaysISO(weekMonday.value, delta * 7)
  draft.value = null
}

/** Repli si le navigateur ne relit pas le type personnalisé au drop. */
let draggingPayload = null

function onDragStart(event, payload) {
  dragging.value = true
  draggingPayload = payload
  event.dataTransfer.effectAllowed = 'copy'
  event.dataTransfer.setData('application/x-betterme-week-plan', JSON.stringify(payload))
  event.dataTransfer.setData('text/plain', payload.label)
}

function onDragEnd() {
  dragging.value = false
  draggingPayload = null
}

function readDropPayload(event) {
  const raw = event.dataTransfer?.getData('application/x-betterme-week-plan')
  if (!raw) return draggingPayload
  try {
    return JSON.parse(raw)
  } catch {
    return draggingPayload
  }
}

function placeDraft(dayIso, hour, payload) {
  if (!payload?.label) return
  const start = `${String(hour).padStart(2, '0')}:00`
  const activity = payload.activityId
    ? props.activities.find((item) => item.id === payload.activityId) || null
    : null
  const duration = activity?.default_all_day ? 60 : activity?.default_duration_minutes
  const chosenCategory = String(payload.categoryName || customCategoryName.value || '').trim()
  draft.value = {
    label: payload.label,
    activity,
    dayIso,
    start,
    end: slotEndFromStart(start, duration) || '10:00',
    categoryName: categoryNameOf(activity) || chosenCategory || defaultCategoryName(),
  }
  errorMessage.value = ''
}

function onDrop(dayIso, hour, event) {
  const payload = readDropPayload(event)
  dragging.value = false
  draggingPayload = null
  if (!payload) return
  placeDraft(dayIso, hour, payload)
}

function onDropColumn(dayIso, event) {
  const column = event.currentTarget
  const rect = column?.getBoundingClientRect?.()
  const y = rect ? event.clientY - rect.top : 0
  const index = Math.min(hours.length - 1, Math.max(0, Math.floor(y / HOUR_PX)))
  onDrop(dayIso, hours[index], event)
}

async function onDropHobby(dayIso, event) {
  const payload = readDropPayload(event)
  dragging.value = false
  draggingPayload = null
  if (!payload?.label || saving.value || !props.userId) return
  if (!payloadIsHobby(payload)) {
    errorMessage.value = 'Seuls les hobbies se planifient sans horaire. Pour le reste, dépose l’activité sur une heure.'
    return
  }
  const already = hobbiesForDay(dayIso).some((entry) => {
    if (payload.activityId) return entry.activity_id === payload.activityId
    return String(entry.label || '').trim().toLowerCase() === payload.label.trim().toLowerCase()
  })
  if (already) {
    errorMessage.value = `« ${payload.label} » est déjà prévu ce jour-là, sans horaire.`
    return
  }
  const activity = payload.activityId
    ? props.activities.find((item) => item.id === payload.activityId) || null
    : null
  saving.value = true
  errorMessage.value = ''
  try {
    /** @type {Record<string, unknown>} */
    const body = {
      label: payload.label,
      cost: activity?.default_cost ?? 1,
      kind: BATTERY_ENTRY_KINDS.PLANNED,
      activity_id: activity?.id || null,
      priority: activity?.priority,
    }
    if (!activity?.category_id) body.category_name = 'Hobbies'
    await addBatteryEntry(supabase, props.userId, dayIso, body)
    useTimetableCacheStore().$patch({ isValid: false })
    emit('planned', `« ${payload.label} » ajouté le ${dayLabelOf(dayIso)}, sans horaire.`)
    await loadWeek()
  } catch (err) {
    console.error(err)
    errorMessage.value = err?.message || 'Impossible de planifier ce hobby.'
  } finally {
    saving.value = false
  }
}

async function loadUsage() {
  if (!props.userId) return
  const { data, error } = await supabase
    .from('battery_day_entries')
    .select('activity_id')
    .eq('user_id', props.userId)
    .in('kind', [BATTERY_ENTRY_KINDS.PLANNED, BATTERY_ENTRY_KINDS.ACTUAL])
    .not('activity_id', 'is', null)
    .order('created_at', { ascending: false })
    .limit(800)
  if (error) {
    console.error(error)
    return
  }
  /** @type {Record<string, number>} */
  const counts = {}
  for (const row of data || []) {
    const id = row.activity_id
    if (!id) continue
    counts[id] = (counts[id] || 0) + 1
  }
  usageCount.value = counts
}

async function loadWeek() {
  if (!props.open || !props.userId) return
  loadingWeek.value = true
  try {
    const sunday = addDaysISO(weekMonday.value, 6)
    const history = await listBatteryHistory(supabase, props.userId, {
      from: weekMonday.value,
      to: sunday,
    })
    const planned = []
    const next = []
    for (const day of history) {
      const dayIso = String(day.day_date).slice(0, 10)
      for (const entry of day.entries || []) {
        if (entry.kind !== BATTERY_ENTRY_KINDS.PLANNED) continue
        const start = normalizeHhMm(entry.planned_start)
        const end = normalizeHhMm(entry.planned_end)
        planned.push({
          id: entry.id,
          dayIso,
          label: entry.label,
          activity_id: entry.activity_id || null,
          implied_by_entry_id: entry.implied_by_entry_id || null,
          edtCategoryId: entry.edt_category_id || null,
          sourceType: entry.source_type || null,
          sourceId: entry.source_id || null,
          start,
          end,
        })
        if (!start || !end) continue
        const activity = props.activities.find((item) => item.id === entry.activity_id)
        next.push({
          id: entry.id,
          dayIso,
          label: entry.label,
          start,
          end,
          activityId: entry.activity_id || null,
          edtCategoryId: entry.edt_category_id || null,
          sourceType: entry.source_type || null,
          sourceId: entry.source_id || null,
          color: categoryOf(activity?.category_id)?.color || categoryOf(entry.edt_category_id)?.color || '',
        })
      }
    }
    plannedEntries.value = planned
    blocks.value = next
  } catch (err) {
    console.error(err)
    errorMessage.value = err?.message || 'Impossible de charger la semaine.'
  } finally {
    loadingWeek.value = false
  }
}

function minutesOf(hhmm) {
  const value = normalizeHhMm(hhmm)
  if (!value) return null
  const [h, m] = value.split(':').map(Number)
  return h * 60 + m
}

function shownBlock(block) {
  if (draft.value?.id !== block.id) return block
  return {
    ...block,
    label: draft.value.label,
    start: draft.value.start,
    end: draft.value.end,
    color: categoryByName(draft.value.categoryName)?.color || block.color,
  }
}

function implicationCount(entryId) {
  return plannedEntries.value.filter(
    (entry) => entry.implied_by_entry_id === entryId && (!entry.start || !entry.end),
  ).length
}

function categoryIsHobby(category) {
  return isHobbiesCategory(category, props.categories)
}

function payloadIsHobby(payload) {
  if (!payload) return false
  if (payload.activityId) {
    const activity = props.activities.find((item) => item.id === payload.activityId)
    return categoryIsHobby(categoryOf(activity?.category_id))
  }
  return isHobbiesCategory({ name: payload.categoryName }, props.categories)
}

function isHobbyEntry(entry) {
  const activity = entry.activity_id
    ? props.activities.find((item) => item.id === entry.activity_id)
    : null
  if (categoryIsHobby(categoryOf(activity?.category_id))) return true
  return categoryIsHobby(categoryOf(entry.edtCategoryId))
}

function hobbyColor(entry) {
  const activity = props.activities.find((item) => item.id === entry.activity_id)
  return categoryOf(activity?.category_id)?.color || categoryOf(entry.edtCategoryId)?.color || ''
}

function hobbiesForDay(dayIso) {
  return plannedEntries.value.filter(
    (entry) =>
      entry.dayIso === dayIso &&
      !entry.implied_by_entry_id &&
      !entry.start &&
      !entry.end &&
      isHobbyEntry(entry),
  )
}

function openBlock(block) {
  const activity = block.activityId
    ? props.activities.find((item) => item.id === block.activityId) || null
    : null
  draft.value = {
    id: block.id,
    label: block.label,
    activity,
    dayIso: block.dayIso,
    start: block.start,
    end: block.end,
    categoryName:
      categoryNameOf(activity) || categoryOf(block.edtCategoryId)?.name || defaultCategoryName(),
    sourceType: block.sourceType || null,
    sourceId: block.sourceId || null,
  }
  linkQuery.value = ''
  confirmDelete.value = false
  errorMessage.value = ''
}

function dayLabelOf(dayIso) {
  const [y, m, d] = dayIso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

function blockStyle(block, heightPx) {
  const startMin = minutesOf(block.start)
  const endMin = minutesOf(block.end)
  const paint = paintVars(colorForBlock(block))
  if (startMin == null || endMin == null) return paint
  const span = endMin > startMin ? endMin - startMin : 60
  const top = ((startMin - HOUR_START * 60) / 60) * HOUR_PX
  const height = heightPx ?? Math.max(12, (span / 60) * HOUR_PX - BLOCK_GAP_PX)
  return {
    ...paint,
    top: `${Math.max(0, top)}px`,
    height: `${Math.max(0, height)}px`,
  }
}

function laidOutHeight(start, end, nextStart) {
  const spanPx = ((end - start) / 60) * HOUR_PX
  let height = spanPx - BLOCK_GAP_PX
  if (nextStart != null && nextStart > start) {
    const maxH = ((nextStart - start) / 60) * HOUR_PX - BLOCK_GAP_PX
    height = Math.min(height, maxH)
  }
  return Math.max(0, height)
}

function layoutDay(dayIso) {
  const items = blocks.value
    .filter((item) => item.dayIso === dayIso)
    .map((item) => shownBlock(item))
  if (draft.value?.dayIso === dayIso && !draft.value.id) {
    items.push({ ...draft.value, id: 'draft' })
  }

  const mapped = []
  for (const block of items) {
    const start = minutesOf(block.start)
    if (start == null) continue
    const endRaw = minutesOf(block.end)
    const end = endRaw != null && endRaw > start ? endRaw : start + 60
    mapped.push({ block, start, end })
  }
  mapped.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))

  const groups = []
  for (const item of mapped) {
    const group = groups.find((members) =>
      members.some((member) => item.start < member.end && item.end > member.start),
    )
    if (group) group.push(item)
    else groups.push([item])
  }

  const placed = []
  for (const group of groups) {
    const columns = []
    for (const item of group) {
      const column = columns.find(
        (members) => !members.some((member) => item.start < member.end && item.end > member.start),
      )
      if (column) {
        column.push(item)
        item.colIndex = columns.indexOf(column)
      } else {
        columns.push([item])
        item.colIndex = columns.length - 1
      }
    }
    const totalCols = Math.max(1, columns.length)
    for (const column of columns) {
      const sorted = [...column].sort((a, b) => a.start - b.start)
      for (let index = 0; index < sorted.length - 1; index += 1) {
        sorted[index].nextStart = sorted[index + 1].start
      }
    }
    for (const item of group) {
      item.totalCols = totalCols
      placed.push(item)
    }
  }

  const ordered = [...placed].sort((a, b) => a.start - b.start || a.end - b.end)
  for (const item of ordered) {
    const nextBelow = ordered.find((other) => other !== item && other.start >= item.end)
    if (!nextBelow) continue
    item.nextStart =
      item.nextStart == null ? nextBelow.start : Math.min(item.nextStart, nextBelow.start)
  }

  return placed.map((item) => {
    const width = 100 / item.totalCols
    const left = item.colIndex * width
    const height = laidOutHeight(item.start, item.end, item.nextStart)
    return {
      ...item.block,
      compact: height < 24,
      layoutStyle: {
        ...blockStyle(item.block, height),
        left: `calc(${left}% + 1px)`,
        width: `calc(${width}% - 2px)`,
        right: 'auto',
      },
    }
  })
}

async function saveExisting(current) {
  /** @type {Record<string, unknown>} */
  const patch = {
    label: current.label,
    planned_start: current.start,
    planned_end: current.end,
  }
  if (!current.activity?.category_id) {
    const categoryName = String(current.categoryName || '').trim()
    if (!categoryName) {
      errorMessage.value = 'Choisis une catégorie pour cette activité.'
      return
    }
    const ensured = await ensureTimetableCategory(
      supabase,
      props.userId,
      categoryName,
      props.categories,
    )
    if (ensured.category?.id && !String(ensured.category.id).startsWith('temp-')) {
      patch.edt_category_id = ensured.category.id
      if (current.sourceType === BATTERY_SOURCE_TYPES.TIMETABLE && current.sourceId) {
        await supabase
          .from('timetable_events')
          .update({ category: ensured.category.id })
          .eq('id', current.sourceId)
          .eq('user_id', props.userId)
      }
    }
  }
  await updateBatteryEntry(supabase, props.userId, current.id, patch)
  useTimetableCacheStore().$patch({ isValid: false })
  emit(
    'planned',
    `« ${current.label} » mis à jour le ${dayLabelOf(current.dayIso)} (${current.start} – ${current.end}).`,
  )
  draft.value = null
  await loadWeek()
}

async function addImplication(activity) {
  const parent = draft.value
  if (!parent?.id || !props.userId || saving.value) return
  const chosen = activity || null
  const label = String(chosen?.name || linkQuery.value || '').trim()
  if (!label) return
  saving.value = true
  errorMessage.value = ''
  try {
    const existing = plannedEntries.value.find((entry) => {
      if (entry.dayIso !== parent.dayIso || entry.id === parent.id) return false
      if (!entry.start || !entry.end || entry.implied_by_entry_id) return false
      if (chosen?.id) return entry.activity_id === chosen.id
      return String(entry.label || '').trim().toLowerCase() === label.toLowerCase()
    })
    if (existing) {
      if (wouldCreateImplicationCycle(plannedEntries.value, parent.id, existing.id)) {
        errorMessage.value = 'Liaison impossible (cycle).'
        return
      }
      await updateBatteryEntry(supabase, props.userId, existing.id, {
        implied_by_entry_id: parent.id,
      })
    } else {
      await addBatteryEntry(supabase, props.userId, parent.dayIso, {
        label,
        cost: chosen?.default_cost ?? 1,
        kind: BATTERY_ENTRY_KINDS.PLANNED,
        activity_id: chosen?.id || null,
        priority: chosen?.priority,
        implied_by_entry_id: parent.id,
      })
    }
    linkQuery.value = ''
    await loadWeek()
  } catch (err) {
    console.error(err)
    errorMessage.value = err?.message || 'Impossible de lier cette activité.'
  } finally {
    saving.value = false
  }
}

async function removeImplication(entryId) {
  if (!entryId || !props.userId || saving.value) return
  const child = plannedEntries.value.find((entry) => entry.id === entryId)
  saving.value = true
  errorMessage.value = ''
  try {
    if (child?.start && child?.end) {
      await updateBatteryEntry(supabase, props.userId, entryId, { implied_by_entry_id: null })
    } else if (child?.sourceType === BATTERY_SOURCE_TYPES.TIMETABLE && child?.sourceId) {
      await deleteTimetableEvent(supabase, props.userId, child.sourceId)
      useTimetableCacheStore().$patch({ isValid: false })
    } else {
      await deleteBatteryEntry(supabase, props.userId, entryId)
    }
    await loadWeek()
  } catch (err) {
    console.error(err)
    errorMessage.value = err?.message || 'Impossible de retirer cette implication.'
  } finally {
    saving.value = false
  }
}

async function removeHobby(entry) {
  if (!entry?.id || !props.userId || saving.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    if (entry.sourceType === BATTERY_SOURCE_TYPES.TIMETABLE && entry.sourceId) {
      await deleteTimetableEvent(supabase, props.userId, entry.sourceId)
    } else {
      await deleteBatteryEntry(supabase, props.userId, entry.id)
    }
    useTimetableCacheStore().$patch({ isValid: false })
    emit('planned', `« ${entry.label} » retiré de la semaine.`)
    await loadWeek()
  } catch (err) {
    console.error(err)
    errorMessage.value = err?.message || 'Impossible de retirer ce hobby.'
  } finally {
    saving.value = false
  }
}

async function deletePlanned() {
  const current = draft.value
  if (!current?.id || !props.userId || saving.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    if (current.sourceType === BATTERY_SOURCE_TYPES.TIMETABLE && current.sourceId) {
      await deleteTimetableEvent(supabase, props.userId, current.sourceId)
    } else {
      await deleteBatteryEntry(supabase, props.userId, current.id)
    }
    useTimetableCacheStore().$patch({ isValid: false })
    emit('planned', `« ${current.label} » retiré de la semaine.`)
    draft.value = null
    confirmDelete.value = false
    await loadWeek()
  } catch (err) {
    console.error(err)
    errorMessage.value = err?.message || 'Impossible de supprimer cette activité.'
  } finally {
    saving.value = false
  }
}

async function confirmDraft() {
  const current = draft.value
  if (!current || !props.userId || saving.value) return
  const slotError = validatePlannedSlot(current.start, current.end)
  if (slotError) {
    errorMessage.value = slotError
    return
  }
  saving.value = true
  errorMessage.value = ''
  try {
    if (current.id) {
      await saveExisting(current)
      return
    }
    /** @type {Record<string, unknown>} */
    const payload = {
      label: current.label,
      cost: current.activity?.default_cost ?? 1,
      kind: BATTERY_ENTRY_KINDS.PLANNED,
      activity_id: current.activity?.id || null,
      priority: current.activity?.priority,
      planned_start: current.start,
      planned_end: current.end,
    }
    if (!current.activity?.category_id) {
      const categoryName = String(current.categoryName || '').trim()
      if (!categoryName) {
        errorMessage.value = 'Choisis une catégorie pour cette activité.'
        saving.value = false
        return
      }
      payload.category_name = categoryName
    }
    await addBatteryEntry(supabase, props.userId, current.dayIso, payload)
    useTimetableCacheStore().$patch({ isValid: false })
    emit(
      'planned',
      `« ${current.label} » planifié le ${dayLabelOf(current.dayIso)} (${current.start} – ${current.end}).`,
    )
    draft.value = null
    await loadWeek()
  } catch (err) {
    console.error(err)
    errorMessage.value =
      err?.message ||
      (current.id ? 'Impossible d’enregistrer cette activité.' : 'Impossible de planifier cette activité.')
  } finally {
    saving.value = false
  }
}

function closeDraft() {
  if (saving.value) return
  confirmDelete.value = false
  draft.value = null
}

function onKeydown(event) {
  if (!props.open || event.key !== 'Escape' || saving.value) return
  if (confirmDelete.value) {
    confirmDelete.value = false
    return
  }
  if (draft.value) {
    draft.value = null
    return
  }
  emit('close')
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    resetPlanner()
    void loadUsage()
    void loadWeek()
  },
)

watch(weekMonday, () => {
  if (props.open) void loadWeek()
})

watch(
  () => props.categories.map((cat) => `${cat.id}:${cat.name}`).join('|'),
  () => {
    if (!customCategoryName.value) customCategoryName.value = defaultCategoryName()
  },
)
</script>

<template>
  <Teleport to="body">
  <div v-if="open" class="week-plan" role="dialog" aria-modal="true" aria-labelledby="week-plan-title" @keydown="onKeydown">
    <button type="button" class="week-plan__backdrop" aria-label="Fermer" @click="emit('close')" />
    <div class="week-plan__panel">
      <header class="week-plan__header">
        <div>
          <h2 id="week-plan-title" class="week-plan__title">Planifier ma semaine</h2>
          <p class="week-plan__sub">
            Glisse une activité sur un jour et une heure, même si le créneau est déjà pris. Les hobbies se déposent sous le jour, sans horaire.
          </p>
        </div>
        <button type="button" class="week-plan__close" aria-label="Fermer" @click="emit('close')">×</button>
      </header>

      <div class="week-plan__nav">
        <button type="button" class="week-plan__nav-btn" @click="shiftWeek(-1)">←</button>
        <p class="week-plan__range">{{ weekTitle }}</p>
        <button type="button" class="week-plan__nav-btn" @click="shiftWeek(1)">→</button>
      </div>

      <label class="week-plan__search">
        <span class="visually-hidden">Rechercher une activité</span>
        <input
          v-model="search"
          type="search"
          placeholder="Rechercher une activité…"
          aria-label="Rechercher une activité"
        />
      </label>

      <p v-if="!searchQuery" class="week-plan__hint">Les activités que tu planifies et fais le plus</p>
      <div class="week-plan__chips">
        <button
          v-for="activity in matchingActivities"
          :key="activity.id"
          type="button"
          class="week-plan__chip"
          :style="chipStyle(activity)"
          draggable="true"
          :title="activity.name"
          @dragstart="onDragStart($event, { label: activity.name, activityId: activity.id })"
          @dragend="onDragEnd"
        >
          {{ activity.name }}
        </button>
        <p v-if="!matchingActivities.length && !showCustomChip" class="week-plan__empty">
          Aucune activité dans le catalogue.
        </p>
      </div>
      <div v-if="showCustomChip" class="week-plan__custom">
        <button
          type="button"
          class="week-plan__chip week-plan__chip--custom"
          :style="paintVars(customCategoryColor)"
          draggable="true"
          @dragstart="onDragStart($event, { label: searchQuery, activityId: null, categoryName: customCategoryName })"
          @dragend="onDragEnd"
        >
          Glisser « {{ searchQuery }} »
        </button>
        <label class="week-plan__custom-cat">
          <span class="week-plan__cat-label">
            <span class="week-plan__swatch" :style="swatchStyle(customCategoryName)" />
            Catégorie
          </span>
          <input
            v-model="customCategoryName"
            type="text"
            list="week-plan-categories"
            placeholder="Catégorie"
            aria-label="Catégorie de l’activité hors catalogue"
          />
        </label>
      </div>

      <datalist id="week-plan-categories">
        <option v-for="cat in categories" :key="cat.id" :value="cat.name" />
      </datalist>

      <p v-if="errorMessage && !draft" class="week-plan__error" role="alert">{{ errorMessage }}</p>

      <div class="week-plan__grid-scroll">
        <div class="week-plan__grid" :class="{ 'is-dragging': dragging }">
          <div class="week-plan__corner" />
          <div v-for="day in weekDays" :key="day.iso" class="week-plan__day-head">
            {{ day.label }}
          </div>
          <div class="week-plan__hobby-label">Hobbies</div>
          <div
            v-for="day in weekDays"
            :key="`hobby-${day.iso}`"
            class="week-plan__hobby"
            @dragover.prevent
            @drop.prevent="onDropHobby(day.iso, $event)"
          >
            <span
              v-for="hobby in hobbiesForDay(day.iso)"
              :key="hobby.id"
              class="week-plan__hobby-chip"
              :style="paintVars(hobbyColor(hobby))"
            >
              <span>{{ hobby.label }}</span>
              <button
                type="button"
                :disabled="saving"
                :aria-label="`Retirer ${hobby.label}`"
                @click="removeHobby(hobby)"
              >
                ×
              </button>
            </span>
            <span v-if="!hobbiesForDay(day.iso).length" class="week-plan__hobby-hint">Sans horaire</span>
          </div>
          <div class="week-plan__hours">
            <div v-for="hour in hours" :key="hour" class="week-plan__hour" :style="{ height: `${HOUR_PX}px` }">
              {{ String(hour).padStart(2, '0') }}:00
            </div>
          </div>
          <div
            v-for="day in weekDays"
            :key="`col-${day.iso}`"
            class="week-plan__col"
            :style="{ height: `${gridHeight}px` }"
            @dragover.prevent
            @drop.prevent="onDropColumn(day.iso, $event)"
          >
            <div
              v-for="hour in hours"
              :key="`${day.iso}-${hour}`"
              class="week-plan__slot"
              :style="{ height: `${HOUR_PX}px` }"
            />
            <div
              v-for="block in layoutDay(day.iso).filter((item) => item.id !== 'draft')"
              :key="block.id"
              class="week-plan__block"
              :class="{ 'is-selected': draft?.id === block.id, 'is-compact': block.compact }"
              :style="block.layoutStyle"
              role="button"
              tabindex="0"
              :title="`Modifier « ${block.label} » (${block.start}–${block.end})`"
              @dragover.prevent
              @click.stop="openBlock(block)"
              @keydown.enter.prevent="openBlock(block)"
            >
              <strong>{{ block.label }}</strong>
              <span v-if="!block.compact">
                {{ block.start }}–{{ block.end }}
                <template v-if="implicationCount(block.id)">
                  · {{ implicationCount(block.id) }}
                  {{ implicationCount(block.id) > 1 ? 'liées' : 'liée' }}
                </template>
              </span>
            </div>
            <div
              v-for="block in layoutDay(day.iso).filter((item) => item.id === 'draft')"
              :key="`${day.iso}-draft`"
              class="week-plan__block week-plan__block--draft"
              :class="{ 'is-compact': block.compact }"
              :style="block.layoutStyle"
            >
              <strong>{{ block.label }}</strong>
              <span v-if="!block.compact">{{ block.start }}–{{ block.end }}</span>
            </div>
          </div>
        </div>
        <p v-if="loadingWeek" class="week-plan__loading">Chargement de la semaine…</p>
      </div>
    </div>

    <div v-if="draft" class="plan-pop" @mousedown.self="closeDraft">
      <div
        class="plan-pop__card"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="draft.id ? 'plan-pop-edit-title' : 'plan-pop-new-title'"
      >
        <header class="plan-pop__header">
          <div>
            <h3 :id="draft.id ? 'plan-pop-edit-title' : 'plan-pop-new-title'">
              {{ draft.id ? 'Modifier l’activité' : draft.label }}
            </h3>
            <p>{{ dayLabelOf(draft.dayIso) }}</p>
          </div>
          <button type="button" class="plan-pop__close" aria-label="Fermer" :disabled="saving" @click="closeDraft">
            ✕
          </button>
        </header>

        <form class="plan-pop__form" @submit.prevent="confirmDraft">
          <div v-if="draft.id" class="plan-pop__group">
            <label for="plan-pop-name">Titre de l’activité</label>
            <input id="plan-pop-name" v-model="draft.label" type="text" :disabled="saving" required />
          </div>

          <div class="plan-pop__group">
            <label>Créneau horaire</label>
            <div class="plan-pop__times">
              <input v-model="draft.start" type="time" aria-label="Début" :disabled="saving" required />
              <span>à</span>
              <input v-model="draft.end" type="time" aria-label="Fin" :disabled="saving" required />
            </div>
          </div>

          <div v-if="draft.activity?.category_id" class="plan-pop__group">
            <label>Catégorie</label>
            <span
              class="plan-pop__cat-tag"
              :style="pillStyle(categoryOf(draft.activity.category_id), categoryNameOf(draft.activity))"
            >
              {{ categoryOf(draft.activity.category_id)?.icon || '📌' }}
              {{ categoryNameOf(draft.activity) }}
            </span>
          </div>
          <div v-else class="plan-pop__group">
            <label for="plan-pop-category">Catégorie</label>
            <div v-if="categories.length" class="plan-pop__pills">
              <button
                v-for="cat in categories"
                :key="cat.id"
                type="button"
                class="plan-pop__pill"
                :style="pillStyle(cat, draft.categoryName)"
                :disabled="saving"
                @click="draft.categoryName = cat.name"
              >
                <span>{{ cat.icon || '📌' }}</span>
                {{ cat.name }}
              </button>
            </div>
            <input
              id="plan-pop-category"
              v-model="draft.categoryName"
              type="text"
              list="week-plan-categories"
              placeholder="Ou saisis une autre catégorie…"
              :disabled="saving"
            />
          </div>

          <div v-if="draft.id" class="plan-pop__group">
            <label for="plan-pop-link">Implications</label>
            <p class="plan-pop__hint">
              Sans horaire, l’activité reste seulement ici. Si elle a déjà un créneau, elle reste affichée sur la semaine.
            </p>
            <ul v-if="draftChildren.length" class="plan-pop__links">
              <li v-for="child in draftChildren" :key="child.id">
                <span>
                  {{ child.label }}
                  <template v-if="child.start && child.end"> · {{ child.start }}–{{ child.end }}</template>
                </span>
                <button
                  type="button"
                  :disabled="saving"
                  :aria-label="child.start && child.end ? `Détacher ${child.label}` : `Retirer ${child.label}`"
                  @click="removeImplication(child.id)"
                >
                  ×
                </button>
              </li>
            </ul>
            <p v-else class="plan-pop__empty">Aucune implication pour l’instant.</p>
            <div class="plan-pop__linkbox">
              <input
                id="plan-pop-link"
                v-model="linkQuery"
                type="search"
                placeholder="Lier une activité…"
                :disabled="saving"
              />
              <div v-if="linkSuggestions.length || showCustomLink" class="plan-pop__suggest">
                <button
                  v-for="activity in linkSuggestions"
                  :key="activity.id"
                  type="button"
                  :disabled="saving"
                  @click="addImplication(activity)"
                >
                  {{ activity.name }}
                </button>
                <button v-if="showCustomLink" type="button" :disabled="saving" @click="addImplication(null)">
                  Lier « {{ linkQueryText }} »
                </button>
              </div>
            </div>
          </div>

          <p v-if="errorMessage" class="plan-pop__error" role="alert">{{ errorMessage }}</p>

          <div class="plan-pop__actions">
            <button
              v-if="draft.id"
              type="button"
              class="plan-pop__delete"
              :disabled="saving"
              @click="confirmDelete = true"
            >
              Supprimer
            </button>
            <button type="submit" class="plan-pop__save" :disabled="saving">
              {{ saving ? 'Enregistrement…' : draft.id ? 'Enregistrer les modifications' : 'Ajouter à ma semaine' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <div
      v-if="draft && confirmDelete"
      class="plan-pop plan-pop--confirm"
      @mousedown.self="confirmDelete = false"
    >
      <div
        class="plan-pop__confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="plan-pop-delete-title"
      >
        <h3 id="plan-pop-delete-title">Supprimer cette activité ?</h3>
        <p>
          « {{ draft.label }} » sera retirée de la semaine<span v-if="draftChildren.length"
            >, ainsi que {{ draftChildren.length }} implication{{
              draftChildren.length > 1 ? 's' : ''
            }}</span
          >.
        </p>
        <div class="plan-pop__confirm-actions">
          <button type="button" :disabled="saving" @click="confirmDelete = false">Annuler</button>
          <button type="button" class="is-danger" :disabled="saving" @click="deletePlanned">
            {{ saving ? 'Suppression…' : 'Supprimer' }}
          </button>
        </div>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<style scoped>
.week-plan {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: stretch;
  justify-content: center;
  padding: 0.85rem;
  box-sizing: border-box;
}

.week-plan__backdrop {
  position: absolute;
  inset: 0;
  border: 0;
  background: rgba(44, 36, 58, 0.45);
}

.week-plan__panel {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  width: min(76rem, 100%);
  max-height: 100%;
  min-height: 0;
  overflow: hidden;
  padding: 0.9rem 1rem 1rem;
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 18px 48px rgba(44, 36, 58, 0.22);
  box-sizing: border-box;
}

.week-plan__header,
.week-plan__nav {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.week-plan__header > div {
  min-width: 0;
}

.week-plan__close {
  flex: none;
}

.week-plan__title {
  margin: 0;
  font-size: 1.25rem;
  color: #2c3e50;
}

.week-plan__sub,
.week-plan__empty,
.week-plan__loading {
  margin: 0.2rem 0 0;
  color: #6c757d;
  font-size: 0.88rem;
}

.week-plan__close {
  border: 0;
  background: transparent;
  font-size: 1.6rem;
  line-height: 1;
  cursor: pointer;
  color: #6c757d;
}

.week-plan__nav {
  margin: 0.85rem 0;
}

.week-plan__range {
  margin: 0;
  font-weight: 750;
  color: #ad81be;
}

.week-plan__nav-btn {
  border: 1px solid rgba(173, 129, 190, 0.35);
  background: #fff;
  border-radius: 10px;
  min-height: 2.1rem;
  padding: 0 0.7rem;
  cursor: pointer;
  font-weight: 700;
  color: #2c3e50;
}

.week-plan__search input,
.week-plan__custom input {
  width: 100%;
  border: 1px solid rgba(173, 129, 190, 0.35);
  border-radius: 10px;
  min-height: 2.3rem;
  padding: 0 0.7rem;
  font: inherit;
}

.week-plan__hint {
  margin: 0.65rem 0 0;
  font-size: 0.78rem;
  font-weight: 700;
  color: #6d4d86;
}

.week-plan__chips {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  gap: 0.4rem;
  max-height: 5.6rem;
  overflow: auto;
  margin: 0.4rem 0 0.7rem;
}

.week-plan__chip {
  max-width: 14rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border: 1px solid var(--cat, rgba(114, 160, 152, 0.45));
  border-left-width: 4px;
  background: var(--cat-bg, rgba(114, 160, 152, 0.12));
  color: var(--cat-ink, #3d5c56);
  border-radius: 999px;
  padding: 0.38rem 0.75rem;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: grab;
}

.week-plan__chip--custom {
  border-style: dashed;
}

.week-plan__custom {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.65rem;
  margin: 0 0 0.75rem;
}

.week-plan__custom-cat {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 11rem;
  font-size: 0.75rem;
  font-weight: 700;
  color: #5c6670;
}

.week-plan__cat-label {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.week-plan__swatch {
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 999px;
  background: #d5b5ea;
  box-shadow: inset 0 0 0 1px rgba(44, 36, 58, 0.12);
}

.week-plan__error {
  margin: 0 0 0.6rem;
  color: #a93226;
  font-size: 0.88rem;
}

.week-plan__grid-scroll {
  flex: 1 1 auto;
  min-height: 12rem;
  overflow: auto;
  border: 1px solid rgba(213, 181, 234, 0.45);
  border-radius: 14px;
}

.week-plan__grid {
  display: grid;
  grid-template-columns: 3.5rem repeat(7, minmax(0, 1fr));
  width: 100%;
  min-width: 0;
}

.week-plan__corner,
.week-plan__day-head {
  position: sticky;
  top: 0;
  z-index: 4;
  background: #fbf8fd;
  border-bottom: 1px solid rgba(213, 181, 234, 0.45);
  padding: 0.45rem 0.15rem;
  text-align: center;
  font-size: 0.78rem;
  font-weight: 800;
  color: #6d4d86;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.week-plan__hobby-label,
.week-plan__hobby {
  position: sticky;
  top: 2.05rem;
  z-index: 3;
  background: #f7f2fb;
  border-bottom: 1px solid rgba(213, 181, 234, 0.45);
}

.week-plan__hobby-label {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  overflow: hidden;
  padding: 0.25rem 0.25rem 0.25rem 0.1rem;
  font-size: 0.62rem;
  font-weight: 800;
  line-height: 1.1;
  color: #8a6aa3;
  text-align: right;
}

.week-plan__hobby {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  gap: 0.2rem;
  min-height: 2.15rem;
  max-height: 4.6rem;
  overflow: auto;
  padding: 0.25rem;
}

.week-plan__grid.is-dragging .week-plan__hobby {
  background: rgba(173, 129, 190, 0.16);
  outline: 1px dashed rgba(173, 129, 190, 0.7);
  outline-offset: -2px;
}

.week-plan__hobby-hint {
  align-self: center;
  color: #b7a8c4;
  font-size: 0.68rem;
}

.week-plan__hobby-chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  gap: 0.15rem;
  border: 1px solid var(--cat, #ad81be);
  border-left-width: 3px;
  background: var(--cat-bg, rgba(173, 129, 190, 0.2));
  color: var(--cat-ink, #4a2f5c);
  border-radius: 999px;
  padding: 0.05rem 0.15rem 0.05rem 0.4rem;
  font-size: 0.68rem;
  font-weight: 700;
}

.week-plan__hobby-chip > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.week-plan__hobby-chip button {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font: inherit;
  line-height: 1;
  padding: 0.1rem 0.25rem;
}

.week-plan__grid.is-dragging .week-plan__block {
  pointer-events: none;
}

.week-plan__hour {
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding-right: 0.3rem;
  color: #8a9098;
  font-size: 0.68rem;
  box-sizing: border-box;
}

.week-plan__col {
  position: relative;
  border-left: 1px solid rgba(213, 181, 234, 0.28);
}

.week-plan__slot {
  box-sizing: border-box;
  border-top: 1px solid rgba(213, 181, 234, 0.22);
}

.week-plan__slot:hover {
  background: rgba(114, 160, 152, 0.08);
}

.week-plan__block {
  position: absolute;
  left: 2px;
  right: 2px;
  z-index: 1;
  overflow: hidden;
  box-sizing: border-box;
  padding: 0.05rem 0.3rem 0.04rem;
  border-radius: 8px;
  border: 1px solid var(--cat, #ad81be);
  border-left-width: 4px;
  background: var(--cat-bg, rgba(173, 129, 190, 0.28));
  color: var(--cat-ink, #4a2f5c);
  font-size: 0.72rem;
  line-height: 1.2;
  cursor: pointer;
  pointer-events: auto;
}

.week-plan__block.is-selected {
  z-index: 2;
  outline: 2px solid var(--cat, #6d4d86);
  outline-offset: -2px;
}

.week-plan__block.is-compact {
  display: flex;
  align-items: center;
  padding-top: 0;
  padding-bottom: 0;
}

.week-plan__block.is-compact strong {
  line-height: 1.1;
}

.week-plan__block strong,
.week-plan__block span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.week-plan__block--draft {
  outline: 2px dashed var(--cat, #6d4d86);
  outline-offset: -2px;
  pointer-events: none;
}

.week-plan__loading {
  padding: 0.4rem 0.7rem 0.6rem;
}

.plan-pop {
  position: absolute;
  inset: 0;
  z-index: 6;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(4px);
}

.plan-pop--confirm {
  z-index: 7;
  background: rgba(44, 62, 80, 0.35);
}

.plan-pop__card,
.plan-pop__confirm {
  width: 100%;
  max-width: 440px;
  max-height: calc(100% - 0.5rem);
  overflow: auto;
  box-sizing: border-box;
  padding: 1.5rem;
  border-radius: 24px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 20px 50px rgba(173, 129, 190, 0.25);
}

.plan-pop__confirm {
  max-width: 30rem;
  border-radius: 16px;
}

.plan-pop__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 1rem;
}

.plan-pop__header h3,
.plan-pop__confirm h3 {
  margin: 0;
  font-size: 1.2rem;
  font-weight: 800;
  color: #2c3e50;
  line-height: 1.3;
}

.plan-pop__confirm h3 {
  color: #ad81be;
  font-size: 1.05rem;
}

.plan-pop__header p,
.plan-pop__confirm p,
.plan-pop__hint,
.plan-pop__empty {
  margin: 0.25rem 0 0;
  color: #6c757d;
  font-size: 0.86rem;
  line-height: 1.4;
}

.plan-pop__close {
  flex: none;
  border: 0;
  background: transparent;
  color: #6c757d;
  font-size: 1.2rem;
  line-height: 1;
  cursor: pointer;
}

.plan-pop__close:hover {
  color: #ad81be;
}

.plan-pop__form,
.plan-pop__group {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.plan-pop__form {
  gap: 0.95rem;
}

.plan-pop__group > label {
  font-size: 0.85rem;
  font-weight: 700;
  color: #72a098;
}

.plan-pop__form input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.75rem 1rem;
  border-radius: 12px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  background: #fff;
  color: #2c3e50;
  font: inherit;
  font-size: 0.95rem;
}

.plan-pop__form input:focus {
  outline: none;
  border-color: #ad81be;
  box-shadow: 0 0 0 3px rgba(173, 129, 190, 0.2);
}

.plan-pop__times {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.plan-pop__times input {
  flex: 1;
  min-width: 0;
  text-align: center;
}

.plan-pop__times span {
  flex: none;
  font-size: 0.85rem;
  font-weight: 700;
  color: #72a098;
}

.plan-pop__pills,
.plan-pop__suggest,
.plan-pop__links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.plan-pop__links {
  margin: 0;
  padding: 0;
  list-style: none;
}

.plan-pop__pill,
.plan-pop__suggest button,
.plan-pop__links li {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border-radius: 12px;
  font-size: 0.82rem;
  font-weight: 700;
}

.plan-pop__pill,
.plan-pop__suggest button {
  padding: 0.45rem 0.8rem;
  cursor: pointer;
  font-family: inherit;
}

.plan-pop__suggest button {
  border: 1px solid rgba(173, 129, 190, 0.35);
  background: rgba(213, 181, 234, 0.16);
  color: #6d4d86;
}

.plan-pop__cat-tag,
.plan-pop__links li {
  padding: 0.35rem 0.7rem;
  background: rgba(213, 181, 234, 0.18);
  color: #6d4d86;
}

.plan-pop__links button {
  width: 1.35rem;
  height: 1.35rem;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font-size: 1rem;
  line-height: 1;
  cursor: pointer;
}

.plan-pop__links button:hover {
  background: rgba(192, 57, 43, 0.12);
  color: #c0392b;
}

.plan-pop__linkbox {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  background: rgba(213, 181, 234, 0.12);
  border: 1px solid rgba(173, 129, 190, 0.25);
}

.plan-pop__error {
  margin: 0;
  padding: 0.55rem 0.7rem;
  border-radius: 10px;
  background: rgba(220, 53, 69, 0.1);
  border: 1px solid rgba(220, 53, 69, 0.28);
  color: #b02a37;
  font-size: 0.82rem;
  font-weight: 650;
}

.plan-pop__actions,
.plan-pop__confirm-actions {
  display: flex;
  gap: 0.65rem;
}

.plan-pop__actions {
  margin-top: 0.15rem;
}

.plan-pop__delete,
.plan-pop__save,
.plan-pop__confirm-actions button {
  flex: 1;
  min-height: 2.8rem;
  padding: 0.7rem 0.8rem;
  border: 0;
  border-radius: 12px;
  font: inherit;
  font-size: 0.92rem;
  font-weight: 700;
  cursor: pointer;
}

.plan-pop__delete,
.plan-pop__confirm-actions button {
  background: rgba(192, 57, 43, 0.1);
  color: #c0392b;
}

.plan-pop__confirm-actions button:first-child {
  border: 1px solid rgba(213, 181, 234, 0.45);
  background: transparent;
  color: #ad81be;
}

.plan-pop__save,
.plan-pop__confirm-actions .is-danger {
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: #fff;
}

.plan-pop__confirm-actions .is-danger {
  background: #c0392b;
}

.plan-pop__delete:disabled,
.plan-pop__save:disabled,
.plan-pop__confirm-actions button:disabled,
.plan-pop__pill:disabled,
.plan-pop__suggest button:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  border: 0;
}

@media (prefers-color-scheme: dark) {
  .week-plan__panel {
    background: #241c2e;
    color: #f4eef8;
  }

  .week-plan__title {
    color: #f4eef8;
  }

  .week-plan__corner,
  .week-plan__day-head,
  .week-plan__hobby-label,
  .week-plan__hobby {
    background: #2c2438;
  }

  .week-plan__nav-btn {
    background: #2c2438;
    color: #f4eef8;
  }

  .week-plan__search input,
  .week-plan__custom input {
    background: #1c1724;
    color: #f4eef8;
  }

  .week-plan__chip,
  .week-plan__hobby-chip,
  .week-plan__block {
    color: var(--cat-ink-dark, #f4eef8);
  }

  .week-plan__hint {
    color: #d5b5ea;
  }

  .plan-pop__card,
  .plan-pop__confirm {
    background: rgba(25, 20, 35, 0.96);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .plan-pop__header h3,
  .plan-pop__confirm h3,
  .plan-pop__form input {
    color: #f0e8f8;
  }

  .plan-pop__form input {
    background: rgba(0, 0, 0, 0.3);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .plan-pop__linkbox {
    background: rgba(173, 129, 190, 0.1);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .plan-pop__suggest button,
  .plan-pop__links li {
    color: #d5b5ea;
  }
}
</style>
