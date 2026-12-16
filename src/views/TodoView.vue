<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { supabase } from '../lib/supabase.js'
import { getLocalTodayISO } from '../services/common/scheduledReminders.js'
import {
  TODO_FREQUENCY,
  TODO_FREQUENCY_OPTIONS,
  isTodoPromesseLimitError,
  TODO_WEEKDAYS,
  getDefaultTodoFrequencyForView,
  getTodoFrequencyClass,
  getTodoItemColorClass,
} from '../constants/todo/todoOptions.js'
import {
  listTodoItems,
  createTodoItem,
  replaceTodoItem,
  deleteTodoItem,
  persistTodoOrders,
  listTodoCompletionsInRange,
  setTodoCompletionForDate,
  setTodoQuantiteForDate,
  syncTodoIsDoneFlags,
} from '../services/todo/todoItems.js'
import { loadTodoPromesseLimits } from '../services/todo/todoPromesseSettings.js'
import {
  listTodoStepCompletionsInRange,
  listTodoSteps,
  saveTodoSteps,
  setTodoStepDone,
} from '../services/todo/todoSteps.js'
import { usePointerReorder } from '../composables/usePointerReorder.js'
import {
  attachTodoSteps,
  buildStepDoneKeySet,
  groupTodoSteps,
  moveListItem,
  normalizeTodoStepDrafts,
  TODO_STEP_LIMIT,
} from '../utils/todo/todoSteps.js'
import {
  rolloverOverdueNoteTodos,
  syncNoteStatusFromTodoCompletion,
} from '../services/notes/noteTodoSync.js'
import {
  canSnoozeTodo,
  getForwardSnoozeTargetDate,
  getSnoozeConfirmMessage,
  getSnoozeConfirmTitle,
  getSnoozeRemainingQuantite,
  snoozeTodoItem,
} from '../services/todo/todoSnooze.js'
import {
  TODO_VIEW_MODE,
  buildCompletionProgressMap,
  hasTodoQuantiteCible,
  assertPromesseLimits,
  formatDayLabelFr,
  formatMonthLabelFr,
  formatWeekRangeLabelFr,
  getDateRangeForView,
  getTodoCompletionsFetchRange,
  getIsoWeekdayFromISO,
  getMonthStartISO,
  getMonthEndISO,
  getWeekStartISO,
  getTodosForDate,
  getTodosForWeek,
  getTodoProgressStats,
  getWeekDates,
  getTodoOccurrenceKeyDate,
  iterateISODateRange,
  normalizeDateISO,
  parseISODate,
  shiftAnchorISO,
} from '../utils/todo/todoCalendar.js'
import {
  buildMonthOptions,
  buildYearOptions,
  toISODate,
} from '../utils/habit/habitCalendar.js'
import TodoItemCard from '../components/todo/TodoItemCard.vue'
import AppConfirmDialog from '../components/common/AppConfirmDialog.vue'
import TodoEncouragementMessage from '../components/todo/TodoEncouragementMessage.vue'
import TimetablePlanningSubForm from '../components/timetable/TimetablePlanningSubForm.vue'
import { loadUserCategories } from '../services/timetable/timetableCategories.js'
import {
  createTimetableEvent,
  validateTimetableEventTimes,
  validateTimetableReminderAndTimer,
} from '../services/timetable/timetableEvents.js'
import {
  reminderFieldsFromForm,
  reminderFormFromItem,
  validateTodoReminderInput,
} from '../services/todo/todoItemReminders.js'
import { notificationsActives } from '../services/common/notifications.js'
import {
  linkTodoAndTimetable,
  deleteAllTimetableEventsForTodo,
  createTimetableEventsForTodo,
  syncTodoTimetableLink,
  hasTodoTimetableLink,
  listTimetableEventsForTodo,
} from '../services/todo/todoTimetableLink.js'
import { BATTERY_SOURCE_TYPES } from '../constants/battery/battery.js'
import { normalizeBatteryCost } from '../utils/battery/batteryMath.js'
import {
  clearTodoBatteryWhenTimetableLinked,
  countBatteryEntriesForSources,
  getLinkedBatteryCost,
  shouldSyncTodoToBattery,
  syncBatteryFromTimetableEvent,
  syncBatteryFromTodo,
} from '../services/battery/batterySourceSync.js'
import { resolveSessionUser } from '../utils/auth/sessionUser.js'
import { useTimetableCacheStore } from '../stores/timetableCache.js'
import {
  createDefaultPlanningForm,
  resolvePlanningDateFromTodo,
  suggestEndTimeFromStart,
  todoTimeToInput,
} from '../utils/todo/todoTimetableBridge.js'
import { isRecurringTodoFrequency } from '../utils/todo/todoPlanningDates.js'
import '../styles/todo-frequency.css'
import { APP_PAGE_IDS } from '../constants/common/appPages.js'
import { usePageDisplayLabel } from '../composables/usePageDisplayLabel.js'
import { formDraftKey, useFormDraft } from '../composables/useFormDraft.js'

const { pageTitle } = usePageDisplayLabel(APP_PAGE_IDS.TODO, undefined, { setDocumentTitle: true })

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

const userId = ref(null)
const isLoading = ref(true)
const loadError = ref('')
const formError = ref('')
const isSaving = ref(false)
const isDeletingId = ref(null)
const formOpen = ref(false)
const formCardRef = ref(null)
const formNameInputRef = ref(null)
const editingItemId = ref(null)
const items = ref([])
const completionProgress = ref(new Map())
const stepDoneKeys = ref(new Set())
const stepInput = ref('')
const editingStepKey = ref(null)
const editingStepDraft = ref('')
const editingStepInputRef = ref(null)
const formStepListRef = ref(null)
let formStepSeq = 1

function stampFormStep(step) {
  formStepSeq += 1
  return {
    id: step?.id ? String(step.id) : null,
    nom: String(step?.nom ?? '').trim().slice(0, 120),
    _key: step?._key || step?.id || `draft-${formStepSeq}`,
  }
}
const draggingItemId = ref(null)
const pendingDeleteItem = ref(null)
const pendingSnoozeItem = ref(null)
const isSnoozing = ref(false)
const promesseLimits = ref({ perDay: 3, perWeek: 3 })
const addToPlanning = ref(false)
const planningCategories = ref([])
const planningCategoriesLoading = ref(false)
const planningForm = reactive(createDefaultPlanningForm())

/** Writable pour v-model (reactive const ne peut pas être réassigné). */
const planningFormModel = computed({
  get: () => planningForm,
  set: (next) => {
    if (!next || typeof next !== 'object') return
    Object.assign(planningForm, next)
  },
})

const viewMode = ref(TODO_VIEW_MODE.DAY)
const anchorDate = ref(getLocalTodayISO())
const dayPickerRef = ref(null)

const todayParts = parseISODate(getLocalTodayISO())
const selectedYear = ref(todayParts.year)
const selectedMonth = ref(todayParts.month)
const yearOptions = buildYearOptions()
const monthOptions = buildMonthOptions()

const todoForm = reactive({
  nom: '',
  description: '',
  frequence: TODO_FREQUENCY.ONE_OFF,
  jour_semaine: null,
  heure: '',
  reminderEnabled: false,
  reminderHours: 0,
  reminderMinutes: 15,
  date_echeance: getLocalTodayISO(),
  is_promesse: false,
  quantite_cible: 0,
  batteryCost: 0,
  steps: [],
})

const pendingDeleteBatteryCount = ref(0)

const showBatteryCostField = computed(() => {
  if (todoForm.frequence === TODO_FREQUENCY.WEEK_GOAL) return false
  if (todoForm.frequence === TODO_FREQUENCY.ONE_OFF) return true
  return addToPlanning.value
})

const todoDraftKey = computed(() => {
  if (!userId.value || !formOpen.value) return null
  return formDraftKey('todo-form', userId.value, editingItemId.value || 'new')
})

const { clearDraft: clearTodoDraft, restoreDraft: restoreTodoDraft } = useFormDraft(todoDraftKey, {
  enabled: computed(() => Boolean(userId.value) && formOpen.value && !isSaving.value),
  getState: () => ({
    todoForm: {
      nom: todoForm.nom,
      description: todoForm.description,
      frequence: todoForm.frequence,
      jour_semaine: todoForm.jour_semaine,
      heure: todoForm.heure,
      reminderEnabled: todoForm.reminderEnabled,
      reminderHours: todoForm.reminderHours,
      reminderMinutes: todoForm.reminderMinutes,
      date_echeance: todoForm.date_echeance,
      is_promesse: todoForm.is_promesse,
      quantite_cible: todoForm.quantite_cible,
      batteryCost: todoForm.batteryCost,
      steps: todoForm.steps.map((step) => ({ id: step.id, nom: step.nom })),
    },
    stepInput: stepInput.value,
    addToPlanning: addToPlanning.value,
    planningForm: { ...planningForm },
  }),
  setState: (state) => {
    if (!state || typeof state !== 'object') return
    if (state.todoForm && typeof state.todoForm === 'object') {
      const { steps, ...rest } = state.todoForm
      Object.assign(todoForm, rest)
      if (state.todoForm.batteryCost == null) todoForm.batteryCost = 0
      if (Array.isArray(steps)) todoForm.steps = normalizeTodoStepDrafts(steps).map((step) => stampFormStep(step))
    }
    if (typeof state.stepInput === 'string') stepInput.value = state.stepInput
    addToPlanning.value = Boolean(state.addToPlanning)
    if (state.planningForm && typeof state.planningForm === 'object') {
      Object.assign(planningForm, createDefaultPlanningForm(), state.planningForm)
    }
  },
})

const showWeekdayPicker = computed(() => todoForm.frequence === TODO_FREQUENCY.WEEKLY)

const formTargetWeekLabel = computed(() => {
  if (todoForm.frequence !== TODO_FREQUENCY.WEEK_GOAL) return ''
  const source = todoForm.date_echeance || anchorDate.value
  return formatWeekRangeLabelFr(source)
})

const isEditMode = computed(() => Boolean(editingItemId.value))

const editingItemHasPlanningLink = ref(false)
const editingPlanningEventCount = ref(0)
const editingPlanningNextDate = ref('')

function applyPlanningLinkState(itemId, linked, eventId, eventCount = 0, nextOccurrenceDate = null) {
  if (editingItemId.value !== itemId) return

  editingItemHasPlanningLink.value = linked
  editingPlanningEventCount.value = linked ? eventCount : 0
  editingPlanningNextDate.value = linked ? nextOccurrenceDate || '' : ''

  const index = items.value.findIndex((item) => item.id === itemId)
  if (index >= 0) {
    items.value[index] = {
      ...items.value[index],
      timetable_event_id: eventId,
    }
  }
}

async function refreshEditingPlanningLink() {
  const itemId = editingItemId.value
  if (!userId.value || !itemId) {
    editingItemHasPlanningLink.value = false
    editingPlanningEventCount.value = 0
    editingPlanningNextDate.value = ''
    return
  }

  const previousItem = items.value.find((item) => item.id === itemId)
  const previousLinked = editingItemHasPlanningLink.value
  const previousEventId = previousItem?.timetable_event_id ?? null

  try {
    const { linked, eventId, eventCount, nextOccurrenceDate } = await syncTodoTimetableLink(
      supabase,
      userId.value,
      itemId,
    )
    applyPlanningLinkState(itemId, linked, eventId, eventCount, nextOccurrenceDate)

    if (previousLinked !== linked || previousEventId !== eventId) {
      useTimetableCacheStore().$patch({ isValid: false })
    }
  } catch (err) {
    console.error(err)
    editingItemHasPlanningLink.value = false
    editingPlanningEventCount.value = 0
    editingPlanningNextDate.value = ''
  }
}

async function sanitizeLoadedTodoPlanningLinks(itemsData) {
  const linkedItems = itemsData.filter((item) => item.timetable_event_id)
  if (!linkedItems.length) return itemsData

  let cacheInvalidated = false
  const nextItems = [...itemsData]

  await Promise.all(
    linkedItems.map(async (item) => {
      try {
        const { linked, eventId } = await syncTodoTimetableLink(supabase, userId.value, item.id)
        const index = nextItems.findIndex((entry) => entry.id === item.id)
        if (index < 0) return

        if (item.timetable_event_id !== eventId) {
          cacheInvalidated = true
        }

        nextItems[index] = {
          ...nextItems[index],
          timetable_event_id: eventId,
        }

        if (!linked && item.timetable_event_id) {
          cacheInvalidated = true
        }
      } catch (err) {
        console.error(err)
      }
    }),
  )

  if (cacheInvalidated) {
    useTimetableCacheStore().$patch({ isValid: false })
  }

  return nextItems
}

const periodLabel = computed(() => {
  if (viewMode.value === TODO_VIEW_MODE.MONTH) {
    return formatMonthLabelFr(anchorDate.value)
  }
  if (viewMode.value === TODO_VIEW_MODE.WEEK) {
    return formatWeekRangeLabelFr(anchorDate.value)
  }
  return formatDayLabelFr(anchorDate.value)
})

const periodSubtitle = computed(() => {
  if (viewMode.value === TODO_VIEW_MODE.WEEK) {
    return 'Objectifs à réaliser cette semaine'
  }
  return ''
})

const itemsForCalendar = computed(() => {
  const keys = stepDoneKeys.value
  return items.value.map((item) =>
    Array.isArray(item.steps) && item.steps.length ? { ...item, stepDoneKeys: keys } : item,
  )
})

const dailyItems = computed(() =>
  getTodosForDate(itemsForCalendar.value, anchorDate.value, completionProgress.value),
)

const weeklyGoalItems = computed(() =>
  getTodosForWeek(itemsForCalendar.value, anchorDate.value, completionProgress.value),
)

const monthGrid = computed(() => {
  const { dates } = getDateRangeForView(TODO_VIEW_MODE.MONTH, anchorDate.value)
  const monthStart = getMonthStartISO(anchorDate.value)
  const { year, month } = parseISODate(anchorDate.value)

  return dates.map((dateISO) => {
    const cell = parseISODate(dateISO)
    const inMonth = cell.year === year && cell.month === month
    const dayItems = inMonth
      ? getTodosForDate(itemsForCalendar.value, dateISO, completionProgress.value)
      : []
    return {
      dateISO,
      day: cell.day,
      inMonth,
      isToday: dateISO === getLocalTodayISO(),
      isSelected: dateISO === anchorDate.value,
      items: dayItems,
      pendingCount: dayItems.filter((item) => !item.occurrenceDone).length,
    }
  })
})

const itemsSubtitle = computed(() => {
  if (viewMode.value === TODO_VIEW_MODE.DAY) {
    const count = dailyItems.value.length
    if (!count) return 'Rien de prévu ce jour-là.'
    const stats = currentProgress.value
    if (stats.hasPartialProgress) {
      return `${stats.percent}% de progression aujourd’hui.`
    }
    const done = stats.fullyDone
    return `${done}/${count} terminé${done > 1 ? 's' : ''} aujourd’hui.`
  }
  if (viewMode.value === TODO_VIEW_MODE.WEEK) {
    const total = currentProgress.value.total
    return total
      ? `${total} occurrence${total > 1 ? 's' : ''} cette semaine.`
      : 'Rien de prévu cette semaine.'
  }
  const total = monthGrid.value
    .filter((cell) => cell.inMonth)
    .reduce((sum, cell) => sum + cell.items.length, 0)
  return total
    ? `${total} occurrence${total > 1 ? 's' : ''} ce mois-ci.`
    : 'Rien de prévu ce mois-ci.'
})

function formatTimeForInput(value) {
  if (!value) return ''
  return String(value).slice(0, 5)
}

const formFrequencyClass = computed(() => getTodoFrequencyClass(todoForm.frequence))

function addFormStep() {
  const nom = stepInput.value.trim()
  if (!nom) return
  if (todoForm.steps.length >= TODO_STEP_LIMIT) {
    formError.value = `${TODO_STEP_LIMIT} étapes maximum.`
    return
  }
  formError.value = ''
  todoForm.steps.push(stampFormStep({ id: null, nom }))
  stepInput.value = ''
  todoForm.quantite_cible = 0
}

const {
  fromIndex: formStepDragIndex,
  overIndex: formStepOverIndex,
  onPointerDown: onFormStepPointerDown,
  onPointerMove: onFormStepPointerMove,
  onPointerUp: onFormStepPointerUp,
  onPointerCancel: onFormStepPointerCancel,
} = usePointerReorder({
  listRef: formStepListRef,
  onReorder(from, to) {
    todoForm.steps = moveListItem(todoForm.steps, from, to)
  },
})

function removeFormStep(index) {
  const step = todoForm.steps[index]
  if (step?._key === editingStepKey.value) cancelEditFormStep()
  todoForm.steps.splice(index, 1)
}

function bindEditingStepInput(el) {
  editingStepInputRef.value = el
}

async function startEditFormStep(step) {
  if (!step?._key) return
  editingStepKey.value = step._key
  editingStepDraft.value = step.nom
  await nextTick()
  editingStepInputRef.value?.focus()
  editingStepInputRef.value?.select()
}

function commitEditFormStep(index) {
  const step = todoForm.steps[index]
  if (!step || step._key !== editingStepKey.value) return
  const nom = editingStepDraft.value.trim().slice(0, 120)
  if (nom) step.nom = nom
  cancelEditFormStep()
}

function cancelEditFormStep() {
  editingStepKey.value = null
  editingStepDraft.value = ''
}

function applyFormDefaultsForView() {
  todoForm.frequence = getDefaultTodoFrequencyForView(viewMode.value)
  todoForm.jour_semaine = null
  if (todoForm.frequence === TODO_FREQUENCY.WEEK_GOAL) {
    todoForm.date_echeance = getWeekStartISO(anchorDate.value || getLocalTodayISO())
  } else {
    todoForm.date_echeance = anchorDate.value || getLocalTodayISO()
  }
}

function resetForm() {
  todoForm.nom = ''
  todoForm.description = ''
  todoForm.heure = ''
  todoForm.reminderEnabled = false
  todoForm.reminderHours = 0
  todoForm.reminderMinutes = 15
  todoForm.is_promesse = false
  todoForm.quantite_cible = 0
  todoForm.batteryCost = 0
  todoForm.steps = []
  stepInput.value = ''
  cancelEditFormStep()
  editingItemId.value = null
  editingItemHasPlanningLink.value = false
  editingPlanningEventCount.value = 0
  editingPlanningNextDate.value = ''
  formError.value = ''
  resetPlanningForm()
  applyFormDefaultsForView()
}

async function revealForm() {
  await nextTick()
  formCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  requestAnimationFrame(() => {
    formNameInputRef.value?.focus({ preventScroll: true })
  })
}

async function openForm() {
  resetForm()
  formOpen.value = true
  await nextTick()
  restoreTodoDraft()
  void revealForm()
}

async function openEditForm(item) {
  if (!item?.id) return

  resetPlanningForm()
  editingItemId.value = item.id
  todoForm.nom = item.nom ?? ''
  todoForm.description = item.description ?? ''
  todoForm.frequence = item.frequence ?? TODO_FREQUENCY.ONE_OFF
  todoForm.jour_semaine = item.jour_semaine ?? null
  todoForm.heure = formatTimeForInput(item.heure)
  const reminder = reminderFormFromItem(item)
  todoForm.reminderEnabled = reminder.reminderEnabled
  todoForm.reminderHours = reminder.reminderHours
  todoForm.reminderMinutes = reminder.reminderMinutes
  todoForm.date_echeance = normalizeDateISO(item.date_echeance) || getLocalTodayISO()
  todoForm.is_promesse = Boolean(item.is_promesse)
  todoForm.quantite_cible = item.quantite_cible ?? 0
  todoForm.steps = (item.steps ?? []).map((step) => stampFormStep(step))
  stepInput.value = ''
  todoForm.batteryCost = 0
  editingItemHasPlanningLink.value = false
  editingPlanningEventCount.value = 0
  editingPlanningNextDate.value = ''
  formOpen.value = true
  await nextTick()
  restoreTodoDraft()
  void revealForm()
  void refreshEditingPlanningLink()
  void loadTodoBatteryCost(item)
}

async function loadTodoBatteryCost(item) {
  if (!userId.value || !item?.id) return
  try {
    const sources = [{ sourceType: BATTERY_SOURCE_TYPES.TODO, sourceId: item.id }]
    if (item.timetable_event_id) {
      sources.unshift({
        sourceType: BATTERY_SOURCE_TYPES.TIMETABLE,
        sourceId: item.timetable_event_id,
      })
    }
    const cost = await getLinkedBatteryCost(supabase, userId.value, sources)
    if (cost != null && editingItemId.value === item.id) {
      todoForm.batteryCost = cost
    }
  } catch (err) {
    console.error(err)
  }
}

function closeForm() {
  clearTodoDraft()
  formOpen.value = false
  resetForm()
}

function selectWeekday(dayId) {
  todoForm.jour_semaine = dayId
}

function setViewMode(mode) {
  viewMode.value = mode
  if (mode === TODO_VIEW_MODE.MONTH) {
    syncMonthYearFromAnchor()
  }
  if (formOpen.value && !editingItemId.value) {
    applyFormDefaultsForView()
  }
}

function syncMonthYearFromAnchor() {
  const { year, month } = parseISODate(anchorDate.value)
  if (year && selectedYear.value !== year) selectedYear.value = year
  if (month && selectedMonth.value !== month) selectedMonth.value = month
}

function applyMonthYearToAnchor() {
  const { day } = parseISODate(anchorDate.value)
  const daysInMonth = new Date(selectedYear.value, selectedMonth.value, 0).getDate()
  const safeDay = Math.min(day || 1, daysInMonth)
  const next = toISODate(selectedYear.value, selectedMonth.value, safeDay)
  if (next !== anchorDate.value) {
    anchorDate.value = next
  }
}

function goPrev() {
  anchorDate.value = shiftAnchorISO(anchorDate.value, viewMode.value, -1)
}

function goNext() {
  anchorDate.value = shiftAnchorISO(anchorDate.value, viewMode.value, 1)
}

function goToday() {
  anchorDate.value = getLocalTodayISO()
  if (viewMode.value === TODO_VIEW_MODE.MONTH) {
    syncMonthYearFromAnchor()
  }
}

function selectMonthDay(dateISO) {
  anchorDate.value = dateISO
  viewMode.value = TODO_VIEW_MODE.DAY
  if (formOpen.value && !editingItemId.value) {
    applyFormDefaultsForView()
  }
}

function openDayPicker() {
  dayPickerRef.value?.showPicker?.()
}

function onDayPickerChange(event) {
  const next = normalizeDateISO(event.target.value)
  if (next) {
    anchorDate.value = next
  }
}

function itemActionDate(item) {
  return item.completionDate || item.occurrenceDate || anchorDate.value
}

function progressMapKey(item, dateISO) {
  const keyDate = getTodoOccurrenceKeyDate(item, dateISO) || normalizeDateISO(dateISO)
  return `${item.id}:${keyDate}`
}

const currentProgress = computed(() => {
  const keys = completionProgress.value
  const list = itemsForCalendar.value

  if (viewMode.value === TODO_VIEW_MODE.DAY) {
    const anchor = normalizeDateISO(anchorDate.value)
    return getTodoProgressStats(list, anchor ? [anchor] : [], keys)
  }

  if (viewMode.value === TODO_VIEW_MODE.WEEK) {
    return getTodoProgressStats(list, getWeekDates(anchorDate.value), keys)
  }

  return getTodoProgressStats(
    list,
    iterateISODateRange(getMonthStartISO(anchorDate.value), getMonthEndISO(anchorDate.value)),
    keys,
  )
})

const progressMetaLabel = computed(() => {
  const stats = currentProgress.value
  if (!stats.total) return ''
  const terminees = `${stats.fullyDone}/${stats.total} terminée${stats.fullyDone > 1 ? 's' : ''}`
  if (stats.hasPartialProgress) {
    return `${terminees} · progression partielle comptée`
  }
  return terminees
})

const progressAriaLabel = computed(() => {
  const scope =
    viewMode.value === TODO_VIEW_MODE.DAY
      ? 'du jour'
      : viewMode.value === TODO_VIEW_MODE.WEEK
        ? 'de la semaine'
        : 'du mois'
  return `Progression ${scope} : ${currentProgress.value.percent} %`
})

const promesseLimitHint = computed(
  () =>
    `Jusqu’à ${promesseLimits.value.perDay} promesse${promesseLimits.value.perDay > 1 ? 's' : ''} par jour et ${promesseLimits.value.perWeek} promesse${promesseLimits.value.perWeek > 1 ? 's' : ''} « Cette semaine » par semaine.`,
)

const planningDateStart = computed(() =>
  resolvePlanningDateFromTodo(todoForm, anchorDate.value),
)

const planningRequiresStartTime = computed(
  () => addToPlanning.value && !planningForm.allDay,
)

const editingPlanningNextDateLabel = computed(() => {
  if (!editingPlanningNextDate.value) return ''
  return formatDayLabelFr(editingPlanningNextDate.value)
})

function resetPlanningForm() {
  Object.assign(planningForm, createDefaultPlanningForm())
  addToPlanning.value = false
  planningCategories.value = []
}

async function loadPlanningCategories() {
  if (!userId.value || planningCategoriesLoading.value) return
  planningCategoriesLoading.value = true
  try {
    planningCategories.value = await loadUserCategories(supabase, userId.value)
  } catch (err) {
    console.error(err)
    formError.value = err.message || 'Impossible de charger les catégories du planning.'
  } finally {
    planningCategoriesLoading.value = false
  }
}

function syncPlanningFormFromTodo() {
  const startTime = todoTimeToInput(todoForm.heure)
  planningForm.startTime = startTime
  planningForm.endTime = suggestEndTimeFromStart(startTime)
}

async function onAddToPlanningChange(event) {
  const checked = Boolean(event?.target?.checked)
  addToPlanning.value = checked
  formError.value = ''
  if (!checked) return

  Object.assign(planningForm, createDefaultPlanningForm(todoForm))
  syncPlanningFormFromTodo()

  // Une seule source de rappel : basculer le rappel TODO vers le sous-formulaire planning.
  if (todoForm.reminderEnabled && todoForm.heure) {
    planningForm.reminderEnabled = true
    planningForm.reminderHours = Number(todoForm.reminderHours) || 0
    planningForm.reminderMinutes = Number(todoForm.reminderMinutes) || 0
    todoForm.reminderEnabled = false
  }

  await loadPlanningCategories()
}

async function loadData() {
  if (!userId.value) return

  isLoading.value = true
  loadError.value = ''
  try {
    try {
      await rolloverOverdueNoteTodos(supabase, userId.value)
    } catch (rolloverErr) {
      console.error('note todo rollover:', rolloverErr)
    }
    const { start, end } = getTodoCompletionsFetchRange(anchorDate.value, viewMode.value)
    const todayISO = getLocalTodayISO()
    const [itemsData, limits, stepRows] = await Promise.all([
      listTodoItems(supabase, userId.value),
      loadTodoPromesseLimits(userId.value),
      listTodoSteps(supabase, userId.value),
    ])
    // Élargir la fenêtre pour inclure les échéances (sync is_done / quantités atteintes)
    let fetchStart = start < todayISO ? start : todayISO
    let fetchEnd = end > todayISO ? end : todayISO
    for (const row of itemsData ?? []) {
      const due = normalizeDateISO(row.date_echeance)
      if (!due) continue
      if (due < fetchStart) fetchStart = due
      if (due > fetchEnd) fetchEnd = due
    }
    const [completionsData, stepCompletions] = await Promise.all([
      listTodoCompletionsInRange(supabase, userId.value, fetchStart, fetchEnd),
      listTodoStepCompletionsInRange(supabase, userId.value, fetchStart, fetchEnd),
    ])
    items.value = attachTodoSteps(itemsData, groupTodoSteps(stepRows))
    stepDoneKeys.value = buildStepDoneKeySet(stepCompletions)
    completionProgress.value = buildCompletionProgressMap(completionsData)
    promesseLimits.value = limits
    // Affiche d’abord la liste, puis sync is_done / liens EDT en arrière-plan.
    isLoading.value = false
    void (async () => {
      try {
        await syncTodoIsDoneFlags(
          supabase,
          userId.value,
          items.value.map((item) =>
            Array.isArray(item.steps) && item.steps.length
              ? { ...item, stepDoneKeys: stepDoneKeys.value }
              : item,
          ),
          completionProgress.value,
          todayISO,
        )
        items.value = await sanitizeLoadedTodoPlanningLinks(items.value)
      } catch (bgErr) {
        console.error('todo background sync:', bgErr)
      }
    })()
  } catch (err) {
    console.error(err)
    loadError.value = err.message || 'Impossible de charger la liste.'
    items.value = []
    stepDoneKeys.value = new Set()
    completionProgress.value = new Map()
    isLoading.value = false
  }
}

function requestSnooze(item) {
  if (!canSnoozeTodo(item)) return
  pendingSnoozeItem.value = item
}

function cancelSnooze() {
  pendingSnoozeItem.value = null
}

function itemSourceDateForSnooze(item) {
  if (item.frequence === TODO_FREQUENCY.WEEK_GOAL) {
    return normalizeDateISO(item.date_echeance) || getWeekStartISO(anchorDate.value)
  }
  return (
    normalizeDateISO(item.occurrenceDate) ||
    normalizeDateISO(item.date_echeance) ||
    anchorDate.value
  )
}

const pendingSnoozeTarget = computed(() => {
  const item = pendingSnoozeItem.value
  if (!item) return null
  const from =
    item.frequence === TODO_FREQUENCY.WEEK_GOAL
      ? anchorDate.value
      : item.occurrenceDate || item.date_echeance || anchorDate.value
  return getForwardSnoozeTargetDate(item, from)
})

const pendingSnoozeTitle = computed(() =>
  pendingSnoozeItem.value ? getSnoozeConfirmTitle(pendingSnoozeItem.value) : '',
)

const pendingSnoozeMessage = computed(() => {
  if (!pendingSnoozeItem.value || !pendingSnoozeTarget.value) return ''
  const source = itemSourceDateForSnooze(pendingSnoozeItem.value)
  const remaining = getSnoozeRemainingQuantite(
    pendingSnoozeItem.value,
    source,
    completionProgress.value,
  )
  return getSnoozeConfirmMessage(pendingSnoozeItem.value, pendingSnoozeTarget.value, {
    remainingQuantite: remaining,
  })
})

async function confirmSnooze() {
  const item = pendingSnoozeItem.value
  const target = pendingSnoozeTarget.value
  if (!userId.value || !item || !target || isSnoozing.value) return

  isSnoozing.value = true
  loadError.value = ''
  try {
    const sourceDateISO = itemSourceDateForSnooze(item)
    await snoozeTodoItem(
      supabase,
      userId.value,
      item,
      target,
      items.value,
      promesseLimits.value,
      {
        sourceDateISO,
        progressMap: completionProgress.value,
      },
    )
    pendingSnoozeItem.value = null
    await loadData()
  } catch (err) {
    console.error(err)
    loadError.value = err.message || 'Impossible de reporter cette tâche.'
    pendingSnoozeItem.value = null
  } finally {
    isSnoozing.value = false
  }
}

async function submitForm() {
  if (!userId.value || isSaving.value) return

  isSaving.value = true
  formError.value = ''

  const dateEcheance =
    todoForm.frequence === TODO_FREQUENCY.WEEK_GOAL
      ? getWeekStartISO(
          isEditMode.value ? todoForm.date_echeance || anchorDate.value : anchorDate.value,
        )
      : todoForm.date_echeance

  const reminderError =
    addToPlanning.value && !editingItemHasPlanningLink.value
      ? null
      : validateTodoReminderInput({
          reminderEnabled: todoForm.reminderEnabled,
          reminderHours: todoForm.reminderHours,
          reminderMinutes: todoForm.reminderMinutes,
          heure: todoForm.heure,
        })
  if (reminderError) {
    formError.value = reminderError
    isSaving.value = false
    return
  }

  // Si on ajoute au planning OU déjà lié : le rappel est porté par l’EDT (pas par la TODO).
  const linkingToPlanning =
    (addToPlanning.value && !editingItemHasPlanningLink.value) || editingItemHasPlanningLink.value

  const reminderFields = linkingToPlanning
    ? { reminder: false, reminder_time: null }
    : reminderFieldsFromForm({
        reminderEnabled: todoForm.reminderEnabled,
        reminderHours: todoForm.reminderHours,
        reminderMinutes: todoForm.reminderMinutes,
        heure: todoForm.heure,
      })

  // Une seule horloge : aligner l’horaire TODO sur le planning pour éviter un décalage d’1 min
  if (addToPlanning.value && !editingItemHasPlanningLink.value && !planningForm.allDay) {
    const planningStart = String(planningForm.startTime || '').slice(0, 5)
    if (planningStart) {
      todoForm.heure = planningStart
    }
  }

  const payload = {
    nom: todoForm.nom,
    description: todoForm.description,
    frequence: todoForm.frequence,
    jour_semaine: todoForm.jour_semaine,
    heure:
      addToPlanning.value && !planningForm.allDay && planningForm.startTime
        ? String(planningForm.startTime).slice(0, 5)
        : todoForm.heure || null,
    date_echeance: dateEcheance,
    is_promesse: todoForm.is_promesse,
    quantite_cible:
      normalizeTodoStepDrafts(todoForm.steps).length > 0
        ? null
        : todoForm.quantite_cible > 0
          ? Math.round(Number(todoForm.quantite_cible))
          : null,
    reminder: reminderFields.reminder,
    reminder_time: reminderFields.reminder_time,
  }

  if (payload.is_promesse) {
    try {
      assertPromesseLimits(items.value, payload, editingItemId.value, promesseLimits.value)
    } catch (err) {
      formError.value = err.message || 'Limite de promesses atteinte.'
      isSaving.value = false
      return
    }
  }

  if (addToPlanning.value && !editingItemHasPlanningLink.value) {
    const planningDate = planningDateStart.value
    const startTime = planningForm.allDay ? '' : planningForm.startTime
    const planningValidation = validateTimetableEventTimes({
      allDay: planningForm.allDay,
      startTime,
      endTime: planningForm.endTime,
      dateStart: planningDate,
      dateEnd: planningForm.dateEnd,
      requireStartTime: planningRequiresStartTime.value,
    })
    if (planningValidation) {
      formError.value = planningValidation
      isSaving.value = false
      return
    }

    const reminderTimerError = validateTimetableReminderAndTimer({
      allDay: planningForm.allDay,
      reminderEnabled: planningForm.reminderEnabled,
      reminderHours: planningForm.reminderHours,
      reminderMinutes: planningForm.reminderMinutes,
      timerEnabled: planningForm.timerEnabled,
      timerHours: planningForm.timerHours,
      timerMinutes: planningForm.timerMinutes,
    })
    if (reminderTimerError) {
      formError.value = reminderTimerError
      isSaving.value = false
      return
    }
  }

  try {
    let savedTodo
    const skipReminderSchedule = Boolean(
      linkingToPlanning || (addToPlanning.value && !editingItemHasPlanningLink.value),
    )
    if (editingItemId.value) {
      savedTodo = await replaceTodoItem(
        supabase,
        userId.value,
        editingItemId.value,
        payload,
        { skipReminderSchedule },
      )
    } else {
      savedTodo = await createTodoItem(supabase, userId.value, payload, {
        skipReminderSchedule,
      })
    }

    if (savedTodo?.id) {
      const drafts = normalizeTodoStepDrafts([
        ...todoForm.steps,
        ...(stepInput.value.trim() ? [{ id: null, nom: stepInput.value }] : []),
      ])
      const hadSteps = Boolean(items.value.find((row) => row.id === savedTodo.id)?.steps?.length)
      if (drafts.length || hadSteps) {
        await saveTodoSteps(supabase, userId.value, savedTodo.id, drafts)
      }
    }

    if (addToPlanning.value && !editingItemHasPlanningLink.value) {
      const alreadyOnPlanning = await hasTodoTimetableLink(
        supabase,
        userId.value,
        savedTodo?.id ?? editingItemId.value,
      )
      if (alreadyOnPlanning) {
        formError.value = 'Cette tâche est déjà liée au planning.'
        isSaving.value = false
        editingItemHasPlanningLink.value = true
        return
      }

      const planningDate = planningDateStart.value
      const startTime = planningForm.allDay ? '' : planningForm.startTime

      const planningInput = {
        title: payload.nom,
        detail: payload.description,
        dateStart: planningDate,
        dateEnd: planningForm.dateEnd,
        allDay: planningForm.allDay,
        startTime,
        endTime: planningForm.endTime,
        categoryName: planningForm.category,
        requireStartTime: planningRequiresStartTime.value,
        reminderEnabled: planningForm.reminderEnabled,
        reminderHours: planningForm.reminderHours,
        reminderMinutes: planningForm.reminderMinutes,
        timerEnabled: planningForm.timerEnabled,
        timerHours: planningForm.timerHours,
        timerMinutes: planningForm.timerMinutes,
        todoItemId: savedTodo?.id ?? null,
      }

      let createdEvents = []
      if (isRecurringTodoFrequency(payload.frequence)) {
        const result = await createTimetableEventsForTodo(
          supabase,
          userId.value,
          { ...savedTodo, ...payload },
          planningInput,
          planningCategories.value,
        )
        createdEvents = result.events ?? []
      } else {
        const { event } = await createTimetableEvent(
          supabase,
          userId.value,
          planningInput,
          planningCategories.value,
        )

        if (savedTodo?.id && event?.id) {
          await linkTodoAndTimetable(supabase, userId.value, savedTodo.id, event.id)
        }
        if (event) createdEvents = [event]
      }

      useTimetableCacheStore().$patch({ isValid: false })
      await syncBatteryAfterTodoSave(savedTodo, {
        events: createdEvents,
        cost: todoForm.batteryCost,
        linkedTodoFrequence: payload.frequence,
      })
    } else {
      await syncBatteryAfterTodoSave(savedTodo, {
        events: editingItemHasPlanningLink.value
          ? await listTimetableEventsForTodo(supabase, userId.value, savedTodo.id)
          : [],
        cost: todoForm.batteryCost,
        linkedTodoFrequence: payload.frequence,
      })
    }

    clearTodoDraft()
    closeForm()
    await loadData()
  } catch (err) {
    console.error(err)
    const message =
      err.message ||
      (editingItemId.value
        ? "Erreur lors de la modification de l'élément."
        : "Erreur lors de l'ajout de l'élément.")
    if (isTodoPromesseLimitError(message)) {
      formError.value = message
    } else {
      loadError.value = message
    }
  } finally {
    isSaving.value = false
  }
}

async function syncBatteryAfterTodoSave(savedTodo, { events = [], cost = 0, linkedTodoFrequence } = {}) {
  if (!userId.value || !savedTodo?.id) return

  const batteryCost = normalizeBatteryCost(cost)
  const linkedEvents = (events ?? []).filter(Boolean)

  if (linkedEvents.length) {
    await clearTodoBatteryWhenTimetableLinked(supabase, userId.value, savedTodo.id)
    for (const event of linkedEvents) {
      await syncBatteryFromTimetableEvent(supabase, userId.value, event, {
        cost: batteryCost,
        preserveExistingCost: false,
        linkedTodoFrequence: linkedTodoFrequence ?? savedTodo.frequence,
      })
    }
    return
  }

  if (shouldSyncTodoToBattery(savedTodo)) {
    await syncBatteryFromTodo(supabase, userId.value, savedTodo, {
      cost: batteryCost,
      preserveExistingCost: false,
    })
  }
}

function removeItem(item) {
  if (!userId.value || !item?.id || isDeletingId.value) return
  pendingDeleteItem.value = item
  pendingDeleteBatteryCount.value = 0
  void loadPendingDeleteBatteryCount(item)
}

async function loadPendingDeleteBatteryCount(item) {
  if (!userId.value || !item?.id) return
  try {
    const sources = [{ sourceType: BATTERY_SOURCE_TYPES.TODO, sourceId: item.id }]
    if (item.timetable_event_id) {
      const events = await listTimetableEventsForTodo(supabase, userId.value, item.id)
      for (const event of events) {
        sources.push({ sourceType: BATTERY_SOURCE_TYPES.TIMETABLE, sourceId: event.id })
      }
    }
    const count = await countBatteryEntriesForSources(supabase, userId.value, sources)
    if (pendingDeleteItem.value?.id === item.id) {
      pendingDeleteBatteryCount.value = count
    }
  } catch (err) {
    console.error(err)
  }
}

function cancelDelete() {
  if (isDeletingId.value) return
  pendingDeleteItem.value = null
  pendingDeleteBatteryCount.value = 0
}

async function confirmDelete(alsoDeleteLinked = false) {
  const item = pendingDeleteItem.value
  if (!userId.value || !item?.id || isDeletingId.value) return

  isDeletingId.value = item.id
  loadError.value = ''
  try {
    if (alsoDeleteLinked) {
      const linkedOnPlanning =
        item.timetable_event_id ||
        (await hasTodoTimetableLink(supabase, userId.value, item.id))
      if (linkedOnPlanning) {
        await deleteAllTimetableEventsForTodo(supabase, userId.value, item.id, {
          clearTodoReminders: true,
        })
        useTimetableCacheStore().$patch({ isValid: false })
      }
    }
    await deleteTodoItem(supabase, userId.value, item.id)
    pendingDeleteItem.value = null
    pendingDeleteBatteryCount.value = 0
    if (editingItemId.value === item.id) {
      closeForm()
    }
    await loadData()
  } catch (err) {
    console.error(err)
    loadError.value = err.message || 'Impossible de supprimer l’élément.'
  } finally {
    isDeletingId.value = null
  }
}

function confirmDeleteOnly() {
  void confirmDelete(false)
}

function confirmDeleteWithLinked() {
  void confirmDelete(true)
}

function syncSourceItemDone(itemId, done) {
  const index = items.value.findIndex((row) => row.id === itemId)
  if (index < 0) return
  items.value[index] = {
    ...items.value[index],
    is_done: done,
  }
}

function applyOccurrenceProgress(item, quantiteActuelle) {
  const cible = Number(item.quantite_cible)
  item.occurrenceQuantiteActuelle = quantiteActuelle
  item.occurrenceQuantiteCible = cible
  item.occurrenceDone = quantiteActuelle >= cible
  item.is_done = item.occurrenceDone
  syncSourceItemDone(item.id, item.occurrenceDone)
}

async function adjustItemQuantite(item, delta) {
  if (!userId.value || !item?.id || !hasTodoQuantiteCible(item)) return

  const dateISO = itemActionDate(item)
  const key = progressMapKey(item, dateISO)
  const cible = Number(item.quantite_cible)
  const current = item.occurrenceQuantiteActuelle ?? 0
  const next = Math.max(0, current + delta)

  const prevEntry = completionProgress.value.get(key)
  if (next > 0) {
    completionProgress.value.set(key, { quantite_actuelle: next, binaryDone: true })
  } else {
    completionProgress.value.delete(key)
  }
  completionProgress.value = new Map(completionProgress.value)
  applyOccurrenceProgress(item, next)

  try {
    await setTodoQuantiteForDate(supabase, userId.value, item, dateISO, next)
    if (item.note_id) {
      try {
        await syncNoteStatusFromTodoCompletion(supabase, userId.value, item, next >= cible)
      } catch (syncErr) {
        console.error(syncErr)
      }
    }
  } catch (err) {
    console.error(err)
    if (prevEntry) completionProgress.value.set(key, prevEntry)
    else completionProgress.value.delete(key)
    completionProgress.value = new Map(completionProgress.value)
    applyOccurrenceProgress(item, current)
    loadError.value = err.message || 'Impossible de mettre à jour la progression.'
  }
}

const stepOrderSaves = new Map()

async function reorderItemSteps(item, orderedSteps) {
  if (!userId.value || !item?.id) return
  const index = items.value.findIndex((row) => row.id === item.id)
  if (index < 0) return
  const nextSteps = orderedSteps.map((step, order) => ({
    id: step.id,
    nom: step.nom,
    sort_order: order,
  }))
  items.value[index] = { ...items.value[index], steps: nextSteps }
  items.value = items.value.slice()

  const run = async () => {
    const current = items.value.find((row) => row.id === item.id)
    if (!current?.steps) return
    await saveTodoSteps(supabase, userId.value, item.id, current.steps)
  }
  const prev = stepOrderSaves.get(item.id) || Promise.resolve()
  const next = prev.then(run, run).catch(async (err) => {
    console.error(err)
    loadError.value = err.message || 'Impossible d’enregistrer l’ordre des étapes.'
    try {
      await loadData()
    } catch (reloadErr) {
      console.error(reloadErr)
    }
  })
  stepOrderSaves.set(item.id, next)
}

async function toggleStep(item, step) {
  if (!userId.value || !item?.id || !step?.id) return

  const dateISO = itemActionDate(item)
  const keyDate = getTodoOccurrenceKeyDate(item, dateISO)
  if (!keyDate) return

  const stepKey = `${step.id}:${keyDate}`
  const next = !step.done
  const previousKeys = stepDoneKeys.value
  const updatedKeys = new Set(previousKeys)
  if (next) updatedKeys.add(stepKey)
  else updatedKeys.delete(stepKey)
  stepDoneKeys.value = updatedKeys

  const source = items.value.find((row) => row.id === item.id)
  const stepIds = (source?.steps ?? item.steps ?? []).map((row) => row.id).filter(Boolean)
  const doneCount = stepIds.filter((id) => updatedKeys.has(`${id}:${keyDate}`)).length
  const allDone = stepIds.length > 0 && doneCount === stepIds.length
  const parentKey = progressMapKey(item, dateISO)
  const previousParent = completionProgress.value.get(parentKey)
  if (allDone) {
    completionProgress.value.set(parentKey, { quantite_actuelle: 1, binaryDone: true })
  } else {
    completionProgress.value.delete(parentKey)
  }
  completionProgress.value = new Map(completionProgress.value)
  syncSourceItemDone(item.id, allDone)

  try {
    await setTodoStepDone(supabase, userId.value, source ?? item, step.id, dateISO, next)
    if (item.note_id) {
      try {
        await syncNoteStatusFromTodoCompletion(supabase, userId.value, item, allDone)
      } catch (syncErr) {
        console.error(syncErr)
      }
    }
  } catch (err) {
    console.error(err)
    stepDoneKeys.value = previousKeys
    if (previousParent) completionProgress.value.set(parentKey, previousParent)
    else completionProgress.value.delete(parentKey)
    completionProgress.value = new Map(completionProgress.value)
    syncSourceItemDone(item.id, Boolean(previousParent?.binaryDone))
    loadError.value = err.message || 'Impossible de mettre à jour l’étape.'
  }
}

async function toggleItem(item) {
  if (!userId.value || !item?.id) return
  if (Array.isArray(item.steps) && item.steps.length) return
  if (hasTodoQuantiteCible(item)) {
    const cible = Number(item.quantite_cible)
    const next = item.occurrenceDone ? 0 : cible
    await adjustItemQuantite(item, next - (item.occurrenceQuantiteActuelle ?? 0))
    return
  }

  const dateISO = itemActionDate(item)
  const next = !item.occurrenceDone
  const key = progressMapKey(item, dateISO)

  if (next) {
    completionProgress.value.set(key, { quantite_actuelle: 1, binaryDone: true })
  } else {
    completionProgress.value.delete(key)
  }
  completionProgress.value = new Map(completionProgress.value)

  item.is_done = next
  syncSourceItemDone(item.id, next)
  item.occurrenceDone = next

  try {
    await setTodoCompletionForDate(supabase, userId.value, item, dateISO, next)
    if (item.note_id) {
      try {
        await syncNoteStatusFromTodoCompletion(supabase, userId.value, item, next)
      } catch (syncErr) {
        console.error(syncErr)
      }
    }
  } catch (err) {
    console.error(err)
    if (next) {
      completionProgress.value.delete(key)
    } else {
      completionProgress.value.set(key, { quantite_actuelle: 1, binaryDone: true })
    }
    completionProgress.value = new Map(completionProgress.value)
    item.occurrenceDone = !next
    item.is_done = !next
    syncSourceItemDone(item.id, !next)
    loadError.value = err.message || 'Impossible de mettre à jour l’élément.'
  }
}

function onDragStart(id, event) {
  draggingItemId.value = id
  try {
    event.dataTransfer?.setData('text/plain', id)
    event.dataTransfer.effectAllowed = 'move'
  } catch {
    /* ignore */
  }
}

function onDragOver(id, event) {
  if (!draggingItemId.value || draggingItemId.value === id) return
  event.preventDefault()
  try {
    event.dataTransfer.dropEffect = 'move'
  } catch {
    /* ignore */
  }
}

function onDragEnd() {
  draggingItemId.value = null
}

function reorderById(list, sourceId, targetId) {
  const from = list.findIndex((item) => item.id === sourceId)
  const to = list.findIndex((item) => item.id === targetId)
  if (from < 0 || to < 0 || from === to) return false
  const [moved] = list.splice(from, 1)
  list.splice(to, 0, moved)
  return true
}

async function onItemDrop(targetId, event) {
  event.preventDefault()
  const source = draggingItemId.value || event.dataTransfer?.getData('text/plain')
  draggingItemId.value = null
  if (!source || source === targetId || !userId.value) return

  const dayIds = dailyItems.value.map((item) => item.id)
  if (!dayIds.includes(source) || !dayIds.includes(targetId)) return

  const reordered = [...dailyItems.value]
  const changed = reorderById(reordered, source, targetId)
  if (!changed) return

  const reorderedIds = new Set(reordered.map((item) => item.id))
  const rest = items.value.filter((item) => !reorderedIds.has(item.id))
  items.value = [...reordered, ...rest]

  try {
    await persistTodoOrders(supabase, userId.value, items.value)
    await loadData()
  } catch (err) {
    console.error(err)
    loadError.value = err.message || 'Erreur lors du réordonnancement.'
    await loadData()
  }
}

watch(
  () => todoForm.heure,
  (heure) => {
    if (!heure) {
      todoForm.reminderEnabled = false
    }
    if (!addToPlanning.value) return
    const startTime = todoTimeToInput(todoForm.heure)
    if (!startTime) return
    planningForm.startTime = startTime
    if (!planningForm.endTime) {
      planningForm.endTime = suggestEndTimeFromStart(startTime)
    }
  },
)

watch(
  () => todoForm.frequence,
  (freq) => {
    if (freq !== TODO_FREQUENCY.WEEKLY) {
      todoForm.jour_semaine = null
    }
    if (freq === TODO_FREQUENCY.WEEK_GOAL) {
      todoForm.date_echeance = getWeekStartISO(anchorDate.value)
    }
  },
)

watch([selectedMonth, selectedYear], () => {
  if (viewMode.value === TODO_VIEW_MODE.MONTH) {
    applyMonthYearToAnchor()
  }
})

watch([viewMode, anchorDate], () => {
  if (viewMode.value === TODO_VIEW_MODE.MONTH) {
    syncMonthYearFromAnchor()
  }
  if (
    formOpen.value &&
    todoForm.frequence === TODO_FREQUENCY.WEEK_GOAL &&
    !editingItemId.value
  ) {
    todoForm.date_echeance = getWeekStartISO(anchorDate.value)
  }
  if (userId.value) void loadData()
})

onMounted(async () => {
  const user = await resolveSessionUser()
  if (user) userId.value = user.id
  window.addEventListener('betterme-todos-changed', onTodosChangedExternally)
})

onUnmounted(() => {
  window.removeEventListener('betterme-todos-changed', onTodosChangedExternally)
})

function onTodosChangedExternally() {
  if (userId.value) void loadData()
}

watch(userId, (id) => {
  if (id) void loadData()
})
</script>

<template>
  <div class="todo-wrapper">
    <header class="todo-header">
      <h1 class="todo-title">{{ pageTitle }}</h1>
      <p class="todo-subtitle">{{ itemsSubtitle }}</p>
    </header>

    <nav class="todo-view-tabs" aria-label="Mode d'affichage">
      <button
        type="button"
        class="todo-view-tab"
        :class="{ 'todo-view-tab--active': viewMode === TODO_VIEW_MODE.DAY }"
        @click="setViewMode(TODO_VIEW_MODE.DAY)"
      >
        Jour
      </button>
      <button
        type="button"
        class="todo-view-tab"
        :class="{ 'todo-view-tab--active': viewMode === TODO_VIEW_MODE.WEEK }"
        @click="setViewMode(TODO_VIEW_MODE.WEEK)"
      >
        Semaine
      </button>
      <button
        type="button"
        class="todo-view-tab"
        :class="{ 'todo-view-tab--active': viewMode === TODO_VIEW_MODE.MONTH }"
        @click="setViewMode(TODO_VIEW_MODE.MONTH)"
      >
        Mois
      </button>
    </nav>

    <div class="todo-calendar-controls">
      <div class="todo-navigation-group">
        <button type="button" class="todo-nav-arrow" aria-label="Période précédente" @click="goPrev">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            aria-hidden="true"
          >
            <polyline points="15 18 9 12 15 6" />
          </svg>
        </button>

        <div class="todo-nav-title">
          <template v-if="viewMode === TODO_VIEW_MODE.DAY">
            <button
              type="button"
              class="todo-nav-title__date-btn"
              :title="`Choisir une date — ${periodLabel}`"
              @click="openDayPicker"
            >
              <span class="todo-nav-title__main">{{ periodLabel }}</span>
            </button>
            <input
              ref="dayPickerRef"
              type="date"
              class="todo-nav-date-input"
              :value="anchorDate"
              tabindex="-1"
              aria-label="Choisir une date"
              @change="onDayPickerChange"
            />
          </template>
          <span v-else class="todo-nav-title__main">{{ periodLabel }}</span>

          <div v-if="viewMode === TODO_VIEW_MODE.MONTH" class="todo-nav-filters">
            <select
              v-model.number="selectedMonth"
              class="todo-nav-filter-select"
              aria-label="Mois"
            >
              <option v-for="opt in monthOptions" :key="opt.value" :value="opt.value">
                {{ opt.label }}
              </option>
            </select>
            <select
              v-model.number="selectedYear"
              class="todo-nav-filter-select"
              aria-label="Année"
            >
              <option v-for="year in yearOptions" :key="year" :value="year">
                {{ year }}
              </option>
            </select>
          </div>

          <span v-else-if="periodSubtitle" class="todo-nav-title__sub">{{ periodSubtitle }}</span>
        </div>

        <button type="button" class="todo-nav-arrow" aria-label="Période suivante" @click="goNext">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            aria-hidden="true"
          >
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </button>
      </div>

      <div class="todo-action-group">
        <button type="button" class="todo-today-btn" @click="goToday">Aujourd’hui</button>
        <button
          type="button"
          class="todo-add-btn"
          :disabled="formOpen && !isEditMode"
          @click="openForm"
        >
          <span class="todo-add-btn__plus">+</span>
          Ajouter
        </button>
      </div>
    </div>

    <div class="todo-progress">
      <div class="todo-progress__header">
        <span class="todo-progress__value">{{ currentProgress.percent }}%</span>
        <span class="todo-progress__meta">{{ progressMetaLabel }}</span>
      </div>
      <div
        class="todo-progress__track"
        role="progressbar"
        :aria-valuenow="Math.min(currentProgress.percent, 100)"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="progressAriaLabel"
      >
        <div
          class="todo-progress__fill"
          :class="{
            'todo-progress__fill--complete':
              currentProgress.percent >= 100 && currentProgress.total > 0,
          }"
          :style="{ width: `${Math.min(currentProgress.percent, 100)}%` }"
        />
      </div>
    </div>

    <form
      v-if="formOpen"
      ref="formCardRef"
      class="todo-form-card"
      @submit.prevent="submitForm"
    >
      <h2 class="todo-form-title">
        {{ isEditMode ? 'Modifier l’élément' : 'Nouvel élément' }}
      </h2>

      <label class="todo-form-field">
        <span class="todo-form-label">Nom</span>
        <div class="todo-form-nom-row">
          <input
            ref="formNameInputRef"
            v-model="todoForm.nom"
            type="text"
            class="todo-form-input todo-form-input--nom"
            maxlength="120"
            placeholder="Ex : Méditer 10 min, Appeler le médecin…"
            required
          />
          <input
            v-if="!todoForm.steps.length"
            v-model.number="todoForm.quantite_cible"
            type="number"
            class="todo-form-input todo-form-input--qty"
            min="0"
            max="9999"
            step="1"
            inputmode="numeric"
            aria-label="Objectif en quantité (0 = sans objectif)"
            title="Objectif en quantité (0 = sans objectif)"
            @change="formError = ''"
          />
        </div>
      </label>

      <label class="todo-form-field">
        <span class="todo-form-label">
          Description <span class="todo-form-optional">(optionnel)</span>
        </span>
        <textarea
          v-model="todoForm.description"
          class="todo-form-textarea"
          rows="3"
          maxlength="1000"
          placeholder="Détails, contexte, notes…"
        />
      </label>

      <div class="todo-form-field">
        <span class="todo-form-label">
          Étapes <span class="todo-form-optional">(optionnel)</span>
        </span>
        <div class="todo-form-steps-add">
          <input
            v-model="stepInput"
            type="text"
            class="todo-form-input"
            maxlength="120"
            placeholder="Ex. : Wordle, Sudoku…"
            aria-label="Nom de l’étape"
            @keydown.enter.prevent="addFormStep"
          />
          <button type="button" class="todo-form-step-add" @click="addFormStep">Ajouter</button>
        </div>
        <ul v-if="todoForm.steps.length" ref="formStepListRef" class="todo-form-steps">
          <li
            v-for="(step, index) in todoForm.steps"
            :key="step._key"
            :data-reorder-index="index"
            :class="{
              'todo-form-step--dragging': formStepDragIndex === index,
              'todo-form-step--over': formStepOverIndex === index && formStepDragIndex !== index,
            }"
          >
            <button
              type="button"
              class="todo-form-step-handle"
              title="Glisser pour réordonner"
              :aria-label="`Réordonner « ${step.nom} »`"
              @pointerdown="onFormStepPointerDown(index, $event)"
              @pointermove="onFormStepPointerMove"
              @pointerup="onFormStepPointerUp"
              @pointercancel="onFormStepPointerCancel"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <circle cx="9" cy="7" r="1.4" />
                <circle cx="15" cy="7" r="1.4" />
                <circle cx="9" cy="12" r="1.4" />
                <circle cx="15" cy="12" r="1.4" />
                <circle cx="9" cy="17" r="1.4" />
                <circle cx="15" cy="17" r="1.4" />
              </svg>
            </button>
            <input
              v-if="editingStepKey === step._key"
              :ref="bindEditingStepInput"
              v-model="editingStepDraft"
              type="text"
              class="todo-form-input todo-form-step-edit"
              maxlength="120"
              :aria-label="`Nom de « ${step.nom} »`"
              @keydown.enter.prevent="commitEditFormStep(index)"
              @keydown.escape.prevent="cancelEditFormStep"
              @blur="commitEditFormStep(index)"
            />
            <button
              v-else
              type="button"
              class="todo-form-step-name"
              @click="startEditFormStep(step)"
            >
              {{ step.nom }}
            </button>
            <button
              v-if="editingStepKey !== step._key"
              type="button"
              class="todo-form-step-edit-btn"
              title="Modifier"
              :aria-label="`Modifier « ${step.nom} »`"
              @click="startEditFormStep(step)"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              type="button"
              class="todo-form-step-remove"
              :aria-label="`Retirer « ${step.nom} »`"
              @click="removeFormStep(index)"
            >
              ✕
            </button>
          </li>
        </ul>
        <p class="todo-form-hint">
          La tâche ne se coche pas. Chaque étape se coche, et la carte affiche la progression
          (par exemple 3/7). Un clic sur la tâche ouvre ou ferme la liste. Glisse une étape pour
          changer son ordre. Les coches suivent la fréquence : un quotidien repart à zéro chaque jour.
        </p>
      </div>

      <div class="todo-form-field">
        <span class="todo-form-label">Fréquence</span>
        <div class="todo-form-frequence-row" :class="formFrequencyClass">
          <span class="todo-form-freq-dot" aria-hidden="true" />
          <select v-model="todoForm.frequence" class="todo-form-select todo-form-select--freq" required>
            <option v-for="opt in TODO_FREQUENCY_OPTIONS" :key="opt.id" :value="opt.id">
              {{ opt.label }}
            </option>
          </select>
        </div>
      </div>

      <div v-if="todoForm.frequence === TODO_FREQUENCY.WEEK_GOAL" class="todo-form-field">
        <span class="todo-form-label">Semaine</span>
        <p class="todo-form-week-label">{{ formTargetWeekLabel }}</p>
        <p class="todo-form-hint">Basée sur la semaine affichée dans le calendrier.</p>
      </div>

      <label v-else class="todo-form-field">
        <span class="todo-form-label">Pour quand</span>
        <input
          v-model="todoForm.date_echeance"
          type="date"
          class="todo-form-input"
          required
          @change="formError = ''"
        />
      </label>

      <fieldset v-if="showWeekdayPicker" class="todo-form-field todo-form-weekdays">
        <legend class="todo-form-label">Jour de la semaine</legend>
        <div class="todo-weekday-row">
          <button
            v-for="day in TODO_WEEKDAYS"
            :key="day.id"
            type="button"
            class="todo-weekday-btn"
            :class="{ 'todo-weekday-btn--active': todoForm.jour_semaine === day.id }"
            :aria-pressed="todoForm.jour_semaine === day.id"
            @click="selectWeekday(day.id)"
          >
            {{ day.label }}
          </button>
        </div>
      </fieldset>

      <label class="todo-form-field">
        <span class="todo-form-label">
          Horaire <span class="todo-form-optional">(optionnel)</span>
        </span>
        <input v-model="todoForm.heure" type="time" class="todo-form-input todo-form-input--time" />
      </label>

      <div v-if="!addToPlanning" class="todo-form-field todo-form-reminder">
        <label class="todo-form-promesse">
          <input
            v-model="todoForm.reminderEnabled"
            type="checkbox"
            :disabled="!todoForm.heure || editingItemHasPlanningLink"
            @change="formError = ''"
          />
          <span>Rappel 🔔</span>
        </label>
        <p v-if="editingItemHasPlanningLink" class="todo-form-hint">
          Rappel géré via l’emploi du temps (évite un doublon de notification).
        </p>
        <p v-else-if="!todoForm.heure" class="todo-form-hint">
          Ajoute un horaire pour activer un rappel.
        </p>
        <div v-else-if="todoForm.reminderEnabled" class="todo-form-reminder__offset">
          <span class="todo-form-reminder__label">Délai avant l’horaire (0 h 0 min = à l’heure)</span>
          <div class="todo-form-reminder__duration" role="group" aria-label="Délai du rappel">
            <div class="todo-form-reminder__unit">
              <input
                v-model.number="todoForm.reminderHours"
                type="number"
                min="0"
                max="23"
                class="todo-form-input todo-form-reminder__input"
                aria-label="Heures"
              />
              <span>h</span>
            </div>
            <span class="todo-form-reminder__sep">:</span>
            <div class="todo-form-reminder__unit">
              <input
                v-model.number="todoForm.reminderMinutes"
                type="number"
                min="0"
                max="59"
                class="todo-form-input todo-form-reminder__input"
                aria-label="Minutes"
              />
              <span>min</span>
            </div>
          </div>
          <p v-if="!notificationsActives()" class="todo-form-hint">
            Active les notifications dans Réglages pour recevoir ce rappel.
          </p>
        </div>
      </div>
      <p v-else class="todo-form-hint">
        Le rappel se configure dans la section planning ci-dessous (un seul rappel pour éviter les doublons).
      </p>

      <label
        class="todo-form-promesse choice-check"
        :class="{ 'todo-freq--promesse': todoForm.is_promesse }"
      >
        <input v-model="todoForm.is_promesse" type="checkbox" @change="formError = ''" />
        <span>Promesse</span>
      </label>
      <p v-if="!formError" class="todo-form-hint todo-form-hint--promesse">
        {{ promesseLimitHint }}
      </p>

      <label
        v-if="!editingItemHasPlanningLink"
        class="todo-form-promesse todo-form-link-choice"
      >
        <input
          type="checkbox"
          :checked="addToPlanning"
          @change="onAddToPlanningChange"
        />
        <span>Ajouter au planning</span>
      </label>
      <p v-else-if="isEditMode && editingItemHasPlanningLink" class="todo-form-hint">
        Cette tâche est liée au planning
        <template v-if="editingPlanningEventCount > 1">
          ({{ editingPlanningEventCount }} occurrences à venir)
        </template>
        <template v-else-if="editingPlanningNextDateLabel">
          (prochaine : {{ editingPlanningNextDateLabel }})
        </template>.
      </p>

      <TimetablePlanningSubForm
        v-if="addToPlanning"
        v-model="planningFormModel"
        :categories="planningCategories"
        :date-start="planningDateStart"
        :loading-categories="planningCategoriesLoading"
        :require-start-time="planningRequiresStartTime"
      />

      <label v-if="showBatteryCostField" class="todo-form-field todo-form-battery-cost">
        <span>Coût Batterie (prévu)</span>
        <input
          v-model.number="todoForm.batteryCost"
          type="number"
          step="0.25"
          title="Positif = dépense, négatif = regain (ex. 0.5 ou 0.25)"
        />
      </label>
      <p v-if="showBatteryCostField" class="todo-form-hint">
        Ajouté au prévu Batterie du jour (0 = aucun coût). Hors « Cette semaine ».
      </p>

      <p v-if="formError" class="todo-error" role="alert">{{ formError }}</p>

      <div class="todo-form-actions">
        <button type="submit" class="todo-add-btn" :disabled="isSaving">
          {{ isSaving ? 'Enregistrement…' : 'Valider' }}
        </button>
        <button type="button" class="todo-cancel-btn" :disabled="isSaving" @click="closeForm">
          Annuler
        </button>
      </div>
    </form>

    <p v-if="loadError" class="todo-error todo-error--global" role="alert">{{ loadError }}</p>

    <AppConfirmDialog
      :open="Boolean(pendingSnoozeItem)"
      :title="pendingSnoozeTitle"
      :message="pendingSnoozeMessage"
      confirm-label="Reporter"
      cancel-label="Annuler"
      @confirm="confirmSnooze"
      @cancel="cancelSnooze"
    />

    <section class="todo-card" aria-label="Calendrier des tâches">
      <p v-if="isLoading" class="todo-loading">Chargement…</p>

      <template v-else>
        <div v-if="viewMode === TODO_VIEW_MODE.DAY" class="todo-day">
          <div class="todo-list" role="list">
            <p v-if="!dailyItems.length" class="todo-empty">Aucun élément pour ce jour.</p>
            <TodoItemCard
              v-for="item in dailyItems"
              :key="`${item.id}-${item.occurrenceDate}`"
              :item="item"
              draggable
              :dragging="draggingItemId === item.id"
              role="listitem"
              @toggle="toggleItem(item)"
              @toggle-step="toggleStep(item, $event)"
              @reorder-steps="reorderItemSteps(item, $event)"
              @increment="adjustItemQuantite(item, 1)"
              @decrement="adjustItemQuantite(item, -1)"
              @edit="openEditForm(item)"
              @delete="removeItem(item)"
              @snooze="requestSnooze(item)"
              @dragstart="onDragStart(item.id, $event)"
              @dragover="onDragOver(item.id, $event)"
              @drop="onItemDrop(item.id, $event)"
              @dragend="onDragEnd"
            />
          </div>
          <TodoEncouragementMessage :stats="currentProgress" :date-iso="anchorDate" />
        </div>

        <div v-else-if="viewMode === TODO_VIEW_MODE.WEEK" class="todo-list" role="list">
          <p v-if="!weeklyGoalItems.length" class="todo-empty">
            Aucun objectif pour cette semaine.
          </p>
          <TodoItemCard
            v-for="item in weeklyGoalItems"
            :key="`${item.id}-${item.completionDate}`"
            :item="item"
            role="listitem"
            @toggle="toggleItem(item)"
            @toggle-step="toggleStep(item, $event)"
            @reorder-steps="reorderItemSteps(item, $event)"
            @increment="adjustItemQuantite(item, 1)"
            @decrement="adjustItemQuantite(item, -1)"
            @edit="openEditForm(item)"
            @delete="removeItem(item)"
            @snooze="requestSnooze(item)"
          />
        </div>

        <div v-else class="todo-month">
          <div class="todo-month-weekdays" aria-hidden="true">
            <span v-for="wd in WEEKDAY_HEADERS" :key="wd" class="todo-month-weekday">{{ wd }}</span>
          </div>
          <div class="todo-month-grid">
            <button
              v-for="cell in monthGrid"
              :key="cell.dateISO"
              type="button"
              class="todo-month-cell"
              :class="{
                'todo-month-cell--outside': !cell.inMonth,
                'todo-month-cell--today': cell.isToday,
                'todo-month-cell--selected': cell.isSelected,
              }"
              :aria-label="formatDayLabelFr(cell.dateISO)"
              @click="cell.inMonth ? selectMonthDay(cell.dateISO) : undefined"
            >
              <span class="todo-month-cell__day">{{ cell.inMonth ? cell.day : '' }}</span>
              <span v-if="cell.pendingCount" class="todo-month-cell__badge">{{ cell.pendingCount }}</span>
              <ul v-if="cell.items.length" class="todo-month-cell__preview">
                <li
                  v-for="item in cell.items.slice(0, 2)"
                  :key="`${item.id}-${item.occurrenceDate}`"
                  class="todo-month-cell__preview-item"
                  :class="[
                    getTodoItemColorClass(item),
                    { 'todo-month-cell__preview-item--done': item.occurrenceDone },
                  ]"
                >
                  {{ item.nom }}
                </li>
                <li v-if="cell.items.length > 2" class="todo-month-cell__preview-more">
                  +{{ cell.items.length - 2 }}
                </li>
              </ul>
            </button>
          </div>
        </div>
      </template>
    </section>

    <div
      v-if="pendingDeleteItem"
      class="todo-confirm-overlay"
      @click.self="cancelDelete"
      @keydown.escape="cancelDelete"
    >
      <div
        class="todo-confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="todo-delete-title"
        aria-describedby="todo-delete-message"
      >
        <h2 id="todo-delete-title" class="todo-confirm-title">Supprimer cet élément ?</h2>
        <p id="todo-delete-message" class="todo-confirm-message">
          « {{ pendingDeleteItem.nom }} » sera définitivement supprimé.
        </p>
        <p
          v-if="pendingDeleteBatteryCount > 0"
          class="todo-confirm-message todo-confirm-message--linked"
        >
          {{ pendingDeleteBatteryCount }} entrée{{ pendingDeleteBatteryCount > 1 ? 's' : '' }}
          Batterie (prévu) liée{{ pendingDeleteBatteryCount > 1 ? 's' : '' }}
          (retirées avec la source choisie).
        </p>
        <p v-if="pendingDeleteItem.timetable_event_id" class="todo-confirm-message todo-confirm-message--linked">
          Cet élément est lié à ton emploi du temps. Voulez-vous aussi supprimer
          <template v-if="isRecurringTodoFrequency(pendingDeleteItem.frequence)">
            toutes les occurrences du planning
          </template>
          <template v-else>l'activité du planning</template>
          ?
        </p>
        <div class="todo-confirm-actions">
          <template v-if="pendingDeleteItem.timetable_event_id">
            <button
              type="button"
              class="todo-cancel-btn"
              :disabled="Boolean(isDeletingId)"
              @click="cancelDelete"
            >
              Annuler
            </button>
            <button
              type="button"
              class="todo-cancel-btn"
              :disabled="Boolean(isDeletingId)"
              @click="confirmDeleteOnly"
            >
              Non, uniquement la TODO
            </button>
            <button
              type="button"
              class="todo-confirm-delete-btn"
              :disabled="Boolean(isDeletingId)"
              @click="confirmDeleteWithLinked"
            >
              {{ isDeletingId ? 'Suppression…' : 'Oui, supprimer les deux' }}
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              class="todo-cancel-btn"
              :disabled="Boolean(isDeletingId)"
              @click="cancelDelete"
            >
              Annuler
            </button>
            <button
              type="button"
              class="todo-confirm-delete-btn"
              :disabled="Boolean(isDeletingId)"
              @click="confirmDeleteOnly"
            >
              {{ isDeletingId ? 'Suppression…' : 'Supprimer' }}
            </button>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.todo-wrapper {
  flex: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: none;
  min-width: 0;
  min-height: 100%;
  margin: 0;
  padding: 1.5rem 1.25rem 3rem;
  box-sizing: border-box;
}

.todo-header {
  margin-bottom: 1.5rem;
  text-align: center;
}

.todo-title {
  font-size: 2rem;
  font-weight: 800;
  color: #2c3e50;
  margin: 0;
}

.todo-subtitle {
  margin: 0.5rem 0 0;
  color: #6c757d;
  font-size: 1rem;
}

.todo-view-tabs {
  display: flex;
  gap: 0.35rem;
  padding: 0.3rem;
  margin-bottom: 1rem;
  border-radius: 12px;
  background: rgba(213, 181, 234, 0.12);
  border: 1px solid rgba(213, 181, 234, 0.25);
}

.todo-view-tab {
  flex: 1;
  border: none;
  border-radius: 9px;
  padding: 0.55rem 0.75rem;
  font-size: 0.88rem;
  font-weight: 700;
  color: #6c757d;
  background: transparent;
  cursor: pointer;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.todo-view-tab--active {
  color: #ad81be;
  background: rgba(255, 255, 255, 0.9);
  box-shadow: 0 2px 6px rgba(173, 129, 190, 0.12);
}

.todo-calendar-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.25rem;
  flex-wrap: wrap;
}

.todo-navigation-group {
  display: flex;
  align-items: center;
  gap: 1rem;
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

.todo-nav-arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: none;
  background: transparent;
  color: #ad81be;
  cursor: pointer;
  transition: all 0.2s ease;
}

.todo-nav-arrow svg {
  width: 18px;
  height: 18px;
}

.todo-nav-arrow:hover {
  background: rgba(213, 181, 234, 0.15);
  color: #d5b5ea;
}

.todo-nav-title {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-width: 0;
  flex: 1;
  text-align: center;
}

.todo-nav-title__main {
  font-size: 1.05rem;
  font-weight: 800;
  color: #ad81be;
  text-transform: capitalize;
  line-height: 1.25;
}

.todo-nav-title__date-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  border-radius: 8px;
  transition: background 0.15s ease;
}

.todo-nav-title__date-btn:hover {
  background: rgba(213, 181, 234, 0.12);
}

.todo-nav-title__date-btn:focus-visible {
  outline: 2px solid #ad81be;
  outline-offset: 2px;
}

.todo-nav-date-input {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.todo-nav-title {
  position: relative;
}

.todo-nav-title__sub {
  font-size: 0.8rem;
  color: #72a098;
  font-weight: 600;
  text-transform: capitalize;
}

.todo-nav-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
}

.todo-nav-filter-select {
  padding: 0.35rem 0.55rem;
  border-radius: 8px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  font-size: 0.78rem;
  font-weight: 600;
  background: rgba(255, 255, 255, 0.9);
  color: #2c3e50;
  cursor: pointer;
  max-width: 8.5rem;
}

.todo-action-group {
  display: flex;
  gap: 0.75rem;
  flex-shrink: 0;
}

.todo-today-btn {
  padding: 0.6rem 1.2rem;
  border: 1px solid rgba(149, 209, 170, 0.5);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.8);
  color: #72a098;
  font-weight: 600;
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s ease;
  white-space: nowrap;
}

.todo-today-btn:hover {
  background: rgba(149, 209, 170, 0.15);
  transform: translateY(-1px);
}

.todo-progress {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  margin-bottom: 1.25rem;
  padding: 0.9rem 1rem;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.65);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(213, 181, 234, 0.35);
  box-sizing: border-box;
}

.todo-progress__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
}

.todo-progress__value {
  font-size: 1rem;
  font-weight: 800;
  color: #ad81be;
}

.todo-progress__track {
  height: 0.55rem;
  border-radius: 999px;
  background: rgba(213, 181, 234, 0.22);
  overflow: hidden;
}

.todo-progress__fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  transition: width 0.25s ease;
}

.todo-progress__fill--complete {
  background: linear-gradient(135deg, #95d1aa, #72a098);
}

.todo-progress__meta {
  font-size: 0.72rem;
  font-weight: 600;
  color: #8c98a4;
}

.todo-card {
  flex: 1;
  display: flex;
  flex-direction: column;
  width: 100%;
  min-height: 0;
  background: rgba(255, 255, 255, 0.65);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(213, 181, 234, 0.35);
  border-radius: 16px;
  padding: 1.25rem;
  box-sizing: border-box;
}

.todo-add-btn {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.6rem 1.4rem;
  border-radius: 12px;
  border: none;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: white;
  font-weight: 700;
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s ease;
  box-shadow: 0 4px 15px rgba(213, 181, 234, 0.35);
  white-space: nowrap;
}

.todo-add-btn:hover:not(:disabled) {
  transform: translateY(-2px);
  box-shadow: 0 6px 20px rgba(213, 181, 234, 0.5);
}

.todo-add-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.todo-add-btn__plus {
  font-size: 1.1rem;
  font-weight: 800;
  line-height: 1;
}

.todo-form-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  margin-bottom: 1rem;
  padding: 1rem 1.25rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.65);
  backdrop-filter: blur(12px);
  box-sizing: border-box;
}

.todo-error--global {
  margin: 0 0 1rem;
}

.todo-form-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: #ad81be;
}

.todo-form-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
}

.todo-form-steps-add {
  display: flex;
  gap: 0.45rem;
  align-items: center;
}

.todo-form-steps-add .todo-form-input {
  flex: 1;
  min-width: 0;
}

.todo-form-step-add,
.todo-form-step-edit-btn,
.todo-form-step-remove {
  border: 1px solid rgba(213, 181, 234, 0.45);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.88);
  color: #ad81be;
  font-weight: 700;
  cursor: pointer;
}

.todo-form-step-add {
  padding: 0.5rem 0.75rem;
  white-space: nowrap;
}

.todo-form-steps {
  list-style: none;
  margin: 0.15rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.todo-form-steps li {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.28rem 0.4rem 0.28rem 0.2rem;
  border-radius: 10px;
  background: rgba(213, 181, 234, 0.12);
  color: #2c3e50;
  font-weight: 700;
}

.todo-form-step--dragging {
  opacity: 0.45;
}

.todo-form-step--over {
  box-shadow: inset 0 2px 0 #ad81be;
}

.todo-form-step-handle {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.45rem;
  height: 1.7rem;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #ad81be;
  cursor: grab;
  touch-action: none;
}

.todo-form-step-handle svg {
  width: 0.85rem;
  height: 0.85rem;
}

.todo-form-step-name {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 700;
  text-align: left;
  word-break: break-word;
  cursor: text;
}

.todo-form-step-edit {
  flex: 1;
  min-width: 0;
  padding: 0.28rem 0.45rem;
}

.todo-form-step-edit-btn,
.todo-form-step-remove {
  width: 1.7rem;
  height: 1.7rem;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

.todo-form-step-edit-btn svg {
  width: 0.85rem;
  height: 0.85rem;
}

.todo-form-battery-cost input {
  border: 1px solid rgba(213, 181, 234, 0.45);
  border-radius: 10px;
  padding: 0.5rem 0.65rem;
  background: rgba(255, 255, 255, 0.88);
  font: inherit;
  color: #2c3e50;
  max-width: 8rem;
}

.todo-form-weekdays {
  margin: 0;
  padding: 0;
  border: none;
}

.todo-form-label {
  font-size: 0.78rem;
  font-weight: 800;
  color: #95a5a6;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.todo-form-optional {
  font-weight: 700;
  text-transform: none;
  letter-spacing: 0;
  color: #b0b8bf;
}

.todo-form-input,
.todo-form-textarea,
.todo-form-select {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  padding: 0.65rem 0.85rem;
  border: 1px solid rgba(213, 181, 234, 0.45);
  border-radius: 10px;
  font-size: 0.95rem;
  font-weight: 500;
  color: #2c3e50;
  background: rgba(255, 255, 255, 0.9);
  box-sizing: border-box;
}

.todo-form-input--time {
  max-width: 12rem;
}

.todo-form-nom-row {
  display: flex;
  align-items: stretch;
  gap: 0.5rem;
}

.todo-form-input--nom {
  flex: 1;
  min-width: 0;
}

.todo-form-input--qty {
  flex: 0 0 4.25rem;
  width: 4.25rem;
  padding-left: 0.55rem;
  padding-right: 0.55rem;
  text-align: center;
  -moz-appearance: textfield;
}

.todo-form-input--qty::-webkit-outer-spin-button,
.todo-form-input--qty::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.todo-form-textarea {
  resize: vertical;
  min-height: 4.5rem;
  font-family: inherit;
}

.todo-form-input:focus,
.todo-form-textarea:focus,
.todo-form-select:focus {
  outline: none;
  border-color: #ad81be;
  box-shadow: 0 0 0 3px rgba(173, 129, 190, 0.2);
}

.todo-weekday-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.todo-weekday-btn {
  min-width: 2.5rem;
  padding: 0.45rem 0.55rem;
  border-radius: 8px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  background: rgba(255, 255, 255, 0.85);
  color: #6c757d;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.todo-weekday-btn--active {
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  border-color: transparent;
  color: #fff;
}

.todo-form-promesse {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.92rem;
  font-weight: 700;
  color: #2c3e50;
  cursor: pointer;
}

.todo-form-promesse.todo-freq--promesse {
  color: var(--todo-freq-accent, #d4a06a);
}

.todo-form-promesse input {
  width: 1.1rem;
  height: 1.1rem;
  accent-color: #ad81be;
}

.todo-form-link-choice {
  margin-top: 0.15rem;
  color: #72a098;
}

.todo-form-promesse.todo-freq--promesse input {
  accent-color: var(--todo-freq-accent, #d4a06a);
}

.todo-form-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.25rem;
}

.todo-form-hint {
  margin: 0.35rem 0 0;
  font-size: 0.82rem;
  color: #6c757d;
  line-height: 1.4;
}

.todo-form-reminder {
  gap: 0.45rem;
}

.todo-form-reminder__offset {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.65);
}

.todo-form-reminder__label {
  font-size: 0.82rem;
  font-weight: 700;
  color: #6b4f7c;
}

.todo-form-reminder__duration {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.todo-form-reminder__unit {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-weight: 700;
  color: #6c757d;
}

.todo-form-reminder__input {
  width: 4.25rem;
  text-align: center;
}

.todo-form-reminder__sep {
  font-weight: 800;
  color: #8b7a96;
}

.todo-form-week-label {
  margin: 0;
  padding: 0.65rem 0.85rem;
  border: 1px solid rgba(213, 181, 234, 0.45);
  border-radius: 10px;
  font-size: 0.95rem;
  font-weight: 700;
  color: #2c3e50;
  background: rgba(255, 255, 255, 0.9);
}

.todo-form-frequence-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0.45rem 0.55rem 0.45rem 0.65rem;
  border-radius: 10px;
  border: 1px solid var(--todo-freq-border, rgba(213, 181, 234, 0.45));
  background: var(--todo-freq-bg, rgba(255, 255, 255, 0.9));
}

.todo-form-freq-dot {
  flex-shrink: 0;
  width: 0.65rem;
  height: 0.65rem;
  border-radius: 999px;
  background: var(--todo-freq-accent, #ad81be);
}

.todo-form-select--freq {
  flex: 1;
  border: none;
  background: transparent;
  padding: 0.2rem 0;
}

.todo-form-select--freq:focus {
  box-shadow: none;
}

.todo-cancel-btn {
  padding: 0.75rem 1rem;
  border-radius: 12px;
  border: 1px solid rgba(213, 181, 234, 0.45);
  background: transparent;
  color: #ad81be;
  font-weight: 700;
  font-size: 0.95rem;
  cursor: pointer;
}

.todo-cancel-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.todo-confirm-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(44, 62, 80, 0.35);
  backdrop-filter: blur(4px);
}

.todo-confirm-dialog {
  width: 100%;
  max-width: 30rem;
  padding: 1.25rem;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.95);
  border: 1px solid rgba(213, 181, 234, 0.35);
  box-shadow: 0 12px 40px rgba(173, 129, 190, 0.2);
  box-sizing: border-box;
}

.todo-confirm-title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  color: #ad81be;
}

.todo-confirm-message {
  margin: 0.65rem 0 1.1rem;
  font-size: 0.92rem;
  color: #6c757d;
  line-height: 1.45;
}

.todo-confirm-message--linked {
  margin-top: 0;
  margin-bottom: 1rem;
  font-weight: 700;
  color: #ad81be;
}

.todo-confirm-actions {
  display: flex;
  flex-wrap: nowrap;
  gap: 0.4rem;
  justify-content: stretch;
}

.todo-confirm-actions .todo-cancel-btn,
.todo-confirm-actions .todo-confirm-delete-btn {
  flex: 1 1 0;
  min-width: 0;
  padding: 0.65rem 0.5rem;
  font-size: 0.8rem;
  white-space: nowrap;
}

.todo-confirm-delete-btn {
  padding: 0.75rem 1rem;
  border-radius: 12px;
  border: none;
  background: #c0392b;
  color: #fff;
  font-weight: 700;
  font-size: 0.95rem;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    filter 0.15s ease;
}

.todo-confirm-delete-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  filter: brightness(1.05);
}

.todo-confirm-delete-btn:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.todo-error {
  margin: 0 0 0.75rem;
  color: #c0392b;
  font-size: 0.9rem;
  font-weight: 600;
}

.todo-loading,
.todo-empty {
  margin: 0;
  text-align: center;
  color: #8c98a4;
  font-size: 0.95rem;
  font-weight: 600;
  padding: 1rem 0.5rem;
}

.todo-day {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}

.todo-list {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.todo-week {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.todo-week-tabs {
  display: none;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 1rem;
  background: rgba(213, 181, 234, 0.08);
  padding: 0.4rem;
  border-radius: 18px;
  border: 1px solid rgba(213, 181, 234, 0.15);
}

.todo-week-tab {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  padding: 0.65rem 0.5rem;
  border-radius: 14px;
  border: none;
  background: transparent;
  color: #6c757d;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.todo-week-tab__name {
  font-size: 0.72rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.todo-week-tab__number {
  font-size: 1.1rem;
  font-weight: 800;
}

.todo-week-tab:hover {
  background: rgba(213, 181, 234, 0.15);
  color: #ad81be;
}

.todo-week-tab--active {
  background: linear-gradient(135deg, #d5b5ea, #ad81be) !important;
  color: white !important;
  box-shadow: 0 4px 15px rgba(213, 181, 234, 0.35);
  transform: translateY(-2px);
}

.todo-week-tab--today:not(.todo-week-tab--active) {
  border: 1.5px solid rgba(149, 209, 170, 0.6);
  color: #95d1aa;
}

.todo-week-mobile {
  display: none;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.todo-week-mobile__list {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.todo-week-mobile__empty {
  margin: 0;
  text-align: center;
  color: #b0b8bf;
  font-size: 0.9rem;
  padding: 1.5rem 0;
}

.todo-week-desktop {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.todo-week-grid {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: rgba(255, 255, 255, 0.45);
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.2);
  overflow: hidden;
}

.todo-week-grid__headers {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.5rem;
  padding: 0.75rem 0.65rem;
  border-bottom: 1px solid rgba(213, 181, 234, 0.2);
  background: rgba(255, 255, 255, 0.8);
}

.todo-week-grid__header {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.1rem;
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 0.25rem;
  border-radius: 10px;
  transition: background 0.15s ease;
}

.todo-week-grid__header:hover {
  background: rgba(213, 181, 234, 0.12);
}

.todo-week-grid__day-name {
  font-size: 0.72rem;
  font-weight: 700;
  color: #72a098;
  text-transform: uppercase;
}

.todo-week-grid__day-number {
  font-size: 1.25rem;
  font-weight: 800;
  color: #ad81be;
}

.todo-week-grid__header--today .todo-week-grid__day-number {
  color: #95d1aa;
}

.todo-week-grid__columns {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  overflow-y: auto;
}

.todo-week-grid__column {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0.65rem 0.4rem;
  min-height: 10rem;
  min-width: 0;
  border-right: 1px solid rgba(213, 181, 234, 0.12);
}

.todo-week-grid__column:last-child {
  border-right: none;
}

.todo-week-grid__column--today {
  background: rgba(149, 209, 170, 0.06);
}

.todo-week-grid__empty {
  margin: 0;
  text-align: center;
  color: #b0b8bf;
  font-size: 0.85rem;
  padding: 0.5rem 0;
}

.todo-month {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.todo-month-weekdays {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.25rem;
}

.todo-month-weekday {
  text-align: center;
  font-size: 0.72rem;
  font-weight: 800;
  color: #ad81be;
  text-transform: uppercase;
}

.todo-month-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.35rem;
  flex: 1;
  min-height: 0;
}

.todo-month-cell {
  min-height: 5.5rem;
  border-radius: 10px;
  border: 1px solid rgba(213, 181, 234, 0.22);
  background: rgba(255, 255, 255, 0.5);
  padding: 0.35rem;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  position: relative;
}

.todo-month-cell--outside {
  opacity: 0.35;
  cursor: default;
}

.todo-month-cell--today {
  border-color: rgba(149, 209, 170, 0.55);
}

.todo-month-cell--selected {
  box-shadow: inset 0 0 0 2px rgba(173, 129, 190, 0.45);
}

.todo-month-cell__day {
  font-size: 0.82rem;
  font-weight: 800;
  color: #2c3e50;
}

.todo-month-cell__badge {
  position: absolute;
  top: 0.3rem;
  right: 0.3rem;
  min-width: 1.1rem;
  height: 1.1rem;
  border-radius: 999px;
  background: #ad81be;
  color: #fff;
  font-size: 0.62rem;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 0.2rem;
}

.todo-month-cell__preview {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.todo-month-cell__preview-item {
  font-size: 0.62rem;
  font-weight: 600;
  color: var(--todo-freq-accent, #6c757d);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  padding-left: 0.3rem;
  border-left: 2px solid var(--todo-freq-accent, #ad81be);
}

.todo-month-cell__preview-item--done {
  text-decoration: line-through;
  opacity: 0.65;
}

.todo-month-cell__preview-more {
  font-size: 0.6rem;
  font-weight: 700;
  color: #ad81be;
}

@media (prefers-color-scheme: dark) {
  .todo-title {
    color: #f0e8f8;
  }

  .todo-subtitle,
  .todo-empty,
  .todo-loading {
    color: #adb5bd;
  }

  .todo-card {
    background: rgba(35, 30, 48, 0.75);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .todo-view-tabs {
    background: rgba(35, 30, 48, 0.6);
    border-color: rgba(213, 181, 234, 0.15);
  }

  .todo-view-tab {
    color: #adb5bd;
  }

  .todo-view-tab--active {
    background: rgba(45, 38, 58, 0.95);
    color: #d5b5ea;
  }

  .todo-navigation-group {
    background: rgba(30, 26, 40, 0.75);
    border-color: rgba(213, 181, 234, 0.15);
  }

  .todo-progress {
    background: rgba(35, 30, 48, 0.75);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .todo-progress__meta {
    color: #adb5bd;
  }

  .todo-progress__value {
    color: #d5b5ea;
  }

  .todo-progress__track {
    background: rgba(213, 181, 234, 0.18);
  }

  .todo-today-btn {
    background: rgba(30, 26, 40, 0.8);
    border-color: rgba(149, 209, 170, 0.25);
  }

  .todo-form-card {
    background: rgba(25, 20, 35, 0.6);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .todo-form-input,
  .todo-form-textarea,
  .todo-form-select,
  .todo-weekday-btn,
  .todo-nav-filter-select {
    color: #f0e8f8;
    background: rgba(25, 20, 35, 0.6);
    border-color: rgba(213, 181, 234, 0.25);
  }

  .todo-form-promesse {
    color: #f0e8f8;
  }

  .todo-confirm-dialog {
    background: rgba(35, 30, 48, 0.95);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .todo-confirm-message {
    color: #adb5bd;
  }

  .todo-week-grid {
    background: rgba(25, 20, 35, 0.4);
    border-color: rgba(213, 181, 234, 0.1);
  }

  .todo-week-grid__headers {
    background: rgba(30, 26, 40, 0.9);
    border-bottom-color: rgba(213, 181, 234, 0.1);
  }

  .todo-week-grid__column {
    border-right-color: rgba(213, 181, 234, 0.08);
  }

  .todo-week-grid__column--today {
    background: rgba(149, 209, 170, 0.08);
  }

  .todo-week-tab {
    color: #adb5bd;
  }

  .todo-month-cell {
    background: rgba(25, 20, 35, 0.45);
    border-color: rgba(213, 181, 234, 0.15);
  }

  .todo-month-cell__day {
    color: #f0e8f8;
  }

  .todo-month-cell__preview-item {
    color: var(--todo-freq-accent, #d5b5ea);
  }

  .todo-month-cell__badge {
    background: #c9a8dc;
    color: #1a1724;
    box-shadow: 0 0 0 1px rgba(213, 181, 234, 0.35);
  }

  .todo-month-cell__preview-more {
    color: #d5b5ea;
  }
}

@media (max-width: 1024px) {
  .todo-week-desktop {
    display: none;
  }

  .todo-week-tabs {
    display: flex;
  }

  .todo-week-mobile {
    display: flex;
    flex-direction: column;
  }
}

@media (max-width: 768px) {
  .todo-calendar-controls {
    flex-direction: column;
    align-items: stretch;
  }

  .todo-navigation-group {
    width: 100%;
    box-sizing: border-box;
  }

  .todo-action-group {
    width: 100%;
  }

  .todo-today-btn,
  .todo-add-btn {
    flex: 1;
    justify-content: center;
  }

  .todo-month-cell {
    min-height: 4.5rem;
  }

  .todo-month-cell__preview {
    display: none;
  }

  .todo-week-tab {
    padding: 0.5rem 0.3rem;
  }

  .todo-week-tab__name {
    font-size: 0.6rem;
  }

  .todo-week-tab__number {
    font-size: 0.95rem;
  }
}
</style>
