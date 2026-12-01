<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { supabase } from '../lib/supabase.js'
import { APP_PAGE_IDS } from '../constants/common/appPages.js'
import {
  BATTERY_DEFAULT_PRIORITY,
  BATTERY_DURATION_ALL_DAY_ID,
  BATTERY_DURATION_PRESETS,
  BATTERY_DURATION_RESET_ID,
  BATTERY_ENTRY_KINDS,
  BATTERY_EVENING_FEELINGS,
  BATTERY_MORNING_LABELS,
  BATTERY_PRIORITY_IDS,
  BATTERY_SKIP_REASONS,
  BATTERY_SLEEP_QUALITIES,
  BATTERY_SOURCE_TYPES,
  batteryPriorityMeta,
  normalizeBatteryPriority,
} from '../constants/battery/battery.js'
import { deleteTodoItem } from '../services/todo/todoItems.js'
import {
  deleteAllTimetableEventsForTodo,
  deleteTimetableEvent,
} from '../services/todo/todoTimetableLink.js'
import { deleteBatteryEntriesForSource } from '../services/battery/batterySourceSync.js'
import { useTimetableCacheStore } from '../stores/timetableCache.js'
import { usePageDisplayLabel } from '../composables/usePageDisplayLabel.js'
import { resolveSessionUser } from '../utils/auth/sessionUser.js'
import { getLocalTodayISO } from '../services/common/scheduledReminders.js'
import {
  listBatteryActivities,
  searchBatteryActivities,
  updateBatteryActivity,
} from '../services/battery/batteryActivities.js'
import { ensureTimetableCategory } from '../services/timetable/timetableEvents.js'
import {
  addBatteryEntry,
  attachEdtDurationsToEntries,
  completePlannedBatteryEntry,
  copyPlannedToActual,
  deleteBatteryEntry,
  ensureBatteryDay,
  isPlannedEntryDone,
  isPlannedEntryPending,
  persistBatteryEntryOrders,
  updateBatteryDay,
  updateBatteryEntry,
} from '../services/battery/batteryDays.js'
import { getBatterySettings } from '../services/battery/batterySettings.js'
import {
  costStyleClass,
  formatMinutesAsHm,
  hoursBetweenTimes,
  lieInMinutes,
  normalizeBatteryCost,
  completionRatePercent,
  remainingEnergy,
  shiftDayIso,
  sumEntryCosts,
  toTimeInputValue,
} from '../utils/battery/batteryMath.js'
import { formatCompletionRate } from '../utils/battery/batteryInsights.js'
import {
  activeDurationPresetId,
  formatBatteryDuration,
  resolveBatteryDuration,
} from '../utils/battery/batteryDuration.js'
import {
  buildImplicationForestRows,
  formatPlannedSlot,
  sumPlannedCostsWithoutDoubleCount,
  wouldCreateImplicationCycle,
} from '../utils/battery/batteryImplications.js'
import { minutesBetweenHhMm, validatePlannedSlot } from '../utils/battery/batteryTime.js'
import { loadUserCategories } from '../services/timetable/timetableCategories.js'
import BatteryGauge from '../components/battery/BatteryGauge.vue'

defineOptions({ name: 'BatteryView' })

const { pageTitle } = usePageDisplayLabel(APP_PAGE_IDS.BATTERY, undefined, {
  setDocumentTitle: true,
})

const route = useRoute()
const router = useRouter()

const EVENING_META = {
  empty: {
    label: 'À sec',
    hint: 'Plus rien en réserve',
    tone: 'empty',
  },
  just: {
    label: 'Juste',
    hint: 'Pile le bon niveau',
    tone: 'just',
  },
  left: {
    label: 'Il m’en restait',
    hint: 'Encore un peu d’énergie',
    tone: 'left',
  },
}

const userId = ref(null)
const selectedDate = ref(getLocalTodayISO())
const dayPickerRef = ref(null)
const pageRef = ref(null)
const isLoading = ref(false)
const isSaving = ref(false)
const loadError = ref('')
const statusMessage = ref('')

const settings = ref({ base_energy: 10 })
const day = ref(null)
const entries = ref([])
const activities = ref([])

const morningEnergy = ref(null)
const sleepQuality = ref(null)
const sleepBedtime = ref('')
const sleepWakeTime = ref('')
const sleepOutOfBedTime = ref('')
const eveningFeeling = ref(null)

const entryLabel = ref('')
/** Coût signé : positif = dépense, négatif = regain (couleur dans la liste). */
const entryCost = ref(1)
/** @type {import('vue').Ref<'reset' | 'all_day' | number | null>} */
const entryDurationChoice = ref(null)
const entryActivityId = ref('')
const entryKind = ref(BATTERY_ENTRY_KINDS.ACTUAL)
const entrySearch = ref('')
const entrySuggestions = ref([])
const entryPriority = ref(BATTERY_DEFAULT_PRIORITY)
const entryPlannedStart = ref('')
const entryPlannedEnd = ref('')
const entryCategoryName = ref('')
const categories = ref([])
const showEntrySuggestions = ref(false)
let suggestionsBlurTimer = null

/** Id de l’entrée dont le sélecteur de durée est ouvert. */
const durationEntryId = ref(null)
const durationBusyId = ref(null)

/**
 * @param {object[]} list
 */
async function setEntriesWithEdt(list) {
  if (!userId.value) {
    entries.value = list ?? []
    return
  }
  try {
    entries.value = await attachEdtDurationsToEntries(supabase, userId.value, list ?? [])
  } catch (err) {
    console.warn('setEntriesWithEdt:', err)
    entries.value = list ?? []
  }
}

/**
 * @param {object} entry
 */
function entryResolvedDuration(entry) {
  return resolveBatteryDuration(entry, entry?.edt_duration || null)
}

/**
 * @param {object} entry
 */
function entryDurationLabel(entry) {
  const resolved = entryResolvedDuration(entry)
  if (resolved.source === 'none') return ''
  return formatBatteryDuration(resolved)
}

/**
 * @param {object} entry
 */
function entryDurationPresetActive(entry) {
  return activeDurationPresetId(entryResolvedDuration(entry))
}

const todayIso = computed(() => getLocalTodayISO())
const isToday = computed(() => selectedDate.value === todayIso.value)

const actualEntries = computed(() =>
  entries.value.filter((e) => e.kind === BATTERY_ENTRY_KINDS.ACTUAL),
)
const plannedEntries = computed(() =>
  entries.value.filter((e) => e.kind === BATTERY_ENTRY_KINDS.PLANNED),
)

const plannedForestRows = computed(() => buildImplicationForestRows(plannedEntries.value))
const actualForestRows = computed(() => buildImplicationForestRows(actualEntries.value))

const spent = computed(() => {
  // Coût réel sans double-compte des implications
  return sumPlannedCostsWithoutDoubleCount(actualEntries.value)
})
const plannedSpent = computed(() => sumPlannedCostsWithoutDoubleCount(plannedEntries.value))

/** Mode liaison : id de l’entrée parente sélectionnée (grisée). */
const linkSourceId = ref(null)
const linkBusy = ref(false)

function cancelLinkMode() {
  linkSourceId.value = null
}

function isLinkSource(entryId) {
  return linkSourceId.value === entryId
}

function isLinkTargetCandidate(entryId) {
  if (!linkSourceId.value || linkSourceId.value === entryId) return false
  const source = entries.value.find((e) => e.id === linkSourceId.value)
  const target = entries.value.find((e) => e.id === entryId)
  return Boolean(source && target && source.kind === target.kind)
}

function toggleLinkSource(entry) {
  if (!entry?.id) return
  if (linkSourceId.value === entry.id) {
    linkSourceId.value = null
    return
  }
  linkSourceId.value = entry.id
  statusMessage.value = `Lien : clique une autre activité pour l’impliquer sous « ${entry.label} » (Esc pour annuler).`
}

/** Modal édition entrée Prévu / Réel */
const editEntry = ref(null)
const editLabel = ref('')
const editCost = ref(0)
const editPriority = ref(BATTERY_DEFAULT_PRIORITY)
const editCategoryName = ref('')
const editStart = ref('')
const editEnd = ref('')
const editUseTimes = ref(true)
/** @type {import('vue').Ref<'all_day' | number | null>} */
const editDurationChoice = ref(null)
const editBusy = ref(false)
const editError = ref('')

const editSlotDurationLabel = computed(() => {
  if (!editUseTimes.value) return ''
  const mins = minutesBetweenHhMm(editStart.value, editEnd.value)
  if (mins == null) return ''
  return formatBatteryDuration({ minutes: mins, allDay: false })
})

function openEntryEdit(entry) {
  if (!entry?.id) return
  editEntry.value = entry
  editLabel.value = entry.label || ''
  editCost.value = Number(entry.cost) || 0
  editPriority.value = normalizeBatteryPriority(entry.priority || BATTERY_DEFAULT_PRIORITY)
  const activity = entry.activity_id
    ? activities.value.find((a) => a.id === entry.activity_id)
    : null
  editCategoryName.value =
    categoryNameFromId(activity?.category_id) ||
    categoryNameFromId(entry.edt_category_id) ||
    categoryNameFromId(entry.category_id) ||
    ''
  const start = entry.planned_start ? String(entry.planned_start).slice(0, 5) : ''
  const end = entry.planned_end ? String(entry.planned_end).slice(0, 5) : ''
  editStart.value = start
  editEnd.value = end
  editUseTimes.value = Boolean(start && end)
  if (entry.duration_all_day) {
    editDurationChoice.value = 'all_day'
  } else if (entry.duration_minutes != null) {
    editDurationChoice.value = Number(entry.duration_minutes)
  } else {
    editDurationChoice.value = null
  }
  editError.value = ''
}

function closeEntryEdit() {
  if (editBusy.value) return
  editEntry.value = null
  editError.value = ''
}

function cycleEditPriority() {
  const id = normalizeBatteryPriority(editPriority.value)
  const idx = BATTERY_PRIORITY_IDS.indexOf(id)
  editPriority.value = BATTERY_PRIORITY_IDS[(idx + 1) % BATTERY_PRIORITY_IDS.length]
}

function setEditDurationChoice(choice) {
  if (choice === BATTERY_DURATION_RESET_ID || choice == null) {
    editDurationChoice.value = null
    return
  }
  if (choice === BATTERY_DURATION_ALL_DAY_ID) {
    editDurationChoice.value = 'all_day'
    return
  }
  if (choice === 'over_2h') {
    editDurationChoice.value = 150
    return
  }
  editDurationChoice.value = Number(choice)
}

function isEditDurationActive(choice) {
  if (choice === BATTERY_DURATION_RESET_ID) return editDurationChoice.value == null
  if (choice === BATTERY_DURATION_ALL_DAY_ID) return editDurationChoice.value === 'all_day'
  if (choice === 'over_2h') return Number(editDurationChoice.value) > 120
  return editDurationChoice.value === Number(choice)
}

/**
 * @param {object} entry
 * @param {'planned'|'actual'} kind
 */
function onEntryRowClick(entry, kind) {
  if (linkSourceId.value) {
    void onEntryActivateForLink(entry, kind)
    return
  }
  openEntryEdit(entry)
}

async function saveEntryEdit() {
  const entry = editEntry.value
  if (!userId.value || !entry?.id || editBusy.value) return
  editError.value = ''
  const label = String(editLabel.value || '').trim()
  if (!label) {
    editError.value = 'Indique un libellé.'
    return
  }
  const categoryName = String(editCategoryName.value || '').trim()
  if (!categoryName) {
    editError.value = 'Indique une catégorie.'
    return
  }

  const useTimes = editUseTimes.value
  if (useTimes) {
    const slotError = validatePlannedSlot(editStart.value, editEnd.value)
    if (slotError) {
      editError.value = slotError
      return
    }
  }

  editBusy.value = true
  try {
    const { category, categories: nextCats } = await ensureTimetableCategory(
      supabase,
      userId.value,
      categoryName,
      categories.value,
    )
    categories.value = nextCats

    if (entry.activity_id) {
      await updateBatteryActivity(supabase, userId.value, entry.activity_id, {
        category_id: category.id,
      })
    }

    // Entrée issue de l’EDT : aligner aussi la catégorie de l’événement
    if (
      entry.source_type === BATTERY_SOURCE_TYPES.TIMETABLE &&
      entry.source_id &&
      category?.id
    ) {
      await supabase
        .from('timetable_events')
        .update({ category: category.id })
        .eq('id', entry.source_id)
        .eq('user_id', userId.value)
    }

    /** @type {Record<string, unknown>} */
    const patch = {
      label,
      cost: normalizeBatteryCost(editCost.value),
      priority: editPriority.value,
      edt_category_id: category?.id || null,
    }
    if (useTimes) {
      patch.planned_start = editStart.value
      patch.planned_end = editEnd.value
    } else {
      patch.planned_start = null
      patch.planned_end = null
      if (editDurationChoice.value === 'all_day') {
        patch.durationChoice = 'all_day'
      } else if (editDurationChoice.value != null) {
        patch.durationChoice = editDurationChoice.value
      } else {
        patch.durationChoice = 'reset'
      }
    }

    const result = await updateBatteryEntry(supabase, userId.value, entry.id, patch)
    day.value = result.day
    await setEntriesWithEdt(result.entries)
    await loadActivities()
    // Prévu ou entrée liée EDT : invalider le cache emploi du temps
    if (
      entry.kind === BATTERY_ENTRY_KINDS.PLANNED ||
      entry.source_type === BATTERY_SOURCE_TYPES.TIMETABLE
    ) {
      useTimetableCacheStore().$patch({ isValid: false })
    }
    statusMessage.value = 'Activité mise à jour'
    editEntry.value = null
  } catch (err) {
    console.error(err)
    editError.value = err?.message || 'Impossible d’enregistrer'
  } finally {
    editBusy.value = false
  }
}

/**
 * @param {object} entry
 * @param {'planned'|'actual'} kind
 */
async function onEntryActivateForLink(entry, kind) {
  if (!linkSourceId.value || !entry?.id || linkBusy.value) return false
  if (entry.id === linkSourceId.value) return false
  if (entry.kind !== kind) return false

  const pool =
    kind === BATTERY_ENTRY_KINDS.PLANNED ? plannedEntries.value : actualEntries.value
  const parentId = linkSourceId.value
  const parent = pool.find((e) => e.id === parentId)
  // Parent doit être dans la même colonne (Prévu ↔ Prévu, Réel ↔ Réel)
  if (!parent) return false

  // Déjà lié à cette source → détacher
  if (entry.implied_by_entry_id === parentId) {
    linkBusy.value = true
    try {
      const result = await updateBatteryEntry(supabase, userId.value, entry.id, {
        implied_by_entry_id: null,
      })
      day.value = result.day
      await setEntriesWithEdt(result.entries)
      statusMessage.value = 'Liaison retirée'
      linkSourceId.value = null
    } catch (err) {
      console.error(err)
      statusMessage.value = err?.message || 'Impossible de retirer la liaison'
    } finally {
      linkBusy.value = false
    }
    return true
  }

  if (wouldCreateImplicationCycle(pool, parentId, entry.id)) {
    statusMessage.value = 'Liaison impossible (cycle).'
    return true
  }

  linkBusy.value = true
  try {
    const result = await updateBatteryEntry(supabase, userId.value, entry.id, {
      implied_by_entry_id: parentId,
    })
    day.value = result.day
    await setEntriesWithEdt(result.entries)
    statusMessage.value = `« ${entry.label} » lié sous « ${parent.label} »`
    linkSourceId.value = null
  } catch (err) {
    console.error(err)
    statusMessage.value = err?.message || 'Impossible de lier'
  } finally {
    linkBusy.value = false
  }
  return true
}

function onLinkKeydown(event) {
  if (event.key !== 'Escape') return
  if (editEntry.value) {
    closeEntryEdit()
    return
  }
  if (linkSourceId.value) {
    cancelLinkMode()
    statusMessage.value = ''
  }
}

const computedSlotDurationLabel = computed(() => {
  const mins = minutesBetweenHhMm(entryPlannedStart.value, entryPlannedEnd.value)
  if (mins == null) return ''
  return formatBatteryDuration({ minutes: mins, allDay: false })
})

function entryAllowsDurationChips(entry) {
  // Avec horaires → durée dérivée ; pastilles seulement sans créneau
  return !entry?.planned_start && !entry?.planned_end
}

function cycleEntryPriority() {
  const id = normalizeBatteryPriority(entryPriority.value)
  const idx = BATTERY_PRIORITY_IDS.indexOf(id)
  entryPriority.value = BATTERY_PRIORITY_IDS[(idx + 1) % BATTERY_PRIORITY_IDS.length]
}

function priorityShort(id) {
  return batteryPriorityMeta(id)?.short || 'P3'
}

function categoryNameFromId(categoryId) {
  return categories.value.find((c) => c.id === categoryId)?.name || ''
}

async function cycleEntryListPriority(entry) {
  if (!userId.value || !entry?.id) return
  const id = normalizeBatteryPriority(entry.priority)
  const idx = BATTERY_PRIORITY_IDS.indexOf(id)
  const next = BATTERY_PRIORITY_IDS[(idx + 1) % BATTERY_PRIORITY_IDS.length]
  try {
    const result = await updateBatteryEntry(supabase, userId.value, entry.id, {
      priority: next,
    })
    day.value = result.day
    await setEntriesWithEdt(result.entries)
  } catch (err) {
    console.error(err)
    statusMessage.value = err?.message || 'Impossible de changer la priorité'
  }
}
const budget = computed(() => Number(day.value?.computed_budget) || 0)
/** Jauge = budget − dépenses réelles (une activité à +1 coûte 1 point de batterie). */
const remaining = computed(() => remainingEnergy(budget.value, spent.value))
const planOverBudget = computed(
  () => plannedEntries.value.length > 0 && plannedSpent.value > budget.value,
)
const planOverflow = computed(() =>
  planOverBudget.value ? plannedSpent.value - budget.value : 0,
)
const dayCompletionRate = computed(() => completionRatePercent(entries.value))
const pendingPlannedEntries = computed(() =>
  plannedEntries.value.filter((e) => isPlannedEntryPending(e)),
)

/** Id de l’entrée dont on choisit la raison « non fait ». */
function skipReasonLabel(reasonId) {
  return BATTERY_SKIP_REASONS.find((r) => r.id === reasonId)?.label || ''
}

const sleepDurationHours = computed(() =>
  hoursBetweenTimes(sleepBedtime.value, sleepWakeTime.value),
)
const lieInGapMinutes = computed(() =>
  lieInMinutes(sleepWakeTime.value, sleepOutOfBedTime.value),
)

const periodLabel = computed(() => {
  try {
    const [y, m, d] = selectedDate.value.split('-').map(Number)
    return new Date(y, m - 1, d).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    })
  } catch {
    return selectedDate.value
  }
})

function formatCost(n) {
  const v = Number(n) || 0
  const abs = Math.abs(v)
  const label = Number.isInteger(abs) ? String(abs) : String(parseFloat(abs.toFixed(2)))
  if (v > 0) return `−${label}`
  if (v < 0) return `+${label}`
  return '0'
}

async function loadActivities() {
  if (!userId.value) return
  activities.value = await listBatteryActivities(supabase, userId.value)
  try {
    categories.value = await loadUserCategories(supabase, userId.value)
  } catch (err) {
    console.error(err)
    categories.value = []
  }
}

function scrollingElement() {
  let node = pageRef.value
  while (node) {
    const overflow = getComputedStyle(node).overflowY
    if (
      (overflow === 'auto' || overflow === 'scroll') &&
      node.scrollHeight > node.clientHeight + 2
    ) {
      return node
    }
    node = node.parentElement
  }
  return document.scrollingElement || document.documentElement
}

function readScroll() {
  const scroller = scrollingElement()
  return { scroller, top: scroller?.scrollTop || 0 }
}

function writeScroll(saved) {
  if (!saved?.scroller) return
  saved.scroller.scrollTop = saved.top
}

async function loadDay({ preserveScroll = false } = {}) {
  if (!userId.value) return
  const savedScroll = preserveScroll ? readScroll() : null
  if (!preserveScroll) isLoading.value = true
  loadError.value = ''
  try {
    settings.value = await getBatterySettings(supabase, userId.value)
    const result = await ensureBatteryDay(supabase, userId.value, selectedDate.value)
    day.value = result.day
    await setEntriesWithEdt(result.entries)
    morningEnergy.value = result.day.morning_energy
    sleepQuality.value = result.day.sleep_quality
    sleepBedtime.value = toTimeInputValue(result.day.sleep_bedtime)
    sleepWakeTime.value = toTimeInputValue(result.day.sleep_wake_time)
    sleepOutOfBedTime.value = toTimeInputValue(result.day.sleep_out_of_bed_time)
    eveningFeeling.value = result.day.evening_feeling
  } catch (err) {
    console.error(err)
    const message =
      err?.message?.includes('battery_') || err?.code === '42P01'
        ? 'Tables Batterie introuvables. Exécute scripts/create-battery.sql dans Supabase.'
        : 'Impossible de charger la journée.'
    if (preserveScroll) statusMessage.value = message
    else loadError.value = message
  } finally {
    if (!preserveScroll) isLoading.value = false
    if (savedScroll) {
      await nextTick()
      writeScroll(savedScroll)
      requestAnimationFrame(() => writeScroll(savedScroll))
    }
  }
}

async function persistDayFields(patch) {
  if (!userId.value || isSaving.value) return
  isSaving.value = true
  statusMessage.value = ''
  try {
    const result = await updateBatteryDay(supabase, userId.value, selectedDate.value, patch)
    day.value = result.day
    await setEntriesWithEdt(result.entries)
    settings.value = await getBatterySettings(supabase, userId.value)
    statusMessage.value = 'Enregistré'
  } catch (err) {
    console.error(err)
    statusMessage.value = 'Erreur d’enregistrement'
  } finally {
    isSaving.value = false
  }
}

async function onMorningChange(value) {
  morningEnergy.value = value
  await persistDayFields({ morning_energy: value })
}

async function onSleepQualityChange(value) {
  sleepQuality.value = value
  await persistDayFields({ sleep_quality: value })
}

async function onSleepTimesBlur() {
  await persistDayFields({
    sleep_bedtime: sleepBedtime.value || null,
    sleep_wake_time: sleepWakeTime.value || null,
    sleep_out_of_bed_time: sleepOutOfBedTime.value || null,
  })
}

async function onEveningChange(value) {
  eveningFeeling.value = value
  await persistDayFields({ evening_feeling: value })
}

async function refreshEntrySuggestions() {
  if (!userId.value) {
    entrySuggestions.value = []
    showEntrySuggestions.value = false
    return
  }
  const q = entrySearch.value.trim()
  if (q.length < 1) {
    entrySuggestions.value = []
    showEntrySuggestions.value = false
    return
  }
  try {
    entrySuggestions.value = await searchBatteryActivities(supabase, userId.value, q)
    showEntrySuggestions.value = entrySuggestions.value.length > 0
  } catch {
    entrySuggestions.value = []
    showEntrySuggestions.value = false
  }
}

function onEntrySearchFocus() {
  if (suggestionsBlurTimer) {
    clearTimeout(suggestionsBlurTimer)
    suggestionsBlurTimer = null
  }
  void refreshEntrySuggestions()
}

function onEntrySearchBlur() {
  suggestionsBlurTimer = window.setTimeout(() => {
    showEntrySuggestions.value = false
  }, 160)
}

function pickSuggestion(activity) {
  entryLabel.value = activity.name
  entryCost.value = Number(activity.default_cost) || 1
  entryActivityId.value = activity.id
  entrySearch.value = activity.name
  entrySuggestions.value = []
  showEntrySuggestions.value = false
  entryPriority.value = activity.priority || BATTERY_DEFAULT_PRIORITY
  entryCategoryName.value = categoryNameFromId(activity.category_id) || ''
  if (activity.default_all_day) {
    entryDurationChoice.value = 'all_day'
  } else if (activity.default_duration_minutes) {
    entryDurationChoice.value = Number(activity.default_duration_minutes)
  } else {
    entryDurationChoice.value = null
  }
}

function setFormDurationChoice(choice) {
  if (choice === BATTERY_DURATION_RESET_ID || choice == null) {
    entryDurationChoice.value = null
    return
  }
  if (choice === BATTERY_DURATION_ALL_DAY_ID) {
    entryDurationChoice.value = 'all_day'
    return
  }
  if (choice === 'over_2h' || Number(choice) > 120) {
    entryDurationChoice.value = 150
    return
  }
  entryDurationChoice.value = Number(choice)
}

function isFormDurationActive(choice) {
  if (choice === BATTERY_DURATION_RESET_ID) return entryDurationChoice.value == null
  if (choice === BATTERY_DURATION_ALL_DAY_ID) return entryDurationChoice.value === 'all_day'
  if (choice === 'over_2h' || Number(choice) > 120) {
    return Number(entryDurationChoice.value) > 120
  }
  return entryDurationChoice.value === Number(choice)
}

async function submitEntry() {
  if (!userId.value || !entryLabel.value.trim()) return
  const categoryName = entryCategoryName.value.trim()
  if (!categoryName) {
    statusMessage.value = 'Indique une catégorie EDT.'
    return
  }
  if (entryPlannedStart.value || entryPlannedEnd.value) {
    const slotError = validatePlannedSlot(entryPlannedStart.value, entryPlannedEnd.value)
    if (slotError) {
      statusMessage.value = slotError
      return
    }
  }
  isSaving.value = true
  statusMessage.value = ''
  const savedScroll = readScroll()
  try {
    const { category, categories: nextCats } = await ensureTimetableCategory(
      supabase,
      userId.value,
      categoryName,
      categories.value,
    )
    categories.value = nextCats
    if (!category?.id) throw new Error('Impossible de résoudre la catégorie.')

    // Ne crée plus d’activité catalogue à la volée : lien seulement si déjà choisie / existante
    let activityId = entryActivityId.value || null
    if (!activityId) {
      const labelKey = entryLabel.value.trim().toLowerCase()
      const existing = activities.value.find(
        (a) => String(a.name || '').trim().toLowerCase() === labelKey,
      )
      if (existing) activityId = existing.id
    }

    /** @type {Record<string, unknown>} */
    const payload = {
      label: entryLabel.value,
      cost: normalizeBatteryCost(entryCost.value),
      kind: entryKind.value,
      activity_id: activityId,
      priority: entryPriority.value,
      category_name: category.name,
      category_id: category.id,
    }
    if (entryPlannedStart.value) payload.planned_start = entryPlannedStart.value
    if (entryPlannedEnd.value) payload.planned_end = entryPlannedEnd.value
    if (!entryPlannedStart.value || !entryPlannedEnd.value) {
      if (entryDurationChoice.value === 'all_day') {
        payload.has_duration_override = true
        payload.duration_all_day = true
        payload.duration_minutes = null
      } else if (entryDurationChoice.value != null) {
        payload.has_duration_override = true
        payload.duration_all_day = false
        payload.duration_minutes = entryDurationChoice.value
      }
    }
    const result = await addBatteryEntry(supabase, userId.value, selectedDate.value, payload)
    day.value = result.day
    await setEntriesWithEdt(result.entries)
    entryLabel.value = ''
    entryCost.value = 1
    entryDurationChoice.value = null
    entryActivityId.value = ''
    entrySearch.value = ''
    entryPriority.value = BATTERY_DEFAULT_PRIORITY
    entryPlannedStart.value = ''
    entryPlannedEnd.value = ''
    entryCategoryName.value = ''
    if (entryKind.value === BATTERY_ENTRY_KINDS.PLANNED) {
      useTimetableCacheStore().$patch({ isValid: false })
    }
    await loadActivities()
    statusMessage.value =
      entryKind.value === BATTERY_ENTRY_KINDS.PLANNED ? 'Ajouté au plan (+ EDT)' : 'Activité ajoutée'
    await nextTick()
    pageRef.value?.querySelector('.entry-search-input')?.focus({ preventScroll: true })
  } catch (err) {
    console.error(err)
    statusMessage.value = err?.message || 'Erreur'
  } finally {
    isSaving.value = false
    await nextTick()
    writeScroll(savedScroll)
    requestAnimationFrame(() => writeScroll(savedScroll))
  }
}

function toggleDurationPicker(entry) {
  if (!entryAllowsDurationChips(entry)) return
  durationEntryId.value = durationEntryId.value === entry.id ? null : entry.id
}

async function applyEntryDuration(entry, choice) {
  if (!userId.value || !entry?.id || durationBusyId.value) return
  durationBusyId.value = entry.id
  statusMessage.value = ''
  try {
    const result = await updateBatteryEntry(supabase, userId.value, entry.id, {
      durationChoice: choice,
    })
    day.value = result.day
    await setEntriesWithEdt(result.entries)
    durationEntryId.value = null
    statusMessage.value = 'Durée enregistrée'
  } catch (err) {
    console.error(err)
    statusMessage.value = err?.message || 'Impossible d’enregistrer la durée'
  } finally {
    durationBusyId.value = null
  }
}

const editingCostEntryId = ref(null)
const editingCostValue = ref(0)
const completingPlannedId = ref(null)
const draggingEntryId = ref(null)
const draggingEntryKind = ref(null)

function onEntryDragStart(kind, entryId, event) {
  if (event.target?.closest('button, input, label')) {
    event.preventDefault()
    return
  }
  draggingEntryId.value = entryId
  draggingEntryKind.value = kind
  try {
    event.dataTransfer?.setData('text/plain', entryId)
    event.dataTransfer.effectAllowed = 'move'
  } catch {
    /* ignore */
  }
}

function onEntryDragOver(entryId, event) {
  if (!draggingEntryId.value || draggingEntryId.value === entryId) return
  event.preventDefault()
  try {
    event.dataTransfer.dropEffect = 'move'
  } catch {
    /* ignore */
  }
}

function onEntryDragEnd() {
  draggingEntryId.value = null
  draggingEntryKind.value = null
}

function reorderById(list, sourceId, targetId) {
  const from = list.findIndex((item) => item.id === sourceId)
  const to = list.findIndex((item) => item.id === targetId)
  if (from < 0 || to < 0 || from === to) return false
  const [moved] = list.splice(from, 1)
  list.splice(to, 0, moved)
  return true
}

async function onEntryDrop(kind, targetId, event) {
  event.preventDefault()
  const sourceId = draggingEntryId.value || event.dataTransfer?.getData('text/plain')
  const dragKind = draggingEntryKind.value || kind
  draggingEntryId.value = null
  draggingEntryKind.value = null
  if (!sourceId || sourceId === targetId || !userId.value || dragKind !== kind) return

  const planned = entries.value.filter((e) => e.kind === BATTERY_ENTRY_KINDS.PLANNED)
  const actual = entries.value.filter((e) => e.kind === BATTERY_ENTRY_KINDS.ACTUAL)
  const list = kind === BATTERY_ENTRY_KINDS.PLANNED ? planned : actual
  const source = list.find((e) => e.id === sourceId)
  const target = list.find((e) => e.id === targetId)
  if (!source || !target) return

  // Réordonner uniquement entre frères (même parent d’implication)
  const sourceParent = source.implied_by_entry_id || null
  const targetParent = target.implied_by_entry_id || null
  if (sourceParent !== targetParent) {
    statusMessage.value = 'Réordonne les activités liées entre elles sous le même parent.'
    return
  }

  const siblings = list.filter((e) => (e.implied_by_entry_id || null) === sourceParent)
  const reorderedSiblings = [...siblings]
  if (!reorderById(reorderedSiblings, sourceId, targetId)) return

  // Conserve les sort_order existants des frères, dans le nouvel ordre relatif
  const keptOrders = siblings
    .map((e) => Number(e.sort_order) || 0)
    .sort((a, b) => a - b)
  reorderedSiblings.forEach((entry, index) => {
    entry.sort_order = keptOrders[index] ?? index
  })

  // Recompose la liste complète en remplaçant le bloc des frères
  const siblingIds = new Set(siblings.map((e) => e.id))
  const nextList = []
  let siblingsInserted = false
  for (const entry of list) {
    if (!siblingIds.has(entry.id)) {
      nextList.push(entry)
      continue
    }
    if (!siblingsInserted) {
      nextList.push(...reorderedSiblings)
      siblingsInserted = true
    }
  }

  entries.value =
    kind === BATTERY_ENTRY_KINDS.PLANNED
      ? [...nextList, ...actual]
      : [...planned, ...nextList]

  try {
    await persistBatteryEntryOrders(supabase, userId.value, reorderedSiblings)
  } catch (err) {
    console.error(err)
    statusMessage.value = err?.message || 'Impossible de réordonner'
    await loadDay({ preserveScroll: true })
  }
}
async function markPlannedDone(entry, event) {
  if (!userId.value || !entry?.id || completingPlannedId.value) return
  if (isPlannedEntryDone(entry)) return
  event?.currentTarget?.blur?.()
  const savedScroll = readScroll()
  completingPlannedId.value = entry.id
  statusMessage.value = ''
  try {
    const result = await completePlannedBatteryEntry(supabase, userId.value, entry.id)
    day.value = result.day
    await setEntriesWithEdt(result.entries)
    statusMessage.value = 'Marqué comme fait'
  } catch (err) {
    console.error(err)
    statusMessage.value = err?.message || 'Impossible de marquer comme fait'
  } finally {
    completingPlannedId.value = null
    await nextTick()
    writeScroll(savedScroll)
    requestAnimationFrame(() => writeScroll(savedScroll))
  }
}

function startEditActualCost(entry) {
  if (entry.kind !== BATTERY_ENTRY_KINDS.ACTUAL) return
  editingCostEntryId.value = entry.id
  editingCostValue.value = Number(entry.cost) || 0
  void nextTick(() => {
    const el = document.querySelector(`[data-cost-edit="${entry.id}"]`)
    if (el instanceof HTMLInputElement) {
      el.focus()
      el.select()
    }
  })
}

function cancelEditActualCost() {
  editingCostEntryId.value = null
}

async function commitEditActualCost(entry) {
  if (editingCostEntryId.value !== entry.id) return
  const cost = normalizeBatteryCost(editingCostValue.value)
  editingCostEntryId.value = null
  if (cost === normalizeBatteryCost(entry.cost)) return
  try {
    const result = await updateBatteryEntry(supabase, userId.value, entry.id, { cost })
    day.value = result.day
    await setEntriesWithEdt(result.entries)
    await loadActivities()
  } catch (err) {
    console.error(err)
  }
}

const pendingDeleteEntry = ref(null)
const isDeletingEntry = ref(false)

function removeEntry(entry) {
  if (!entry?.id || isDeletingEntry.value) return
  pendingDeleteEntry.value = entry
}

function cancelDeleteEntry() {
  if (isDeletingEntry.value) return
  pendingDeleteEntry.value = null
}

async function confirmDeleteEntry(alsoDeleteLinked = false) {
  const entry = pendingDeleteEntry.value
  if (!userId.value || !entry?.id || isDeletingEntry.value) return

  isDeletingEntry.value = true
  statusMessage.value = ''
  try {
    if (alsoDeleteLinked && entry.source_type && entry.source_id) {
      if (entry.source_type === BATTERY_SOURCE_TYPES.TODO) {
        const hasPlanning = await supabase
          .from('todo_items')
          .select('timetable_event_id')
          .eq('id', entry.source_id)
          .eq('user_id', userId.value)
          .maybeSingle()
        if (hasPlanning.data?.timetable_event_id) {
          await deleteAllTimetableEventsForTodo(supabase, userId.value, entry.source_id, {
            clearTodoReminders: true,
          })
          useTimetableCacheStore().$patch({ isValid: false })
        }
        await deleteTodoItem(supabase, userId.value, entry.source_id)
      } else if (entry.source_type === BATTERY_SOURCE_TYPES.TIMETABLE) {
        const { data: eventRow } = await supabase
          .from('timetable_events')
          .select('id, todo_item_id')
          .eq('id', entry.source_id)
          .eq('user_id', userId.value)
          .maybeSingle()

        if (eventRow?.todo_item_id) {
          await deleteAllTimetableEventsForTodo(supabase, userId.value, eventRow.todo_item_id, {
            clearTodoReminders: true,
          })
          await deleteTodoItem(supabase, userId.value, eventRow.todo_item_id)
        } else if (eventRow) {
          await deleteTimetableEvent(supabase, userId.value, eventRow.id)
        } else {
          await deleteBatteryEntriesForSource(
            supabase,
            userId.value,
            entry.source_type,
            entry.source_id,
          )
        }
        useTimetableCacheStore().$patch({ isValid: false })
      }
    } else {
      // Uniquement Batterie : retire cette entrée (les autres jours d’un multi-jours restent)
      await deleteBatteryEntry(supabase, userId.value, entry.id)
    }

    await loadDay({ preserveScroll: true })
    pendingDeleteEntry.value = null
    statusMessage.value = 'Supprimé'
  } catch (err) {
    console.error(err)
    statusMessage.value = err?.message || 'Erreur de suppression'
  } finally {
    isDeletingEntry.value = false
  }
}

function confirmDeleteEntryOnly() {
  void confirmDeleteEntry(false)
}

function confirmDeleteEntryWithLinked() {
  void confirmDeleteEntry(true)
}

async function doCopyPlanned() {
  try {
    const result = await copyPlannedToActual(supabase, userId.value, selectedDate.value)
    day.value = result.day
    await setEntriesWithEdt(result.entries)
    statusMessage.value = 'Plan copié vers le réel'
  } catch (err) {
    console.error(err)
  }
}

function shiftSelected(delta) {
  selectedDate.value = shiftDayIso(selectedDate.value, delta)
}

function goToday() {
  selectedDate.value = getLocalTodayISO()
}

function goCatalog() {
  // Le catalogue planifie pour demain (pas le jour affiché).
  router.push({ name: 'battery-catalogue' })
}

function goHistory() {
  router.push({
    name: 'battery-historique',
    query: { date: selectedDate.value },
  })
}

function openDayPicker() {
  const input = dayPickerRef.value
  if (!input) return
  if (typeof input.showPicker === 'function') input.showPicker()
  else input.click()
}

function onDayPickerChange(event) {
  const next = event.target?.value
  if (next) selectedDate.value = next
}

watch(selectedDate, () => {
  loadDay()
})

watch(entrySearch, () => {
  void refreshEntrySuggestions()
})

onMounted(async () => {
  const qDate = String(route.query.date || '')
  if (/^\d{4}-\d{2}-\d{2}$/.test(qDate)) selectedDate.value = qDate

  const user = await resolveSessionUser()
  if (!user) return
  userId.value = user.id
  window.addEventListener('keydown', onLinkKeydown)
  await loadActivities()
  await loadDay()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onLinkKeydown)
  if (suggestionsBlurTimer != null) {
    clearTimeout(suggestionsBlurTimer)
    suggestionsBlurTimer = null
  }
})
</script>

<template>
  <div ref="pageRef" class="battery-page">
    <div class="bg-blob bg-blob--a" aria-hidden="true" />
    <div class="bg-blob bg-blob--b" aria-hidden="true" />

    <header class="page-header">
      <h1 class="page-title">{{ pageTitle }}</h1>
      <p class="page-subtitle">
        Suis ton énergie du jour — base {{ settings.base_energy }}, ajustée au ressenti.
      </p>
    </header>

    <div class="calendar-controls">
      <div class="calendar-controls__nav-row">
        <div class="navigation-group">
          <button type="button" class="nav-arrow" aria-label="Jour précédent" @click="shiftSelected(-1)">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </button>

          <div class="nav-title">
            <button type="button" class="nav-title__date-btn" :title="`Choisir une date — ${periodLabel}`" @click="openDayPicker">
              <span class="nav-title__main">{{ periodLabel }}</span>
              <span v-if="isToday" class="nav-title__badge">Aujourd’hui</span>
            </button>
            <input
              ref="dayPickerRef"
              type="date"
              class="nav-date-input"
              :value="selectedDate"
              tabindex="-1"
              aria-label="Choisir une date"
              @change="onDayPickerChange"
            />
          </div>

          <button type="button" class="nav-arrow" aria-label="Jour suivant" @click="shiftSelected(1)">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true">
              <polyline points="9 18 15 12 9 6" />
            </svg>
          </button>
        </div>

        <button v-if="!isToday" type="button" class="today-btn" @click="goToday">Aujourd’hui</button>
      </div>

      <div class="action-stack">
        <button type="button" class="catalog-btn" @click="goCatalog">Catalogue</button>
        <button type="button" class="history-btn" @click="goHistory">Historique</button>
      </div>
    </div>

    <p v-if="loadError" class="flash flash--error">{{ loadError }}</p>
    <p v-else-if="isLoading" class="flash">Chargement…</p>

    <template v-else>
      <!-- Jauge hero = batterie réelle (activités du jour), pas le prévu -->
      <section class="hero-card">
        <div class="hero-card__top">
          <p class="hero-kicker">Batterie réelle</p>
          <ul class="hero-meta">
            <li><span>Budget</span><strong>{{ budget }}</strong></li>
            <li><span>Utilisé</span><strong>{{ spent }}</strong></li>
            <li><span>Restant</span><strong>{{ remaining }}</strong></li>
            <li v-if="day?.carryover"><span>Report</span><strong>{{ day.carryover }}</strong></li>
          </ul>
        </div>
        <BatteryGauge :budget="budget" :spent="spent" size="md" />
        <p v-if="statusMessage" class="hero-status">{{ statusMessage }}</p>
      </section>

      <!-- Réveil / sommeil -->
      <section class="check-panel">
        <div class="check-row">
          <div class="check-block">
            <p class="check-label">Énergie au réveil</p>
            <div class="mini-chips">
              <button
                v-for="n in 5"
                :key="n"
                type="button"
                class="mini-chip"
                :class="{ 'is-active': morningEnergy === n }"
                :title="BATTERY_MORNING_LABELS[n]"
                @click="onMorningChange(n)"
              >
                {{ n }}
              </button>
            </div>
          </div>
          <div class="check-block">
            <p class="check-label">Qualité du sommeil</p>
            <div class="mini-chips">
              <button
                v-for="opt in BATTERY_SLEEP_QUALITIES"
                :key="opt.id"
                type="button"
                class="mini-chip mini-chip--text"
                :class="{ 'is-active': sleepQuality === opt.id }"
                @click="onSleepQualityChange(opt.id)"
              >
                {{ opt.label }}
              </button>
            </div>
          </div>
        </div>

        <div class="sleep-times">
          <label class="sleep-time-field">
            <span>Coucher</span>
            <input v-model="sleepBedtime" type="time" @change="onSleepTimesBlur" />
          </label>
          <label class="sleep-time-field">
            <span>Réveil</span>
            <input v-model="sleepWakeTime" type="time" @change="onSleepTimesBlur" />
          </label>
          <label class="sleep-time-field">
            <span>Sortie du lit</span>
            <input v-model="sleepOutOfBedTime" type="time" @change="onSleepTimesBlur" />
          </label>
        </div>

        <div class="sleep-metrics">
          <p class="sleep-metric">
            Sommeil
            <strong>
              {{ sleepDurationHours != null ? `${sleepDurationHours} h` : '—' }}
            </strong>
          </p>
          <p class="sleep-metric">
            Au lit après réveil
            <strong>{{ formatMinutesAsHm(lieInGapMinutes) }}</strong>
          </p>
        </div>
      </section>

      <!-- Activités du jour (prévu + réel) -->
      <section class="panel">
        <div class="panel__head">
          <h2 class="panel__title">Activités</h2>
          <div class="kind-toggle" role="group" aria-label="Type d’entrée">
            <button
              type="button"
              class="kind-toggle__btn"
              :class="{ 'is-active': entryKind === BATTERY_ENTRY_KINDS.ACTUAL }"
              @click="entryKind = BATTERY_ENTRY_KINDS.ACTUAL"
            >
              Réel
            </button>
            <button
              type="button"
              class="kind-toggle__btn"
              :class="{ 'is-active': entryKind === BATTERY_ENTRY_KINDS.PLANNED }"
              @click="entryKind = BATTERY_ENTRY_KINDS.PLANNED"
            >
              Plan
            </button>
          </div>
        </div>

        <div class="plan-summary">
          <span>Total prévu <strong>{{ plannedSpent }}</strong></span>
          <span class="dot">·</span>
          <span>Total réel <strong>{{ spent }}</strong></span>
          <span class="dot">·</span>
          <span>Écart <strong>{{ spent - plannedSpent }}</strong></span>
          <span class="dot">·</span>
          <span>
            Réalisation
            <strong>{{ formatCompletionRate(dayCompletionRate) }}</strong>
          </span>
          <button
            v-if="plannedEntries.length && !actualEntries.length"
            type="button"
            class="link-btn"
            @click="doCopyPlanned"
          >
            Copier le plan → réel
          </button>
        </div>
        <p v-if="pendingPlannedEntries.length" class="plan-hint plan-hint--soft">
          {{ pendingPlannedEntries.length }} activité{{
            pendingPlannedEntries.length > 1 ? 's' : ''
          }}
          prévue{{ pendingPlannedEntries.length > 1 ? 's' : '' }} encore non faite{{
            pendingPlannedEntries.length > 1 ? 's' : ''
          }}.
        </p>
        <p v-if="planOverBudget" class="plan-hint">
          Ton plan ({{ plannedSpent }} pts) dépasse ton budget du jour ({{ budget }}, soit
          {{ planOverflow }} de trop).
        </p>

        <form class="entry-form" @submit.prevent="submitEntry">
          <div class="entry-search-wrap">
            <input
              v-model="entrySearch"
              type="search"
              class="entry-search-input"
              placeholder="Rechercher une activité du catalogue…"
              autocomplete="off"
              aria-autocomplete="list"
              :aria-expanded="showEntrySuggestions ? 'true' : 'false'"
              @focus="onEntrySearchFocus"
              @blur="onEntrySearchBlur"
              @input="entryActivityId = ''"
            />
            <ul
              v-if="showEntrySuggestions && entrySuggestions.length"
              class="suggestions"
              role="listbox"
            >
              <li v-for="a in entrySuggestions" :key="a.id" role="option">
                <button type="button" @mousedown.prevent="pickSuggestion(a)">
                  <span>{{ a.name }}</span>
                  <span class="cost-tag" :class="`cost-tag--${costStyleClass(a.default_cost)}`">
                    {{ formatCost(a.default_cost) }}
                  </span>
                </button>
              </li>
            </ul>
          </div>
          <div class="entry-form__row">
            <input
              v-model="entryLabel"
              class="entry-form__label"
              type="text"
              placeholder="Libellé (hors catalogue = prévu/EDT seul)"
              required
            />
            <input
              v-model.number="entryCost"
              class="entry-form__cost"
              type="number"
              step="0.25"
              title="Positif = dépense, négatif = regain (ex. 0.5 ou 0.25)"
            />
            <button type="submit" class="primary-btn entry-form__submit" :disabled="isSaving">
              {{ entryKind === BATTERY_ENTRY_KINDS.PLANNED ? 'Planifier' : 'Ajouter' }}
            </button>
          </div>
          <div class="entry-plan-meta">
            <label class="entry-meta-field entry-meta-field--grow">
              <span class="entry-meta-field__label">Catégorie</span>
              <input
                v-model="entryCategoryName"
                type="text"
                list="battery-category-suggestions"
                placeholder="Catégorie"
                required
                aria-label="Catégorie EDT"
              />
              <datalist id="battery-category-suggestions">
                <option v-for="cat in categories" :key="cat.id" :value="cat.name" />
              </datalist>
            </label>
            <div class="entry-meta-field">
              <span class="entry-meta-field__label">Priorité</span>
              <button
                type="button"
                class="priority-pill priority-pill--btn"
                :class="`priority-pill--${entryPriority}`"
                :title="`${batteryPriorityMeta(entryPriority)?.label} — cliquer pour changer`"
                @click="cycleEntryPriority"
              >
                {{ priorityShort(entryPriority) }}
              </button>
            </div>
            <label class="entry-meta-field">
              <span class="entry-meta-field__label">Début</span>
              <input v-model="entryPlannedStart" type="time" />
            </label>
            <label class="entry-meta-field">
              <span class="entry-meta-field__label">Fin</span>
              <input v-model="entryPlannedEnd" type="time" />
            </label>
            <p class="entry-plan-hint">
              Horaires facultatifs
              {{ entryKind === BATTERY_ENTRY_KINDS.PLANNED ? ' — avec créneau → EDT' : '' }}.
              Sans créneau : un hobby du catalogue va dans Mes Hobbies. Un hobby hors catalogue reste sur l’EDT, en catégorie Hobbies.
              <span v-if="computedSlotDurationLabel">
                Durée : {{ computedSlotDurationLabel }}.
              </span>
            </p>
          </div>
          <div
            v-if="!entryPlannedStart || !entryPlannedEnd"
            class="duration-chips"
            role="group"
            aria-label="Durée"
          >
            <button
              v-for="preset in BATTERY_DURATION_PRESETS"
              :key="preset.id"
              type="button"
              class="duration-chip"
              :class="{ 'is-active': isFormDurationActive(preset.id) }"
              @click="setFormDurationChoice(preset.id === 'over_2h' ? 'over_2h' : preset.minutes)"
            >
              {{ preset.label }}
            </button>
            <button
              type="button"
              class="duration-chip"
              :class="{ 'is-active': isFormDurationActive(BATTERY_DURATION_ALL_DAY_ID) }"
              @click="setFormDurationChoice(BATTERY_DURATION_ALL_DAY_ID)"
            >
              Journée entière
            </button>
            <button
              type="button"
              class="duration-chip duration-chip--reset"
              :class="{ 'is-active': isFormDurationActive(BATTERY_DURATION_RESET_ID) }"
              title="Sans durée"
              @click="setFormDurationChoice(BATTERY_DURATION_RESET_ID)"
            >
              Défaut
            </button>
          </div>
          <p
            v-else-if="entryPlannedStart && entryPlannedEnd && computedSlotDurationLabel"
            class="entry-slot-duration"
          >
            Durée calculée : <strong>{{ computedSlotDurationLabel }}</strong>
          </p>
        </form>

        <div class="lists-grid" :class="{ 'lists-grid--linking': linkSourceId }">
          <div class="list-col list-col--plan">
            <h3 class="list-col__title">Prévu</h3>
            <p v-if="linkSourceId && plannedEntries.some((e) => e.id === linkSourceId)" class="link-mode-hint">
              Mode lien — clique une activité pour l’impliquer (Esc pour annuler).
            </p>
            <ul class="entry-list">
              <li
                v-for="row in plannedForestRows"
                :key="row.entry.id"
                class="entry-row entry-row--plan"
                :class="[
                  `entry-row--${costStyleClass(row.displayCost)}`,
                  {
                    'entry-row--done': isPlannedEntryDone(row.entry),
                    'entry-row--dragging': draggingEntryId === row.entry.id,
                    'entry-row--link-source': isLinkSource(row.entry.id),
                    'entry-row--link-target': isLinkTargetCandidate(row.entry.id),
                    'entry-row--nested': row.depth > 0,
                  },
                ]"
                :style="{ '--nest-depth': row.depth }"
                draggable="true"
                @dragstart="onEntryDragStart(BATTERY_ENTRY_KINDS.PLANNED, row.entry.id, $event)"
                @dragover="onEntryDragOver(row.entry.id, $event)"
                @drop="onEntryDrop(BATTERY_ENTRY_KINDS.PLANNED, row.entry.id, $event)"
                @dragend="onEntryDragEnd"
                @click="onEntryRowClick(row.entry, BATTERY_ENTRY_KINDS.PLANNED)"
              >
                <div class="entry-row__main">
                  <span class="entry-label" title="Cliquer pour modifier · glisser pour réordonner">
                    <span
                      v-if="formatPlannedSlot(row.entry.planned_start, row.entry.planned_end)"
                      class="entry-slot"
                    >
                      {{ formatPlannedSlot(row.entry.planned_start, row.entry.planned_end) }}
                    </span>
                    <span class="entry-label__text">{{ row.entry.label }}</span>
                    <span v-if="isPlannedEntryDone(row.entry)" class="entry-done-pill">fait</span>
                    <span
                      v-else-if="row.entry.skip_reason"
                      class="entry-skip-pill"
                      :title="skipReasonLabel(row.entry.skip_reason)"
                    >
                      {{ skipReasonLabel(row.entry.skip_reason) }}
                    </span>
                  </span>
                  <button
                    type="button"
                    class="priority-pill priority-pill--sm priority-pill--btn"
                    :class="`priority-pill--${row.entry.priority || 'p3'}`"
                    :title="`${batteryPriorityMeta(row.entry.priority)?.label} — cliquer pour changer`"
                    @click.stop="cycleEntryListPriority(row.entry)"
                  >
                    {{ priorityShort(row.entry.priority) }}
                  </button>
                  <button
                    v-if="entryAllowsDurationChips(row.entry)"
                    type="button"
                    class="duration-tag"
                    :class="{ 'is-active': durationEntryId === row.entry.id }"
                    title="Modifier la durée"
                    @click.stop="toggleDurationPicker(row.entry)"
                  >
                    {{ entryDurationLabel(row.entry) || 'Durée' }}
                  </button>
                  <span
                    v-else-if="entryDurationLabel(row.entry)"
                    class="duration-tag duration-tag--readonly"
                    title="Durée calculée depuis les horaires"
                  >
                    {{ entryDurationLabel(row.entry) }}
                  </span>
                  <span
                    class="cost-tag"
                    :class="`cost-tag--${costStyleClass(row.displayCost)}`"
                    :title="
                      row.childCount
                        ? `Coût agrégé (propre + ${row.childCount} liée(s))`
                        : ''
                    "
                  >
                    {{ formatCost(row.displayCost) }}
                  </span>
                  <button
                    type="button"
                    class="link-btn-icon"
                    :class="{ 'is-active': isLinkSource(row.entry.id) }"
                    :title="
                      isLinkSource(row.entry.id)
                        ? 'Annuler le mode lien'
                        : 'Lier des activités (implications)'
                    "
                    :aria-label="`Lier « ${row.entry.label} »`"
                    @click.stop="toggleLinkSource(row.entry)"
                  >
                    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M17 7h-4v2h4a3 3 0 1 1 0 6h-4v2h4a5 5 0 1 0 0-10zm-6 8H7a3 3 0 1 1 0-6h4V7H7a5 5 0 1 0 0 10h4v-2zm-1-4h4v2h-4v-2z"
                      />
                    </svg>
                    <span v-if="row.childCount" class="link-btn-icon__count">{{ row.childCount }}</span>
                  </button>
                  <button
                    v-if="!isPlannedEntryDone(row.entry)"
                    type="button"
                    class="fait-btn"
                    :disabled="completingPlannedId === row.entry.id"
                    :aria-label="`Marquer « ${row.entry.label} » comme fait`"
                    @mousedown.prevent
                    @click.stop="markPlannedDone(row.entry, $event)"
                  >
                    {{ completingPlannedId === row.entry.id ? '…' : 'Fait' }}
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Supprimer"
                    @click.stop="removeEntry(row.entry)"
                  >
                    ×
                  </button>
                </div>
                <div
                  v-if="durationEntryId === row.entry.id && entryAllowsDurationChips(row.entry)"
                  class="duration-chips"
                  role="group"
                  :aria-label="`Durée pour ${row.entry.label}`"
                >
                  <button
                    v-for="preset in BATTERY_DURATION_PRESETS"
                    :key="preset.id"
                    type="button"
                    class="duration-chip"
                    :class="{ 'is-active': entryDurationPresetActive(row.entry) === preset.id }"
                    :disabled="durationBusyId === row.entry.id"
                    @click.stop="
                      applyEntryDuration(
                        row.entry,
                        preset.id === 'over_2h' ? 'over_2h' : preset.minutes,
                      )
                    "
                  >
                    {{ preset.label }}
                  </button>
                  <button
                    type="button"
                    class="duration-chip"
                    :class="{
                      'is-active':
                        entryDurationPresetActive(row.entry) === BATTERY_DURATION_ALL_DAY_ID,
                    }"
                    :disabled="durationBusyId === row.entry.id"
                    @click.stop="applyEntryDuration(row.entry, 'all_day')"
                  >
                    Journée entière
                  </button>
                  <button
                    type="button"
                    class="duration-chip duration-chip--reset"
                    :disabled="durationBusyId === row.entry.id"
                    @click.stop="applyEntryDuration(row.entry, 'reset')"
                  >
                    Défaut
                  </button>
                </div>
              </li>
              <li v-if="!plannedForestRows.length" class="empty-line">Rien de planifié</li>
            </ul>
          </div>
          <div class="list-col list-col--actual">
            <h3 class="list-col__title">Réel</h3>
            <p v-if="linkSourceId && actualEntries.some((e) => e.id === linkSourceId)" class="link-mode-hint">
              Mode lien — clique une activité pour l’impliquer (Esc pour annuler).
            </p>
            <ul class="entry-list">
              <li
                v-for="row in actualForestRows"
                :key="row.entry.id"
                class="entry-row entry-row--actual"
                :class="[
                  `entry-row--${costStyleClass(row.displayCost)}`,
                  {
                    'entry-row--dragging': draggingEntryId === row.entry.id,
                    'entry-row--link-source': isLinkSource(row.entry.id),
                    'entry-row--link-target': isLinkTargetCandidate(row.entry.id),
                    'entry-row--nested': row.depth > 0,
                  },
                ]"
                :style="{ '--nest-depth': row.depth }"
                draggable="true"
                @dragstart="onEntryDragStart(BATTERY_ENTRY_KINDS.ACTUAL, row.entry.id, $event)"
                @dragover="onEntryDragOver(row.entry.id, $event)"
                @drop="onEntryDrop(BATTERY_ENTRY_KINDS.ACTUAL, row.entry.id, $event)"
                @dragend="onEntryDragEnd"
                @click="onEntryRowClick(row.entry, BATTERY_ENTRY_KINDS.ACTUAL)"
              >
                <div class="entry-row__main">
                  <span class="entry-label" title="Cliquer pour modifier · glisser pour réordonner">
                    <span
                      v-if="formatPlannedSlot(row.entry.planned_start, row.entry.planned_end)"
                      class="entry-slot"
                    >
                      {{ formatPlannedSlot(row.entry.planned_start, row.entry.planned_end) }}
                    </span>
                    <span class="entry-label__text">{{ row.entry.label }}</span>
                  </span>
                  <button
                    type="button"
                    class="priority-pill priority-pill--sm priority-pill--btn"
                    :class="`priority-pill--${row.entry.priority || 'p3'}`"
                    :title="`${batteryPriorityMeta(row.entry.priority)?.label} — cliquer pour changer`"
                    @click.stop="cycleEntryListPriority(row.entry)"
                  >
                    {{ priorityShort(row.entry.priority) }}
                  </button>
                  <button
                    v-if="entryAllowsDurationChips(row.entry)"
                    type="button"
                    class="duration-tag"
                    :class="{ 'is-active': durationEntryId === row.entry.id }"
                    title="Modifier la durée"
                    @click.stop="toggleDurationPicker(row.entry)"
                  >
                    {{ entryDurationLabel(row.entry) || 'Durée' }}
                  </button>
                  <span
                    v-else-if="entryDurationLabel(row.entry)"
                    class="duration-tag duration-tag--readonly"
                    title="Durée calculée depuis les horaires"
                  >
                    {{ entryDurationLabel(row.entry) }}
                  </span>
                  <input
                    v-if="editingCostEntryId === row.entry.id"
                    :data-cost-edit="row.entry.id"
                    v-model.number="editingCostValue"
                    class="cost-tag cost-tag--edit"
                    :class="`cost-tag--${costStyleClass(editingCostValue)}`"
                    type="number"
                    step="0.25"
                    aria-label="Modifier le coût"
                    @keydown.enter.prevent="commitEditActualCost(row.entry)"
                    @keydown.escape.prevent="cancelEditActualCost"
                    @blur="commitEditActualCost(row.entry)"
                    @click.stop
                  />
                  <button
                    v-else
                    type="button"
                    class="cost-tag cost-tag--btn"
                    :class="`cost-tag--${costStyleClass(row.displayCost)}`"
                    title="Modifier le coût"
                    @click.stop="startEditActualCost(row.entry)"
                  >
                    {{ formatCost(row.displayCost) }}
                  </button>
                  <button
                    type="button"
                    class="link-btn-icon"
                    :class="{ 'is-active': isLinkSource(row.entry.id) }"
                    :title="
                      isLinkSource(row.entry.id)
                        ? 'Annuler le mode lien'
                        : 'Lier des activités (implications)'
                    "
                    :aria-label="`Lier « ${row.entry.label} »`"
                    @click.stop="toggleLinkSource(row.entry)"
                  >
                    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
                      <path
                        fill="currentColor"
                        d="M17 7h-4v2h4a3 3 0 1 1 0 6h-4v2h4a5 5 0 1 0 0-10zm-6 8H7a3 3 0 1 1 0-6h4V7H7a5 5 0 1 0 0 10h4v-2zm-1-4h4v2h-4v-2z"
                      />
                    </svg>
                    <span v-if="row.childCount" class="link-btn-icon__count">{{ row.childCount }}</span>
                  </button>
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label="Supprimer"
                    @click.stop="removeEntry(row.entry)"
                  >
                    ×
                  </button>
                </div>
                <div
                  v-if="durationEntryId === row.entry.id && entryAllowsDurationChips(row.entry)"
                  class="duration-chips"
                  role="group"
                  :aria-label="`Durée pour ${row.entry.label}`"
                >
                  <button
                    v-for="preset in BATTERY_DURATION_PRESETS"
                    :key="preset.id"
                    type="button"
                    class="duration-chip"
                    :class="{ 'is-active': entryDurationPresetActive(row.entry) === preset.id }"
                    :disabled="durationBusyId === row.entry.id"
                    @click.stop="
                      applyEntryDuration(
                        row.entry,
                        preset.id === 'over_2h' ? 'over_2h' : preset.minutes,
                      )
                    "
                  >
                    {{ preset.label }}
                  </button>
                  <button
                    type="button"
                    class="duration-chip"
                    :class="{
                      'is-active': entryDurationPresetActive(row.entry) === BATTERY_DURATION_ALL_DAY_ID,
                    }"
                    :disabled="durationBusyId === row.entry.id"
                    @click.stop="applyEntryDuration(row.entry, 'all_day')"
                  >
                    Journée entière
                  </button>
                  <button
                    type="button"
                    class="duration-chip duration-chip--reset"
                    :disabled="durationBusyId === row.entry.id"
                    @click.stop="applyEntryDuration(row.entry, 'reset')"
                  >
                    Défaut
                  </button>
                </div>
              </li>
              <li v-if="!actualForestRows.length" class="empty-line">Aucune activité réelle</li>
            </ul>
          </div>
        </div>

      </section>

      <!-- Ressenti du soir : disponible pour tous les jours -->
      <section class="panel evening-panel">
        <h2 class="panel__title">Ressenti du soir</h2>
        <p class="panel__hint">Comment tu as fini la journée ?</p>
        <div class="evening-cards">
          <button
            v-for="opt in BATTERY_EVENING_FEELINGS"
            :key="opt.id"
            type="button"
            class="evening-card"
            :class="[`evening-card--${EVENING_META[opt.id].tone}`, { 'is-active': eveningFeeling === opt.id }]"
            @click="onEveningChange(opt.id)"
          >
            <span class="evening-card__dot" aria-hidden="true" />
            <span class="evening-card__label">{{ EVENING_META[opt.id].label }}</span>
            <span class="evening-card__hint">{{ EVENING_META[opt.id].hint }}</span>
          </button>
        </div>
      </section>
    </template>

    <div
      v-if="editEntry"
      class="battery-edit-overlay"
      @click.self="closeEntryEdit"
      @keydown.escape="closeEntryEdit"
    >
      <div
        class="battery-edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="battery-edit-title"
      >
        <h2 id="battery-edit-title" class="battery-edit-dialog__title">
          Modifier « {{ editEntry.label }} »
        </h2>
        <p class="battery-edit-dialog__sub">
          {{
            editEntry.kind === BATTERY_ENTRY_KINDS.PLANNED ? 'Prévu' : 'Réel'
          }}
          · {{ periodLabel }}
        </p>

        <label class="battery-edit-field">
          <span class="battery-edit-field__label">Nom</span>
          <input v-model="editLabel" type="text" class="battery-edit-input" required />
        </label>

        <div class="battery-edit-row">
          <label class="battery-edit-field battery-edit-field--grow">
            <span class="battery-edit-field__label">Catégorie</span>
            <input
              v-model="editCategoryName"
              type="text"
              list="battery-edit-category-suggestions"
              class="battery-edit-input"
              required
            />
            <datalist id="battery-edit-category-suggestions">
              <option v-for="cat in categories" :key="cat.id" :value="cat.name" />
            </datalist>
          </label>
          <div class="battery-edit-field">
            <span class="battery-edit-field__label">Priorité</span>
            <button
              type="button"
              class="priority-pill priority-pill--btn"
              :class="`priority-pill--${editPriority}`"
              :title="`${batteryPriorityMeta(editPriority)?.label} — cliquer pour changer`"
              @click="cycleEditPriority"
            >
              {{ priorityShort(editPriority) }}
            </button>
          </div>
          <label class="battery-edit-field">
            <span class="battery-edit-field__label">Coût</span>
            <input
              v-model.number="editCost"
              type="number"
              step="0.25"
              class="battery-edit-input battery-edit-input--cost"
              title="Positif = dépense, négatif = regain (ex. 0.5 ou 0.25)"
            />
          </label>
        </div>

        <div class="battery-edit-schedule-toggle" role="group" aria-label="Mode horaire">
          <button
            type="button"
            class="battery-edit-schedule-toggle__btn"
            :class="{ 'is-active': !editUseTimes }"
            @click="editUseTimes = false"
          >
            Sans créneau
          </button>
          <button
            type="button"
            class="battery-edit-schedule-toggle__btn"
            :class="{ 'is-active': editUseTimes }"
            @click="editUseTimes = true"
          >
            Avec horaire
          </button>
        </div>

        <div v-if="editUseTimes" class="battery-edit-row">
          <label class="battery-edit-field">
            <span class="battery-edit-field__label">Début</span>
            <input v-model="editStart" type="time" class="battery-edit-input" />
          </label>
          <label class="battery-edit-field">
            <span class="battery-edit-field__label">Fin</span>
            <input v-model="editEnd" type="time" class="battery-edit-input" />
          </label>
        </div>
        <p v-if="editUseTimes && editSlotDurationLabel" class="battery-edit-hint">
          Durée calculée · <strong>{{ editSlotDurationLabel }}</strong>
        </p>

        <div v-else class="duration-chips" role="group" aria-label="Durée">
          <button
            v-for="preset in BATTERY_DURATION_PRESETS"
            :key="preset.id"
            type="button"
            class="duration-chip"
            :class="{ 'is-active': isEditDurationActive(preset.id) }"
            @click="setEditDurationChoice(preset.id === 'over_2h' ? 'over_2h' : preset.minutes)"
          >
            {{ preset.label }}
          </button>
          <button
            type="button"
            class="duration-chip"
            :class="{ 'is-active': isEditDurationActive(BATTERY_DURATION_ALL_DAY_ID) }"
            @click="setEditDurationChoice(BATTERY_DURATION_ALL_DAY_ID)"
          >
            Journée entière
          </button>
          <button
            type="button"
            class="duration-chip duration-chip--reset"
            :class="{ 'is-active': isEditDurationActive(BATTERY_DURATION_RESET_ID) }"
            @click="setEditDurationChoice(BATTERY_DURATION_RESET_ID)"
          >
            Défaut
          </button>
        </div>

        <p v-if="editError" class="flash flash--error">{{ editError }}</p>
        <div class="battery-edit-actions">
          <button
            type="button"
            class="battery-confirm-cancel"
            :disabled="editBusy"
            @click="closeEntryEdit"
          >
            Annuler
          </button>
          <button type="button" class="primary-btn" :disabled="editBusy" @click="saveEntryEdit">
            {{ editBusy ? '…' : 'Enregistrer' }}
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="pendingDeleteEntry"
      class="battery-confirm-overlay"
      @click.self="cancelDeleteEntry"
      @keydown.escape="cancelDeleteEntry"
    >
      <div
        class="battery-confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="battery-delete-title"
        aria-describedby="battery-delete-message"
      >
        <h2 id="battery-delete-title" class="battery-confirm-title">Supprimer cette entrée ?</h2>
        <p id="battery-delete-message" class="battery-confirm-message">
          « {{ pendingDeleteEntry.label }} » sera retirée du
          {{ pendingDeleteEntry.kind === BATTERY_ENTRY_KINDS.PLANNED ? 'prévu' : 'réel' }}.
        </p>
        <p
          v-if="pendingDeleteEntry.source_type"
          class="battery-confirm-message battery-confirm-message--linked"
        >
          Cette entrée est liée
          {{
            pendingDeleteEntry.source_type === BATTERY_SOURCE_TYPES.TODO
              ? 'à une tâche TODO'
              : 'à une activité EDT'
          }}.
          Voulez-vous aussi supprimer la source (et ses éventuelles liaisons) ?
        </p>
        <div class="battery-confirm-actions">
          <template v-if="pendingDeleteEntry.source_type">
            <button
              type="button"
              class="battery-confirm-cancel"
              :disabled="isDeletingEntry"
              @click="cancelDeleteEntry"
            >
              Annuler
            </button>
            <button
              type="button"
              class="battery-confirm-cancel"
              :disabled="isDeletingEntry"
              @click="confirmDeleteEntryOnly"
            >
              Non, uniquement Batterie
            </button>
            <button
              type="button"
              class="battery-confirm-danger"
              :disabled="isDeletingEntry"
              @click="confirmDeleteEntryWithLinked"
            >
              {{ isDeletingEntry ? 'Suppression…' : 'Oui, supprimer les deux' }}
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              class="battery-confirm-cancel"
              :disabled="isDeletingEntry"
              @click="cancelDeleteEntry"
            >
              Annuler
            </button>
            <button
              type="button"
              class="battery-confirm-danger"
              :disabled="isDeletingEntry"
              @click="confirmDeleteEntryOnly"
            >
              {{ isDeletingEntry ? 'Suppression…' : 'Supprimer' }}
            </button>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.battery-page {
  position: relative;
  flex: 1;
  width: 100%;
  max-width: none;
  margin: 0;
  padding: 1.5rem 1.25rem 3rem;
  box-sizing: border-box;
  overflow-x: hidden;
  overflow-y: auto;
}

.bg-blob {
  position: absolute;
  border-radius: 50%;
  pointer-events: none;
  z-index: 0;
  filter: blur(2px);
}

.bg-blob--a {
  width: 420px;
  height: 420px;
  top: -120px;
  right: -80px;
  background: radial-gradient(circle, rgba(213, 181, 234, 0.35) 0%, transparent 70%);
}

.bg-blob--b {
  width: 360px;
  height: 360px;
  bottom: 10%;
  left: -100px;
  background: radial-gradient(circle, rgba(149, 209, 170, 0.22) 0%, transparent 70%);
}

.page-header,
.calendar-controls,
.hero-card,
.check-panel,
.panel,
.flash {
  position: relative;
  z-index: 1;
}

.page-header {
  margin-bottom: 1.5rem;
  text-align: center;
}

.page-title {
  margin: 0;
  font-size: 2rem;
  font-weight: 800;
  color: #2c3e50;
  letter-spacing: -0.5px;
}

.page-subtitle {
  margin: 0.5rem auto 0;
  max-width: 520px;
  color: #6c757d;
  font-size: 1rem;
  line-height: 1.45;
}

.calendar-controls {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 0.65rem;
  margin-bottom: 1.25rem;
}

.calendar-controls__nav-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-width: 0;
}

.navigation-group {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex: 1;
  min-width: 0;
  justify-content: space-between;
  background: rgba(255, 255, 255, 0.7);
  backdrop-filter: blur(10px);
  padding: 0.5rem 1rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.3);
  box-shadow: 0 4px 12px rgba(173, 129, 190, 0.05);
}

.nav-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.25rem;
  height: 2.25rem;
  border: none;
  border-radius: 12px;
  background: rgba(213, 181, 234, 0.18);
  color: #ad81be;
  cursor: pointer;
  flex-shrink: 0;
}

.nav-arrow svg {
  width: 1.1rem;
  height: 1.1rem;
}

.nav-arrow:hover {
  background: rgba(173, 129, 190, 0.28);
}

.nav-title {
  position: relative;
  flex: 1;
  text-align: center;
  min-width: 0;
}

.nav-title__date-btn {
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0.15rem 0.35rem;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
}

.nav-title__main {
  font-size: 1.05rem;
  font-weight: 800;
  color: #2c3e50;
  text-transform: capitalize;
}

.nav-title__badge {
  font-size: 0.72rem;
  font-weight: 700;
  color: #ad81be;
  background: rgba(213, 181, 234, 0.28);
  border-radius: 999px;
  padding: 0.12rem 0.55rem;
}

.nav-date-input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
  width: 0;
  height: 0;
}

.action-stack {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
  width: 100%;
}

.today-btn,
.catalog-btn,
.history-btn,
.primary-btn {
  border: none;
  border-radius: 12px;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.today-btn {
  flex-shrink: 0;
  padding: 0.55rem 0.85rem;
  background: rgba(255, 255, 255, 0.85);
  color: #ad81be;
  border: 1px solid rgba(213, 181, 234, 0.4);
  white-space: nowrap;
}

.catalog-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 0.55rem 1rem;
  background: linear-gradient(135deg, #ad81be, #8fa2d4);
  color: #fff;
  box-shadow: 0 4px 14px rgba(173, 129, 190, 0.28);
  box-sizing: border-box;
}

.history-btn {
  width: 100%;
  padding: 0.55rem 0.75rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: #8a7a98;
  background: transparent;
  border: 1px solid transparent;
  box-sizing: border-box;
}

.history-btn:hover {
  color: #ad81be;
  border-color: rgba(213, 181, 234, 0.4);
  background: rgba(213, 181, 234, 0.12);
}

.primary-btn {
  padding: 0 0.95rem;
  background: #ad81be;
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.5rem;
  box-sizing: border-box;
}

.primary-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.hero-card {
  background: linear-gradient(
    145deg,
    rgba(255, 255, 255, 0.82) 0%,
    rgba(213, 181, 234, 0.16) 55%,
    rgba(149, 209, 170, 0.12) 100%
  );
  backdrop-filter: blur(12px);
  border: 1px solid rgba(213, 181, 234, 0.4);
  border-radius: 16px;
  padding: 0.85rem 1.1rem 1rem;
  margin-bottom: 0.85rem;
  box-shadow: 0 6px 20px rgba(173, 129, 190, 0.07);
}

.hero-card__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem 1rem;
  margin-bottom: 0.65rem;
}

.hero-kicker {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #ad81be;
}

.hero-meta {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  gap: 0.85rem;
  flex-wrap: wrap;
}

.hero-meta li {
  display: flex;
  flex-direction: column;
  gap: 0.05rem;
  min-width: 3.2rem;
}

.hero-meta span {
  font-size: 0.68rem;
  font-weight: 600;
  color: #8a9098;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.hero-meta strong {
  font-size: 0.95rem;
  color: #2c3e50;
  font-variant-numeric: tabular-nums;
}

.hero-status {
  margin: 0.55rem 0 0;
  text-align: center;
  font-size: 0.85rem;
  font-weight: 600;
  color: #5a9e78;
}

.plan-hint {
  margin: -0.35rem 0 0.9rem;
  font-size: 0.88rem;
  color: #8a6a40;
  line-height: 1.4;
}

.plan-hint--soft {
  color: #6d5a7e;
}

.check-panel {
  margin-bottom: 1rem;
  padding: 1rem 1.15rem 1.1rem;
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(213, 181, 234, 0.28);
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.check-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 0.9rem 1.35rem;
}

.check-block {
  flex: 1;
  min-width: 160px;
}

.check-label {
  margin: 0 0 0.45rem;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #8a9098;
}

.mini-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.mini-chip {
  border: 1px solid rgba(173, 129, 190, 0.3);
  background: rgba(255, 255, 255, 0.7);
  border-radius: 9px;
  min-width: 2.15rem;
  height: 2.15rem;
  padding: 0 0.55rem;
  font-size: 0.88rem;
  font-weight: 700;
  color: #6c757d;
  cursor: pointer;
}

.mini-chip--text {
  min-width: 0;
  height: auto;
  padding: 0.4rem 0.7rem;
  font-size: 0.82rem;
}

.mini-chip.is-active {
  background: rgba(173, 129, 190, 0.35);
  border-color: rgba(173, 129, 190, 0.65);
  color: #2c3e50;
}

.sleep-times {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.65rem;
}

.sleep-time-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #8a9098;
}

.sleep-time-field input {
  border: 1px solid rgba(213, 181, 234, 0.4);
  border-radius: 9px;
  padding: 0.5rem 0.55rem;
  background: rgba(255, 255, 255, 0.85);
  font: inherit;
  font-size: 0.95rem;
  font-weight: 600;
  color: #2c3e50;
  text-transform: none;
  letter-spacing: normal;
}

.sleep-metrics {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem 1.25rem;
}

.sleep-metric {
  margin: 0;
  font-size: 0.88rem;
  color: #6c757d;
}

.sleep-metric strong {
  margin-left: 0.35rem;
  color: #2c3e50;
  font-variant-numeric: tabular-nums;
}

.panel {
  background: rgba(255, 255, 255, 0.68);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(213, 181, 234, 0.35);
  border-radius: 18px;
  padding: 1.15rem 1.1rem 1.3rem;
  margin-bottom: 1rem;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  overflow-x: hidden;
}

.panel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  margin-bottom: 0.75rem;
}

.panel__title {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 800;
  color: #2c3e50;
}

.panel__hint {
  margin: 0.35rem 0 0.85rem;
  font-size: 0.9rem;
  color: #6c757d;
}

.kind-toggle {
  display: flex;
  padding: 0.22rem;
  border-radius: 10px;
  background: rgba(213, 181, 234, 0.15);
  border: 1px solid rgba(213, 181, 234, 0.3);
}

.kind-toggle__btn {
  border: none;
  border-radius: 8px;
  padding: 0.4rem 0.75rem;
  font-size: 0.82rem;
  font-weight: 700;
  color: #6c757d;
  background: transparent;
  cursor: pointer;
}

.kind-toggle__btn.is-active {
  background: #fff;
  color: #ad81be;
  box-shadow: 0 2px 6px rgba(173, 129, 190, 0.12);
}

.plan-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem 0.55rem;
  margin-bottom: 0.9rem;
  padding: 0.55rem 0.75rem;
  border-radius: 12px;
  background: rgba(143, 162, 212, 0.12);
  font-size: 0.88rem;
  color: #495057;
}

.plan-summary.is-over {
  background: rgba(232, 160, 192, 0.18);
}

.plan-summary .dot {
  opacity: 0.4;
}

.over-pill {
  font-size: 0.75rem;
  font-weight: 700;
  color: #c45c5c;
  background: rgba(196, 92, 92, 0.12);
  border-radius: 999px;
  padding: 0.15rem 0.55rem;
}

.link-btn {
  border: none;
  background: none;
  color: #7a5a8e;
  font: inherit;
  font-weight: 700;
  font-size: 0.85rem;
  cursor: pointer;
  text-decoration: underline;
  padding: 0;
  margin-left: auto;
}

.entry-form {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 1rem;
  min-width: 0;
  max-width: 100%;
}

.entry-form__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 5rem 7.5rem;
  gap: 0.5rem;
  align-items: stretch;
}

.entry-form__label,
.entry-form__cost,
.entry-form__submit {
  width: 100%;
  box-sizing: border-box;
}

.entry-form__submit {
  min-width: 0;
}

.entry-search-wrap {
  position: relative;
  width: 100%;
}

.entry-search-wrap input,
.entry-form input {
  border: 1px solid rgba(213, 181, 234, 0.45);
  border-radius: 10px;
  padding: 0.5rem 0.65rem;
  background: rgba(255, 255, 255, 0.88);
  color: #2c3e50;
  font: inherit;
}

.entry-search-input {
  width: 100%;
  box-sizing: border-box;
  border-radius: 999px !important;
  padding-left: 1rem !important;
  padding-right: 1rem !important;
  background: rgba(255, 255, 255, 0.95) !important;
  box-shadow: 0 2px 10px rgba(173, 129, 190, 0.08);
}

.entry-search-input:focus {
  outline: none;
  border-color: rgba(173, 129, 190, 0.65);
  box-shadow: 0 0 0 3px rgba(173, 129, 190, 0.18);
}

.suggestions {
  position: absolute;
  z-index: 6;
  left: 0;
  right: 0;
  margin: 0.4rem 0 0;
  padding: 0.35rem;
  list-style: none;
  background: #fff;
  border: 1px solid rgba(213, 181, 234, 0.45);
  border-radius: 14px;
  max-height: 220px;
  overflow: auto;
  box-shadow: 0 12px 28px rgba(44, 62, 80, 0.14);
}

.suggestions button {
  width: 100%;
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  border: none;
  background: transparent;
  padding: 0.45rem 0.55rem;
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
  font: inherit;
}

.suggestions button:hover {
  background: rgba(213, 181, 234, 0.2);
}

.lists-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1rem;
  min-width: 0;
  max-width: 100%;
}

.list-col {
  border-radius: 14px;
  padding: 0.75rem;
  min-height: 4rem;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.list-col--plan {
  background: rgba(143, 162, 212, 0.1);
  border: 1px solid rgba(143, 162, 212, 0.22);
}

.list-col--actual {
  background: rgba(173, 129, 190, 0.08);
  border: 1px solid rgba(173, 129, 190, 0.2);
}

.list-col__title {
  margin: 0 0 0.55rem;
  font-size: 0.82rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #6c757d;
}

.entry-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.35rem;
  min-width: 0;
  max-width: 100%;
}

.entry-row {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  border-radius: 10px;
  padding: 0.25rem 0.35rem;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.entry-row__main {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0.3rem;
  min-width: 0;
  max-width: 100%;
}

.entry-row__main > .entry-label {
  flex: 1 1 auto;
  min-width: 0;
}

.entry-row__main > .duration-tag,
.entry-row__main > .cost-tag,
.entry-row__main > .fait-btn,
.entry-row__main > .icon-btn,
.entry-row__main > .link-btn-icon,
.entry-row__main > .priority-pill {
  flex: 0 0 auto;
}

.entry-row--plan,
.entry-row--actual {
  cursor: grab;
  touch-action: manipulation;
}

.entry-row--plan:active,
.entry-row--actual:active {
  cursor: grabbing;
}

.entry-row--dragging {
  opacity: 0.55;
}

.fait-btn {
  border: none;
  border-radius: 8px;
  padding: 0.28rem 0.65rem;
  background: rgba(255, 255, 255, 0.8);
  color: #5a6b8a;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
  transition: background 0.15s ease, transform 0.15s ease;
}

.fait-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.98);
  transform: translateY(-1px);
}

.fait-btn:disabled {
  opacity: 0.6;
  cursor: wait;
}

.skip-btn {
  border: 1px solid rgba(173, 129, 190, 0.35);
  border-radius: 8px;
  padding: 0.28rem 0.55rem;
  background: rgba(255, 255, 255, 0.65);
  color: #6d5a7e;
  font: inherit;
  font-size: 0.72rem;
  font-weight: 750;
  cursor: pointer;
}

.skip-btn.is-active {
  background: rgba(213, 181, 234, 0.35);
  border-color: rgba(173, 129, 190, 0.55);
}

.skip-reasons {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  padding: 0 0.15rem 0.25rem;
}

.skip-chip {
  border: 1px solid rgba(173, 129, 190, 0.35);
  border-radius: 999px;
  padding: 0.22rem 0.55rem;
  background: rgba(255, 255, 255, 0.8);
  color: #5e4a6c;
  font: inherit;
  font-size: 0.72rem;
  font-weight: 650;
  cursor: pointer;
}

.skip-chip.is-active {
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  border-color: transparent;
  color: #fff;
}

.duration-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  border: 1px solid rgba(143, 162, 212, 0.4);
  background: rgba(143, 162, 212, 0.12);
  color: #5a6b8a;
  border-radius: 999px;
  padding: 0.12rem 0.45rem;
  font-size: 0.72rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  line-height: 1.2;
}

.duration-tag.is-active,
.duration-tag:hover {
  border-color: rgba(143, 162, 212, 0.7);
  background: rgba(143, 162, 212, 0.22);
}

.duration-tag.is-overridden {
  border-style: dashed;
}

.duration-tag__dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #8fa2d4;
}

.duration-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem;
  padding: 0.15rem 0.15rem 0.4rem;
  max-width: 100%;
  box-sizing: border-box;
}

.duration-chip {
  flex: 0 1 auto;
  border: 1px solid rgba(143, 162, 212, 0.35);
  background: rgba(255, 255, 255, 0.8);
  color: #5a6b8a;
  border-radius: 999px;
  padding: 0.18rem 0.5rem;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}

.duration-chip:disabled {
  opacity: 0.75;
  cursor: default;
}

.duration-chip.is-active {
  background: rgba(143, 162, 212, 0.28);
  border-color: rgba(143, 162, 212, 0.65);
  color: #3d4f6f;
}

.duration-chip--reset {
  color: #8a9098;
  border-style: dashed;
}

.entry-skip-pill {
  text-decoration: none;
  font-size: 0.68rem;
  font-weight: 750;
  color: #6d5a7e;
  background: rgba(213, 181, 234, 0.35);
  border-radius: 999px;
  padding: 0.1rem 0.4rem;
}

/* Dépense : lilas doux (palette app) — Restore : bleu perle */
.entry-row--drain-1 { background: rgba(236, 228, 242, 0.75); }
.entry-row--drain-2 { background: rgba(224, 210, 234, 0.65); }
.entry-row--drain-3 { background: rgba(205, 184, 222, 0.5); }
.entry-row--drain-4 { background: rgba(186, 158, 206, 0.42); }
.entry-row--drain-5 { background: rgba(168, 138, 192, 0.38); }

.entry-row--restore-1 { background: rgba(232, 238, 248, 0.8); }
.entry-row--restore-2 { background: rgba(214, 224, 240, 0.7); }
.entry-row--restore-3 { background: rgba(190, 206, 230, 0.55); }
.entry-row--restore-4 { background: rgba(166, 186, 220, 0.45); }
.entry-row--restore-5 { background: rgba(148, 172, 210, 0.4); }

.entry-label {
  display: inline-flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0.3rem;
  font-weight: 600;
  color: #2c3e50;
  font-size: 0.92rem;
  min-width: 0;
}

.entry-label__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.entry-row--done {
  opacity: 0.58;
  background: rgba(173, 129, 190, 0.08) !important;
}

.entry-row--done .entry-label {
  color: #8a9098;
  text-decoration: line-through;
  text-decoration-thickness: 1px;
}

.entry-done-pill {
  text-decoration: none;
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #5a6b8a;
  background: rgba(143, 162, 212, 0.32);
  border-radius: 999px;
  padding: 0.1rem 0.4rem;
}

.cost-tag {
  font-variant-numeric: tabular-nums;
  font-weight: 800;
  font-size: 0.85rem;
  color: #6c757d;
  border-radius: 999px;
  padding: 0.15rem 0.45rem;
}

.cost-tag--btn {
  border: none;
  cursor: pointer;
  font: inherit;
  font-variant-numeric: tabular-nums;
  font-weight: 800;
  font-size: 0.85rem;
  line-height: 1.2;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}

.cost-tag--btn:hover {
  transform: scale(1.05);
  box-shadow: 0 1px 4px rgba(44, 62, 80, 0.12);
}

.cost-tag--edit {
  width: 3.4rem;
  border: 1px solid rgba(173, 129, 190, 0.55);
  text-align: center;
  padding: 0.15rem 0.25rem;
  outline: none;
  box-sizing: border-box;
}

.cost-tag--neutral {
  background: rgba(173, 129, 190, 0.18);
  color: #6c757d;
}

.cost-tag--drain-1,
.cost-tag--drain-2 {
  background: rgba(173, 129, 190, 0.22);
  color: #6b5a78;
}
.cost-tag--drain-3 {
  background: rgba(173, 129, 190, 0.32);
  color: #5e4a6c;
}
.cost-tag--drain-4,
.cost-tag--drain-5 {
  background: rgba(173, 129, 190, 0.42);
  color: #4f3d5c;
}

.cost-tag--restore-1,
.cost-tag--restore-2 {
  background: rgba(143, 162, 212, 0.22);
  color: #4f5f7a;
}
.cost-tag--restore-3 {
  background: rgba(143, 162, 212, 0.32);
  color: #445570;
}
.cost-tag--restore-4,
.cost-tag--restore-5 {
  background: rgba(143, 162, 212, 0.42);
  color: #3a4a66;
}

.battery-edit-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(28, 24, 36, 0.45);
  backdrop-filter: blur(4px);
}

.battery-edit-dialog {
  width: min(440px, 100%);
  max-height: min(90vh, 720px);
  overflow: auto;
  padding: 1.25rem 1.35rem 1.1rem;
  border-radius: 18px;
  background: linear-gradient(165deg, #fffafc 0%, #f3eef8 100%);
  border: 1px solid rgba(173, 129, 190, 0.3);
  box-shadow: 0 18px 40px rgba(60, 40, 80, 0.22);
}

.battery-edit-dialog__title {
  margin: 0;
  font-size: 1.12rem;
  color: #4a3d58;
}

.battery-edit-dialog__sub {
  margin: 0.3rem 0 0.85rem;
  font-size: 0.86rem;
  color: #7a7488;
}

.battery-edit-field {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  min-width: 0;
}

.battery-edit-field--grow {
  flex: 1 1 10rem;
}

.battery-edit-field__label {
  font-size: 0.72rem;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #5c5368;
}

.battery-edit-input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.45rem 0.6rem;
  border-radius: 10px;
  border: 1px solid rgba(143, 162, 212, 0.35);
  background: rgba(255, 255, 255, 0.9);
  color: #2c3e50;
  font-size: 0.92rem;
}

.battery-edit-input--cost {
  width: 5.5rem;
}

.battery-edit-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.55rem;
  align-items: flex-end;
  margin-bottom: 0.75rem;
}

.battery-edit-schedule-toggle {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.3rem;
  padding: 0.28rem;
  margin-bottom: 0.75rem;
  border-radius: 12px;
  background: rgba(143, 162, 212, 0.14);
  border: 1px solid rgba(143, 162, 212, 0.22);
}

.battery-edit-schedule-toggle__btn {
  border: none;
  border-radius: 9px;
  padding: 0.48rem 0.55rem;
  font-size: 0.82rem;
  font-weight: 700;
  color: #5a6278;
  background: transparent;
  cursor: pointer;
}

.battery-edit-schedule-toggle__btn.is-active {
  background: #fff;
  color: #3d4a68;
  box-shadow: 0 2px 8px rgba(60, 50, 90, 0.1);
}

.battery-edit-hint {
  margin: -0.35rem 0 0.75rem;
  font-size: 0.8rem;
  color: #5a6278;
}

.battery-edit-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.55rem;
  margin-top: 1rem;
}

.battery-confirm-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(44, 62, 80, 0.35);
  backdrop-filter: blur(4px);
}

.battery-confirm-dialog {
  width: 100%;
  max-width: 28rem;
  padding: 1.25rem;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.96);
  border: 1px solid rgba(213, 181, 234, 0.35);
  box-shadow: 0 18px 40px rgba(60, 30, 80, 0.16);
}

.battery-confirm-title {
  margin: 0 0 0.55rem;
  font-size: 1.15rem;
  color: #2c3e50;
}

.battery-confirm-message {
  margin: 0 0 0.55rem;
  font-size: 0.92rem;
  color: #6c757d;
  line-height: 1.4;
}

.battery-confirm-message--linked {
  color: #ad81be;
  font-weight: 600;
}

.battery-confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: flex-end;
  margin-top: 0.85rem;
}

.battery-confirm-cancel,
.battery-confirm-danger {
  border-radius: 10px;
  padding: 0.5rem 0.85rem;
  font: inherit;
  font-size: 0.88rem;
  font-weight: 700;
  cursor: pointer;
}

.battery-confirm-cancel {
  border: 1px solid rgba(173, 129, 190, 0.35);
  background: rgba(255, 255, 255, 0.85);
  color: #6c757d;
}

.battery-confirm-danger {
  border: 1px solid rgba(196, 92, 92, 0.45);
  background: rgba(196, 92, 92, 0.9);
  color: #fff;
}

.icon-btn {
  border: none;
  background: transparent;
  color: #c45c5c;
  font-size: 1.25rem;
  line-height: 1;
  cursor: pointer;
  padding: 0.15rem 0.35rem;
  border-radius: 8px;
}

.icon-btn:hover {
  background: rgba(196, 92, 92, 0.1);
}

.empty-line {
  color: #8a9098;
  font-size: 0.88rem;
  padding: 0.25rem 0;
}

.evening-panel {
  background: linear-gradient(
    160deg,
    rgba(255, 255, 255, 0.7) 0%,
    rgba(232, 160, 192, 0.12) 100%
  );
}

.evening-cards {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}

.evening-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  text-align: center;
  border: 1.5px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.7);
  border-radius: 16px;
  padding: 1rem 0.65rem;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.evening-card:hover {
  transform: translateY(-2px);
}

.evening-card.is-active {
  box-shadow: 0 6px 18px rgba(173, 129, 190, 0.18);
}

.evening-card--empty.is-active {
  border-color: #e8a0c0;
  background: rgba(232, 160, 192, 0.22);
}

.evening-card--just.is-active {
  border-color: #8fa2d4;
  background: rgba(143, 162, 212, 0.22);
}

.evening-card--left.is-active {
  border-color: #95d1aa;
  background: rgba(149, 209, 170, 0.22);
}

.evening-card__dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  margin-bottom: 0.15rem;
  background: #ad81be;
}

.evening-card--empty .evening-card__dot {
  background: linear-gradient(135deg, #e8a0c0, #c45c5c);
}

.evening-card--just .evening-card__dot {
  background: linear-gradient(135deg, #8fa2d4, #ad81be);
}

.evening-card--left .evening-card__dot {
  background: linear-gradient(135deg, #95d1aa, #72a098);
}

.evening-card__label {
  font-weight: 800;
  font-size: 0.95rem;
  color: #2c3e50;
}

.evening-card__hint {
  font-size: 0.75rem;
  color: #8a9098;
  line-height: 1.3;
}

.flash {
  margin: 0 0 1rem;
  color: #6c757d;
  font-size: 0.95rem;
}

.flash--error {
  color: #c45c5c;
  font-weight: 600;
}

@media (max-width: 860px) {
  .lists-grid,
  .evening-cards {
    grid-template-columns: 1fr;
  }

  .entry-form__row {
    grid-template-columns: 1fr;
  }

  .entry-form__submit {
    width: 100%;
  }

  .sleep-times {
    grid-template-columns: 1fr;
  }

  .calendar-controls__nav-row {
    flex-wrap: nowrap;
  }

  .navigation-group {
    padding: 0.45rem 0.65rem;
    gap: 0.4rem;
  }

  .nav-title__main {
    font-size: 0.92rem;
  }

  .today-btn {
    padding: 0.5rem 0.65rem;
    font-size: 0.82rem;
  }

  .history-btn {
    background: rgba(213, 181, 234, 0.12);
    border-color: rgba(213, 181, 234, 0.35);
    color: #6b4f7c;
  }

  .battery-page {
    padding: 1rem 0.85rem 2.5rem;
  }

  .panel {
    padding: 1rem 0.85rem 1.15rem;
  }

  .list-col {
    padding: 0.55rem;
  }

  .entry-row__main {
    flex-wrap: wrap;
    gap: 0.3rem 0.35rem;
  }

  .entry-row__main > .entry-label {
    flex: 1 1 100%;
  }

  .duration-tag {
    padding: 0.1rem 0.35rem;
    font-size: 0.68rem;
  }

  .cost-tag,
  .cost-tag--btn {
    padding: 0.1rem 0.35rem;
    font-size: 0.78rem;
  }

  .fait-btn {
    padding: 0.22rem 0.5rem;
    font-size: 0.72rem;
    margin-left: auto;
  }

  .entry-row--actual .entry-row__main > .icon-btn {
    margin-left: auto;
  }

  .icon-btn {
    padding: 0.1rem 0.25rem;
    font-size: 1.1rem;
  }

  .duration-chip {
    padding: 0.14rem 0.4rem;
    font-size: 0.68rem;
  }
}

.entry-plan-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem 0.85rem;
  align-items: flex-end;
  margin: 0.55rem 0 0.25rem;
  padding: 0.75rem 0.85rem;
  border-radius: 14px;
  background: linear-gradient(165deg, rgba(255, 255, 255, 0.78), rgba(236, 230, 245, 0.5));
  border: 1px solid rgba(173, 129, 190, 0.22);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.65);
}

.entry-meta-field {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
}

.entry-meta-field__label {
  font-size: 0.72rem;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #5c5368;
}

.entry-meta-field--grow {
  flex: 1 1 12rem;
  min-width: 10rem;
}

.entry-meta-field select,
.entry-meta-field input {
  font: inherit;
  font-size: 0.95rem;
  font-weight: 600;
  text-transform: none;
  letter-spacing: 0;
  color: #2f2938;
  border-radius: 12px;
  border: 1.5px solid rgba(140, 118, 168, 0.35);
  background: #fff;
  padding: 0.5rem 0.7rem;
  box-shadow: 0 1px 2px rgba(60, 40, 80, 0.04);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.entry-meta-field select:focus,
.entry-meta-field input:focus {
  outline: none;
  border-color: rgba(150, 110, 190, 0.65);
  box-shadow: 0 0 0 3px rgba(173, 129, 190, 0.22);
}

.entry-meta-field input::placeholder {
  color: #7a7388;
  font-weight: 500;
  opacity: 1;
}

.entry-plan-hint {
  flex: 1 1 100%;
  margin: 0;
  font-size: 0.78rem;
  font-weight: 550;
  text-transform: none;
  letter-spacing: 0;
  color: #5f566c;
}

.entry-slot-duration {
  margin: 0.35rem 0 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: #4a5f8f;
}

.duration-tag--readonly {
  cursor: default;
  opacity: 0.92;
}

.entry-slot {
  display: inline-block;
  margin-right: 0.35rem;
  padding: 0.08rem 0.32rem;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 700;
  color: #5a6b8a;
  font-variant-numeric: tabular-nums;
  background: rgba(143, 162, 212, 0.14);
  border: 1px solid rgba(143, 162, 212, 0.28);
}

.priority-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2.6rem;
  min-height: 2rem;
  padding: 0.28rem 0.55rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  border: 1.5px solid transparent;
  vertical-align: middle;
  flex-shrink: 0;
}

.priority-pill--btn {
  cursor: pointer;
  font: inherit;
  font-size: inherit;
  font-weight: 800;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.priority-pill--btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 3px 8px rgba(60, 40, 80, 0.1);
}

.priority-pill--sm {
  min-width: 1.55rem;
  min-height: 1.25rem;
  padding: 0.05rem 0.28rem;
  font-size: 0.58rem;
  line-height: 1.1;
  border-width: 1px;
}

.priority-pill--obligatoire {
  background: rgba(196, 92, 92, 0.22);
  border-color: rgba(196, 92, 92, 0.45);
  color: #8a3030;
}

.priority-pill--p1 {
  background: rgba(212, 160, 23, 0.26);
  border-color: rgba(212, 160, 23, 0.5);
  color: #7a5a08;
}

.priority-pill--p2 {
  background: rgba(143, 162, 212, 0.28);
  border-color: rgba(143, 162, 212, 0.5);
  color: #3a5080;
}

.priority-pill--p3 {
  background: rgba(110, 120, 145, 0.2);
  border-color: rgba(110, 120, 145, 0.4);
  color: #3f4658;
}

.priority-pill--p4 {
  background: rgba(110, 120, 145, 0.12);
  border-color: rgba(110, 120, 145, 0.28);
  color: #5a6270;
}

.link-mode-hint {
  margin: 0 0 0.45rem;
  font-size: 0.78rem;
  font-weight: 600;
  color: #5a6b8a;
}

.link-btn-icon {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.7rem;
  height: 1.7rem;
  border-radius: 8px;
  border: 1px solid rgba(143, 162, 212, 0.4);
  background: rgba(143, 162, 212, 0.12);
  color: #4a5f8f;
  cursor: pointer;
  flex-shrink: 0;
  padding: 0;
}

.link-btn-icon:hover,
.link-btn-icon.is-active {
  background: rgba(143, 162, 212, 0.28);
  border-color: rgba(100, 120, 180, 0.55);
}

.link-btn-icon__count {
  position: absolute;
  top: -0.35rem;
  right: -0.35rem;
  min-width: 0.95rem;
  height: 0.95rem;
  padding: 0 0.2rem;
  border-radius: 999px;
  background: rgba(173, 129, 190, 0.9);
  color: #fff;
  font-size: 0.58rem;
  font-weight: 800;
  line-height: 0.95rem;
  text-align: center;
}

.entry-row--nested {
  margin-left: calc(var(--nest-depth, 1) * 0.85rem);
  border-left: 2px solid rgba(143, 162, 212, 0.4);
  border-radius: 0 12px 12px 0;
  background: rgba(143, 162, 212, 0.05);
}

.entry-row--link-source {
  opacity: 0.55;
  outline: 2px dashed rgba(120, 100, 160, 0.55);
  outline-offset: 1px;
  filter: grayscale(0.35);
}

.entry-row--link-target {
  cursor: pointer;
  box-shadow: inset 0 0 0 1.5px rgba(90, 140, 200, 0.45);
}

.lists-grid--linking .entry-row:not(.entry-row--link-source):not(.entry-row--link-target) {
  opacity: 0.72;
}

.entry-row__main {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}

.entry-row__main > .entry-label {
  flex: 1 1 auto;
  min-width: 0;
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.3rem;
}

.entry-label__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}

@media (prefers-color-scheme: dark) {
  .page-title,
  .nav-title__main,
  .hero-meta strong,
  .panel__title,
  .entry-label,
  .evening-card__label,
  .sleep-metric strong,
  .plan-summary strong,
  .hero-kicker {
    color: #f0e8f8;
  }

  .page-subtitle,
  .panel__hint,
  .check-label,
  .list-col__title,
  .empty-line,
  .flash,
  .evening-card__hint,
  .hero-meta span,
  .sleep-metric,
  .sleep-time-field,
  .plan-summary,
  .chart-legend,
  .subtle {
    color: #c5c0cb;
  }

  .navigation-group,
  .hero-card,
  .check-panel,
  .panel,
  .evening-card:not(.is-active),
  .mini-chip:not(.is-active),
  .entry-form input,
  .entry-search-wrap input,
  .entry-search-input,
  .sleep-time-field input,
  .today-btn,
  .history-btn {
    background: rgba(35, 30, 48, 0.92) !important;
    border-color: rgba(213, 181, 234, 0.28);
    color: #f0e8f8 !important;
    box-shadow: none;
  }

  .entry-search-input:focus {
    border-color: rgba(213, 181, 234, 0.55);
    box-shadow: 0 0 0 3px rgba(173, 129, 190, 0.22);
  }

  .entry-search-input::placeholder {
    color: #9a8fa8;
  }

  .mini-chip:not(.is-active) {
    background: rgba(40, 32, 52, 0.95);
    border-color: rgba(213, 181, 234, 0.38);
    color: #f0e8f8;
  }

  .mini-chip:hover:not(.is-active) {
    background: rgba(213, 181, 234, 0.22);
    border-color: rgba(213, 181, 234, 0.5);
  }

  .mini-chip.is-active {
    background: linear-gradient(135deg, var(--color-primary), var(--color-primary-dark));
    border-color: var(--color-primary-dark);
    color: #fff;
    box-shadow: 0 4px 12px color-mix(in srgb, var(--color-primary-dark) 30%, transparent);
  }

  .evening-card:not(.is-active) {
    background: rgba(40, 32, 52, 0.95);
    border-color: rgba(213, 181, 234, 0.38);
    color: #f0e8f8;
  }

  .evening-card.is-active {
    box-shadow: 0 4px 14px color-mix(in srgb, var(--color-primary-dark) 28%, transparent);
  }

  .evening-card--empty.is-active {
    background: linear-gradient(135deg, rgba(232, 160, 192, 0.55), rgba(196, 92, 92, 0.45));
    border-color: #e8a0c0;
    color: #fff;
  }

  .evening-card--just.is-active {
    background: linear-gradient(135deg, rgba(143, 162, 212, 0.55), rgba(173, 129, 190, 0.5));
    border-color: #8fa2d4;
    color: #fff;
  }

  .evening-card--left.is-active {
    background: linear-gradient(135deg, rgba(149, 209, 170, 0.55), rgba(114, 160, 152, 0.5));
    border-color: #95d1aa;
    color: #fff;
  }

  .evening-card.is-active .evening-card__label,
  .evening-card.is-active .evening-card__hint {
    color: #fff;
  }

  .nav-arrow {
    background: rgba(213, 181, 234, 0.18);
    color: #d5b5ea;
  }

  .nav-title__badge {
    color: #d5b5ea;
    background: rgba(213, 181, 234, 0.22);
  }

  .hero-status {
    color: #95d1aa;
  }

  .plan-hint {
    color: #e8c04a;
  }

  .kind-toggle {
    background: rgba(213, 181, 234, 0.12);
    border-color: rgba(213, 181, 234, 0.25);
  }

  .kind-toggle__btn {
    color: #c5c0cb;
  }

  .kind-toggle__btn.is-active {
    background: linear-gradient(135deg, var(--color-primary), var(--color-primary-dark));
    border-color: var(--color-primary-dark);
    color: #fff;
    box-shadow: 0 4px 12px color-mix(in srgb, var(--color-primary-dark) 28%, transparent);
  }

  .suggestions {
    background: #2a2438;
    border-color: rgba(213, 181, 234, 0.25);
  }

  .suggestions button {
    color: #f0e8f8;
  }

  .fait-btn {
    background: rgba(25, 20, 35, 0.55);
    color: #b8c6e0;
  }

  .list-col--plan {
    background: rgba(143, 162, 212, 0.12);
    border-color: rgba(143, 162, 212, 0.22);
  }

  .list-col--actual {
    background: rgba(173, 129, 190, 0.1);
    border-color: rgba(173, 129, 190, 0.2);
  }

  .entry-row--done .entry-label {
    color: #adb5bd;
  }

  .link-btn {
    color: #d5b5ea;
  }

  .entry-row--drain-1 { background: rgba(173, 129, 190, 0.18); }
  .entry-row--drain-2 { background: rgba(173, 129, 190, 0.26); }
  .entry-row--drain-3 { background: rgba(173, 129, 190, 0.34); }
  .entry-row--drain-4 { background: rgba(173, 129, 190, 0.42); }
  .entry-row--drain-5 { background: rgba(173, 129, 190, 0.5); }

  .entry-row--restore-1 { background: rgba(143, 162, 212, 0.18); }
  .entry-row--restore-2 { background: rgba(143, 162, 212, 0.26); }
  .entry-row--restore-3 { background: rgba(143, 162, 212, 0.34); }
  .entry-row--restore-4 { background: rgba(143, 162, 212, 0.42); }
  .entry-row--restore-5 { background: rgba(143, 162, 212, 0.5); }

  .priority-pill--obligatoire {
    background: rgba(220, 110, 110, 0.45);
    border-color: rgba(255, 170, 170, 0.65);
    color: #ffe8e8;
  }

  .priority-pill--p1 {
    background: rgba(230, 180, 60, 0.42);
    border-color: rgba(255, 220, 140, 0.65);
    color: #fff4d6;
  }

  .priority-pill--p2 {
    background: rgba(143, 162, 212, 0.48);
    border-color: rgba(190, 210, 250, 0.65);
    color: #eef3ff;
  }

  .priority-pill--p3 {
    background: rgba(140, 150, 175, 0.42);
    border-color: rgba(190, 200, 220, 0.55);
    color: #eef1f8;
  }

  .priority-pill--p4 {
    background: rgba(120, 128, 148, 0.35);
    border-color: rgba(170, 178, 198, 0.45);
    color: #dce1ec;
  }

  .duration-tag,
  .duration-tag--readonly {
    background: rgba(143, 162, 212, 0.32);
    border: 1px solid rgba(180, 200, 235, 0.55);
    color: #e8eeff;
  }

  .duration-tag.is-active,
  .duration-tag:hover {
    background: rgba(143, 162, 212, 0.5);
    border-color: rgba(200, 220, 250, 0.7);
    color: #fff;
  }

  .entry-slot {
    color: #c5d2f0;
    background: rgba(143, 162, 212, 0.22);
    border: 1px solid rgba(160, 180, 220, 0.4);
  }

  .entry-slot-duration {
    color: #c5c0cb;
  }

  .entry-done-pill {
    background: rgba(143, 162, 212, 0.4);
    color: #e8eeff;
  }

  .entry-skip-pill {
    background: rgba(173, 129, 190, 0.35);
    color: #f0e4f8;
  }

  .link-btn-icon {
    background: rgba(143, 162, 212, 0.28);
    border-color: rgba(180, 200, 235, 0.5);
    color: #dce6ff;
  }

  .fait-btn {
    background: rgba(255, 255, 255, 0.12);
    border-color: rgba(200, 210, 235, 0.45);
    color: #e8eeff;
  }

  .battery-edit-dialog {
    background: linear-gradient(165deg, #2a2436 0%, #221c2e 100%);
    border-color: rgba(213, 181, 234, 0.28);
  }

  .battery-edit-dialog__title {
    color: #f0e8f8;
  }

  .battery-edit-dialog__sub,
  .battery-edit-hint,
  .battery-edit-field__label {
    color: #b8b0c4;
  }

  .battery-edit-input {
    background: rgba(40, 34, 55, 0.95);
    border-color: rgba(213, 181, 234, 0.28);
    color: #f0e8f8;
  }

  .battery-edit-schedule-toggle {
    background: rgba(143, 162, 212, 0.12);
    border-color: rgba(143, 162, 212, 0.22);
  }

  .battery-edit-schedule-toggle__btn {
    color: #b8b0c4;
  }

  .battery-edit-schedule-toggle__btn.is-active {
    background: rgba(55, 48, 72, 0.95);
    color: #f0e8f8;
  }

  .cost-tag,
  .cost-tag--btn,
  .cost-tag--edit {
    border: 1px solid transparent;
  }

  .cost-tag--neutral {
    background: rgba(213, 181, 234, 0.28);
    border-color: rgba(213, 181, 234, 0.45);
    color: #f5eafc;
  }

  .cost-tag--drain-1,
  .cost-tag--drain-2 {
    background: rgba(173, 129, 190, 0.42);
    border-color: rgba(213, 181, 234, 0.5);
    color: #f8efff;
  }

  .cost-tag--drain-3 {
    background: rgba(173, 129, 190, 0.55);
    border-color: rgba(213, 181, 234, 0.6);
    color: #fff;
  }

  .cost-tag--drain-4,
  .cost-tag--drain-5 {
    background: rgba(186, 140, 210, 0.65);
    border-color: rgba(230, 200, 245, 0.65);
    color: #fff;
  }

  .cost-tag--restore-1,
  .cost-tag--restore-2 {
    background: rgba(143, 162, 212, 0.42);
    border-color: rgba(180, 200, 235, 0.5);
    color: #eef3ff;
  }

  .cost-tag--restore-3 {
    background: rgba(143, 162, 212, 0.55);
    border-color: rgba(180, 200, 235, 0.6);
    color: #fff;
  }

  .cost-tag--restore-4,
  .cost-tag--restore-5 {
    background: rgba(150, 175, 230, 0.65);
    border-color: rgba(200, 220, 250, 0.65);
    color: #fff;
  }

  .cost-tag--edit {
    background-clip: padding-box;
  }

  .battery-confirm-dialog {
    background: rgba(35, 30, 48, 0.96);
    border-color: rgba(213, 181, 234, 0.28);
    color: #f0e8f8;
  }

  .battery-confirm-title {
    color: #f0e8f8;
  }

  .battery-confirm-message {
    color: #c5c0cb;
  }
}
</style>
