<!-- eslint-disable no-useless-assignment -->
<script setup>
import { ref, computed, watch, onMounted, onUnmounted, reactive, nextTick } from 'vue'
import { supabase } from '../lib/supabase.js'
import { useViewLoadGuard } from '../composables/useViewLoadGuard.js'
import { useTimetableCacheStore } from '../stores/timetableCache.js'
import { formDraftKey, useFormDraft } from '../composables/useFormDraft.js'
import {
  notificationsActives,
  planifierNotificationActivite,
  planifierNotificationDebutEvenement,
  planifierNotificationFinTimer,
  formatDelaiAvantEvenement,
  supprimerRappelsEvenement,
} from '../services/common/notifications.js'
import { getDurationMinutes, addMinutesToTimeString } from '../services/common/durationUtils.js'
import {
  loadTimetableMeta,
  loadUserCategories,
  normalizeCategory,
  deleteTimetableCategory,
  saveTimetableCategory,
  findHobbiesCategory,
  isUnscheduledHobbyEvent,
} from '../services/timetable/timetableCategories.js'
import { listBatteryActivities } from '../services/battery/batteryActivities.js'
import {
  loadActualEdtEventsForRange,
  selectEdtPageEventsForDay,
} from '../services/battery/batteryHistoryEdt.js'
import { sliceEventTimeForDay } from '../utils/battery/batteryTime.js'
import { createTodoItem, listTodoItems, deleteTodoItem } from '../services/todo/todoItems.js'
import { loadTodoPromesseLimits } from '../services/todo/todoPromesseSettings.js'
import { TODO_FREQUENCY } from '../constants/todo/todoOptions.js'
import { assertPromesseLimits } from '../utils/todo/todoCalendar.js'
import TodoLinkedSubForm from '../components/todo/TodoLinkedSubForm.vue'
import EmojiPickerField from '../components/common/EmojiPickerField.vue'
import ColorPickerField from '../components/common/ColorPickerField.vue'
import {
  buildTodoPayloadFromTimetable,
  createDefaultTodoLinkedForm,
} from '../utils/todo/todoTimetableBridge.js'
import {
  linkTodoAndTimetable,
  deleteTimetableEvent,
  deleteAllTimetableEventsForTodo,
  createTimetableEventsForTodo,
  listTimetableEventsForTodo,
} from '../services/todo/todoTimetableLink.js'
import { isRecurringTodoFrequency } from '../utils/todo/todoPlanningDates.js'
import {
  BATTERY_DEFAULT_PRIORITY,
  BATTERY_PRIORITIES,
  BATTERY_SOURCE_TYPES,
  batteryPriorityMeta,
  normalizeBatteryPriority,
} from '../constants/battery/battery.js'

function eventPriorityShort(id) {
  const meta = batteryPriorityMeta(id)
  if (!meta) return ''
  // Label court pour tenir dans les cartes EDT étroites
  if (meta.id === 'obligatoire') return 'Obl'
  return meta.short
}
import {
  clearTodoBatteryWhenTimetableLinked,
  countBatteryEntriesForSources,
  getLinkedBatteryCost,
  syncBatteryFromTimetableEvent,
  syncBatteryFromTodo,
} from '../services/battery/batterySourceSync.js'
import { APP_PAGE_IDS } from '../constants/common/appPages.js'
import { usePageDisplayLabel } from '../composables/usePageDisplayLabel.js'
import {
  loadCoupleAnniversarySettings,
} from '../services/timetable/coupleAnniversarySettings.js'
import { maintainAnniversaryReminders } from '../services/timetable/anniversaryReminders.js'
import { resolveSessionUser } from '../utils/auth/sessionUser.js'
import {
  TIMETABLE_EVENT_KIND,
  birthdayOccursOn,
  coupleMonthlyOccursOn,
  computeAgeYears,
  computeAgeMonths,
  formatAgeYearsLabel,
  formatAgeMonthsLabel,
  isFullYearFromMonths,
} from '../utils/timetable/anniversaryMath.js'

const { pageTitle } = usePageDisplayLabel(APP_PAGE_IDS.TIMETABLE, undefined, {
  setDocumentTitle: true,
})

// State
const currentDate = ref(new Date())
const selectedDayIndex = ref(new Date().getDay() === 0 ? 6 : new Date().getDay() - 1) // 0 = Mon, 6 = Sun

// Modal quick add / edit state
const isModalOpen = ref(false)
const editingEventId = ref(null)

// Read-only view state
const isReadModalOpen = ref(false)
const viewingEvent = ref(null)
const newEventTitle = ref('')
const newEventDetail = ref('')
const newEventStartTime = ref('10:00')
const newEventEndTime = ref('11:30')
const newEventCategory = ref('Travail')
const newEventPriority = ref(BATTERY_DEFAULT_PRIORITY)
const newEventDay = ref(new Date().toISOString().split('T')[0])
const newEventDateEnd = ref('')
const newEventAllDay = ref(false)
const newEventIsBirthday = ref(false)
const newEventOriginDate = ref('')
const newEventReminderEnabled = ref(false)
const newEventReminderHours = ref(0)
const newEventReminderMinutes = ref(15)
const newEventTimerEnabled = ref(false)
const newEventTimerHours = ref(0)
const newEventTimerMinutes = ref(30)
const addToTodo = ref(false)
const newEventBatteryCost = ref(0)
const isSavingEvent = ref(false)
const eventFormError = ref('')
const todoLinkedForm = reactive(createDefaultTodoLinkedForm())
const todoPromesseLimits = ref({ perDay: 3, perWeek: 3 })
const userId = ref(null)
const pendingDeleteBatteryCount = ref(0)
const coupleAnniversary = ref({
  couple_anniversary_enabled: false,
  couple_anniversary_start_date: '',
})

const eventDraftKey = computed(() => {
  if (!userId.value || !isModalOpen.value) return null
  return formDraftKey('timetable-event', userId.value, editingEventId.value || 'new')
})

const { clearDraft: clearEventDraft, restoreDraft: restoreEventDraft } = useFormDraft(eventDraftKey, {
  enabled: computed(() => Boolean(userId.value) && isModalOpen.value),
  getState: () => ({
    title: newEventTitle.value,
    detail: newEventDetail.value,
    startTime: newEventStartTime.value,
    endTime: newEventEndTime.value,
    category: newEventCategory.value,
    priority: newEventPriority.value,
    day: newEventDay.value,
    dateEnd: newEventDateEnd.value,
    allDay: newEventAllDay.value,
    isBirthday: newEventIsBirthday.value,
    originDate: newEventOriginDate.value,
    reminderEnabled: newEventReminderEnabled.value,
    reminderHours: newEventReminderHours.value,
    reminderMinutes: newEventReminderMinutes.value,
    timerEnabled: newEventTimerEnabled.value,
    timerHours: newEventTimerHours.value,
    timerMinutes: newEventTimerMinutes.value,
    addToTodo: addToTodo.value,
    batteryCost: newEventBatteryCost.value,
    todoLinkedForm: { ...todoLinkedForm },
  }),
  setState: (state) => {
    if (!state || typeof state !== 'object') return
    newEventTitle.value = state.title ?? ''
    newEventDetail.value = state.detail ?? ''
    newEventStartTime.value = state.startTime ?? '10:00'
    newEventEndTime.value = state.endTime ?? '11:30'
    newEventCategory.value = state.category ?? 'Travail'
    newEventPriority.value = normalizeBatteryPriority(state.priority)
    newEventDay.value = state.day ?? newEventDay.value
    newEventDateEnd.value = state.dateEnd ?? ''
    newEventAllDay.value = Boolean(state.allDay)
    newEventIsBirthday.value = Boolean(state.isBirthday)
    newEventOriginDate.value = state.originDate ?? ''
    newEventReminderEnabled.value = Boolean(state.reminderEnabled)
    newEventReminderHours.value = Number(state.reminderHours) || 0
    newEventReminderMinutes.value = Number(state.reminderMinutes) || 0
    newEventTimerEnabled.value = Boolean(state.timerEnabled)
    newEventTimerHours.value = Number(state.timerHours) || 0
    newEventTimerMinutes.value = Number(state.timerMinutes) || 30
    addToTodo.value = Boolean(state.addToTodo)
    newEventBatteryCost.value = Number(state.batteryCost) || 0
    if (state.todoLinkedForm && typeof state.todoLinkedForm === 'object') {
      Object.assign(todoLinkedForm, createDefaultTodoLinkedForm(), state.todoLinkedForm)
    }
  },
})

async function ensureEventDraftUserId() {
  if (userId.value) return userId.value
  const user = await resolveSessionUser()
  if (user) userId.value = user.id
  return userId.value
}

async function restoreEventFormDraft() {
  await ensureEventDraftUserId()
  await nextTick()
  restoreEventDraft()
}

const todoPromesseLimitHint = computed(
  () =>
    `Jusqu’à ${todoPromesseLimits.value.perDay} promesse${todoPromesseLimits.value.perDay > 1 ? 's' : ''} par jour et ${todoPromesseLimits.value.perWeek} promesse${todoPromesseLimits.value.perWeek > 1 ? 's' : ''} « Cette semaine » par semaine.`,
)

const editingEventHasTodoLink = computed(() => {
  if (!editingEventId.value) return false
  const event = userEvents.value.find((entry) => entry.id === editingEventId.value)
  return Boolean(event?.todo_item_id)
})

const pendingDeleteEvent = ref(null)
const pendingDeleteCategory = ref(null)
const isDeletingCategory = ref(false)
const isDeletingEvent = ref(false)
const editingCategorySource = ref(null)
const isSavingCategory = ref(false)
const categoryEditForm = reactive({
  name: '',
  color: '#d5b5ea',
  icon: '📌',
})
const categoryEditError = ref('')

function resetTodoLinkedForm() {
  Object.assign(todoLinkedForm, createDefaultTodoLinkedForm())
  addToTodo.value = false
}

async function onAddToTodoChange(event) {
  const checked = Boolean(event?.target?.checked)
  addToTodo.value = checked
  if (!checked) return

  Object.assign(todoLinkedForm, createDefaultTodoLinkedForm())
  try {
    const user = await resolveSessionUser()
    if (user) {
      todoPromesseLimits.value = await loadTodoPromesseLimits(user.id)
    }
  } catch (err) {
    console.error(err)
  }
}

const resetReminderFields = () => {
  newEventReminderEnabled.value = false
  newEventReminderHours.value = 0
  newEventReminderMinutes.value = 0
}

const resetTimerFields = () => {
  newEventTimerEnabled.value = false
  newEventTimerHours.value = 0
  newEventTimerMinutes.value = 30
}

function parseEventTimeRange(timeStr) {
  if (!timeStr) return { start: '10:00', end: '11:30' }
  const parts = String(timeStr).replace(/h/gi, ':').split(/\s*[-–—]\s*/)
  const normalize = (raw) => {
    const match = String(raw || '').trim().match(/^(\d{1,2}):(\d{2})/)
    if (!match) return null
    return `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`
  }
  return {
    start: normalize(parts[0]) || '10:00',
    end: normalize(parts[1]) || '11:30',
  }
}

function setReminderFieldsFromMinutes(totalMinutes) {
  if (totalMinutes == null) {
    resetReminderFields()
    return
  }
  const mins = Math.max(0, Number(totalMinutes) || 0)
  newEventReminderEnabled.value = true
  newEventReminderHours.value = Math.floor(mins / 60)
  newEventReminderMinutes.value = mins % 60
}

function setTimerFieldsFromMinutes(totalMinutes) {
  const mins = Math.max(0, Number(totalMinutes) || 0)
  if (mins <= 0) {
    resetTimerFields()
    return
  }
  newEventTimerEnabled.value = true
  newEventTimerHours.value = Math.floor(mins / 60)
  newEventTimerMinutes.value = mins % 60
}

function resetEventForm() {
  editingEventId.value = null
  newEventTitle.value = ''
  newEventDetail.value = ''
  newEventStartTime.value = '10:00'
  newEventEndTime.value = '11:30'
  newEventCategory.value = 'Travail'
  newEventPriority.value = BATTERY_DEFAULT_PRIORITY
  newEventDateEnd.value = ''
  newEventAllDay.value = false
  newEventIsBirthday.value = false
  newEventOriginDate.value = ''
  eventFormError.value = ''
  resetReminderFields()
  resetTimerFields()
  resetTodoLinkedForm()
  newEventBatteryCost.value = 0
}

function closeEventModal() {
  clearEventDraft()
  isModalOpen.value = false
  resetEventForm()
}

function openEventReadView(event) {
  const original = userEvents.value.find((e) => e.id === event.id) ?? event
  viewingEvent.value = original
  isReadModalOpen.value = true
}

function closeReadModal() {
  isReadModalOpen.value = false
  viewingEvent.value = null
}

function switchToEditMode() {
  if (!viewingEvent.value || viewingEvent.value._source === 'actual') return
  const event = viewingEvent.value
  closeReadModal()
  openEventForEditDirect(event)
}

function requestDeleteViewingEvent() {
  const eventId = viewingEvent.value?.id
  closeReadModal()
  if (eventId) requestDeleteEvent(eventId)
}

async function openEventForEditDirect(event) {
  const original = userEvents.value.find((e) => e.id === event.id) ?? event

  resetTodoLinkedForm()
  editingEventId.value = original.id
  newEventTitle.value = original.title || ''
  newEventDetail.value = original.detail || ''
  newEventDay.value = original.date_start || newEventDay.value
  newEventDateEnd.value =
    original.date_end && original.date_end !== original.date_start ? original.date_end : ''
  newEventAllDay.value = Boolean(original.all_day)
  newEventIsBirthday.value = original.event_kind === TIMETABLE_EVENT_KIND.BIRTHDAY
  newEventOriginDate.value = original.origin_date
    ? String(original.origin_date).slice(0, 10)
    : newEventIsBirthday.value
      ? String(original.date_start || '').slice(0, 10)
      : ''
  if (newEventIsBirthday.value) {
    newEventAllDay.value = true
    newEventDateEnd.value = ''
  }

  if (!original.all_day && !newEventIsBirthday.value) {
    const { start, end } = parseEventTimeRange(original.time)
    newEventStartTime.value = start
    newEventEndTime.value = end
  }

  const cat = userCategories.value.find((c) => c.id === original.category)
  newEventCategory.value = cat?.name || 'Travail'
  newEventPriority.value = normalizeBatteryPriority(original.priority)

  resetReminderFields()
  resetTimerFields()
  if (original.reminder) {
    setReminderFieldsFromMinutes(original.reminder_time)
  }
  if (original.timer) {
    setTimerFieldsFromMinutes(original.timer_duration)
  }

  newEventBatteryCost.value = 0
  isModalOpen.value = true
  await restoreEventFormDraft()
  void loadEventBatteryCost(original)
}

async function openEventForEdit(event) {
  openEventReadView(event)
}

async function loadEventBatteryCost(event) {
  if (!event?.id) return
  try {
    const user = await resolveSessionUser()
    if (!user) return
    const cost = await getLinkedBatteryCost(supabase, user.id, [
      { sourceType: BATTERY_SOURCE_TYPES.TIMETABLE, sourceId: event.id },
    ])
    if (cost != null && editingEventId.value === event.id) {
      newEventBatteryCost.value = cost
    }
  } catch (err) {
    console.error(err)
  }
}

const getReminderMinutesBefore = () => {
  return getDurationMinutes(newEventReminderHours.value, newEventReminderMinutes.value)
}

const getTimerDurationMinutes = () => {
  return getDurationMinutes(newEventTimerHours.value, newEventTimerMinutes.value)
}

const syncEndTimeFromTimer = () => {
  if (!newEventTimerEnabled.value || newEventAllDay.value) return
  const duration = getTimerDurationMinutes()
  if (duration <= 0) return
  const endTime = addMinutesToTimeString(newEventStartTime.value, duration)
  if (endTime) {
    newEventEndTime.value = endTime
  }
}

const openModalWithDefaultDate = async () => {
  resetEventForm()
  if (weekDays.value && weekDays.value[selectedDayIndex.value]) {
    newEventDay.value = formatDateToLocalISO(weekDays.value[selectedDayIndex.value].date)
  }
  newEventDateEnd.value = ''
  newEventAllDay.value = false
  newEventDetail.value = ''
  resetReminderFields()
  resetTimerFields()
  await fetchEvents()
  isModalOpen.value = true
  await restoreEventFormDraft()
}

// User-created events list, loaded from Supabase
const userEvents = ref([])
const userCategories = ref([])
const hobbyQuickPicks = ref([])
/** EDT réel Batterie, affiché à la place du prévu pour les jours déjà passés. */
const actualOverlayEvents = ref([])
const isLoading = ref(true)
const isMetaLoading = ref(false)
let timetableLoadGen = 0

const categoriesForPills = computed(() =>
  userCategories.value.filter((c) => c?.name),
)

/** Hobbies planifiés sans créneau (semaine visible) — à glisser dans l’EDT. */
const hobbiesToPlace = computed(() => {
  if (!weekDays.value?.length) return []
  const monday = formatDateToLocalISO(weekDays.value[0].date)
  const sunday = formatDateToLocalISO(weekDays.value[6].date)
  return userEvents.value
    .filter((e) => isUnscheduledHobbyEvent(e, userCategories.value))
    .filter((e) => {
      const start = String(e.date_start || '').slice(0, 10)
      const end = String(e.date_end || e.date_start || '').slice(0, 10)
      if (!start) return false
      // Jour passé : le prévu est remplacé par le réel, les hobbies à placer disparaissent.
      if (end < todayIso.value) return false
      return start <= sunday && end >= monday
    })
    .map((e) => ({
      id: e.id,
      eventId: e.id,
      title: e.title,
      date: String(e.date_start || '').slice(0, 10),
      event: e,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'fr'))
})

/** Une seule rubrique : hobbies à placer (semaine) + favoris, sans doublon de titre. */
const mesHobbiesPills = computed(() => {
  const seen = new Set()
  const pills = []
  for (const hobby of hobbiesToPlace.value) {
    const key = String(hobby.title || '').trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    pills.push({
      id: `place-${hobby.id}`,
      title: hobby.title,
      eventId: hobby.eventId,
      event: hobby.event,
      toPlace: true,
    })
  }
  for (const hobby of hobbyQuickPicks.value) {
    const key = String(hobby.title || '').trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    pills.push({
      id: hobby.id,
      title: hobby.title,
      eventId: null,
      event: null,
      toPlace: false,
      batteryActivityId: hobby.batteryActivityId || null,
      defaultCost: hobby.defaultCost,
    })
  }
  return pills
})

const showHobbiesRail = computed(() => mesHobbiesPills.value.length > 0)
const hobbiesMenuOpen = ref(false)
const hobbiesMenuRef = ref(null)

function toggleHobbiesMenu() {
  hobbiesMenuOpen.value = !hobbiesMenuOpen.value
}

function closeHobbiesMenu() {
  hobbiesMenuOpen.value = false
}

function onHobbiesMenuPointerDown(event) {
  if (!hobbiesMenuOpen.value) return
  const root = hobbiesMenuRef.value
  if (root && !root.contains(event.target)) closeHobbiesMenu()
}

const openModalWithHobby = async (hobbyTitle, existingEvent = null, extras = null) => {
  closeHobbiesMenu()
  resetEventForm()
  if (existingEvent?.id) {
    await openEventForEditDirect(existingEvent)
    newEventAllDay.value = false
    if (!newEventStartTime.value) newEventStartTime.value = '10:00'
    if (!newEventEndTime.value) newEventEndTime.value = '11:30'
    return
  }
  newEventTitle.value = hobbyTitle
  newEventCategory.value = 'Hobbies'
  newEventStartTime.value = '10:00'
  newEventEndTime.value = '11:30'
  if (weekDays.value && weekDays.value[selectedDayIndex.value]) {
    newEventDay.value = formatDateToLocalISO(weekDays.value[selectedDayIndex.value].date)
  }
  newEventDateEnd.value = ''
  newEventAllDay.value = false
  newEventDetail.value = ''
  if (extras?.defaultCost != null) {
    newEventBatteryCost.value = Number(extras.defaultCost) || 0
  }
  resetReminderFields()
  resetTimerFields()
  isModalOpen.value = true
  await restoreEventFormDraft()
}

const handleDragStart = (event, hobby) => {
  const title = typeof hobby === 'string' ? hobby : hobby?.title
  const eventId =
    typeof hobby === 'object' && hobby?.toPlace && hobby?.eventId ? hobby.eventId : null
  if (title) event.dataTransfer.setData('text/plain', title)
  if (eventId) event.dataTransfer.setData('application/x-hobby-event-id', String(eventId))
  event.dataTransfer.effectAllowed = eventId ? 'move' : 'copy'
}

async function scheduleHobbyEventIntoSlot(eventId, dayIdx, startHour) {
  const existing = userEvents.value.find((e) => e.id === eventId)
  if (!existing) return false

  const day =
    weekDays.value && weekDays.value[dayIdx]
      ? formatDateToLocalISO(weekDays.value[dayIdx].date)
      : existing.date_start
  const startStr = `${String(startHour).padStart(2, '0')}:00`
  const endHour = Math.min(startHour + 1, 23)
  const endStr = `${String(endHour).padStart(2, '0')}:00`

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return false

  const patch = {
    date_start: day,
    date_end: null,
    all_day: false,
    time: `${startStr} - ${endStr}`,
  }
  const { data, error } = await supabase
    .from('timetable_events')
    .update(patch)
    .eq('id', eventId)
    .eq('user_id', user.id)
    .select()
    .single()
  if (error) throw error

  const idx = userEvents.value.findIndex((e) => e.id === eventId)
  if (idx >= 0) userEvents.value[idx] = data
  else userEvents.value.push(data)

  await syncBatteryFromTimetableEvent(supabase, user.id, data, {
    preserveExistingCost: true,
  })
  timetableCache.publish({
    userEvents: userEvents.value,
    userCategories: userCategories.value,
    hobbyQuickPicks: hobbyQuickPicks.value,
  })
  return true
}

const handleDrop = async (event, dayIdx, startHour) => {
  event.preventDefault()
  const existingId = event.dataTransfer.getData('application/x-hobby-event-id')
  if (existingId) {
    try {
      await scheduleHobbyEventIntoSlot(existingId, dayIdx, startHour)
    } catch (err) {
      console.error(err)
    }
    return
  }

  const hobbyTitle = event.dataTransfer.getData('text/plain')
  if (!hobbyTitle) return

  resetEventForm()
  newEventTitle.value = hobbyTitle
  newEventCategory.value = 'Hobbies'

  if (weekDays.value && weekDays.value[dayIdx]) {
    newEventDay.value = formatDateToLocalISO(weekDays.value[dayIdx].date)
  }
  newEventDateEnd.value = ''
  newEventAllDay.value = false

  const startStr = `${String(startHour).padStart(2, '0')}:00`
  const endHour = Math.min(startHour + 1, 23)
  const endStr = `${String(endHour).padStart(2, '0')}:00`

  newEventStartTime.value = startStr
  newEventEndTime.value = endStr
  newEventDetail.value = ''
  resetReminderFields()
  resetTimerFields()

  isModalOpen.value = true
  await restoreEventFormDraft()
}

watch(newEventAllDay, (allDay) => {
  if (allDay) {
    newEventReminderEnabled.value = false
    newEventTimerEnabled.value = false
  }
})

watch(newEventReminderEnabled, (enabled) => {
  if (enabled) {
    newEventTimerEnabled.value = false
  }
})

watch(newEventTimerEnabled, (enabled) => {
  if (enabled && getTimerDurationMinutes() === 0) {
    newEventTimerMinutes.value = 30
  }
  if (enabled) {
    newEventReminderEnabled.value = false
    syncEndTimeFromTimer()
  }
})

watch(
  [newEventStartTime, newEventTimerHours, newEventTimerMinutes],
  () => {
    syncEndTimeFromTimer()
  },
)

// Helper: Get ISO Week Number
const getWeekNumber = (date) => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7)
}

// Helper: Format Date to Local YYYY-MM-DD
const formatDateToLocalISO = (date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Jour civil local. À minuit, les jours passés de la page EDT passent au réel. */
const todayIso = ref(formatDateToLocalISO(new Date()))

// Computed properties for date calculations
const weekNumber = computed(() => getWeekNumber(currentDate.value))

const weekDays = computed(() => {
  const date = currentDate.value
  const currentDay = date.getDay() // 0 = Sun, 1-6 = Mon-Sat
  const distanceToMonday = currentDay === 0 ? -6 : 1 - currentDay

  const monday = new Date(date)
  monday.setDate(date.getDate() + distanceToMonday)

  const days = []
  const dayNames = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']

  for (let i = 0; i < 7; i++) {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    days.push({
      name: dayNames[i],
      shortName: dayNames[i].substring(0, 3),
      date: d,
      dayOfMonth: d.getDate(),
      formatted: d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }),
      isToday: formatDateToLocalISO(d) === todayIso.value,
    })
  }
  return days
})

// Month & Year string
const currentMonthYearString = computed(() => {
  const firstDay = weekDays.value[0].date
  const lastDay = weekDays.value[6].date

  const firstMonth = firstDay.toLocaleDateString('fr-FR', { month: 'long' })
  const lastMonth = lastDay.toLocaleDateString('fr-FR', { month: 'long' })
  const firstYear = firstDay.getFullYear()
  const lastYear = lastDay.getFullYear()

  if (firstYear !== lastYear) {
    return `${firstMonth} ${firstYear} - ${lastMonth} ${lastYear}`
  }
  if (firstMonth !== lastMonth) {
    return `${firstMonth} - ${lastMonth} ${firstYear}`
  }
  return `${firstMonth} ${firstYear}`
})

const weekShowsActualDays = computed(() =>
  (weekDays.value || []).some((day) => formatDateToLocalISO(day.date) < todayIso.value),
)

// Category Icons Mapper
const getCategoryIcon = (categoryIdOrName) => {
  if (!categoryIdOrName) return '📅'
  const cat = userCategories.value.find(
    (c) => c.id === categoryIdOrName || c.name.toLowerCase() === categoryIdOrName.toLowerCase(),
  )
  return cat ? cat.icon : '📅'
}

// Category Names Mapper
const getCategoryName = (categoryIdOrName) => {
  if (!categoryIdOrName) return ''
  const cat = userCategories.value.find(
    (c) => c.id === categoryIdOrName || c.name.toLowerCase() === categoryIdOrName.toLowerCase(),
  )
  return cat ? cat.name : ''
}

// Dynamic Category Style generator for event cards
const getCategoryStyle = (categoryIdOrName) => {
  if (!categoryIdOrName) return {}
  const cat = userCategories.value.find(
    (c) => c.id === categoryIdOrName || c.name.toLowerCase() === categoryIdOrName.toLowerCase(),
  )
  const color = cat ? cat.color : '#d5b5ea'

  let bg = ''
  let bgEnd = ''
  if (color.startsWith('hsl')) {
    bg = color.replace('hsl', 'hsla').replace(')', ', 0.22)')
    bgEnd = color.replace('hsl', 'hsla').replace(')', ', 0.08)')
  } else {
    bg = `${color}38` // ~22% transparency
    bgEnd = `${color}14` // ~8% transparency
  }

  return {
    background: `linear-gradient(135deg, ${bg}, ${bgEnd})`,
    color: color,
    borderLeft: `4px solid ${color}`,
    '--event-color-solid': color,
  }
}

// Generate premium interactive pill styles for category selection
const getPillStyle = (cat) => {
  if (!cat) return {}
  const color = cat.color || '#d5b5ea'
  const catName = String(cat.name || '').toLowerCase()
  const isActive = Boolean(catName) && newEventCategory.value.toLowerCase() === catName

  let bg = ''
  if (color.startsWith('hsl')) {
    bg = color.replace('hsl', 'hsla').replace(')', isActive ? ', 0.35)' : ', 0.15)')
  } else {
    bg = isActive ? `${color}59` : `${color}26` // 35% vs 15% transparency
  }

  return {
    backgroundColor: bg,
    color: color,
    border: `2px solid ${isActive ? color : 'transparent'}`,
    boxShadow: isActive ? `0 0 10px ${color}40` : 'none',
  }
}

/** Catégories EDT + hobbies catalogue Batterie + titres déjà utilisés */
const fetchTimetableMeta = async (gen) => {
  try {
    isMetaLoading.value = true
    const user = await resolveSessionUser()
    if (!user) {
      userCategories.value = []
      hobbyQuickPicks.value = []
      return
    }

    userId.value = user.id

    const { categories, hobbyPicks } = await loadTimetableMeta(supabase, user.id)
    if (gen !== timetableLoadGen) return
    userCategories.value = categories

    /** @type {{ id: string, title: string, batteryActivityId?: string, defaultCost?: number }[]} */
    let catalogHobbyPicks = []
    try {
      const activities = await listBatteryActivities(supabase, user.id)
      const hobbyCat = findHobbiesCategory(categories)
      const hobbyCatId = hobbyCat?.id
      if (hobbyCatId && !String(hobbyCatId).startsWith('temp-')) {
        catalogHobbyPicks = activities
          .filter((a) => a.category_id === hobbyCatId)
          .map((a) => ({
            id: `battery-${a.id}`,
            title: a.name,
            batteryActivityId: a.id,
            defaultCost: Number(a.default_cost) || 0,
          }))
      }
    } catch (catalogErr) {
      console.warn('Hobbies catalogue Batterie:', catalogErr)
    }

    const seen = new Set()
    const merged = []
    for (const hobby of [...catalogHobbyPicks, ...(hobbyPicks || [])]) {
      const key = String(hobby.title || '')
        .trim()
        .toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      merged.push(hobby)
    }
    merged.sort((a, b) => a.title.localeCompare(b.title, 'fr'))
    if (gen !== timetableLoadGen) return
    hobbyQuickPicks.value = merged
  } catch (err) {
    console.error('Erreur chargement catégories / hobbies:', err)
    try {
      const user = await resolveSessionUser()
      if (user) {
        userCategories.value = await loadUserCategories(supabase, user.id)
      }
    } catch {
      userCategories.value = []
    }
    hobbyQuickPicks.value = []
  } finally {
    if (gen === timetableLoadGen) {
      isMetaLoading.value = false
    }
  }
}

// Événements de la semaine affichée (timetable_events)
const fetchWeekEvents = async (gen) => {
  try {
    const user = await resolveSessionUser()
    if (!user) {
      if (gen === timetableLoadGen) userEvents.value = []
      return
    }

    const mondayStr = formatDateToLocalISO(weekDays.value[0].date)
    const sundayStr = formatDateToLocalISO(weekDays.value[6].date)
    const prev = new Date(weekDays.value[0].date)
    prev.setDate(prev.getDate() - 1)
    const prevStr = formatDateToLocalISO(prev)

    const weekQuery = supabase
      .from('timetable_events')
      .select('*')
      .eq('user_id', user.id)
      .lte('date_start', sundayStr)
      .or(`date_start.gte.${prevStr},date_end.gte.${mondayStr}`)

    // Anniversaires : chargés à part (date_start = année de naissance, hors semaine)
    let birthdayQuery = supabase
      .from('timetable_events')
      .select('*')
      .eq('user_id', user.id)
      .eq('event_kind', TIMETABLE_EVENT_KIND.BIRTHDAY)

    const [{ data, error }, birthdayResult] = await Promise.all([
      weekQuery,
      birthdayQuery,
    ])

    if (error) throw error

    let birthdayRows = birthdayResult.data || []
    if (
      birthdayResult.error &&
      (String(birthdayResult.error.message || '').includes('event_kind') ||
        birthdayResult.error.code === 'PGRST204')
    ) {
      birthdayRows = []
    } else if (birthdayResult.error) {
      throw birthdayResult.error
    }

    const weekRows = (data || []).filter(
      (e) => e.event_kind !== TIMETABLE_EVENT_KIND.BIRTHDAY,
    )
    // Templates birthday + événements de la semaine (sans doublons d’id)
    const byId = new Map()
    for (const row of [...weekRows, ...birthdayRows]) {
      if (row?.id) byId.set(row.id, row)
    }

    if (gen === timetableLoadGen) {
      userEvents.value = [...byId.values()]
    }
  } catch (err) {
    console.error('Error fetching events:', err)
    if (gen === timetableLoadGen) {
      userEvents.value = []
    }
  }
}

function cancelTimetableLoads() {
  timetableLoadGen++
  isLoading.value = false
  isMetaLoading.value = false
}

const timetableCache = useTimetableCacheStore()

async function fetchActualOverlay(gen) {
  try {
    const user = await resolveSessionUser()
    if (!user || !weekDays.value?.length) {
      if (gen === timetableLoadGen) actualOverlayEvents.value = []
      return
    }
    const mondayStr = formatDateToLocalISO(weekDays.value[0].date)
    const sundayStr = formatDateToLocalISO(weekDays.value[6].date)
    if (mondayStr >= todayIso.value) {
      if (gen === timetableLoadGen) actualOverlayEvents.value = []
      return
    }
    const ctx = await loadActualEdtEventsForRange(supabase, user.id, mondayStr, sundayStr, {
      categories: userCategories.value,
      plannedEvents: userEvents.value,
    })
    if (gen === timetableLoadGen) {
      actualOverlayEvents.value = ctx.actualEvents || []
    }
  } catch (err) {
    console.error('EDT réel :', err)
    if (gen === timetableLoadGen) actualOverlayEvents.value = []
  }
}

const fetchEvents = async ({ silent = false } = {}) => {
  const gen = ++timetableLoadGen
  if (!silent) isLoading.value = true
  try {
    await Promise.all([fetchTimetableMeta(gen), fetchWeekEvents(gen)])
    if (gen !== timetableLoadGen) return
    await fetchActualOverlay(gen)
    if (gen === timetableLoadGen) {
      timetableCache.publish({
        userEvents: userEvents.value,
        userCategories: userCategories.value,
        hobbyQuickPicks: hobbyQuickPicks.value,
      })
    }
  } finally {
    if (gen === timetableLoadGen) {
      isLoading.value = false
    }
  }
}

watch(currentDate, () => {
  fetchEvents()
})

useViewLoadGuard(cancelTimetableLoads)

let midnightTimer = 0

function syncTodayIso() {
  const next = formatDateToLocalISO(new Date())
  if (next === todayIso.value) return false
  todayIso.value = next
  return true
}

function scheduleMidnightTick() {
  window.clearTimeout(midnightTimer)
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5, 0)
  midnightTimer = window.setTimeout(() => {
    void onCalendarDayRolled()
  }, Math.max(1000, next.getTime() - now.getTime()))
}

async function onCalendarDayRolled() {
  const changed = syncTodayIso()
  scheduleMidnightTick()
  if (changed) await fetchEvents({ silent: true })
}

function onVisibilityChange() {
  if (document.visibilityState !== 'visible') return
  if (syncTodayIso()) void fetchEvents({ silent: true })
}

onMounted(() => {
  const cached = timetableCache.applyToView({ userEvents, userCategories, hobbyQuickPicks })
  if (cached) isLoading.value = false
  fetchEvents({ silent: cached })
  void loadCoupleAnniversaryState()
  scheduleMidnightTick()
  document.addEventListener('visibilitychange', onVisibilityChange)
  document.addEventListener('pointerdown', onHobbiesMenuPointerDown)
})

onUnmounted(() => {
  window.clearTimeout(midnightTimer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  document.removeEventListener('pointerdown', onHobbiesMenuPointerDown)
})

// Timer : recalcule la fin ; sinon on ne touche plus aux horaires pendant la saisie
// (évite le 18h→20h qui passe par 02h et décale le début). Validation à la soumission.
watch(newEventStartTime, () => {
  eventFormError.value = ''
  if (newEventTimerEnabled.value) syncEndTimeFromTimer()
})

watch(newEventEndTime, () => {
  eventFormError.value = ''
})

watch([newEventDay, newEventDateEnd, newEventAllDay], () => {
  eventFormError.value = ''
})

watch(newEventIsBirthday, (enabled) => {
  eventFormError.value = ''
  if (enabled) {
    newEventAllDay.value = true
    newEventDateEnd.value = ''
    resetReminderFields()
    resetTimerFields()
    addToTodo.value = false
    if (!newEventOriginDate.value) {
      newEventOriginDate.value = newEventDay.value
    }
  }
})

async function loadCoupleAnniversaryState() {
  try {
    const user = await resolveSessionUser()
    if (!user) return
    userId.value = user.id
    coupleAnniversary.value = await loadCoupleAnniversarySettings(user.id)
  } catch (err) {
    console.error('Chargement anniversaire couple :', err)
  }
}

// Navigation handlers
const nextWeek = () => {
  const next = new Date(currentDate.value)
  next.setDate(currentDate.value.getDate() + 7)
  currentDate.value = next
}

const prevWeek = () => {
  const prev = new Date(currentDate.value)
  prev.setDate(currentDate.value.getDate() - 7)
  currentDate.value = prev
}

const resetToToday = () => {
  currentDate.value = new Date()
  selectedDayIndex.value = new Date().getDay() === 0 ? 6 : new Date().getDay() - 1
}

// Filtered events matching selected date
const getEventsForDay = (dayIdx) => {
  if (!weekDays.value || !weekDays.value[dayIdx]) return []
  const targetDate = weekDays.value[dayIdx].date
  const targetDateStr = formatDateToLocalISO(targetDate)

  const matched = []

  for (const event of userEvents.value) {
    if (event.all_day) continue // All day events are handled separately
    if (event.event_kind === TIMETABLE_EVENT_KIND.BIRTHDAY) continue
    // Hobbies sans créneau → rubrique Hobbies, pas la grille horaire
    if (isUnscheduledHobbyEvent(event, userCategories.value)) continue

    const slicedTime = sliceEventTimeForDay(event, targetDateStr)
    if (!slicedTime) continue
    const startDay = String(event.date_start || '').slice(0, 10)
    const isContinuation =
      Boolean(startDay && targetDateStr > startDay && slicedTime.startsWith('00:00'))
    matched.push({
      ...event,
      _gridKey: `${event.id}__${targetDateStr}`,
      _overnightContinuation: isContinuation,
      time: slicedTime,
    })
  }

  return selectEdtPageEventsForDay({
    dayIso: targetDateStr,
    todayIso: todayIso.value,
    plannedTimed: matched,
    plannedAllDay: [],
    actualEvents: actualOverlayEvents.value,
  }).timed
}

const hasAllDayEvents = computed(() => {
  if (!weekDays.value?.length) return false
  for (let i = 0; i < weekDays.value.length; i++) {
    if (getAllDayEventsForDay(i).length) return true
  }
  return false
})

function getBirthdayOrigin(event) {
  return String(event?.origin_date || event?.date_start || '').slice(0, 10)
}

function buildBirthdayDisplayEvent(event, dayISO) {
  const origin = getBirthdayOrigin(event)
  const years = computeAgeYears(origin, dayISO)
  const ageLabel = formatAgeYearsLabel(years)
  const title = `${event.title} (${ageLabel})`
  return {
    ...event,
    date_start: dayISO,
    date_end: dayISO,
    all_day: true,
    _birthdayOccurrence: true,
    _displayTitle: title,
    _ageLabel: ageLabel,
  }
}

function buildCoupleMarkerForDay(dayISO) {
  const settings = coupleAnniversary.value
  if (!settings.couple_anniversary_enabled || !settings.couple_anniversary_start_date) {
    return null
  }
  const start = settings.couple_anniversary_start_date
  if (!coupleMonthlyOccursOn(start, dayISO)) return null

  const months = computeAgeMonths(start, dayISO)
  const ageLabel = formatAgeMonthsLabel(months)
  const fullYear = isFullYearFromMonths(months)
  return {
    id: `couple-anniversary-${dayISO}`,
    title: fullYear ? `💕 Couple — ${ageLabel}` : `Couple — ${ageLabel}`,
    _displayTitle: fullYear ? `💕 Couple — ${ageLabel}` : `Couple — ${ageLabel}`,
    detail: fullYear ? 'Anniversaire pile !' : '',
    all_day: true,
    date_start: dayISO,
    date_end: dayISO,
    category: null,
    _coupleMarker: true,
    _coupleHighlight: fullYear,
    _ageLabel: ageLabel,
  }
}

const getAllDayEventsForDay = (dayIdx) => {
  if (!weekDays.value || !weekDays.value[dayIdx]) return []
  const targetDate = weekDays.value[dayIdx].date
  const dayISO = formatDateToLocalISO(targetDate)
  const targetTime = new Date(`${dayISO}T00:00:00`).getTime()

  const regular = userEvents.value.filter((e) => {
    if (!e.all_day) return false
    if (e.event_kind === TIMETABLE_EVENT_KIND.BIRTHDAY) return false
    // Hobbies sans créneau → rubrique Hobbies, pas la bande « journée entière »
    if (isUnscheduledHobbyEvent(e, userCategories.value)) return false

    const startStr = e.date_start
    if (!startStr) return false
    const startD = new Date(`${startStr}T00:00:00`)
    const startTime = startD.getTime()

    const endStr = e.date_end || e.date_start
    const endD = new Date(`${endStr}T23:59:59`)
    const endTime = endD.getTime()

    return targetTime >= startTime && targetTime <= endTime
  })

  const birthdays = userEvents.value
    .filter((e) => e.event_kind === TIMETABLE_EVENT_KIND.BIRTHDAY)
    .filter((e) => birthdayOccursOn(getBirthdayOrigin(e), dayISO))
    .map((e) => buildBirthdayDisplayEvent(e, dayISO))

  const couple = buildCoupleMarkerForDay(dayISO)
  const plannedAllDay = couple ? [...regular, ...birthdays, couple] : [...regular, ...birthdays]
  return selectEdtPageEventsForDay({
    dayIso: dayISO,
    todayIso: todayIso.value,
    plannedTimed: [],
    plannedAllDay,
    actualEvents: actualOverlayEvents.value,
  }).allDay
}

function eventOpenTitle(event) {
  if (event?._coupleMarker) return eventDisplayTitle(event)
  if (event?._source === 'actual') return `Réalisé — ${event.title}`
  return `Modifier « ${event.title} »`
}

function eventDisplayTitle(event) {
  return event?._displayTitle || event?.title || ''
}

// Add event handler to Supabase (with auto-creating missing categories)
const handleAddEvent = async () => {
  if (!newEventTitle.value.trim() || isSavingEvent.value) return

  // Validate dates
  const isBirthday = newEventIsBirthday.value
  const wasBirthday = Boolean(
    editingEventId.value &&
      userEvents.value.find((ev) => ev.id === editingEventId.value)?.event_kind ===
        TIMETABLE_EVENT_KIND.BIRTHDAY,
  )
  const originDate = String(newEventOriginDate.value || '').slice(0, 10)
  const startDStr = isBirthday ? originDate || newEventDay.value : newEventDay.value
  const endDStr = isBirthday ? '' : newEventDateEnd.value

  if (isBirthday) {
    if (!originDate) {
      eventFormError.value = 'Indique la date de naissance / de départ pour l’anniversaire.'
      return
    }
    newEventAllDay.value = true
  }

  if (endDStr) {
    const startD = new Date(startDStr + 'T00:00:00')
    const endD = new Date(endDStr + 'T00:00:00')
    if (endD < startD) {
      eventFormError.value = 'La date de fin ne peut pas être antérieure à la date de début.'
      return
    }
  }

  const timerActive = newEventTimerEnabled.value && !newEventAllDay.value && !isBirthday
  const timerMinutes = timerActive ? getTimerDurationMinutes() : null

  // Validate hours if not an all-day event
  if (!newEventAllDay.value && !isBirthday) {
    if (!newEventStartTime.value || (!timerActive && !newEventEndTime.value)) {
      eventFormError.value = 'Indique un créneau horaire complet (début et fin).'
      return
    }
    if (timerActive) {
      if (timerMinutes <= 0) {
        eventFormError.value =
          'Indique une durée de timer (au moins 1 minute) ou désactive le timer.'
        return
      }
      syncEndTimeFromTimer()
      const endTime = addMinutesToTimeString(newEventStartTime.value, timerMinutes)
      if (!endTime) {
        eventFormError.value =
          'Le timer dépasse minuit. Réduis la durée ou choisis un début plus tôt.'
        return
      }
    } else {
      const [startH, startM] = newEventStartTime.value.split(':').map(Number)
      const [endH, endM] = newEventEndTime.value.split(':').map(Number)
      if (
        [startH, startM, endH, endM].some((n) => Number.isNaN(n))
      ) {
        eventFormError.value = 'Horaires invalides. Vérifie le début et la fin.'
        return
      }
      const startMin = startH * 60 + startM
      const endMin = endH * 60 + endM

      const isSameDay = !endDStr || endDStr === startDStr
      if (isSameDay && endMin === startMin) {
        eventFormError.value =
          "L'heure de fin doit être strictement après l'heure de début."
        return
      }
    }
  }

  eventFormError.value = ''

  if (newEventReminderEnabled.value && !newEventAllDay.value && !isBirthday) {
    if (getReminderMinutesBefore() < 0) {
      eventFormError.value = 'Indique un délai de rappel valide ou désactive le rappel.'
      return
    }
  }

  if (addToTodo.value && !editingEventHasTodoLink.value && !isBirthday) {
    const todoPayload = buildTodoPayloadFromTimetable(
      {
        title: newEventTitle.value,
        detail: newEventDetail.value,
        dateStart: startDStr,
        allDay: newEventAllDay.value,
        startTime: newEventStartTime.value,
      },
      todoLinkedForm,
    )

    if (todoPayload.frequence === TODO_FREQUENCY.WEEKLY && !todoPayload.jour_semaine) {
      alert('Sélectionne un jour de la semaine pour la tâche TODO.')
      return
    }

    try {
      const user = await resolveSessionUser()
      if (!user) {
        alert('Veuillez vous connecter pour ajouter une activité.')
        return
      }

      const [existingTodos, limits] = await Promise.all([
        listTodoItems(supabase, user.id),
        loadTodoPromesseLimits(user.id),
      ])
      if (todoPayload.is_promesse) {
        assertPromesseLimits(existingTodos, todoPayload, null, limits)
      }
    } catch (err) {
      console.error(err)
      alert(err.message || 'Impossible de valider la tâche TODO.')
      return
    }
  }

  try {
    isSavingEvent.value = true
    const user = await resolveSessionUser()
    if (!user) {
      alert('Veuillez vous connecter pour ajouter une activité.')
      return
    }

    const categoryName = newEventCategory.value.trim()
    if (!categoryName) return

    // Find if category already exists for the user (case insensitive)
    let existingCat = userCategories.value.find(
      (c) => c.name.toLowerCase() === categoryName.toLowerCase(),
    )

    if (!existingCat || existingCat.is_temp) {
      const catColor = existingCat ? existingCat.color : null
      const catIcon = existingCat ? existingCat.icon : null

      // Generate a dynamic, premium pastel HSL color that perfectly fits the theme
      const beautifulHues = [280, 140, 170, 200, 340, 25, 300, 220]
      const randomHue = beautifulHues[Math.floor(Math.random() * beautifulHues.length)]
      const variation = Math.floor(Math.random() * 24) - 12 // +/- 12 degrees variation
      const hue = (randomHue + variation + 360) % 360
      const randomColor = catColor || `hsl(${hue}, 65%, 72%)`

      // Pick a random default emoji
      const defaultEmojis = [
        '📌',
        '🎨',
        '📚',
        '🏃‍♂️',
        '🎯',
        '💻',
        '💡',
        '🎵',
        '🌿',
        '⚡',
        '🌟',
        '🧘‍♀️',
        '📝',
        '🥗',
        '☕',
      ]
      const randomEmoji = catIcon || defaultEmojis[Math.floor(Math.random() * defaultEmojis.length)]

      const { data: catData, error: catError } = await supabase
        .from('timetable_categories')
        .insert({
          user_id: user.id,
          name: categoryName,
          color: randomColor,
          icon: randomEmoji,
        })
        .select()

      if (catError) throw catError
      if (catData && catData.length > 0) {
        userCategories.value = userCategories.value.filter(
          (c) => c.name.toLowerCase() !== categoryName.toLowerCase(),
        )
        existingCat = normalizeCategory(catData[0])
        if (existingCat) userCategories.value.push(existingCat)
      }
    }

    const reminderActive =
      !isBirthday && newEventReminderEnabled.value && !newEventAllDay.value
    const reminderMinutes = reminderActive ? getReminderMinutesBefore() : null

    if (
      !editingEventId.value &&
      addToTodo.value &&
      !editingEventHasTodoLink.value &&
      !isBirthday
    ) {
      const todoPayload = buildTodoPayloadFromTimetable(
        {
          title: newEventTitle.value,
          detail: newEventDetail.value,
          dateStart: startDStr,
          allDay: newEventAllDay.value,
          startTime: newEventStartTime.value,
        },
        todoLinkedForm,
      )

      if (isRecurringTodoFrequency(todoPayload.frequence)) {
        const todo = await createTodoItem(supabase, user.id, todoPayload, {
          skipReminderSchedule: true,
        })
        const { categories, events: createdEvents } = await createTimetableEventsForTodo(
          supabase,
          user.id,
          { ...todo, ...todoPayload },
          {
            title: newEventTitle.value,
            detail: newEventDetail.value,
            dateStart: startDStr,
            dateEnd: endDStr || null,
            allDay: newEventAllDay.value,
            startTime: newEventStartTime.value,
            endTime: newEventEndTime.value,
            categoryName,
            reminderEnabled: newEventReminderEnabled.value,
            reminderHours: newEventReminderHours.value,
            reminderMinutes: newEventReminderMinutes.value,
            timerEnabled: newEventTimerEnabled.value,
            timerHours: newEventTimerHours.value,
            timerMinutes: newEventTimerMinutes.value,
          },
          userCategories.value,
        )
        userCategories.value = categories
        await clearTodoBatteryWhenTimetableLinked(supabase, user.id, todo.id)
        for (const event of createdEvents ?? []) {
          await syncBatteryFromTimetableEvent(supabase, user.id, event, {
            cost: newEventBatteryCost.value,
            preserveExistingCost: false,
            linkedTodoFrequence: todoPayload.frequence,
          })
        }
        timetableCache.publish({
          userEvents: userEvents.value,
          userCategories: userCategories.value,
          hobbyQuickPicks: hobbyQuickPicks.value,
        })
        await fetchEvents({ silent: true })
        clearEventDraft()
        closeEventModal()
        return
      }
    }

    const eventPayload = {
      title: newEventTitle.value,
      date_start: startDStr,
      date_end: endDStr || null,
      all_day: isBirthday ? true : newEventAllDay.value,
      time:
        isBirthday || newEventAllDay.value
          ? null
          : `${newEventStartTime.value} - ${newEventEndTime.value}`,
      category: existingCat ? existingCat.id : null,
      detail: newEventDetail.value,
      reminder: reminderActive,
      reminder_time: reminderActive ? reminderMinutes : null,
      timer: timerActive,
      timer_duration: timerActive ? timerMinutes : null,
      event_kind: isBirthday ? TIMETABLE_EVENT_KIND.BIRTHDAY : null,
      origin_date: isBirthday ? originDate : null,
      priority: isBirthday
        ? null
        : normalizeBatteryPriority(newEventPriority.value),
    }

    let savedEvent

    if (editingEventId.value) {
      await supprimerRappelsEvenement(editingEventId.value)

      const { data, error } = await supabase
        .from('timetable_events')
        .update(eventPayload)
        .eq('id', editingEventId.value)
        .eq('user_id', user.id)
        .select()
        .single()

      if (error) {
        if (
          String(error.message || '').includes('event_kind') ||
          String(error.message || '').includes('origin_date')
        ) {
          throw new Error(
            'Colonnes anniversaire absentes. Exécute scripts/migrate-timetable-birthday-events.sql dans Supabase.',
          )
        }
        throw error
      }
      savedEvent = data
      userEvents.value = userEvents.value.map((ev) => (ev.id === savedEvent.id ? savedEvent : ev))
    } else {
      const { data, error } = await supabase
        .from('timetable_events')
        .insert({ user_id: user.id, ...eventPayload })
        .select()

      if (error) {
        if (
          String(error.message || '').includes('event_kind') ||
          String(error.message || '').includes('origin_date')
        ) {
          throw new Error(
            'Colonnes anniversaire absentes. Exécute scripts/migrate-timetable-birthday-events.sql dans Supabase.',
          )
        }
        throw error
      }
      savedEvent = data?.[0]
      if (savedEvent) {
        userEvents.value.push(savedEvent)
      }
    }

    if (categoryName.toLowerCase() === 'hobbies') {
      await fetchEvents()
    }

    // Lien TODO d’abord : une seule source de rappel (EDT), jamais de rappel TODO en parallèle
    let linkedTodoFrequence = null
    if (addToTodo.value && !editingEventHasTodoLink.value && !isBirthday) {
      const todoPayload = buildTodoPayloadFromTimetable(
        {
          title: newEventTitle.value,
          detail: newEventDetail.value,
          dateStart: startDStr,
          allDay: newEventAllDay.value,
          startTime: newEventStartTime.value,
        },
        todoLinkedForm,
      )
      linkedTodoFrequence = todoPayload.frequence
      const todo = await createTodoItem(supabase, user.id, todoPayload, {
        skipReminderSchedule: true,
      })
      if (savedEvent?.id && todo?.id) {
        await linkTodoAndTimetable(supabase, user.id, todo.id, savedEvent.id)
        savedEvent.todo_item_id = todo.id
        await clearTodoBatteryWhenTimetableLinked(supabase, user.id, todo.id)
      }
    }

    if (savedEvent) {
      await syncBatteryFromTimetableEvent(supabase, user.id, savedEvent, {
        cost: newEventBatteryCost.value,
        preserveExistingCost: false,
        linkedTodoFrequence,
      })
    }

    if (notificationsActives() && reminderActive && savedEvent) {
      const delaiLabel = formatDelaiAvantEvenement(
        newEventReminderHours.value,
        newEventReminderMinutes.value,
      )
      await planifierNotificationActivite(user.id, {
        nom: newEventTitle.value,
        dateStart: startDStr,
        timeStart: newEventStartTime.value,
        minutesAvant: reminderMinutes,
        delaiLabel,
        eventId: savedEvent.id,
        todoItemId: savedEvent.todo_item_id || null,
      })
    }

    if (notificationsActives() && timerActive && savedEvent) {
      await planifierNotificationDebutEvenement(user.id, {
        label: newEventTitle.value,
        dateStart: startDStr,
        timeStart: newEventStartTime.value,
        durationMinutes: timerMinutes,
        eventId: savedEvent.id,
      })
      await planifierNotificationFinTimer(user.id, {
        label: newEventTitle.value,
        dateStart: startDStr,
        timeStart: newEventStartTime.value,
        durationMinutes: timerMinutes,
        eventId: savedEvent.id,
        body: `${newEventTitle.value} : le timer est terminé !`,
      })
    }

    if (isBirthday || wasBirthday) {
      void maintainAnniversaryReminders(supabase, user.id).catch((err) => {
        console.error('maintainAnniversaryReminders:', err)
      })
    }

    timetableCache.publish({
      userEvents: userEvents.value,
      userCategories: userCategories.value,
      hobbyQuickPicks: hobbyQuickPicks.value,
    })
    await fetchEvents({ silent: true })

    clearEventDraft()
    closeEventModal()
  } catch (err) {
    console.error('Error saving event:', err)
    const msg = err.message || ''
    if (msg.includes('timer') && msg.includes('column')) {
      alert(
        "Erreur : ajoute les colonnes timer et timer_duration sur timetable_events dans Supabase (voir la doc du projet).",
      )
    } else {
      alert(
        editingEventId.value
          ? "Erreur lors de la modification de l'activité."
          : "Erreur lors de l'ajout de l'activité.",
      )
    }
  } finally {
    isSavingEvent.value = false
  }
}

function requestDeleteEvent(eventId) {
  const event = userEvents.value.find((entry) => entry.id === eventId)
  if (!event || isDeletingEvent.value) return
  pendingDeleteEvent.value = event
  pendingDeleteBatteryCount.value = 0
  void loadPendingDeleteEventBatteryCount(event)
}

async function loadPendingDeleteEventBatteryCount(event) {
  try {
    const user = await resolveSessionUser()
    if (!user || !event) return
    const sources = [{ sourceType: BATTERY_SOURCE_TYPES.TIMETABLE, sourceId: event.id }]
    if (event.todo_item_id) {
      sources.push({ sourceType: BATTERY_SOURCE_TYPES.TODO, sourceId: event.todo_item_id })
      const siblings = await listTimetableEventsForTodo(supabase, user.id, event.todo_item_id)
      for (const sibling of siblings) {
        sources.push({ sourceType: BATTERY_SOURCE_TYPES.TIMETABLE, sourceId: sibling.id })
      }
    }
    const count = await countBatteryEntriesForSources(supabase, user.id, sources)
    if (pendingDeleteEvent.value?.id === event.id) {
      pendingDeleteBatteryCount.value = count
    }
  } catch (err) {
    console.error(err)
  }
}

function cancelEventDelete() {
  if (isDeletingEvent.value) return
  pendingDeleteEvent.value = null
  pendingDeleteBatteryCount.value = 0
}

async function confirmEventDelete(alsoDeleteLinked = false) {
  const event = pendingDeleteEvent.value
  if (!event?.id || isDeletingEvent.value) return

  isDeletingEvent.value = true
  try {
    const user = await resolveSessionUser()
    if (!user) {
      alert('Veuillez vous connecter pour supprimer une activité.')
      return
    }

    if (alsoDeleteLinked && event.todo_item_id) {
      const todoId = event.todo_item_id
      await deleteAllTimetableEventsForTodo(supabase, user.id, todoId, {
        clearTodoReminders: true,
      })
      await deleteTodoItem(supabase, user.id, todoId)
      userEvents.value = userEvents.value.filter((entry) => entry.todo_item_id !== todoId)
    } else if (event.todo_item_id) {
      const todoId = event.todo_item_id
      // Planning seul : on retire les rappels EDT, on conserve le rappel TODO s’il existe.
      await deleteAllTimetableEventsForTodo(supabase, user.id, todoId, {
        clearTodoReminders: false,
      })
      userEvents.value = userEvents.value.filter((entry) => entry.todo_item_id !== todoId)
      timetableCache.$patch({ isValid: false })
      // Si la TODO ponctuelle reste, on la re-synchronise en prévu Batterie.
      const { data: todoRow } = await supabase
        .from('todo_items')
        .select('id, nom, frequence, date_echeance')
        .eq('id', todoId)
        .eq('user_id', user.id)
        .maybeSingle()
      if (todoRow) {
        await syncBatteryFromTodo(supabase, user.id, todoRow, {
          cost: 0,
          preserveExistingCost: true,
        })
      }
    } else {
      await deleteTimetableEvent(supabase, user.id, event.id)
      userEvents.value = userEvents.value.filter((entry) => entry.id !== event.id)
    }

    if (event.event_kind === TIMETABLE_EVENT_KIND.BIRTHDAY) {
      void maintainAnniversaryReminders(supabase, user.id).catch((err) => {
        console.error('maintainAnniversaryReminders:', err)
      })
    }

    pendingDeleteEvent.value = null
    pendingDeleteBatteryCount.value = 0
    timetableCache.publish({
      userEvents: userEvents.value,
      userCategories: userCategories.value,
      hobbyQuickPicks: hobbyQuickPicks.value,
    })
  } catch (err) {
    console.error('Error deleting event:', err)
    alert("Erreur lors de la suppression de l'activité.")
  } finally {
    isDeletingEvent.value = false
  }
}

function confirmEventDeleteOnly() {
  void confirmEventDelete(false)
}

function confirmEventDeleteWithLinked() {
  void confirmEventDelete(true)
}

function canDeleteCategory(cat) {
  if (!cat?.id) return false
  if (cat.is_temp) return false
  return !String(cat.id).startsWith('temp-')
}

function canEditCategory(cat) {
  return Boolean(cat?.name)
}

function hslToHex(h, s, l) {
  const sat = s / 100
  const light = l / 100
  const a = sat * Math.min(light, 1 - light)
  const f = (n) => {
    const k = (n + h / 30) % 12
    const color = light - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}

function categoryColorToHex(color) {
  const raw = String(color || '').trim()
  if (/^#[0-9a-fA-F]{6}$/i.test(raw)) return raw.toLowerCase()
  if (/^#[0-9a-fA-F]{3}$/i.test(raw)) {
    const h = raw.slice(1)
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toLowerCase()
  }
  const hsl = raw.match(/hsla?\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%/i)
  if (hsl) {
    return hslToHex(Number(hsl[1]), Number(hsl[2]), Number(hsl[3]))
  }
  return '#d5b5ea'
}

function requestEditCategory(cat, event) {
  event?.stopPropagation?.()
  event?.preventDefault?.()
  if (!canEditCategory(cat) || isSavingCategory.value) return
  editingCategorySource.value = cat
  categoryEditForm.name = cat.name || ''
  categoryEditForm.color = categoryColorToHex(cat.color)
  categoryEditForm.icon = cat.icon || '📌'
  categoryEditError.value = ''
}

function cancelCategoryEdit() {
  if (isSavingCategory.value) return
  editingCategorySource.value = null
  categoryEditError.value = ''
}

async function confirmCategoryEdit() {
  const source = editingCategorySource.value
  if (!canEditCategory(source) || isSavingCategory.value) return

  const name = categoryEditForm.name.trim()
  if (!name) {
    categoryEditError.value = 'Le nom est obligatoire.'
    return
  }

  isSavingCategory.value = true
  categoryEditError.value = ''
  try {
    const user = await resolveSessionUser()
    if (!user) {
      categoryEditError.value = 'Veuillez vous connecter pour modifier une catégorie.'
      return
    }

    const previousName = String(source.name || '').trim()
    await saveTimetableCategory(supabase, user.id, {
      id: source.id,
      name,
      color: categoryEditForm.color,
      icon: categoryEditForm.icon || '📌',
      is_temp: source.is_temp || String(source.id || '').startsWith('temp-'),
    })

    userCategories.value = await loadUserCategories(supabase, user.id)

    if (
      previousName &&
      newEventCategory.value.trim().toLowerCase() === previousName.toLowerCase()
    ) {
      newEventCategory.value = name
    }

    editingCategorySource.value = null
    timetableCache.publish({
      userEvents: userEvents.value,
      userCategories: userCategories.value,
      hobbyQuickPicks: hobbyQuickPicks.value,
    })
  } catch (err) {
    console.error('Error saving category:', err)
    categoryEditError.value = err?.message || 'Erreur lors de l’enregistrement de la catégorie.'
  } finally {
    isSavingCategory.value = false
  }
}

function requestDeleteCategory(cat, event) {
  event?.stopPropagation?.()
  event?.preventDefault?.()
  if (!canDeleteCategory(cat) || isDeletingCategory.value) return
  pendingDeleteCategory.value = cat
}

function cancelCategoryDelete() {
  if (isDeletingCategory.value) return
  pendingDeleteCategory.value = null
}

async function confirmCategoryDelete() {
  const cat = pendingDeleteCategory.value
  if (!canDeleteCategory(cat) || isDeletingCategory.value) return

  isDeletingCategory.value = true
  try {
    const user = await resolveSessionUser()
    if (!user) {
      alert('Veuillez vous connecter pour supprimer une catégorie.')
      return
    }

    await deleteTimetableCategory(supabase, user.id, cat.id)

    const catId = cat.id
    const catName = String(cat.name || '').toLowerCase()

    userCategories.value = await loadUserCategories(supabase, user.id)
    userEvents.value = userEvents.value.map((entry) => {
      if (!entry?.category) return entry
      if (entry.category === catId) return { ...entry, category: null }
      if (String(entry.category).toLowerCase() === catName) {
        return { ...entry, category: null }
      }
      return entry
    })

    if (newEventCategory.value.trim().toLowerCase() === catName) {
      newEventCategory.value = ''
    }

    pendingDeleteCategory.value = null
    timetableCache.publish({
      userEvents: userEvents.value,
      userCategories: userCategories.value,
      hobbyQuickPicks: hobbyQuickPicks.value,
    })
  } catch (err) {
    console.error('Error deleting category:', err)
    alert(err?.message || 'Erreur lors de la suppression de la catégorie.')
  } finally {
    isDeletingCategory.value = false
  }
}

// ─── Real Google-Calendar style Hourly Grid Layout Algorithm ───

const gridViewport = ref(null)
const mobileGridViewport = ref(null)
const controlsBar = ref(null)
/** Hauteur d’1 heure : assez haute pour lire l’horaire et le titre sans zoomer. */
const HOUR_HEIGHT_PX = 84
const START_HOUR = 8
const hourHeight = HOUR_HEIGHT_PX
const dayGridStyle = {
  '--hour-height': `${HOUR_HEIGHT_PX}px`,
  '--day-grid-height': `${HOUR_HEIGHT_PX * 24}px`,
}

// Format single hour value to string HH:00
const formatHour = (hour) => {
  if (hour === 0) return ''
  return `${String(hour).padStart(2, '0')}:00`
}

function pageScroller(el) {
  let node = el?.parentElement
  while (node && node !== document.documentElement) {
    const { overflowY } = getComputedStyle(node)
    const scrolls =
      (overflowY === 'auto' || overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 1 &&
      node.clientHeight <= window.innerHeight + 2
    if (scrolls) return node
    node = node.parentElement
  }
  return document.scrollingElement || document.documentElement
}

function syncControlsOffset() {
  const bar = controlsBar.value
  const wrapper = bar?.closest('.timetable-wrapper')
  if (!bar || !wrapper) return 0
  const height = bar.offsetHeight
  wrapper.style.setProperty('--edt-controls-h', `${height}px`)
  return height
}

/** Place 8 h sous les jours, sans cacher « Aujourd’hui » ni la navigation des semaines. */
function scrollToStartingHour() {
  const visible = [gridViewport.value, mobileGridViewport.value].find(
    (el) => el && el.getClientRects().length,
  )
  const slot = visible?.querySelectorAll('.time-hour-slot')[START_HOUR]
  if (!slot) return
  const scroller = pageScroller(slot)
  const controlsHeight = syncControlsOffset()
  const header = visible
    .closest('.weekly-grid-desktop, .mobile-day-content')
    ?.querySelector('.grid-header-row')
  const headerHeight = header?.offsetHeight || 0
  const scrollerTop =
    scroller === document.scrollingElement || scroller === document.documentElement
      ? 0
      : scroller.getBoundingClientRect().top
  const delta = slot.getBoundingClientRect().top - scrollerTop - controlsHeight - headerHeight
  scroller.scrollBy({ top: delta, behavior: 'auto' })
  const label = slot.querySelector('.time-label')
  const anchorBottom = (header || controlsBar.value)?.getBoundingClientRect().bottom
  if (!label || anchorBottom == null) return
  const overlap = anchorBottom - label.getBoundingClientRect().top + 10
  if (overlap > 0) scroller.scrollBy({ top: -overlap, behavior: 'auto' })
}

watch(selectedDayIndex, () => {
  setTimeout(() => {
    scrollToStartingHour()
  }, 50)
})

let controlsResizeObserver = null

onMounted(() => {
  syncControlsOffset()
  const bar = controlsBar.value
  if (bar && typeof ResizeObserver !== 'undefined') {
    controlsResizeObserver = new ResizeObserver(() => syncControlsOffset())
    controlsResizeObserver.observe(bar)
  }
  setTimeout(() => {
    scrollToStartingHour()
  }, 100)
})

onUnmounted(() => {
  controlsResizeObserver?.disconnect()
})

// Parse HH:MM to decimal hours (e.g. "10:30" -> 10.5)
const parseTimeToDecimal = (timeStr) => {
  if (!timeStr) return 0
  const parts = timeStr.replace(/h/gi, ':').split(':')
  if (parts.length < 2) return 0
  const hours = parseInt(parts[0], 10) || 0
  const minutes = parseInt(parts[1], 10) || 0
  return hours + minutes / 60
}

// Parses a range like "10:00 - 11:30" or "10h00 - 11h30" into { start: 10, end: 11.5 }
const parseEventHours = (timeRangeStr) => {
  const defaultHours = { start: 9, end: 10.5 }
  if (!timeRangeStr) return defaultHours

  // Normalize string
  const cleanStr = timeRangeStr.replace(/h/gi, ':').replace(/\s+/g, '')
  const parts = cleanStr.split(/[-–—]/)
  if (parts.length < 2) {
    const start = parseTimeToDecimal(parts[0])
    return { start, end: Math.min(start + 1.5, 23.99) }
  }

  const start = parseTimeToDecimal(parts[0])
  let end = parseTimeToDecimal(parts[1])

  // 00:00 → minuit (24). 00:15 après 23:00 → 24.25 (un seul bloc).
  if (end === 0 && start > 0) end = 24
  else if (end < start) end += 24
  else if (end === start) end = Math.min(start + 1.5, 24)

  return { start, end }
}

function formatDecimalHour(decimal) {
  let totalMinutes = Math.round(Number(decimal) * 60)
  if (!Number.isFinite(totalMinutes)) totalMinutes = 0
  if (totalMinutes >= 24 * 60) totalMinutes -= 24 * 60
  if (totalMinutes < 0) totalMinutes = 0
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** Heure de début seule (petits blocs). */
function formatEventStartLabel(timeRangeStr) {
  const { start } = parseEventHours(timeRangeStr)
  return formatDecimalHour(start)
}

/** Plage compacte sans espaces (grands blocs). */
function formatEventRangeLabel(timeRangeStr) {
  const { start, end } = parseEventHours(timeRangeStr)
  return `${formatDecimalHour(start)}–${formatDecimalHour(end)}`
}

// Compute overlapping groups and absolute layout variables for a day column
const getPositionedEventsForDay = (dayIdx) => {
  const events = getEventsForDay(dayIdx)
  if (events.length === 0) return []

  // 1. Map each event with its start/end decimal hours
  const mappedEvents = events.map((ev) => {
    const { start, end } = parseEventHours(ev.time)
    const duration = end - start
    return {
      ...ev,
      start,
      end,
      duration,
      // < 1h : une ligne compacte ; sinon empilé (horaire / titre / catégorie)
      isShort: duration < 1,
      // < 30min : très compact (titre + priorité uniquement, pas d'heure)
      isVeryShort: duration < 0.5,
      timeStartLabel: formatEventStartLabel(ev.time),
      timeRangeLabel: formatEventRangeLabel(ev.time),
    }
  })

  // 2. Sort events by start time, then by duration (longer first)
  mappedEvents.sort((a, b) => a.start - b.start || b.duration - a.duration)

  // 3. Find overlapping groups
  const groups = []
  for (const ev of mappedEvents) {
    let added = false
    for (const group of groups) {
      const overlaps = group.some((member) => ev.start < member.end && ev.end > member.start)
      if (overlaps) {
        group.push(ev)
        added = true
        break
      }
    }
    if (!added) {
      groups.push([ev])
    }
  }

  // 4. For each group, calculate left position and width to sit perfectly side-by-side
  const result = []
  const GAP_PX = 3
  for (const group of groups) {
    const columns = []

    for (const ev of group) {
      let placed = false
      for (let i = 0; i < columns.length; i++) {
        const col = columns[i]
        const overlaps = col.some((member) => ev.start < member.end && ev.end > member.start)
        if (!overlaps) {
          col.push(ev)
          ev.colIndex = i
          placed = true
          break
        }
      }
      if (!placed) {
        columns.push([ev])
        ev.colIndex = columns.length - 1
      }
    }

    const totalCols = columns.length
    for (const col of columns) {
      const sorted = [...col].sort((a, b) => a.start - b.start)
      for (let i = 0; i < sorted.length; i++) {
        const ev = sorted[i]
        const next = sorted[i + 1]
        let height = Math.max(ev.duration * hourHeight - GAP_PX, 22)
        if (next) {
          const maxH = Math.max(18, next.start * hourHeight - GAP_PX - ev.start * hourHeight)
          height = Math.min(height, maxH)
        }
        ev._layoutHeight = height
      }
    }
    for (const ev of group) {
      const widthPercent = 96 / totalCols
      const leftPercent = ev.colIndex * (100 / totalCols)

      const top = ev.start * hourHeight
      const height = ev._layoutHeight ?? Math.max(ev.duration * hourHeight - GAP_PX, 22)

      ev.positionStyle = {
        position: 'absolute',
        top: `${top}px`,
        height: `${height}px`,
        '--event-block-height': `${height}px`,
        left: `${leftPercent}%`,
        width: `${widthPercent}%`,
      }
      result.push(ev)
    }
  }

  // Évite le débordement visuel entre créneaux quasi-adjacents (ex. 11h30 → 12h)
  const ordered = [...result].sort((a, b) => a.start - b.start || a.end - b.end)
  for (const ev of ordered) {
    const nextBelow = ordered.find((o) => o.id !== ev.id && o.start >= ev.end - 0.001)
    if (!nextBelow) continue
    const maxH = Math.max(18, nextBelow.start * hourHeight - GAP_PX - ev.start * hourHeight)
    const height = Math.min(ev._layoutHeight ?? maxH, maxH)
    ev._layoutHeight = height
    ev.positionStyle = {
      ...ev.positionStyle,
      height: `${height}px`,
      '--event-block-height': `${height}px`,
    }
  }

  return result
}
</script>

<template>
  <div class="timetable-wrapper">
    <div class="bg-blob"></div>

    <div class="page-header">
      <h1 class="page-title">{{ pageTitle }}</h1>
      <p class="page-subtitle">
        Visualise, planifie et structure tes journées de manière intuitive.
      </p>
    </div>

    <!-- Navigation Bar -->
    <div ref="controlsBar" class="calendar-controls">
      <div class="navigation-group">
        <button class="nav-arrow" @click="prevWeek" aria-label="Semaine précédente">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
          >
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
        </button>
        <div class="week-title-wrapper">
          <span class="week-badge-title">Semaine {{ weekNumber }}</span>
          <span class="week-date-span">{{ currentMonthYearString }}</span>
        </div>
        <button class="nav-arrow" @click="nextWeek" aria-label="Semaine suivante">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
          >
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
        </button>
      </div>
      <div class="action-group">
        <button class="today-btn" @click="resetToToday">Aujourd'hui</button>
        <button class="add-event-btn" @click="openModalWithDefaultDate">
          <span class="plus-icon">+</span> Ajouter
        </button>
      </div>
    </div>

    <p v-if="weekShowsActualDays" class="past-actual-hint">
      Depuis minuit, les jours passés affichent ce que tu as réellement fait. Le prévu d’origine
      reste dans l’historique Batterie.
    </p>

    <!-- Rubrique Mes Hobbies (favoris + à placer sans créneau) -->
    <div
      v-if="showHobbiesRail"
      ref="hobbiesMenuRef"
      class="hobbies-quick-reference"
      :class="{ 'hobbies-quick-reference--open': hobbiesMenuOpen }"
    >
      <button
        type="button"
        class="hobbies-ref-toggle"
        :aria-expanded="hobbiesMenuOpen"
        aria-controls="hobbies-ref-menu"
        @click="toggleHobbiesMenu"
      >
        <span class="hobbies-ref-label">Mes Hobbies</span>
        <span class="hobbies-ref-count">{{ mesHobbiesPills.length }}</span>
        <span class="hobbies-ref-chevron" aria-hidden="true"></span>
      </button>
      <div v-if="hobbiesMenuOpen" id="hobbies-ref-menu" class="hobbies-ref-menu">
        <div class="hobbies-ref-pills">
          <button
            v-for="hobby in mesHobbiesPills"
            :key="hobby.id"
            type="button"
            class="hobby-ref-pill"
            draggable="true"
            @dragstart="handleDragStart($event, hobby)"
            @click="
              openModalWithHobby(hobby.title, hobby.event, {
                defaultCost: hobby.defaultCost,
                batteryActivityId: hobby.batteryActivityId,
              })
            "
            :title="
              hobby.toPlace
                ? 'Glisse dans un créneau libre'
                : 'Planifier cette activité (glisse-dépose dans l’EDT)'
            "
          >
            <span class="hobby-pill-icon">🎨</span>
            <span class="hobby-pill-title">{{ hobby.title }}</span>
            <span class="hobby-pill-plus">+</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Timetable Main Card -->
    <div class="timetable-card">
      <!-- Day Tabs Navigation (Mobile and Tablet focus, but nice reference) -->
      <div class="day-tabs">
        <button
          v-for="(day, idx) in weekDays"
          :key="idx"
          class="day-tab"
          :class="{
            'day-tab--active': selectedDayIndex === idx,
            'day-tab--today': day.isToday,
          }"
          @click="selectedDayIndex = idx"
        >
          <span class="day-tab-name">{{ day.shortName }}</span>
          <span class="day-tab-number">{{ day.dayOfMonth }}</span>
        </button>
      </div>

      <!-- Weekly View Grid (Desktop Grid / Desktop View) -->
      <div class="weekly-grid-desktop">
        <!-- Day Headers Row -->
        <div class="grid-header-row">
          <div class="time-header-spacer"></div>
          <div class="day-headers-container">
            <div
              v-for="(day, idx) in weekDays"
              :key="idx"
              class="grid-day-header"
              :class="{ 'grid-day-header--today': day.isToday }"
            >
              <span class="desktop-day-name">{{ day.name }}</span>
              <span class="desktop-day-number">{{ day.dayOfMonth }}</span>
            </div>
          </div>
        </div>

        <!-- All Day Events Row (Desktop) -->
        <div class="all-day-row" v-if="hasAllDayEvents">
          <div class="time-header-spacer"></div>
          <div class="all-day-columns-container">
            <div
              v-for="(day, idx) in weekDays"
              :key="idx"
              class="all-day-column-slot"
            >
              <div
                v-for="event in getAllDayEventsForDay(idx)"
                :key="event.id + (event._birthdayOccurrence ? `-${event.date_start}` : '')"
                class="all-day-event-bar"
                :class="{
                  'all-day-event-bar--couple': event._coupleMarker,
                  'all-day-event-bar--couple-highlight': event._coupleHighlight,
                  'all-day-event-bar--birthday': event.event_kind === 'birthday' || event._birthdayOccurrence,
                }"
                :style="event._coupleMarker ? undefined : getCategoryStyle(event.category)"
                role="button"
                tabindex="0"
                :title="eventOpenTitle(event)"
                @click="event._coupleMarker ? undefined : openEventForEdit(event)"
                @keydown.enter="event._coupleMarker ? undefined : openEventForEdit(event)"
              >
                <span class="all-day-event-icon">{{
                  event._coupleMarker ? '💍' : getCategoryIcon(event.category)
                }}</span>
                <span
                  class="all-day-event-title"
                  :title="eventDisplayTitle(event) + (event.detail ? ' - ' + event.detail : '')"
                >
                  {{ eventDisplayTitle(event) }}
                </span>
                <button
                  v-if="!event._coupleMarker && event._source !== 'actual'"
                  class="all-day-delete-btn"
                  @click.stop="requestDeleteEvent(event.id)"
                  title="Supprimer"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Scrollable Grid Body -->
        <div class="grid-scroll-viewport" ref="gridViewport">
          <div class="weekly-timetable-grid" :style="dayGridStyle">
            <!-- Time Axis Column -->
            <div class="time-axis">
              <div class="time-hour-slot" v-for="hour in 24" :key="hour">
                <span class="time-label">{{ formatHour(hour - 1) }}</span>
              </div>
            </div>

            <!-- 7 Columns Grid -->
            <div class="grid-columns-container">
              <div
                v-for="(day, idx) in weekDays"
                :key="idx"
                class="grid-day-column"
                :class="{ 'grid-day-column--today': day.isToday }"
              >
                <!-- Background grid lines -->
                <div class="grid-hour-lines">
                  <div
                    class="grid-hour-line"
                    v-for="hour in 24"
                    :key="hour"
                    @dragover.prevent
                    @dragenter.prevent
                    @drop="handleDrop($event, idx, hour - 1)"
                  ></div>
                </div>

                <!-- Absolutely Positioned Events -->
                <div class="grid-events-layer">
                  <div
                    v-for="event in getPositionedEventsForDay(idx)"
                    :key="event._gridKey || event.id"
                    class="event-block"
                    :class="event.isShort ? 'event-block--short' : 'event-block--tall'"
                    :style="[getCategoryStyle(event.category), event.positionStyle]"
                    role="button"
                    tabindex="0"
                    :title="[
                      event.timeRangeLabel || event.time,
                      event.title,
                      event.category ? getCategoryName(event.category) : '',
                      event.detail || '',
                    ]
                      .filter(Boolean)
                      .join(' — ')"
                    @click="openEventForEdit(event)"
                    @keydown.enter="openEventForEdit(event)"
                  >
                    <button
                      v-if="event._source !== 'actual'"
                      class="event-delete-btn"
                      @click.stop="requestDeleteEvent(event.id)"
                      title="Supprimer"
                    >
                      ✕
                    </button>
                    <div class="event-content">
                      <!-- Très court (<30 min) : titre + priorité seulement -->
                      <div v-if="event.isVeryShort" class="event-main-line event-main-line--very-short">
                        <h4 class="event-title">{{ event.title }}</h4>
                        <span
                          v-if="event.priority"
                          class="event-priority-pill event-priority-pill--inline"
                          :class="`event-priority-pill--${event.priority}`"
                          :title="batteryPriorityMeta(event.priority)?.label"
                        >
                          {{ eventPriorityShort(event.priority) }}
                        </span>
                      </div>
                      <!-- Court (<1h) : une ligne avec heure -->
                      <div v-else-if="event.isShort" class="event-main-line">
                        <span class="event-time">{{ event.timeStartLabel }}</span>
                        <h4 class="event-title">{{ event.title }}</h4>
                        <span
                          v-if="event.priority"
                          class="event-priority-pill event-priority-pill--inline"
                          :class="`event-priority-pill--${event.priority}`"
                          :title="batteryPriorityMeta(event.priority)?.label"
                        >
                          {{ eventPriorityShort(event.priority) }}
                        </span>
                      </div>
                      <!-- Sinon : horaire, titre, catégorie empilés -->
                      <template v-else>
                        <div class="event-meta-row">
                          <span class="event-time">{{ event.timeRangeLabel }}</span>
                          <span
                            v-if="event.priority"
                            class="event-priority-pill"
                            :class="`event-priority-pill--${event.priority}`"
                            :title="batteryPriorityMeta(event.priority)?.label"
                          >
                            {{ eventPriorityShort(event.priority) }}
                          </span>
                        </div>
                        <h4 class="event-title">{{ event.title }}</h4>
                        <span class="event-category-tag" v-if="event.category">
                          {{ getCategoryName(event.category) }}
                        </span>
                      </template>
                      <p class="event-description" v-if="event.detail">
                        {{ event.detail }}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Active Day View (Mobile View) -->
      <div class="mobile-day-content">
        <h3 class="mobile-day-title">
          {{ weekDays[selectedDayIndex].name }}
          <span class="mobile-day-number-highlight">{{
            weekDays[selectedDayIndex].dayOfMonth
          }}</span>
        </h3>

        <!-- Mobile All Day Events List -->
        <div class="mobile-all-day-list" v-if="getAllDayEventsForDay(selectedDayIndex).length > 0">
          <div
            v-for="event in getAllDayEventsForDay(selectedDayIndex)"
            :key="event.id + (event._birthdayOccurrence ? `-${event.date_start}` : '')"
            class="all-day-event-bar"
            :class="{
              'all-day-event-bar--couple': event._coupleMarker,
              'all-day-event-bar--couple-highlight': event._coupleHighlight,
              'all-day-event-bar--birthday': event.event_kind === 'birthday' || event._birthdayOccurrence,
            }"
            :style="event._coupleMarker ? undefined : getCategoryStyle(event.category)"
            role="button"
            tabindex="0"
            :title="eventOpenTitle(event)"
            @click="event._coupleMarker ? undefined : openEventForEdit(event)"
            @keydown.enter="event._coupleMarker ? undefined : openEventForEdit(event)"
          >
            <span class="all-day-event-icon">{{
              event._coupleMarker ? '💍' : getCategoryIcon(event.category)
            }}</span>
            <span
              class="all-day-event-title"
              :title="eventDisplayTitle(event) + (event.detail ? ' - ' + event.detail : '')"
            >
              {{ eventDisplayTitle(event) }}
            </span>
            <button
              v-if="!event._coupleMarker && event._source !== 'actual'"
              class="all-day-delete-btn"
              @click.stop="requestDeleteEvent(event.id)"
              title="Supprimer"
            >
              ✕
            </button>
          </div>
        </div>

        <!-- Scrollable Hourly Grid Body (Mobile Layout) -->
        <div
          class="grid-scroll-viewport grid-scroll-viewport--mobile"
          ref="mobileGridViewport"
        >
          <div class="weekly-timetable-grid" :style="dayGridStyle">
            <!-- Time Axis Column -->
            <div class="time-axis">
              <div class="time-hour-slot" v-for="hour in 24" :key="hour">
                <span class="time-label">{{ formatHour(hour - 1) }}</span>
              </div>
            </div>

            <!-- Single Column Grid for Mobile -->
            <div class="grid-columns-container">
              <div
                class="grid-day-column"
                :class="{ 'grid-day-column--today': weekDays[selectedDayIndex].isToday }"
              >
                <!-- Background grid lines -->
                <div class="grid-hour-lines">
                  <div
                    class="grid-hour-line"
                    v-for="hour in 24"
                    :key="hour"
                    @dragover.prevent
                    @dragenter.prevent
                    @drop="handleDrop($event, selectedDayIndex, hour - 1)"
                  ></div>
                </div>

                <!-- Absolutely Positioned Events -->
                <div class="grid-events-layer">
                  <div
                    v-for="event in getPositionedEventsForDay(selectedDayIndex)"
                    :key="event._gridKey || event.id"
                    class="event-block event-block--mobile"
                    :class="event.isShort ? 'event-block--short' : 'event-block--tall'"
                    :style="[getCategoryStyle(event.category), event.positionStyle]"
                    role="button"
                    tabindex="0"
                    :title="[
                      event.timeRangeLabel || event.time,
                      event.title,
                      event.category ? getCategoryName(event.category) : '',
                      event.detail || '',
                    ]
                      .filter(Boolean)
                      .join(' — ')"
                    @click="openEventForEdit(event)"
                    @keydown.enter="openEventForEdit(event)"
                  >
                    <button
                      v-if="event._source !== 'actual'"
                      class="event-delete-btn"
                      @click.stop="requestDeleteEvent(event.id)"
                      title="Supprimer"
                    >
                      ✕
                    </button>
                    <div class="event-content">
                      <!-- Très court (<30 min) : titre + priorité seulement -->
                      <div v-if="event.isVeryShort" class="event-main-line event-main-line--very-short">
                        <h4 class="event-title">{{ event.title }}</h4>
                        <span
                          v-if="event.priority"
                          class="event-priority-pill event-priority-pill--inline"
                          :class="`event-priority-pill--${event.priority}`"
                          :title="batteryPriorityMeta(event.priority)?.label"
                        >
                          {{ eventPriorityShort(event.priority) }}
                        </span>
                      </div>
                      <!-- Court (<1h) : une ligne avec heure -->
                      <div v-else-if="event.isShort" class="event-main-line">
                        <span class="event-time">{{ event.timeStartLabel }}</span>
                        <h4 class="event-title">{{ event.title }}</h4>
                        <span
                          v-if="event.priority"
                          class="event-priority-pill event-priority-pill--inline"
                          :class="`event-priority-pill--${event.priority}`"
                          :title="batteryPriorityMeta(event.priority)?.label"
                        >
                          {{ eventPriorityShort(event.priority) }}
                        </span>
                      </div>
                      <!-- Sinon : horaire, titre, catégorie empilés -->
                      <template v-else>
                        <div class="event-meta-row">
                          <span class="event-time">{{ event.timeRangeLabel }}</span>
                          <span
                            v-if="event.priority"
                            class="event-priority-pill"
                            :class="`event-priority-pill--${event.priority}`"
                            :title="batteryPriorityMeta(event.priority)?.label"
                          >
                            {{ eventPriorityShort(event.priority) }}
                          </span>
                        </div>
                        <h4 class="event-title">{{ event.title }}</h4>
                        <span class="event-category-tag" v-if="event.category">
                          {{ getCategoryName(event.category) }}
                        </span>
                      </template>
                      <p class="event-description" v-if="event.detail">
                        {{ event.detail }}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Read-Only Event View Modal -->
    <div class="modal-overlay" v-if="isReadModalOpen" @click.self="closeReadModal">
      <div class="modal-card modal-card--read">
        <div class="modal-header modal-header--read">
          <h3>{{ viewingEvent?.title || 'Détails de l\'activité' }}</h3>
          <div class="modal-header-actions">
            <button
              v-if="viewingEvent?._source !== 'actual'"
              class="modal-edit-btn"
              type="button"
              @click="switchToEditMode"
              title="Modifier l'activité"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="18" height="18">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
            </button>
            <button class="modal-close" type="button" @click="closeReadModal">✕</button>
          </div>
        </div>

        <div class="read-modal-content" v-if="viewingEvent">
          <p v-if="viewingEvent._source === 'actual'" class="read-actual-note">
            Réalisé ce jour-là. Le prévu d’origine reste dans l’historique Batterie.
          </p>
          <div class="read-field" v-if="viewingEvent.detail">
            <span class="read-label">Description</span>
            <p class="read-value read-value--description">{{ viewingEvent.detail }}</p>
          </div>

          <div class="read-field-row">
            <div class="read-field" v-if="viewingEvent.date_start">
              <span class="read-label">Date</span>
              <span class="read-value">
                {{ new Date(viewingEvent.date_start).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }}
                <template v-if="viewingEvent.date_end && viewingEvent.date_end !== viewingEvent.date_start">
                  → {{ new Date(viewingEvent.date_end).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) }}
                </template>
              </span>
            </div>
          </div>

          <div class="read-field-row" v-if="!viewingEvent.all_day && viewingEvent.time">
            <div class="read-field">
              <span class="read-label">Horaire</span>
              <span class="read-value">{{ viewingEvent.time }}</span>
            </div>
          </div>

          <div class="read-field" v-if="viewingEvent.all_day">
            <span class="read-label">Type</span>
            <span class="read-value read-value--tag">Toute la journée 🕒</span>
          </div>

          <div class="read-field-row">
            <div class="read-field" v-if="viewingEvent.category">
              <span class="read-label">Catégorie</span>
              <span class="read-value read-value--category" :style="getCategoryStyle(viewingEvent.category)">
                {{ getCategoryIcon(viewingEvent.category) }} {{ getCategoryName(viewingEvent.category) }}
              </span>
            </div>
            <div class="read-field" v-if="viewingEvent.priority">
              <span class="read-label">Priorité</span>
              <span
                class="read-value read-value--priority"
                :class="`event-priority-pill--${viewingEvent.priority}`"
              >
                {{ batteryPriorityMeta(viewingEvent.priority)?.label || viewingEvent.priority }}
              </span>
            </div>
          </div>

          <div class="read-field" v-if="viewingEvent.reminder">
            <span class="read-label">Rappel</span>
            <span class="read-value">🔔 {{ formatDelaiAvantEvenement(viewingEvent.reminder_time) }} avant</span>
          </div>

          <div class="read-field" v-if="viewingEvent.timer">
            <span class="read-label">Timer</span>
            <span class="read-value">⏱️ {{ viewingEvent.timer_duration }} min</span>
          </div>

          <div class="read-field" v-if="viewingEvent.event_kind === 'birthday' && viewingEvent.origin_date">
            <span class="read-label">Date de naissance</span>
            <span class="read-value">🎂 {{ new Date(viewingEvent.origin_date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) }}</span>
          </div>

          <div v-if="viewingEvent._source !== 'actual'" class="read-modal-actions">
            <button
              class="read-action-btn read-action-btn--edit"
              type="button"
              @click="switchToEditMode"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
              </svg>
              Modifier
            </button>
            <button
              class="read-action-btn read-action-btn--delete"
              type="button"
              @click="requestDeleteViewingEvent"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
              Supprimer
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Quick Add Event Modal -->
    <div class="modal-overlay" v-if="isModalOpen" @click.self="closeEventModal">
      <div class="modal-card">
        <div class="modal-header">
          <h3>{{ editingEventId ? "Modifier l'activité" : 'Nouvelle activité' }}</h3>
          <button class="modal-close" type="button" @click="closeEventModal">✕</button>
        </div>

        <form class="modal-form" @submit.prevent="handleAddEvent">
          <div class="form-group">
            <label for="event-title">Titre de l'activité</label>
            <input
              v-model="newEventTitle"
              type="text"
              id="event-title"
              placeholder="Ex: Projet BetterMe, Cardio, etc."
              required
              autofocus
            />
          </div>

          <div class="form-group">
            <label for="event-detail">Description / Détails (Optionnel)</label>
            <textarea
              v-model="newEventDetail"
              id="event-detail"
              placeholder="Ex: Séance de cardio HIIT, avancer sur la maquette Figma, etc."
              rows="2"
            ></textarea>
          </div>

          <div class="form-row" v-if="!newEventIsBirthday">
            <div class="form-group">
              <label for="event-day">Date de début</label>
              <input
                v-model="newEventDay"
                type="date"
                id="event-day"
                required
              />
            </div>

            <div class="form-group">
              <label for="event-date-end">Date de fin (Optionnelle)</label>
              <input
                v-model="newEventDateEnd"
                type="date"
                id="event-date-end"
                :min="newEventDay"
                placeholder="Identique au début si vide"
              />
            </div>
          </div>

          <div class="form-group all-day-toggle-group">
            <label class="all-day-toggle-label">
              <input
                v-model="newEventIsBirthday"
                type="checkbox"
                class="all-day-checkbox"
              />
              <span class="all-day-toggle-custom"></span>
              <span>Anniversaire (chaque année) 🎂</span>
            </label>
          </div>

          <div v-if="newEventIsBirthday" class="form-group">
            <label for="event-origin-date">Date de naissance / départ</label>
            <input
              v-model="newEventOriginDate"
              type="date"
              id="event-origin-date"
              required
            />
            <p class="form-hint">
              L’âge est calculé et affiché chaque année à cette date (catégorie au choix).
            </p>
          </div>

          <div class="form-group all-day-toggle-group" v-if="!newEventIsBirthday">
            <label class="all-day-toggle-label">
              <input
                v-model="newEventAllDay"
                type="checkbox"
                class="all-day-checkbox"
              />
              <span class="all-day-toggle-custom"></span>
              <span>Toute la journée 🕒</span>
            </label>
          </div>

          <div class="form-group" v-if="!newEventAllDay && !newEventIsBirthday">
            <label>Créneau horaire</label>
            <div class="time-range-picker" :class="{ 'time-range-picker--timer': newEventTimerEnabled }">
              <input
                v-model="newEventStartTime"
                type="time"
                :required="!newEventAllDay"
              />
              <span class="time-range-separator">à</span>
              <input
                v-model="newEventEndTime"
                type="time"
                :disabled="newEventTimerEnabled"
                :required="!newEventAllDay && !newEventTimerEnabled"
                title="Calculée automatiquement par le timer"
              />
            </div>
          </div>

          <div v-if="!newEventAllDay && !newEventIsBirthday" class="form-group reminder-section">
            <label class="all-day-toggle-label reminder-toggle-label">
              <input
                v-model="newEventReminderEnabled"
                type="checkbox"
                class="all-day-checkbox"
              />
              <span class="all-day-toggle-custom"></span>
              <span>Rappel 🔔</span>
            </label>

            <div v-if="newEventReminderEnabled" class="reminder-offset">
              <span class="reminder-offset-label">Délai avant l’événement (0 h 0 min = à l’heure)</span>
              <div class="reminder-timer" role="group" aria-label="Délai du rappel">
                <div class="reminder-timer-unit">
                  <input
                    v-model.number="newEventReminderHours"
                    type="number"
                    min="0"
                    max="23"
                    class="reminder-timer-input"
                    aria-label="Heures"
                  />
                  <span class="reminder-timer-suffix">h</span>
                </div>
                <span class="reminder-timer-sep">:</span>
                <div class="reminder-timer-unit">
                  <input
                    v-model.number="newEventReminderMinutes"
                    type="number"
                    min="0"
                    max="59"
                    class="reminder-timer-input"
                    aria-label="Minutes"
                  />
                  <span class="reminder-timer-suffix">min</span>
                </div>
              </div>
              <p v-if="!notificationsActives()" class="reminder-hint reminder-hint--warn">
                Active les notifications dans Réglages pour recevoir ce rappel.
              </p>
            </div>
          </div>

          <div v-if="!newEventAllDay && !newEventIsBirthday" class="form-group reminder-section">
            <label class="all-day-toggle-label reminder-toggle-label">
              <input
                v-model="newEventTimerEnabled"
                type="checkbox"
                class="all-day-checkbox"
              />
              <span class="all-day-toggle-custom"></span>
              <span>Timer ⏱️</span>
            </label>

            <div v-if="newEventTimerEnabled" class="reminder-offset">
              <span class="reminder-offset-label">Durée de l’activité</span>
              <div class="reminder-timer" role="group" aria-label="Durée du timer">
                <div class="reminder-timer-unit">
                  <input
                    v-model.number="newEventTimerHours"
                    type="number"
                    min="0"
                    max="23"
                    class="reminder-timer-input"
                    aria-label="Heures"
                  />
                  <span class="reminder-timer-suffix">h</span>
                </div>
                <span class="reminder-timer-sep">:</span>
                <div class="reminder-timer-unit">
                  <input
                    v-model.number="newEventTimerMinutes"
                    type="number"
                    min="0"
                    max="59"
                    class="reminder-timer-input"
                    aria-label="Minutes"
                  />
                  <span class="reminder-timer-suffix">min</span>
                </div>
              </div>
              <p v-if="!notificationsActives()" class="reminder-hint reminder-hint--warn">
                Active les notifications dans Réglages pour être prévenu à la fin du timer.
              </p>
            </div>
          </div>

          <div class="form-group">
            <label for="event-category">Catégorie</label>

            <!-- Pills depuis timetable_categories -->
            <div v-if="isMetaLoading" class="category-loading">Chargement des catégories…</div>
            <div v-else class="category-selectors">
              <div
                v-for="cat in categoriesForPills"
                :key="cat.id"
                class="category-pill"
                :class="{ 'category-pill--active': newEventCategory.toLowerCase() === cat.name.toLowerCase() }"
              >
                <button
                  type="button"
                  class="category-pill-btn"
                  :class="{ 'category-pill-btn--active': newEventCategory.toLowerCase() === cat.name.toLowerCase() }"
                  :style="getPillStyle(cat)"
                  @click="newEventCategory = cat.name"
                >
                  <span class="category-pill-icon">{{ cat.icon || '📌' }}</span>
                  {{ cat.name }}
                </button>
                <button
                  v-if="canEditCategory(cat)"
                  type="button"
                  class="category-pill-edit"
                  :style="getPillStyle(cat)"
                  :aria-label="`Modifier la catégorie ${cat.name}`"
                  title="Modifier la catégorie"
                  @click="requestEditCategory(cat, $event)"
                >
                  ✎
                </button>
                <button
                  v-if="canDeleteCategory(cat)"
                  type="button"
                  class="category-pill-delete"
                  :style="getPillStyle(cat)"
                  :aria-label="`Supprimer la catégorie ${cat.name}`"
                  title="Supprimer la catégorie"
                  @click="requestDeleteCategory(cat, $event)"
                >
                  ×
                </button>
              </div>
            </div>

            <input
              v-model="newEventCategory"
              type="text"
              id="event-category"
              placeholder="Ou saissisez une autre catégorie..."
              required
            />
            <span class="category-tip">
              💡 Astuce : Choisis une catégorie ci-dessus ou saisis-en une nouvelle pour la créer
              automatiquement !
            </span>
          </div>

          <label
            v-if="!editingEventHasTodoLink && !newEventIsBirthday"
            class="all-day-toggle-label modal-link-choice"
          >
            <input
              type="checkbox"
              class="all-day-checkbox"
              :checked="addToTodo"
              @change="onAddToTodoChange"
            />
            <span class="all-day-toggle-custom"></span>
            <span>Ajouter en TODO</span>
          </label>
          <p v-else-if="editingEventId && !newEventIsBirthday" class="category-tip category-tip--linked">
            Cette activité est déjà liée à une tâche TODO.
          </p>

          <TodoLinkedSubForm
            v-if="addToTodo && !editingEventHasTodoLink && !newEventIsBirthday"
            v-model="todoLinkedForm"
            :date-start="newEventDay"
            :promesse-limit-hint="todoPromesseLimitHint"
          />

          <label v-if="!newEventIsBirthday" class="modal-battery-cost">
            <span>Priorité</span>
            <select v-model="newEventPriority" aria-label="Priorité">
              <option v-for="p in BATTERY_PRIORITIES" :key="p.id" :value="p.id">
                {{ p.label }}
              </option>
            </select>
          </label>

          <label v-if="!newEventIsBirthday" class="modal-battery-cost">
            <span>Coût Batterie (prévu)</span>
            <input
              v-model.number="newEventBatteryCost"
              type="number"
              step="0.25"
              title="Positif = dépense, négatif = regain (ex. 0.5 ou 0.25)"
            />
          </label>
          <p v-if="!newEventIsBirthday" class="category-tip">
            Ajouté au prévu Batterie pour chaque jour de l’événement (multi-jours inclus). Hors
            anniversaires. Les implications catalogue se gèrent depuis Batterie → Catalogue.
          </p>

          <p v-if="eventFormError" class="event-form-error" role="alert">{{ eventFormError }}</p>

          <button type="submit" class="modal-submit-btn" :disabled="isSavingEvent">
            {{
              isSavingEvent
                ? 'Enregistrement…'
                : editingEventId
                  ? 'Enregistrer les modifications'
                  : 'Ajouter à mon planning'
            }}
          </button>
        </form>
      </div>
    </div>

    <div
      v-if="pendingDeleteEvent"
      class="timetable-delete-overlay"
      @click.self="cancelEventDelete"
      @keydown.escape="cancelEventDelete"
    >
      <div
        class="timetable-delete-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="timetable-delete-title"
        aria-describedby="timetable-delete-message"
      >
        <h2 id="timetable-delete-title" class="timetable-delete-dialog__title">
          Supprimer cette activité ?
        </h2>
        <p id="timetable-delete-message" class="timetable-delete-dialog__message">
          « {{ pendingDeleteEvent.title }} » sera définitivement supprimée.
        </p>
        <p
          v-if="pendingDeleteBatteryCount > 0"
          class="timetable-delete-dialog__message timetable-delete-dialog__message--linked"
        >
          {{ pendingDeleteBatteryCount }} entrée{{ pendingDeleteBatteryCount > 1 ? 's' : '' }}
          Batterie (prévu) liée{{ pendingDeleteBatteryCount > 1 ? 's' : '' }}
          (retirées avec la source choisie).
        </p>
        <p
          v-if="pendingDeleteEvent.todo_item_id"
          class="timetable-delete-dialog__message timetable-delete-dialog__message--linked"
        >
          Cette activité est liée à une tâche TODO. Voulez-vous aussi supprimer la tâche et toutes les occurrences du planning ?
        </p>
        <div class="timetable-delete-dialog__actions">
          <template v-if="pendingDeleteEvent.todo_item_id">
            <button
              type="button"
              class="timetable-delete-dialog__cancel"
              :disabled="isDeletingEvent"
              @click="cancelEventDelete"
            >
              Annuler
            </button>
            <button
              type="button"
              class="timetable-delete-dialog__cancel"
              :disabled="isDeletingEvent"
              @click="confirmEventDeleteOnly"
            >
              Non, uniquement le planning
            </button>
            <button
              type="button"
              class="timetable-delete-dialog__confirm"
              :disabled="isDeletingEvent"
              @click="confirmEventDeleteWithLinked"
            >
              {{ isDeletingEvent ? 'Suppression…' : 'Oui, supprimer les deux' }}
            </button>
          </template>
          <template v-else>
            <button
              type="button"
              class="timetable-delete-dialog__cancel"
              :disabled="isDeletingEvent"
              @click="cancelEventDelete"
            >
              Annuler
            </button>
            <button
              type="button"
              class="timetable-delete-dialog__confirm"
              :disabled="isDeletingEvent"
              @click="confirmEventDeleteOnly"
            >
              {{ isDeletingEvent ? 'Suppression…' : 'Supprimer' }}
            </button>
          </template>
        </div>
      </div>
    </div>

    <div
      v-if="pendingDeleteCategory"
      class="timetable-delete-overlay"
      @click.self="cancelCategoryDelete"
      @keydown.escape="cancelCategoryDelete"
    >
      <div
        class="timetable-delete-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="timetable-category-delete-title"
        aria-describedby="timetable-category-delete-message"
      >
        <h2 id="timetable-category-delete-title" class="timetable-delete-dialog__title">
          Supprimer cette catégorie ?
        </h2>
        <p id="timetable-category-delete-message" class="timetable-delete-dialog__message">
          « {{ pendingDeleteCategory.icon || '📌' }} {{ pendingDeleteCategory.name }} » sera
          définitivement supprimée. Les activités associées resteront, sans catégorie.
        </p>
        <div class="timetable-delete-dialog__actions">
          <button
            type="button"
            class="timetable-delete-dialog__cancel"
            :disabled="isDeletingCategory"
            @click="cancelCategoryDelete"
          >
            Annuler
          </button>
          <button
            type="button"
            class="timetable-delete-dialog__confirm"
            :disabled="isDeletingCategory"
            @click="confirmCategoryDelete"
          >
            {{ isDeletingCategory ? 'Suppression…' : 'Supprimer' }}
          </button>
        </div>
      </div>
    </div>

    <div
      v-if="editingCategorySource"
      class="timetable-delete-overlay"
      @click.self="cancelCategoryEdit"
      @keydown.escape="cancelCategoryEdit"
    >
      <div
        class="timetable-delete-dialog timetable-category-edit-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="timetable-category-edit-title"
      >
        <h2 id="timetable-category-edit-title" class="timetable-delete-dialog__title">
          Modifier la catégorie
        </h2>

        <label class="category-edit-field">
          <span class="category-edit-label">Nom</span>
          <input
            v-model="categoryEditForm.name"
            type="text"
            class="category-edit-input"
            maxlength="80"
            placeholder="Nom de la catégorie"
            required
          />
        </label>

        <div class="category-edit-appearance">
          <div class="category-edit-field">
            <span class="category-edit-label">Icône</span>
            <EmojiPickerField
              v-model="categoryEditForm.icon"
              compact
              :clearable="false"
              label="Choisir une icône"
            />
          </div>
          <div class="category-edit-field">
            <span class="category-edit-label">Couleur</span>
            <ColorPickerField v-model="categoryEditForm.color" compact />
          </div>
        </div>

        <div class="category-edit-preview" :style="getPillStyle({
          name: categoryEditForm.name,
          color: categoryEditForm.color,
          icon: categoryEditForm.icon,
        })">
          <span class="category-pill-icon">{{ categoryEditForm.icon || '📌' }}</span>
          {{ categoryEditForm.name || 'Aperçu' }}
        </div>

        <p v-if="categoryEditError" class="event-form-error" role="alert">{{ categoryEditError }}</p>

        <div class="timetable-delete-dialog__actions">
          <button
            type="button"
            class="timetable-delete-dialog__cancel"
            :disabled="isSavingCategory"
            @click="cancelCategoryEdit"
          >
            Annuler
          </button>
          <button
            type="button"
            class="timetable-delete-dialog__confirm"
            :disabled="isSavingCategory"
            @click="confirmCategoryEdit"
          >
            {{ isSavingCategory ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.timetable-wrapper {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 0 2rem 2.5rem;
  background-color: #f9f6fd;
  min-height: 100%;
  overflow-x: clip;
  overflow-y: visible;
  box-sizing: border-box;
}

@media (prefers-color-scheme: dark) {
  .timetable-wrapper {
    background-color: #1a1724;
  }
}

/* ─── Decorative Blob ─── */
.bg-blob {
  position: absolute;
  bottom: -150px;
  right: -150px;
  width: 500px;
  height: 500px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(149, 209, 170, 0.22) 0%, transparent 70%);
  pointer-events: none;
  z-index: 0;
}

/* ─── Page Header ─── */
.page-header {
  flex: none;
  margin-bottom: 1rem;
  padding-top: 1.25rem;
  position: relative;
  z-index: 1;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.page-badge {
  display: inline-block;
  background: linear-gradient(135deg, rgba(213, 181, 234, 0.25), rgba(114, 160, 152, 0.25));
  color: #ad81be;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  padding: 0.35rem 1rem;
  border-radius: 20px;
  margin-bottom: 0.75rem;
  border: 1px solid rgba(213, 181, 234, 0.4);
}

.page-title {
  font-size: 2rem;
  font-weight: 800;
  color: #2c3e50;
  margin-bottom: 0.4rem;
  letter-spacing: -0.5px;
}

@media (prefers-color-scheme: dark) {
  .page-title {
    color: #f0e8f8;
  }
}

.page-subtitle {
  font-size: 1rem;
  color: #6c757d;
  max-width: 500px;
  line-height: 1.5;
}

@media (prefers-color-scheme: dark) {
  .page-subtitle {
    color: #adb5bd;
  }
}

/* ─── Rubrique Mes Hobbies ─── */
.hobbies-quick-reference {
  position: relative;
  z-index: 8;
  flex: none;
  display: flex;
  align-items: center;
  margin-bottom: 1rem;
  animation: fadeIn 0.25s ease;
}

.hobbies-quick-reference--open {
  z-index: 30;
}

.hobbies-ref-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  margin: 0;
  padding: 0.55rem 0.9rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.7);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  cursor: pointer;
  color: inherit;
}

.hobbies-ref-toggle:hover,
.hobbies-ref-toggle:focus-visible {
  border-color: rgba(114, 160, 152, 0.55);
  background: rgba(255, 255, 255, 0.9);
}

.hobbies-ref-label {
  font-size: 0.8rem;
  font-weight: 800;
  color: #72a098;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  flex-shrink: 0;
}

.hobbies-ref-count {
  min-width: 1.35rem;
  padding: 0.05rem 0.4rem;
  border-radius: 999px;
  background: rgba(114, 160, 152, 0.16);
  color: #3d5c56;
  font-size: 0.75rem;
  font-weight: 800;
  line-height: 1.4;
  text-align: center;
}

.hobbies-ref-chevron {
  width: 0.45rem;
  height: 0.45rem;
  margin-left: 0.1rem;
  border-right: 2px solid #72a098;
  border-bottom: 2px solid #72a098;
  transform: rotate(45deg) translateY(-1px);
  transition: transform 0.15s ease;
}

.hobbies-quick-reference--open .hobbies-ref-chevron {
  transform: rotate(225deg) translateY(-1px);
}

.hobbies-ref-menu {
  position: absolute;
  top: calc(100% + 0.4rem);
  left: 0;
  z-index: 31;
  width: min(42rem, calc(100vw - 2rem));
  max-height: min(16rem, 40vh);
  overflow: auto;
  padding: 0.7rem 0.8rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.96);
  box-shadow: 0 12px 28px rgba(44, 62, 80, 0.12);
}

@media (prefers-color-scheme: dark) {
  .hobbies-ref-toggle {
    background: rgba(25, 20, 35, 0.72);
    border-color: rgba(213, 181, 234, 0.18);
  }

  .hobbies-ref-toggle:hover,
  .hobbies-ref-toggle:focus-visible {
    background: rgba(25, 20, 35, 0.9);
  }

  .hobbies-ref-count {
    color: #d7efe8;
    background: rgba(114, 160, 152, 0.28);
  }

  .hobbies-ref-menu {
    background: rgba(28, 22, 38, 0.97);
    border-color: rgba(213, 181, 234, 0.2);
    box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35);
  }
}

.hobbies-ref-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  min-width: 0;
}

.hobby-ref-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.4rem 0.85rem;
  border-radius: 12px;
  border: 2px solid transparent;
  background: rgba(255, 140, 0, 0.1);
  color: hsl(25, 75%, 62%);
  font-weight: 700;
  font-size: 0.82rem;
  cursor: grab;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 2px 6px rgba(255, 140, 0, 0.03);
}

.hobby-ref-pill:hover {
  background: rgba(255, 140, 0, 0.2);
  border-color: hsl(25, 75%, 72%);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(255, 140, 0, 0.1);
}

.hobby-pill-icon {
  font-size: 0.95rem;
}

.hobby-pill-title {
  max-width: 140px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.hobby-pill-plus {
  font-size: 0.8rem;
  font-weight: 800;
  opacity: 0.75;
  margin-left: 0.15rem;
  transition: transform 0.2s ease;
}

.hobby-ref-pill:hover .hobby-pill-plus {
  transform: scale(1.2);
}

.past-actual-hint {
  flex: none;
  margin: -0.85rem 0 1.15rem;
  font-size: 0.84rem;
  line-height: 1.4;
  color: #5f6b76;
}

.read-actual-note {
  margin: 0 0 0.85rem;
  font-size: 0.86rem;
  line-height: 1.4;
  color: #3d5c56;
  background: rgba(15, 118, 110, 0.08);
  border-radius: 10px;
  padding: 0.55rem 0.7rem;
}

/* ─── Navigation Controls ─── */
.calendar-controls {
  position: sticky;
  top: 0;
  z-index: 50;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 0.75rem;
  padding-top: 0.75rem;
  padding-bottom: 0.65rem;
  flex-wrap: wrap;
  background: #f9f6fd;
}

.navigation-group {
  display: flex;
  align-items: center;
  gap: 1.25rem;
  background: rgba(255, 255, 255, 0.7);
  backdrop-filter: blur(10px);
  padding: 0.5rem 1rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.3);
  box-shadow: 0 4px 12px rgba(173, 129, 190, 0.05);
  flex: 1; /* Stretch on desktop */
  justify-content: space-between;
}

@media (prefers-color-scheme: dark) {
  .calendar-controls {
    background: #1a1724;
  }

  .navigation-group {
    background: rgba(30, 26, 40, 0.75);
    border: 1px solid rgba(213, 181, 234, 0.15);
  }
}

.nav-arrow {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  border: none;
  background: transparent;
  color: #ad81be;
  cursor: pointer;
  transition: all 0.2s ease;
}

.nav-arrow svg {
  width: 18px;
  height: 18px;
}

.nav-arrow:hover {
  background: rgba(213, 181, 234, 0.15);
  color: #d5b5ea;
}

.week-title-wrapper {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 160px;
  flex: 1;
  text-align: center;
}

.week-badge-title {
  font-size: 1.1rem;
  font-weight: 800;
  color: #ad81be;
}

.week-date-span {
  font-size: 0.8rem;
  color: #72a098;
  font-weight: 600;
  text-transform: capitalize;
}

.action-group {
  display: flex;
  gap: 0.75rem;
}

.today-btn {
  padding: 0.6rem 1.2rem;
  border: 1px solid rgba(149, 209, 170, 0.5);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.8);
  color: #72a098;
  font-weight: 600;
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s ease;
}

@media (prefers-color-scheme: dark) {
  .today-btn {
    background: rgba(30, 26, 40, 0.8);
    border: 1px solid rgba(149, 209, 170, 0.25);
  }
}

.today-btn:hover {
  background: rgba(149, 209, 170, 0.15);
  transform: translateY(-1px);
}

.add-event-btn {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.6rem 1.4rem;
  border: none;
  border-radius: 12px;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: white;
  font-weight: 700;
  font-size: 0.9rem;
  cursor: pointer;
  transition: all 0.2s ease;
  box-shadow: 0 4px 15px rgba(213, 181, 234, 0.35);
}

.add-event-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 20px rgba(213, 181, 234, 0.5);
}

.plus-icon {
  font-size: 1.1rem;
  font-weight: 800;
}

/* ─── Timetable Main Card ─── */
.timetable-card {
  position: relative;
  z-index: 1;
  flex: none;
  align-self: stretch;
  width: 100%;
  background: #fffcfe;
  border-radius: 24px;
  border: 1px solid rgba(213, 181, 234, 0.3);
  box-shadow: 0 10px 30px rgba(173, 129, 190, 0.08);
  display: flex;
  flex-direction: column;
  overflow: visible;
  padding: 1.5rem;
}

@media (prefers-color-scheme: dark) {
  .timetable-card {
    background: #241c2e;
    border: 1px solid rgba(213, 181, 234, 0.15);
  }
}

/* ─── Day Tabs ─── */
.day-tabs {
  display: none;
  flex: none;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 1.5rem;
  background: rgba(213, 181, 234, 0.08);
  padding: 0.4rem;
  border-radius: 18px;
  border: 1px solid rgba(213, 181, 234, 0.15);
}

.day-tab {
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

@media (prefers-color-scheme: dark) {
  .day-tab {
    color: #adb5bd;
  }
}

.day-tab-name {
  font-size: 0.72rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.day-tab-number {
  font-size: 1.1rem;
  font-weight: 800;
}

.day-tab:hover {
  background: rgba(213, 181, 234, 0.15);
  color: #ad81be;
}

.day-tab--active {
  background: linear-gradient(135deg, #d5b5ea, #ad81be) !important;
  color: white !important;
  box-shadow: 0 4px 15px rgba(213, 181, 234, 0.35);
  transform: translateY(-2px);
}

.day-tab--today:not(.day-tab--active) {
  border: 1.5px solid rgba(149, 209, 170, 0.6);
  color: #95d1aa;
}

/* ─── Desktop Weekly Grid (Hourly Layout) ─── */
.weekly-grid-desktop {
  display: flex;
  flex: none;
  flex-direction: column;
  background: #fffcfe;
  border-radius: 20px;
  border: 1px solid rgba(213, 181, 234, 0.2);
  overflow: visible;
}

@media (prefers-color-scheme: dark) {
  .weekly-grid-desktop {
    background: #241c2e;
    border-color: rgba(213, 181, 234, 0.1);
  }
}

.grid-header-row {
  display: flex;
  flex: none;
  align-items: center;
  position: sticky;
  top: var(--edt-controls-h, 4.75rem);
  z-index: 40;
  background: #fffcfe;
  border-bottom: 1px solid rgba(213, 181, 234, 0.35);
  padding: 0.85rem 0 0.7rem;
  box-shadow: 0 12px 0 0 #fffcfe;
}

.grid-header-row::before {
  content: '';
  position: absolute;
  z-index: -1;
  left: -1.5rem;
  right: -1.5rem;
  top: -2px;
  bottom: -12px;
  background: #fffcfe;
  border-bottom: 1px solid rgba(213, 181, 234, 0.28);
}

@media (prefers-color-scheme: dark) {
  .grid-header-row,
  .grid-header-row::before {
    background: #241c2e;
    box-shadow: 0 12px 0 0 #241c2e;
    border-bottom-color: rgba(213, 181, 234, 0.16);
  }
}

.time-header-spacer {
  width: 60px;
  flex-shrink: 0;
}

.day-headers-container {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 0.75rem;
  padding-right: 8px; /* account for scrollbar width alignment */
}

/* ─── All Day Events Styles (Desktop & Mobile) ─── */
.all-day-row {
  display: flex;
  flex: none;
  align-items: flex-start;
  background: rgba(255, 255, 255, 0.7);
  border-bottom: 1.5px solid rgba(213, 181, 234, 0.15);
  padding: 0.6rem 0;
  z-index: 9;
}

@media (prefers-color-scheme: dark) {
  .all-day-row {
    background: rgba(30, 26, 40, 0.85);
    border-bottom-color: rgba(213, 181, 234, 0.1);
  }
}

.all-day-columns-container {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 0.75rem;
  padding-right: 8px;
}

.all-day-column-slot {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-height: 28px;
  /* Sans ça, le contenu nowrap élargit la colonne 1fr et déborde sur le jour suivant */
  min-width: 0;
  overflow: hidden;
}

.all-day-event-bar {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.55rem;
  border-radius: 8px;
  font-size: 0.72rem;
  font-weight: 700;
  color: inherit;
  cursor: pointer;
  transition: all 0.2s ease;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.03);
  position: relative;
  overflow: hidden;
  box-sizing: border-box;
  width: 100%;
  max-width: 100%;
  min-width: 0;
  white-space: nowrap;
}

.all-day-event-bar:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.08);
}

.all-day-event-bar--birthday {
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.35);
}

.all-day-event-bar--couple {
  background: linear-gradient(135deg, rgba(236, 168, 196, 0.95), rgba(173, 129, 190, 0.9)) !important;
  border-color: rgba(173, 129, 190, 0.65) !important;
  color: #3d2a45;
  cursor: default;
}

.all-day-event-bar--couple-highlight {
  background: linear-gradient(135deg, #f7c948, #f0a3c2 45%, #ad81be) !important;
  border-color: #e8b020 !important;
  box-shadow: 0 0 0 2px rgba(247, 201, 72, 0.55), 0 4px 14px rgba(173, 129, 190, 0.35);
  font-weight: 800;
}

.form-hint {
  margin: 0.35rem 0 0;
  font-size: 0.78rem;
  color: #6c757d;
  font-weight: 600;
}

.all-day-event-icon {
  font-size: 0.8rem;
  flex-shrink: 0;
}

.all-day-event-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.all-day-delete-btn {
  position: relative;
  z-index: 20;
  flex-shrink: 0;
  background: rgba(255, 255, 255, 0.88);
  border: none;
  color: currentColor;
  opacity: 0.9;
  cursor: pointer;
  padding: 0.1rem 0.25rem;
  font-size: 0.72rem;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  width: 1.35rem;
  height: 1.35rem;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12);
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.all-day-delete-btn:hover {
  opacity: 1;
  transform: scale(1.05);
}

.mobile-all-day-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  margin-bottom: 1rem;
  padding: 0 0.25rem;
}

.grid-day-header {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.1rem;
}

.desktop-day-name {
  font-size: 0.72rem;
  font-weight: 700;
  color: #72a098;
  text-transform: uppercase;
}

.desktop-day-number {
  font-size: 1.25rem;
  font-weight: 800;
  color: #ad81be;
}

.grid-day-header--today .desktop-day-number {
  color: #95d1aa;
}

/* La journée entière est dans le flux de la page : on scrolle la page, pas un cadre interne. */
.grid-scroll-viewport {
  position: relative;
  overflow: visible;
}

/* Premium Rounded Scrollbar styling */
.grid-scroll-viewport::-webkit-scrollbar {
  width: 8px;
}

.grid-scroll-viewport::-webkit-scrollbar-track {
  background: transparent;
}

.grid-scroll-viewport::-webkit-scrollbar-thumb {
  background: rgba(213, 181, 234, 0.3);
  border-radius: 4px;
}

.grid-scroll-viewport::-webkit-scrollbar-thumb:hover {
  background: rgba(213, 181, 234, 0.5);
}

.weekly-timetable-grid {
  display: flex;
  position: relative;
  width: 100%;
  height: var(--day-grid-height, 3360px);
}

.time-axis {
  width: 60px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  border-right: 1px solid rgba(213, 181, 234, 0.15);
  background: transparent;
}

.time-hour-slot {
  height: var(--hour-height, 140px);
  position: relative;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  padding-right: 0.6rem;
  box-sizing: border-box;
}

.time-label {
  font-size: 0.82rem;
  font-weight: 700;
  color: #72a098;
  transform: translateY(-8px);
}

.grid-columns-container {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 0.75rem;
  position: relative;
  height: 100%;
}

.grid-day-column {
  position: relative;
  height: 100%;
  border-right: 1px solid rgba(213, 181, 234, 0.08);
  overflow: visible;
}

.grid-day-column:last-child {
  border-right: none;
}

.grid-day-column--today {
  background: rgba(149, 209, 170, 0.03);
}

.grid-hour-lines {
  position: absolute;
  inset: 0;
  pointer-events: auto;
}

.grid-hour-line {
  height: var(--hour-height, 140px);
  border-bottom: 1px dashed rgba(213, 181, 234, 0.08);
  box-sizing: border-box;
  pointer-events: auto;
}

.grid-events-layer {
  position: absolute;
  inset: 0;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

/* ─── Event Blocks ─── */
.event-block {
  position: absolute;
  box-sizing: border-box;
  border-radius: 10px;
  padding: 0.28rem 0.4rem 0.26rem 0.42rem;
  transition:
    transform 0.25s cubic-bezier(0.4, 0, 0.2, 1),
    box-shadow 0.25s ease,
    z-index 0.1s ease;
  cursor: pointer;
  z-index: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  pointer-events: auto;
  min-width: 0;
}

.event-block:hover {
  /* Largeur : au moins toute la colonne */
  width: max(100%, max-content) !important;
  min-width: 100% !important;
  max-width: 280px;
  /* Hauteur : au moins le créneau, sinon s’adapte au contenu (description incluse) */
  height: auto !important;
  min-height: var(--event-block-height, 0px) !important;

  padding: 0.45rem 1.6rem 0.45rem 0.55rem !important;
  z-index: 6;
  overflow: hidden;
  transform: translateY(-2px) scale(1.05);
  transform-origin: left top;
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.16);
  background: #ffffff !important;
  border: 1px solid var(--event-color-solid) !important;
  border-left: 4px solid var(--event-color-solid) !important;
}

@media (prefers-color-scheme: dark) {
  .event-block:hover {
    background: #1c1825 !important;
  }
}

/* Ancrage aux bords : la carte agrandie reste dans sa colonne (pas de translate fixe). */
.grid-day-column:first-child .event-block:hover {
  left: 0 !important;
  right: auto !important;
  transform-origin: left top;
}

.grid-day-column:last-child .event-block:hover {
  left: auto !important;
  right: 0 !important;
  transform-origin: right top;
}

.event-content {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
  height: 100%;
  position: relative;
  gap: 0.1rem;
  overflow: hidden;
}

.event-block--short .event-content {
  justify-content: center;
}

.event-block--tall .event-content {
  justify-content: flex-start;
  padding-top: 0.05rem;
}

.event-block:hover .event-content {
  flex: 1 1 auto;
  height: auto;
  min-height: 0;
  justify-content: flex-start;
  overflow: visible;
}

.event-delete-btn {
  position: absolute;
  top: 0.2rem;
  right: 0.2rem;
  z-index: 30;
  background: rgba(255, 255, 255, 0.92);
  border: none;
  color: inherit;
  font-size: 0.72rem;
  line-height: 1;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.2s ease, transform 0.2s ease;
  width: 1.2rem;
  height: 1.2rem;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.14);
}

@media (prefers-color-scheme: dark) {
  .event-delete-btn {
    background: rgba(40, 34, 55, 0.92);
  }
}

.event-block:hover .event-delete-btn {
  opacity: 1;
}

.event-block:hover .event-delete-btn:hover {
  opacity: 1;
  transform: scale(1.05);
}

/* Une ligne compacte : heure + titre (catégorie = couleur du bloc) */
.event-main-line {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  min-width: 0;
  width: 100%;
  white-space: nowrap;
  overflow: hidden;
  font-size: 0.62rem;
  line-height: 1.15;
}

.event-block--short {
  padding: 0.22rem 0.38rem 0.2rem 0.4rem;
  overflow: hidden;
}

.event-block--short .event-content {
  overflow: hidden;
  justify-content: center;
}

.event-block--short .event-main-line {
  font-size: clamp(0.52rem, 1.1vw, 0.64rem);
}

.event-main-line--very-short {
  font-size: clamp(0.5rem, 1vw, 0.6rem);
}

.event-main-line--very-short .event-title {
  font-weight: 700;
}

.event-block--short .event-priority-pill--inline {
  font-size: 0.48rem;
  padding: 0.12rem 0.28rem;
}

.event-block--short .event-title {
  flex: 1 1 auto;
  min-width: 0;
}

.event-block--short:not(:hover) .event-description {
  display: none;
}

/* Empilé : horaire / titre / catégorie (créneaux ≥ 30 min) */
.event-meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.3rem;
  min-width: 0;
  width: 100%;
  flex-shrink: 0;
  font-size: 0.68rem;
  line-height: 1.2;
  box-sizing: border-box;
}

.event-block--tall {
  padding: 0.3rem 0.4rem 0.28rem 0.42rem;
  overflow: hidden;
}

.event-block--tall .event-content {
  justify-content: flex-start;
  gap: 0.08rem;
}

.event-block--tall .event-meta-row {
  font-size: 0.64rem;
  line-height: 1.15;
}

.event-block--tall .event-title {
  flex: 0 1 auto;
  width: 100%;
  font-size: 0.74rem;
  line-height: 1.2;
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  text-overflow: ellipsis;
  word-break: break-word;
}

.event-block--tall .event-category-tag {
  flex: 0 0 auto;
  max-width: 100%;
  width: fit-content;
  font-size: 0.58rem;
  line-height: 1.15;
  margin-top: 0;
}

.event-block--tall:not(:hover) .event-description {
  display: none;
}

.event-block:hover .event-main-line {
  white-space: normal;
  flex-wrap: wrap;
  overflow: visible;
  font-size: 0.72rem;
  row-gap: 0.2rem;
}

.event-block--short:hover .event-main-line {
  flex-wrap: nowrap;
  white-space: nowrap;
}

.event-block:hover .event-meta-row {
  font-size: 0.75rem;
}

.event-icon {
  flex-shrink: 0;
  font-size: 0.95em;
  line-height: 1;
}

.event-time {
  flex: 1 1 auto;
  min-width: 0;
  font-size: 0.95em;
  font-weight: 700;
  letter-spacing: -0.15px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

.event-meta-row .event-time {
  flex: 1 1 auto;
}

.event-title {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  font-size: 1em;
  font-weight: 700;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.event-block:hover .event-title {
  flex: 1 1 100%;
  white-space: normal;
  overflow: visible;
  text-overflow: unset;
  display: block;
  -webkit-line-clamp: unset;
  word-break: break-word;
}

.event-block--short:hover .event-title {
  flex: 1 1 auto;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.event-category-tag {
  flex: 0 1 auto;
  max-width: 32%;
  margin: 0;
  font-size: 0.82em;
  font-weight: 700;
  opacity: 0.75;
  text-transform: uppercase;
  letter-spacing: 0.15px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.event-priority-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-left: auto;
  padding: 0.12rem 0.34rem;
  border-radius: 999px;
  font-size: 0.58rem;
  font-weight: 800;
  letter-spacing: 0.01em;
  line-height: 1;
  border: 1px solid transparent;
  flex: 0 0 auto;
  box-sizing: border-box;
  white-space: nowrap;
  max-width: 100%;
}

.event-priority-pill--inline {
  margin-left: 0.2rem;
}

.event-main-line .event-priority-pill,
.event-meta-row .event-priority-pill {
  position: relative;
  z-index: 2;
}

.event-priority-pill--obligatoire {
  background: rgba(196, 92, 92, 0.22);
  border-color: rgba(196, 92, 92, 0.4);
  color: #7a2e2e;
}

.event-priority-pill--p1 {
  background: rgba(212, 160, 23, 0.22);
  border-color: rgba(212, 160, 23, 0.4);
  color: #7a5c0c;
}

.event-priority-pill--p2 {
  background: rgba(90, 120, 180, 0.2);
  border-color: rgba(90, 120, 180, 0.35);
  color: #3a4f7a;
}

.event-priority-pill--p3 {
  background: rgba(80, 90, 110, 0.12);
  border-color: rgba(80, 90, 110, 0.25);
  color: #4a5260;
}

.event-priority-pill--p4 {
  background: rgba(80, 90, 110, 0.08);
  border-color: rgba(80, 90, 110, 0.18);
  color: #6a7280;
}

.event-block:hover .event-category-tag {
  max-width: none;
  flex: 1 1 100%;
  white-space: normal;
  overflow: visible;
  text-overflow: unset;
}

.event-category-tag-mobile {
  font-size: 0.68rem;
  font-weight: 700;
  opacity: 0.75;
  text-transform: uppercase;
  letter-spacing: 0.3px;
  margin-top: 0.2rem;
  display: block;
}

.event-description {
  display: block;
  max-height: 0;
  overflow: hidden;
  opacity: 0;
  font-size: 0.72rem;
  line-height: 1.35;
  color: #4f5f6f;
  margin-top: 0;
  border-top: none;
  padding-top: 0;
  white-space: normal;
  word-break: break-word;
  transition:
    max-height 0.2s ease,
    opacity 0.2s ease,
    margin-top 0.2s ease,
    padding-top 0.2s ease;
}

@media (prefers-color-scheme: dark) {
  .event-description {
    color: #c5b8d2;
    border-top-color: rgba(213, 181, 234, 0.1);
  }
}

.event-block:hover .event-description {
  max-height: 12rem;
  opacity: 1;
  margin-top: 0.4rem;
  border-top: 1px solid rgba(213, 181, 234, 0.15);
  padding-top: 0.4rem;
  overflow: visible;
}

.event-block--mobile .event-description {
  display: none;
}

.event-block--mobile.event-block--short .event-main-line {
  white-space: nowrap;
  flex-wrap: nowrap;
  overflow: hidden;
  font-size: 0.72rem;
}

.event-block--mobile.event-block--tall .event-meta-row {
  font-size: 0.72rem;
}

.event-block--mobile.event-block--tall .event-title {
  font-size: 0.82rem;
  white-space: normal;
  overflow: hidden;
}

.event-block--mobile .event-category-tag {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.event-block--mobile.event-block--tall .event-category-tag {
  max-width: 100%;
  font-size: 0.68rem;
}

.event-block--mobile .event-delete-btn {
  opacity: 0.9;
}

.empty-col-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(173, 129, 190, 0.25);
  font-weight: 800;
}

/* ─── Mobile View Layout ─── */
.mobile-day-content {
  display: none;
  flex: 1 1 auto;
  flex-direction: column;
  min-height: 0;
  gap: 1rem;
}

.mobile-day-title {
  font-size: 1.2rem;
  font-weight: 800;
  color: #2c3e50;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding-bottom: 0.5rem;
  border-bottom: 1.5px solid rgba(213, 181, 234, 0.2);
}

@media (prefers-color-scheme: dark) {
  .mobile-day-title {
    color: #f0e8f8;
  }
}

.mobile-day-number-highlight {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(213, 181, 234, 0.25);
  color: #ad81be;
  padding: 0.15rem 0.6rem;
  border-radius: 8px;
  font-size: 0.95rem;
}

/* Mobile Scrollable Viewport overrides */
.grid-scroll-viewport--mobile {
  min-height: 0;
  max-height: none;
  overflow: visible;
  position: relative;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.45);
  border: 1px solid rgba(213, 181, 234, 0.2);
  margin-top: 0.5rem;
}

@media (prefers-color-scheme: dark) {
  .grid-scroll-viewport--mobile {
    background: rgba(25, 20, 35, 0.4);
    border-color: rgba(213, 181, 234, 0.1);
  }
}

.grid-scroll-viewport--mobile .grid-columns-container {
  grid-template-columns: 1fr !important;
}

.event-block--mobile:hover {
  height: auto !important;
  min-height: var(--event-block-height, 0px) !important;
  width: max(100%, max-content) !important;
  min-width: 100% !important;
  max-width: 90% !important;
  transform: translateY(-2px) scale(1.02) !important;
}

.mobile-empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 3rem 1rem;
  text-align: center;
  background: rgba(213, 181, 234, 0.05);
  border-radius: 20px;
  border: 1.5px dashed rgba(213, 181, 234, 0.25);
}

.mobile-empty-illustration {
  font-size: 2.5rem;
  margin-bottom: 0.75rem;
}

.mobile-empty-text {
  font-size: 0.9rem;
  color: #6c757d;
  margin-bottom: 1.25rem;
  max-width: 250px;
}

@media (prefers-color-scheme: dark) {
  .mobile-empty-text {
    color: #adb5bd;
  }
}

.mobile-empty-add-btn {
  padding: 0.5rem 1.25rem;
  border: 1px solid #d5b5ea;
  background: transparent;
  color: #ad81be;
  font-weight: 700;
  font-size: 0.85rem;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.mobile-empty-add-btn:hover {
  background: #d5b5ea;
  color: white;
}

/* ─── Modal styling ─── */
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(4px);
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  animation: fadeIn 0.25s ease;
}

.modal-card {
  width: 100%;
  max-width: 430px;
  max-height: calc(100vh - 3rem);
  overflow-x: hidden;
  overflow-y: auto;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(16px);
  border-radius: 24px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  box-shadow: 0 20px 50px rgba(173, 129, 190, 0.25);
  padding: 1.5rem;
  animation: slideUp 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
}

@media (prefers-color-scheme: dark) {
  .modal-card {
    background: rgba(25, 20, 35, 0.95);
    border-color: rgba(213, 181, 234, 0.2);
  }
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 1rem;
}

.modal-header h3 {
  font-size: 1.25rem;
  font-weight: 800;
  color: #2c3e50;
}

@media (prefers-color-scheme: dark) {
  .modal-header h3 {
    color: #f0e8f8;
  }
}

.modal-close {
  background: transparent;
  border: none;
  font-size: 1.2rem;
  cursor: pointer;
  color: #6c757d;
  transition: color 0.2s ease;
}

.modal-close:hover {
  color: #ad81be;
}

/* ─── Read-Only Modal Styles ─── */
.modal-card--read {
  max-width: 380px;
}

.modal-header--read {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.modal-header--read h3 {
  flex: 1;
  margin: 0;
  font-size: 1.15rem;
  font-weight: 800;
  color: #2c3e50;
  line-height: 1.3;
  word-break: break-word;
}

@media (prefers-color-scheme: dark) {
  .modal-header--read h3 {
    color: #f0e8f8;
  }
}

.modal-header-actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-shrink: 0;
}

.modal-edit-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 8px;
  background: rgba(173, 129, 190, 0.15);
  color: #ad81be;
  cursor: pointer;
  transition: all 0.2s ease;
}

.modal-edit-btn:hover {
  background: #ad81be;
  color: white;
}

.read-modal-content {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  margin-top: 0.5rem;
}

.read-field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.read-field-row {
  display: flex;
  gap: 1rem;
  flex-wrap: wrap;
}

.read-field-row .read-field {
  flex: 1;
  min-width: 120px;
}

.read-label {
  font-size: 0.72rem;
  font-weight: 700;
  color: #9b59b6;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

@media (prefers-color-scheme: dark) {
  .read-label {
    color: #d5b5ea;
  }
}

.read-value {
  font-size: 0.92rem;
  color: #2c3e50;
  line-height: 1.4;
}

@media (prefers-color-scheme: dark) {
  .read-value {
    color: #f0e8f8;
  }
}

.read-value--description {
  font-size: 0.88rem;
  color: #5d6d7e;
  line-height: 1.45;
  padding: 0.5rem 0.65rem;
  background: rgba(213, 181, 234, 0.08);
  border-radius: 8px;
  margin: 0;
}

@media (prefers-color-scheme: dark) {
  .read-value--description {
    color: #aeb6bf;
    background: rgba(173, 129, 190, 0.1);
  }
}

.read-value--tag {
  display: inline-block;
  font-size: 0.82rem;
  font-weight: 600;
  padding: 0.25rem 0.6rem;
  background: rgba(173, 129, 190, 0.15);
  border-radius: 6px;
  color: #9b59b6;
}

@media (prefers-color-scheme: dark) {
  .read-value--tag {
    background: rgba(173, 129, 190, 0.2);
    color: #d5b5ea;
  }
}

.read-value--category {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.85rem;
  font-weight: 600;
  padding: 0.3rem 0.65rem;
  border-radius: 8px;
}

.read-value--priority {
  display: inline-block;
  font-size: 0.78rem;
  font-weight: 700;
  padding: 0.25rem 0.55rem;
  border-radius: 5px;
}

.read-modal-actions {
  display: flex;
  gap: 0.75rem;
  margin-top: 0.75rem;
  padding-top: 0.85rem;
  border-top: 1px solid rgba(213, 181, 234, 0.2);
}

.read-action-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.65rem 1rem;
  font-size: 0.88rem;
  font-weight: 700;
  border: none;
  border-radius: 10px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.read-action-btn--edit {
  background: linear-gradient(145deg, #ad81be, #9b59b6);
  color: white;
}

.read-action-btn--edit:hover {
  filter: brightness(1.08);
  transform: translateY(-1px);
}

.read-action-btn--delete {
  background: rgba(192, 57, 43, 0.1);
  color: #c0392b;
}

.read-action-btn--delete:hover {
  background: #c0392b;
  color: white;
}

@media (prefers-color-scheme: dark) {
  .read-action-btn--delete {
    background: rgba(231, 76, 60, 0.15);
    color: #e74c3c;
  }
  .read-action-btn--delete:hover {
    background: #e74c3c;
    color: white;
  }
}

.modal-form {
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  min-width: 0;
  width: 100%;
  max-width: 100%;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  min-width: 0;
  max-width: 100%;
}

.form-row {
  display: flex;
  gap: 1rem;
  min-width: 0;
  width: 100%;
  max-width: 100%;
}

.form-row .form-group {
  flex: 1;
  min-width: 0;
}

.all-day-toggle-group {
  margin: 0.25rem 0;
}

.all-day-toggle-label {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  cursor: pointer;
  font-size: 0.85rem;
  font-weight: 700;
  color: #5d6d7e;
  user-select: none;
}

.modal-link-choice {
  margin-top: 0.15rem;
  color: #72a098;
}

@media (prefers-color-scheme: dark) {
  .all-day-toggle-label {
    color: #aeb6bf;
  }
}

.all-day-checkbox {
  appearance: none;
  -webkit-appearance: none;
  width: 38px;
  height: 20px;
  background-color: rgba(213, 181, 234, 0.3);
  border-radius: 20px;
  position: relative;
  cursor: pointer;
  outline: none;
  transition: background-color 0.3s ease;
  flex-shrink: 0;
}

.all-day-checkbox:checked {
  background-color: #ad81be;
}

.all-day-checkbox::before {
  content: '';
  position: absolute;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  top: 2px;
  left: 2px;
  background-color: white;
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.15);
}

.all-day-checkbox:checked::before {
  transform: translateX(18px);
}

.reminder-section {
  gap: 0.65rem;
}

.reminder-toggle-label {
  margin-bottom: 0;
}

.reminder-offset {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  background: rgba(213, 181, 234, 0.12);
  border: 1px solid rgba(173, 129, 190, 0.25);
}

@media (prefers-color-scheme: dark) {
  .reminder-offset {
    background: rgba(173, 129, 190, 0.1);
    border-color: rgba(213, 181, 234, 0.2);
  }
}

.reminder-offset-label {
  font-size: 0.78rem;
  font-weight: 600;
  color: #6c757d;
}

@media (prefers-color-scheme: dark) {
  .reminder-offset-label {
    color: #aeb6bf;
  }
}

.reminder-timer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
}

.reminder-timer-unit {
  display: flex;
  align-items: baseline;
  gap: 0.2rem;
}

.reminder-timer-input {
  width: 3.25rem;
  padding: 0.45rem 0.35rem;
  font-size: 1.35rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  text-align: center;
  border: 2px solid rgba(173, 129, 190, 0.35);
  border-radius: 10px;
  background: #fff;
  color: #2c3e50;
}

.reminder-timer-input:focus {
  outline: none;
  border-color: #ad81be;
  box-shadow: 0 0 0 3px rgba(173, 129, 190, 0.2);
}

@media (prefers-color-scheme: dark) {
  .reminder-timer-input {
    background: #2a2433;
    color: #f0e8f8;
    border-color: rgba(213, 181, 234, 0.3);
  }
}

.reminder-timer-input::-webkit-outer-spin-button,
.reminder-timer-input::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.reminder-timer-input[type='number'] {
  -moz-appearance: textfield;
  appearance: textfield;
}

.reminder-timer-sep {
  font-size: 1.5rem;
  font-weight: 800;
  color: #ad81be;
  line-height: 1;
  padding: 0 0.15rem;
}

.reminder-timer-suffix {
  font-size: 0.75rem;
  font-weight: 700;
  color: #9b59b6;
  text-transform: lowercase;
}

.reminder-hint {
  margin: 0;
  font-size: 0.75rem;
  color: #6c757d;
}

.reminder-hint--warn {
  color: #c0392b;
}

@media (prefers-color-scheme: dark) {
  .reminder-hint--warn {
    color: #e74c3c;
  }
}

.time-range-picker {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  max-width: 100%;
  min-width: 0;
}

.time-range-picker input {
  flex: 1 1 0;
  min-width: 0;
  width: auto;
  max-width: 100%;
  text-align: center;
}

.time-range-picker--timer input:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  background: rgba(108, 117, 125, 0.12);
}

.time-range-separator {
  font-size: 0.85rem;
  color: #72a098;
  font-weight: 700;
  flex-shrink: 0;
}

.event-form-error {
  margin: 0.15rem 0 0;
  padding: 0.55rem 0.7rem;
  border-radius: 10px;
  background: rgba(220, 53, 69, 0.1);
  border: 1px solid rgba(220, 53, 69, 0.28);
  color: #b02a37;
  font-size: 0.82rem;
  font-weight: 650;
  line-height: 1.35;
}

@media (prefers-color-scheme: dark) {
  .event-form-error {
    background: rgba(220, 53, 69, 0.18);
    border-color: rgba(255, 138, 149, 0.35);
    color: #ff8a95;
  }
}

.form-group label {
  font-size: 0.85rem;
  font-weight: 700;
  color: #72a098;
}

.form-group input:not([type='checkbox']):not([type='radio']),
.form-group select,
.form-group textarea {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 0.75rem 1rem;
  border-radius: 12px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  background: white;
  font-size: 0.95rem;
  color: #2c3e50;
  font-family: inherit;
  transition: all 0.2s ease;
  overflow: hidden;
}

.form-group textarea {
  resize: vertical;
}

@media (prefers-color-scheme: dark) {
  .form-group input:not([type='checkbox']):not([type='radio']),
  .form-group select,
  .form-group textarea {
    background: rgba(0, 0, 0, 0.3);
    border-color: rgba(213, 181, 234, 0.2);
    color: #f0e8f8;
  }
}

.form-group input:not([type='checkbox']):not([type='radio']):focus,
.form-group select:focus,
.form-group textarea:focus {
  outline: none;
  border-color: #d5b5ea;
  box-shadow: 0 0 0 3px rgba(213, 181, 234, 0.3);
}

.category-loading {
  font-size: 0.82rem;
  color: #6c757d;
  margin-bottom: 0.35rem;
}

.category-selectors {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-bottom: 0.4rem;
  min-height: 2.25rem;
}

.category-pill {
  display: inline-flex;
  align-items: stretch;
  border-radius: 12px;
  overflow: hidden;
}

.category-pill--active {
  box-shadow: 0 0 0 2px rgba(173, 129, 190, 0.45);
}

.category-pill-btn {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.5rem 0.95rem;
  border: none;
  border-radius: 12px;
  font-size: 0.82rem;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  user-select: none;
}

.category-pill:has(.category-pill-edit) .category-pill-btn,
.category-pill:has(.category-pill-delete) .category-pill-btn {
  border-radius: 12px 0 0 12px;
  padding-right: 0.7rem;
}

.category-pill-btn:hover {
  transform: translateY(-2px);
  filter: brightness(1.08);
}

.category-pill:has(.category-pill-edit) .category-pill-btn:hover,
.category-pill:has(.category-pill-delete) .category-pill-btn:hover {
  transform: none;
}

.category-pill-btn:active {
  transform: translateY(0);
}

.category-pill-btn--active {
  transform: translateY(-1px);
}

.category-pill:has(.category-pill-edit) .category-pill-btn--active,
.category-pill:has(.category-pill-delete) .category-pill-btn--active {
  transform: none;
}

.category-pill-icon {
  font-size: 0.95rem;
}

.category-pill-edit,
.category-pill-delete {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 1.7rem;
  padding: 0 0.35rem;
  border: none;
  border-left: 1px solid rgba(0, 0, 0, 0.12);
  font-size: 0.95rem;
  font-weight: 700;
  line-height: 1;
  cursor: pointer;
  opacity: 0.75;
  transition: opacity 0.2s ease, filter 0.2s ease;
}

.category-pill-edit {
  border-radius: 0;
}

.category-pill-delete,
.category-pill:not(:has(.category-pill-delete)) .category-pill-edit {
  border-radius: 0 12px 12px 0;
}

.category-pill-edit:hover,
.category-pill-delete:hover {
  opacity: 1;
  filter: brightness(0.92);
}

.timetable-category-edit-dialog {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  max-width: min(420px, 92vw);
}

.category-edit-field {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.category-edit-label {
  font-size: 0.82rem;
  font-weight: 700;
  color: #72a098;
}

.category-edit-input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.7rem 0.9rem;
  border-radius: 12px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  background: white;
  font-size: 0.95rem;
  color: #2c3e50;
  font-family: inherit;
}

.category-edit-input:focus {
  outline: none;
  border-color: #d5b5ea;
  box-shadow: 0 0 0 3px rgba(213, 181, 234, 0.3);
}

.category-edit-appearance {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: flex-end;
}

.category-edit-preview {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  align-self: flex-start;
  padding: 0.5rem 0.95rem;
  border-radius: 12px;
  font-size: 0.82rem;
  font-weight: 700;
}

@media (prefers-color-scheme: dark) {
  .category-edit-label {
    color: #9ec5be;
  }

  .category-edit-input {
    background: rgba(0, 0, 0, 0.3);
    border-color: rgba(213, 181, 234, 0.2);
    color: #f0e8f8;
  }
}

.modal-submit-btn {
  margin-top: 0.5rem;
  padding: 0.9rem;
  border: none;
  border-radius: 12px;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: white;
  font-weight: 700;
  font-size: 1rem;
  cursor: pointer;
  transition: all 0.2s ease;
}

.modal-submit-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 15px rgba(213, 181, 234, 0.35);
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes slideUp {
  from {
    transform: translateY(20px);
    opacity: 0;
  }
  to {
    transform: translateY(0);
    opacity: 1;
  }
}

/* ─── Responsive adaptations ─── */
@media (max-width: 1024px) {
  .weekly-grid-desktop {
    display: none !important;
  }

  .mobile-day-content {
    display: flex !important;
  }

  .day-tabs {
    display: flex !important;
  }
}

@media (max-width: 768px) {
  .timetable-wrapper {
    padding: 1rem;
  }

  /* Full-width stacked controls for mobile screens */
  .calendar-controls {
    flex-direction: column;
    align-items: stretch;
    gap: 0.85rem;
    width: 100%;
  }

  .navigation-group {
    width: 100%;
    flex: none;
    display: flex;
    justify-content: space-between;
    box-sizing: border-box;
    padding: 0.6rem 1rem;
  }

  .action-group {
    width: 100%;
    display: flex;
    gap: 0.75rem;
  }

  .today-btn,
  .add-event-btn {
    flex: 1;
    text-align: center;
    justify-content: center;
    font-size: 0.9rem;
    padding: 0.75rem 1rem;
  }

  /* Compact day tabs to fit perfectly on small screens */
  .day-tab {
    padding: 0.5rem 0.3rem;
  }

  .day-tab-name {
    font-size: 0.6rem;
  }

  .day-tab-number {
    font-size: 0.9rem;
  }

  /* Ensure text wraps correctly and never clips */
  .page-subtitle {
    font-size: 0.9rem;
    white-space: normal;
    word-break: break-word;
  }

  .event-card-mobile-title {
    white-space: normal;
    word-break: break-word;
    font-size: 0.9rem;
    line-height: 1.3;
  }

  .form-row {
    flex-direction: column;
    gap: 1.25rem;
  }

  .modal-card {
    padding: 1.5rem;
  }
}

.modal-battery-cost {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-top: 0.85rem;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #95a5a6;
}

.modal-battery-cost input,
.modal-battery-cost select {
  border: 1px solid rgba(213, 181, 234, 0.45);
  border-radius: 10px;
  padding: 0.55rem 0.7rem;
  background: rgba(255, 255, 255, 0.88);
  font: inherit;
  font-size: 0.95rem;
  font-weight: 600;
  color: #2c3e50;
  text-transform: none;
  letter-spacing: normal;
  max-width: 12rem;
}

.category-tip {
  display: block;
  font-size: 0.78rem;
  color: #72a098;
  margin-top: 0.45rem;
  font-style: italic;
  font-weight: 500;
  letter-spacing: 0.01em;
}

.category-tip--linked {
  font-style: normal;
  font-weight: 700;
  color: #ad81be;
}

.timetable-delete-overlay {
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

.timetable-delete-dialog {
  width: 100%;
  max-width: 30rem;
  padding: 1.25rem;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.95);
  border: 1px solid rgba(213, 181, 234, 0.35);
  box-shadow: 0 12px 40px rgba(173, 129, 190, 0.2);
  box-sizing: border-box;
}

.timetable-delete-dialog__title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  color: #ad81be;
}

.timetable-delete-dialog__message {
  margin: 0.65rem 0 1.1rem;
  font-size: 0.92rem;
  color: #6c757d;
  line-height: 1.45;
}

.timetable-delete-dialog__message--linked {
  margin-top: 0;
  margin-bottom: 1rem;
  font-weight: 700;
  color: #ad81be;
}

.timetable-delete-dialog__actions {
  display: flex;
  flex-wrap: nowrap;
  gap: 0.4rem;
  justify-content: stretch;
}

.timetable-delete-dialog__cancel,
.timetable-delete-dialog__confirm {
  flex: 1 1 0;
  min-width: 0;
  padding: 0.65rem 0.5rem;
  border-radius: 12px;
  font-weight: 700;
  font-size: 0.8rem;
  white-space: nowrap;
  cursor: pointer;
}

.timetable-delete-dialog__cancel {
  border: 1px solid rgba(213, 181, 234, 0.45);
  background: transparent;
  color: #ad81be;
}

.timetable-delete-dialog__confirm {
  border: none;
  background: #c0392b;
  color: #fff;
}

.timetable-delete-dialog__cancel:disabled,
.timetable-delete-dialog__confirm:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

@media (prefers-color-scheme: dark) {
  .timetable-delete-dialog {
    background: rgba(35, 30, 48, 0.95);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .timetable-delete-dialog__message {
    color: #adb5bd;
  }

  .event-delete-btn,
  .all-day-delete-btn {
    background: rgba(28, 24, 37, 0.92);
  }
}
</style>
