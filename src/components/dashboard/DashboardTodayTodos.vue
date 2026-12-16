<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { supabase } from '../../lib/supabase.js'
import { APP_PAGE_IDS } from '../../constants/common/appPages.js'
import { TODO_FREQUENCY, getTodoItemColorClass } from '../../constants/todo/todoOptions.js'
import '../../styles/todo-frequency.css'
import { usePageDisplayLabel } from '../../composables/usePageDisplayLabel.js'
import {
  isPageVisible,
  loadPageVisibility,
  mergePageVisibility,
  PAGE_VISIBILITY_UPDATED_EVENT,
} from '../../services/settings/pageVisibility.js'
import {
  listTodoCompletionsInRange,
  listTodoItems,
  setTodoCompletionForDate,
  setTodoQuantiteForDate,
  syncTodoIsDoneFlags,
} from '../../services/todo/todoItems.js'
import { setTodoStepDone, listTodoStepCompletionsInRange, listTodoSteps } from '../../services/todo/todoSteps.js'
import {
  attachTodoSteps,
  buildStepDoneKeySet,
  groupTodoSteps,
} from '../../utils/todo/todoSteps.js'
import {
  buildCompletionProgressMap,
  getTodosForDate,
  getTodoProgressStats,
  hasTodoQuantiteCible,
  getTodoOccurrenceKeyDate,
  getWeekEndISO,
  getWeekStartISO,
  normalizeDateISO,
} from '../../utils/todo/todoCalendar.js'
import TodoEncouragementMessage from '../todo/TodoEncouragementMessage.vue'

const props = defineProps({
  userId: {
    type: String,
    default: null,
  },
  dateIso: {
    type: String,
    required: true,
  },
})

const { pageTitle: todoPageTitle } = usePageDisplayLabel(APP_PAGE_IDS.TODO)

const pageVisibility = ref(mergePageVisibility(null))
const isLoading = ref(false)
const loadError = ref('')
const items = ref([])
const completionProgress = ref(new Map())
const stepDoneKeys = ref(new Set())
const expandedIds = ref(new Set())

const isTodoPageVisible = computed(() => isPageVisible(APP_PAGE_IDS.TODO, pageVisibility.value))

const calendarItems = computed(() => {
  const keys = stepDoneKeys.value
  return items.value.map((item) =>
    Array.isArray(item.steps) && item.steps.length ? { ...item, stepDoneKeys: keys } : item,
  )
})

const todayTodos = computed(() =>
  getTodosForDate(calendarItems.value, props.dateIso, completionProgress.value),
)

const progress = computed(() =>
  getTodoProgressStats(calendarItems.value, [props.dateIso], completionProgress.value),
)

const progressLabel = computed(() => {
  const stats = progress.value
  if (!stats.total) return ''
  return `${stats.percent}%`
})

async function loadPageVisibilityState() {
  if (!props.userId) {
    pageVisibility.value = mergePageVisibility(null)
    return
  }
  try {
    pageVisibility.value = await loadPageVisibility(supabase, props.userId)
  } catch (err) {
    console.error('dashboard todos visibility:', err)
    pageVisibility.value = mergePageVisibility(null)
  }
}

async function loadTodos() {
  if (!props.userId || !isTodoPageVisible.value) {
    items.value = []
    completionProgress.value = new Map()
    stepDoneKeys.value = new Set()
    return
  }

  const dateISO = normalizeDateISO(props.dateIso)
  if (!dateISO) return

  isLoading.value = true
  loadError.value = ''
  try {
    // Inclure toute la semaine : les objectifs « Cette semaine » sont
    // stockés sur le lundi (clé d’occurrence), pas sur le jour courant.
    const weekStart = getWeekStartISO(dateISO)
    const weekEnd = getWeekEndISO(dateISO)
    const [todoRows, completions, stepRows, stepCompletions] = await Promise.all([
      listTodoItems(supabase, props.userId),
      listTodoCompletionsInRange(supabase, props.userId, weekStart, weekEnd),
      listTodoSteps(supabase, props.userId),
      listTodoStepCompletionsInRange(supabase, props.userId, weekStart, weekEnd),
    ])
    items.value = attachTodoSteps(todoRows, groupTodoSteps(stepRows))
    stepDoneKeys.value = buildStepDoneKeySet(stepCompletions)
    completionProgress.value = buildCompletionProgressMap(completions)
    await syncTodoIsDoneFlags(
      supabase,
      props.userId,
      items.value.map((item) =>
        Array.isArray(item.steps) && item.steps.length
          ? { ...item, stepDoneKeys: stepDoneKeys.value }
          : item,
      ),
      completionProgress.value,
      dateISO,
    )
  } catch (err) {
    console.error('dashboard todos:', err)
    loadError.value = err.message || 'Impossible de charger les tâches du jour.'
    items.value = []
    completionProgress.value = new Map()
    stepDoneKeys.value = new Set()
  } finally {
    isLoading.value = false
  }
}

async function reload() {
  await loadPageVisibilityState()
  await loadTodos()
}

async function adjustItemQuantite(item, delta) {
  if (!props.userId || !item?.id || !hasTodoQuantiteCible(item)) return

  const dateISO = normalizeDateISO(item.completionDate || item.occurrenceDate || props.dateIso)
  const key = `${item.id}:${getTodoOccurrenceKeyDate(item, dateISO) || dateISO}`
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
  item.occurrenceQuantiteActuelle = next
  item.occurrenceDone = next >= cible
  item.is_done = item.occurrenceDone
  const qtyIndex = items.value.findIndex((row) => row.id === item.id)
  if (qtyIndex >= 0) {
    items.value[qtyIndex] = { ...items.value[qtyIndex], is_done: item.occurrenceDone }
  }

  try {
    await setTodoQuantiteForDate(supabase, props.userId, item, dateISO, next)
  } catch (err) {
    console.error(err)
    if (prevEntry) completionProgress.value.set(key, prevEntry)
    else completionProgress.value.delete(key)
    completionProgress.value = new Map(completionProgress.value)
    item.occurrenceQuantiteActuelle = current
    item.occurrenceDone = current >= cible
    item.is_done = item.occurrenceDone
    if (qtyIndex >= 0) {
      items.value[qtyIndex] = { ...items.value[qtyIndex], is_done: item.occurrenceDone }
    }
    loadError.value = err.message || 'Impossible de mettre à jour la tâche.'
  }
}

function isExpanded(itemId) {
  return expandedIds.value.has(itemId)
}

function toggleExpanded(itemId) {
  const next = new Set(expandedIds.value)
  if (next.has(itemId)) next.delete(itemId)
  else next.add(itemId)
  expandedIds.value = next
}

async function toggleStep(item, step) {
  if (!props.userId || !item?.id || !step?.id) return

  const dateISO = normalizeDateISO(item.completionDate || item.occurrenceDate || props.dateIso)
  const keyDate = getTodoOccurrenceKeyDate(item, dateISO)
  if (!keyDate) return

  const stepKey = `${step.id}:${keyDate}`
  const nextDone = !step.done
  const previousKeys = stepDoneKeys.value
  const updatedKeys = new Set(previousKeys)
  if (nextDone) updatedKeys.add(stepKey)
  else updatedKeys.delete(stepKey)
  stepDoneKeys.value = updatedKeys

  const source = items.value.find((row) => row.id === item.id)
  const stepIds = (source?.steps ?? item.steps ?? []).map((row) => row.id).filter(Boolean)
  const doneCount = stepIds.filter((id) => updatedKeys.has(`${id}:${keyDate}`)).length
  const allDone = stepIds.length > 0 && doneCount === stepIds.length
  const parentKey = `${item.id}:${keyDate}`
  const previousParent = completionProgress.value.get(parentKey)
  if (allDone) {
    completionProgress.value.set(parentKey, { quantite_actuelle: 1, binaryDone: true })
  } else {
    completionProgress.value.delete(parentKey)
  }
  completionProgress.value = new Map(completionProgress.value)
  item.is_done = allDone
  const index = items.value.findIndex((row) => row.id === item.id)
  if (index >= 0) {
    items.value[index] = { ...items.value[index], is_done: allDone }
  }

  try {
    await setTodoStepDone(supabase, props.userId, source ?? item, step.id, dateISO, nextDone)
  } catch (err) {
    console.error(err)
    stepDoneKeys.value = previousKeys
    if (previousParent) completionProgress.value.set(parentKey, previousParent)
    else completionProgress.value.delete(parentKey)
    completionProgress.value = new Map(completionProgress.value)
    const rolledBack = Boolean(previousParent?.binaryDone)
    item.is_done = rolledBack
    if (index >= 0) {
      items.value[index] = { ...items.value[index], is_done: rolledBack }
    }
    loadError.value = err.message || 'Impossible de mettre à jour l’étape.'
  }
}

async function toggleItem(item) {
  if (!props.userId || !item?.id) return
  if (Array.isArray(item.steps) && item.steps.length) return
  if (hasTodoQuantiteCible(item)) {
    const cible = Number(item.quantite_cible)
    const next = item.occurrenceDone ? 0 : cible
    await adjustItemQuantite(item, next - (item.occurrenceQuantiteActuelle ?? 0))
    return
  }

  const dateISO = normalizeDateISO(item.completionDate || item.occurrenceDate || props.dateIso)
  const next = !item.occurrenceDone
  const key = `${item.id}:${getTodoOccurrenceKeyDate(item, dateISO) || dateISO}`

  if (next) completionProgress.value.set(key, { quantite_actuelle: 1, binaryDone: true })
  else completionProgress.value.delete(key)
  completionProgress.value = new Map(completionProgress.value)

  item.is_done = next
  item.occurrenceDone = next
  const index = items.value.findIndex((row) => row.id === item.id)
  if (index >= 0) {
    items.value[index] = { ...items.value[index], is_done: next }
  }

  try {
    await setTodoCompletionForDate(supabase, props.userId, item, dateISO, next)
  } catch (err) {
    console.error(err)
    if (next) completionProgress.value.delete(key)
    else completionProgress.value.set(key, { quantite_actuelle: 1, binaryDone: true })
    completionProgress.value = new Map(completionProgress.value)
    item.occurrenceDone = !next
    item.is_done = !next
    if (index >= 0) {
      items.value[index] = { ...items.value[index], is_done: !next }
    }
    loadError.value = err.message || 'Impossible de mettre à jour la tâche.'
  }
}

watch(
  () => [props.userId, props.dateIso],
  () => {
    reload()
  },
)

onMounted(() => {
  reload()
  window.addEventListener(PAGE_VISIBILITY_UPDATED_EVENT, reload)
})

onUnmounted(() => {
  window.removeEventListener(PAGE_VISIBILITY_UPDATED_EVENT, reload)
})
</script>

<template>
  <section v-if="isTodoPageVisible" class="dashboard-todos" aria-labelledby="dashboard-todos-title">
    <div class="dashboard-todos__header">
      <h2 id="dashboard-todos-title" class="dashboard-todos__title">{{ todoPageTitle }}</h2>
      <span v-if="!isLoading && progress.total > 0" class="dashboard-todos__progress">
        {{ progressLabel }}
      </span>
    </div>

    <div v-if="isLoading" class="dashboard-todos__state">
      <span class="spinner" aria-hidden="true"></span>
      Chargement…
    </div>

    <p v-else-if="loadError" class="dashboard-todos__error">{{ loadError }}</p>

    <template v-else>
      <div
        v-if="todayTodos.length === 0"
        class="dashboard-todos__state dashboard-todos__state--empty"
      >
        <span class="dashboard-todos__empty-icon" aria-hidden="true">✓</span>
        <p>Aucune tâche prévue aujourd’hui.</p>
      </div>

      <ul v-else class="dashboard-todos__list">
        <li
          v-for="item in todayTodos"
          :key="`${item.id}:${item.occurrenceDate}`"
          class="dashboard-todos__item"
          :class="[
            getTodoItemColorClass(item),
            {
              'dashboard-todos__item--done': item.occurrenceDone,
              'dashboard-todos__item--steps': item.steps?.length,
            },
          ]"
        >
          <button
            v-if="item.steps?.length"
            type="button"
            class="dashboard-todos__fold"
            :aria-expanded="isExpanded(item.id)"
            :aria-label="
              isExpanded(item.id)
                ? `Masquer les étapes de « ${item.nom} »`
                : `Afficher les étapes de « ${item.nom} », ${item.stepDoneCount}/${item.steps.length}`
            "
            @click="toggleExpanded(item.id)"
          >
            <svg
              class="dashboard-todos__chevron"
              :class="{ 'dashboard-todos__chevron--open': isExpanded(item.id) }"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.4"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polyline points="9 6 15 12 9 18" />
            </svg>
            {{ item.stepDoneCount }}/{{ item.steps.length }}
          </button>
          <div v-else-if="item.occurrenceQuantiteCible" class="dashboard-todos__quantite">
            <button
              type="button"
              class="dashboard-todos__quantite-btn"
              :disabled="(item.occurrenceQuantiteActuelle ?? 0) <= 0"
              aria-label="Diminuer"
              @click="adjustItemQuantite(item, -1)"
            >
              −
            </button>
            <span class="dashboard-todos__quantite-value">
              {{ item.occurrenceQuantiteActuelle ?? 0 }}/{{ item.occurrenceQuantiteCible }}
            </span>
            <button
              type="button"
              class="dashboard-todos__quantite-btn"
              aria-label="Augmenter"
              @click="adjustItemQuantite(item, 1)"
            >
              +
            </button>
          </div>
          <label
            v-else-if="!item.steps?.length"
            class="dashboard-todos__check"
            :title="item.occurrenceDone ? 'Marquer comme à faire' : 'Marquer comme fait'"
          >
            <input
              type="checkbox"
              class="dashboard-todos__check-input"
              :checked="item.occurrenceDone"
              @change="toggleItem(item)"
            />
            <span class="dashboard-todos__check-box" aria-hidden="true" />
          </label>
          <button
            v-if="item.steps?.length"
            type="button"
            class="dashboard-todos__label dashboard-todos__label-btn"
            @click="toggleExpanded(item.id)"
          >
            {{ item.nom }}
          </button>
          <span v-else class="dashboard-todos__label">{{ item.nom }}</span>
          <span v-if="item.is_promesse" class="dashboard-todos__badge">Promesse</span>
          <span
            v-if="item.steps?.length"
            class="dashboard-todos__track"
            aria-hidden="true"
          >
            <span
              class="dashboard-todos__track-fill"
              :style="{
                width: `${Math.round((item.stepDoneCount / item.steps.length) * 100)}%`,
              }"
            />
          </span>
          <ul v-if="item.steps?.length && isExpanded(item.id)" class="dashboard-todos__steps">
            <li v-for="step in item.steps" :key="step.id">
              <label class="dashboard-todos__step" :class="{ 'dashboard-todos__step--done': step.done }">
                <input
                  type="checkbox"
                  :checked="step.done"
                  :aria-label="
                    step.done
                      ? `Marquer « ${step.nom} » comme non fait`
                      : `Marquer « ${step.nom} » comme fait`
                  "
                  @change="toggleStep(item, step)"
                />
                <span>{{ step.nom }}</span>
              </label>
            </li>
          </ul>
        </li>
      </ul>
      <TodoEncouragementMessage :stats="progress" :date-iso="dateIso" />
    </template>
  </section>
</template>

<style scoped>
.dashboard-todos {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.85rem 1rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.65);
  backdrop-filter: blur(12px);
}

.dashboard-todos__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.dashboard-todos__title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: #ad81be;
}

.dashboard-todos__progress {
  flex-shrink: 0;
  font-size: 0.82rem;
  font-weight: 800;
  color: #27ae60;
}

.dashboard-todos__state {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: #6c757d;
  font-weight: 700;
  font-size: 0.9rem;
}

.dashboard-todos__state--empty {
  flex-direction: column;
  text-align: center;
  padding: 0.35rem 0;
}

.dashboard-todos__state--empty p {
  margin: 0;
}

.dashboard-todos__empty-icon {
  font-size: 1.25rem;
  opacity: 0.65;
}

.dashboard-todos__error {
  margin: 0;
  color: #c0392b;
  font-weight: 700;
  font-size: 0.88rem;
}

.dashboard-todos__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.dashboard-todos__item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.45rem 0.55rem;
  border-radius: 10px;
  border: 1px solid var(--todo-freq-border, rgba(213, 181, 234, 0.25));
  border-left-width: 3px;
  border-left-color: var(--todo-freq-accent, #ad81be);
  background: var(--todo-freq-bg, rgba(213, 181, 234, 0.08));
}

.dashboard-todos__item--done {
  opacity: 0.72;
}

.dashboard-todos__item--steps {
  flex-wrap: wrap;
}

.dashboard-todos__fold,
.dashboard-todos__label-btn {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  text-align: left;
}

.dashboard-todos__fold {
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 0.28rem;
  min-width: 3.2rem;
  padding: 0.16rem 0.42rem 0.16rem 0.28rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--todo-freq-accent, #ad81be) 16%, white);
  font-size: 0.75rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  color: var(--todo-freq-accent, #ad81be);
}

.dashboard-todos__chevron {
  width: 0.85rem;
  height: 0.85rem;
  transition: transform 0.16s ease;
}

.dashboard-todos__chevron--open {
  transform: rotate(90deg);
}

.dashboard-todos__track {
  flex: 1 0 100%;
  display: block;
  height: 0.28rem;
  margin-top: 0.15rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--todo-freq-accent, #ad81be) 16%, white);
  overflow: hidden;
}

.dashboard-todos__track-fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--todo-freq-accent, #ad81be);
}

.dashboard-todos__steps {
  flex: 1 0 100%;
  list-style: none;
  margin: 0.15rem 0 0;
  padding: 0.4rem 0 0;
  border-top: 1px solid var(--todo-freq-border, rgba(213, 181, 234, 0.35));
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.dashboard-todos__step {
  display: flex;
  align-items: flex-start;
  gap: 0.4rem;
  padding: 0.28rem 0.45rem;
  border-radius: 8px;
  background: color-mix(in srgb, white 78%, var(--todo-freq-bg, transparent));
  font-size: 0.86rem;
  font-weight: 700;
  color: #2c3e50;
  cursor: pointer;
}

.dashboard-todos__step input {
  margin-top: 0.15rem;
  accent-color: var(--todo-freq-accent, #ad81be);
}

.dashboard-todos__step--done span {
  color: #7f8c8d;
  text-decoration: line-through;
}

.dashboard-todos__check {
  position: relative;
  flex-shrink: 0;
  display: inline-flex;
  cursor: pointer;
}

.dashboard-todos__check-input {
  position: absolute;
  opacity: 0;
  width: 1rem;
  height: 1rem;
  margin: 0;
  cursor: pointer;
}

.dashboard-todos__check-box {
  display: block;
  width: 1rem;
  height: 1rem;
  border-radius: 4px;
  border: 2px solid color-mix(in srgb, var(--todo-freq-accent, #ad81be) 70%, transparent);
  background: white;
}

.dashboard-todos__check-input:checked + .dashboard-todos__check-box {
  background: linear-gradient(135deg, #2ecc71, #27ae60);
  border-color: #27ae60;
  box-shadow: inset 0 0 0 2px white;
}

.dashboard-todos__label {
  flex: 1;
  min-width: 0;
  font-weight: 700;
  font-size: 0.9rem;
  color: #2c3e50;
  overflow-wrap: anywhere;
}

.dashboard-todos__item--done .dashboard-todos__label {
  text-decoration: line-through;
  color: #7f8c8d;
}

.dashboard-todos__badge {
  flex-shrink: 0;
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  color: var(--todo-freq-accent, #d4a06a);
}

.dashboard-todos__quantite {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  gap: 0.15rem;
}

.dashboard-todos__quantite-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.45rem;
  height: 1.45rem;
  border: 1px solid var(--todo-freq-border, rgba(173, 129, 190, 0.35));
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.85);
  color: var(--todo-freq-accent, #ad81be);
  font-size: 0.95rem;
  font-weight: 800;
  cursor: pointer;
}

.dashboard-todos__quantite-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.dashboard-todos__quantite-value {
  min-width: 2.4rem;
  text-align: center;
  font-size: 0.78rem;
  font-weight: 800;
  color: #2c3e50;
}

.spinner {
  display: inline-block;
  width: 1rem;
  height: 1rem;
  border: 2px solid rgba(173, 129, 190, 0.25);
  border-top-color: #ad81be;
  border-radius: 50%;
  animation: dashboard-todos-spin 0.8s linear infinite;
}

@keyframes dashboard-todos-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-color-scheme: dark) {
  .dashboard-todos {
    background: rgba(30, 25, 40, 0.65);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .dashboard-todos__label {
    color: #f0e8f8;
  }

  .dashboard-todos__check-box {
    background: rgba(0, 0, 0, 0.25);
    border-color: color-mix(in srgb, var(--todo-freq-accent, #d5b5ea) 65%, transparent);
  }

  .dashboard-todos__quantite-btn {
    background: color-mix(
      in srgb,
      var(--todo-freq-bg, rgba(213, 181, 234, 0.1)) 70%,
      rgba(255, 255, 255, 0.08)
    );
    border-color: var(--todo-freq-border, rgba(213, 181, 234, 0.28));
    color: var(--todo-freq-accent, #d5b5ea);
  }

  .dashboard-todos__quantite-btn:not(:disabled):hover {
    background: rgba(255, 255, 255, 0.18);
  }

  .dashboard-todos__quantite-value,
  .dashboard-todos__step {
    color: #f0e8f8;
  }

  .dashboard-todos__fold {
    background: color-mix(in srgb, var(--todo-freq-accent, #d5b5ea) 28%, transparent);
    color: var(--todo-freq-accent, #d5b5ea);
  }

  .dashboard-todos__state {
    color: #adb5bd;
  }
}
</style>
