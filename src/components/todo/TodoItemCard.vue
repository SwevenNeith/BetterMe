<script setup>
import { computed, ref } from 'vue'
import { TODO_FREQUENCY, getTodoItemColorClass } from '../../constants/todo/todoOptions.js'
import { usePointerReorder } from '../../composables/usePointerReorder.js'
import { moveListItem } from '../../utils/todo/todoSteps.js'
import '../../styles/todo-frequency.css'

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
  draggable: {
    type: Boolean,
    default: false,
  },
  dragging: {
    type: Boolean,
    default: false,
  },
  compact: {
    type: Boolean,
    default: false,
  },
})

const emit = defineEmits([
  'toggle',
  'toggle-step',
  'increment',
  'decrement',
  'edit',
  'delete',
  'snooze',
  'reorder-steps',
  'dragstart',
  'dragover',
  'drop',
  'dragend',
])

const expanded = ref(false)
const stepListRef = ref(null)

const {
  fromIndex: draggingStepIndex,
  overIndex: stepOverIndex,
  onPointerDown: onStepPointerDown,
  onPointerMove: onStepPointerMove,
  onPointerUp: onStepPointerUp,
  onPointerCancel: onStepPointerCancel,
} = usePointerReorder({
  listRef: stepListRef,
  onReorder(from, to) {
    emit('reorder-steps', moveListItem(props.item.steps, from, to))
  },
})

const hasSteps = computed(
  () => Array.isArray(props.item.steps) && props.item.steps.length > 0,
)

const stepDoneCount = computed(() =>
  hasSteps.value ? props.item.steps.filter((step) => step.done).length : 0,
)

const stepTotal = computed(() => (hasSteps.value ? props.item.steps.length : 0))

const stepProgressLabel = computed(() => `${stepDoneCount.value}/${stepTotal.value}`)

const stepPercent = computed(() =>
  stepTotal.value ? Math.round((stepDoneCount.value / stepTotal.value) * 100) : 0,
)

const hasQuantite = computed(
  () =>
    !hasSteps.value &&
    props.item.occurrenceQuantiteCible != null &&
    Number(props.item.occurrenceQuantiteCible) >= 1,
)

const showSnooze = computed(() => {
  if (props.item.occurrenceDone) return false
  const freq = props.item.frequence
  return freq === TODO_FREQUENCY.ONE_OFF || freq === TODO_FREQUENCY.WEEK_GOAL
})

const quantiteLabel = computed(() => {
  if (!hasQuantite.value) return ''
  const actuelle = props.item.occurrenceQuantiteActuelle ?? 0
  const cible = props.item.occurrenceQuantiteCible
  return `${actuelle}/${cible}`
})

const itemColorClass = computed(() => getTodoItemColorClass(props.item))

function hasDescription(text) {
  return String(text ?? '').trim().length > 0
}

function onCardDragStart(event) {
  if (!props.draggable) return
  if (event.target?.closest('.todo-steps, button, input, label, .todo-item-action')) {
    event.preventDefault()
    return
  }
  emit('dragstart', event)
}

function onCardDragEnd(event) {
  if (!props.draggable) return
  emit('dragend', event)
}

function toggleExpanded() {
  expanded.value = !expanded.value
}
</script>

<template>
  <article
    class="todo-item-card"
    :class="[
      itemColorClass,
      {
        'todo-item-card--done': item.occurrenceDone,
        'todo-item-card--dragging': dragging,
        'todo-item-card--compact': compact,
        'todo-item-card--quantite': hasQuantite,
        'todo-item-card--steps': hasSteps,
      },
    ]"
    :draggable="draggable"
    @dragstart="onCardDragStart"
    @dragend="onCardDragEnd"
    @dragover="draggable ? emit('dragover', $event) : undefined"
    @drop="draggable ? emit('drop', $event) : undefined"
  >
    <div v-if="hasQuantite" class="todo-item-quantite" role="group" :aria-label="`Progression : ${quantiteLabel}`">
      <button
        type="button"
        class="todo-item-quantite__btn"
        title="Diminuer"
        aria-label="Diminuer la quantité"
        :disabled="(item.occurrenceQuantiteActuelle ?? 0) <= 0"
        @click.stop="emit('decrement')"
      >
        −
      </button>
      <span class="todo-item-quantite__value">{{ quantiteLabel }}</span>
      <button
        type="button"
        class="todo-item-quantite__btn"
        title="Augmenter"
        aria-label="Augmenter la quantité"
        @click.stop="emit('increment')"
      >
        +
      </button>
    </div>

    <div
      class="todo-item-main"
      :class="{ 'todo-item-main--described': hasDescription(item.description) }"
    >
      <button
        v-if="hasSteps"
        type="button"
        class="todo-step-toggle"
        :aria-expanded="expanded"
        :aria-label="
          expanded
            ? `Masquer les étapes de « ${item.nom} », ${stepProgressLabel} faites`
            : `Afficher les étapes de « ${item.nom} », ${stepProgressLabel} faites`
        "
        @click.stop="toggleExpanded"
      >
        <svg
          class="todo-step-chevron"
          :class="{ 'todo-step-chevron--open': expanded }"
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
      </button>

      <label v-else-if="!hasQuantite" class="todo-item-check">
        <input
          type="checkbox"
          class="todo-item-check__input"
          :checked="item.occurrenceDone"
          :aria-label="
            item.occurrenceDone
              ? `Marquer « ${item.nom} » comme non fait`
              : `Marquer « ${item.nom} » comme fait`
          "
          @change="emit('toggle')"
        />
      </label>

      <button
        v-if="hasSteps"
        type="button"
        class="todo-item-content todo-item-fold"
        :aria-expanded="expanded"
        @click.stop="toggleExpanded"
      >
        <span class="todo-item-title-row">
          <span class="todo-item-title">{{ item.nom }}</span>
          <span class="todo-step-count">{{ stepProgressLabel }}</span>
          <span v-if="item.is_promesse" class="todo-item-badge">Promesse</span>
        </span>
        <span class="todo-step-track" aria-hidden="true">
          <span class="todo-step-track__fill" :style="{ width: `${stepPercent}%` }" />
        </span>
        <span v-if="hasDescription(item.description)" class="todo-item-description">
          {{ item.description }}
        </span>
      </button>

      <div v-else class="todo-item-content">
        <div class="todo-item-title-row">
          <h2 class="todo-item-title">{{ item.nom }}</h2>
          <span v-if="item.is_promesse" class="todo-item-badge">Promesse</span>
        </div>
        <p v-if="hasDescription(item.description)" class="todo-item-description">
          {{ item.description }}
        </p>
      </div>

      <div class="todo-item-actions">
        <button
          v-if="showSnooze"
          type="button"
          class="todo-item-action"
          :title="
            item.frequence === TODO_FREQUENCY.WEEK_GOAL
              ? 'Reporter à la semaine suivante'
              : 'Reporter à demain'
          "
          :aria-label="
            item.frequence === TODO_FREQUENCY.WEEK_GOAL
              ? `Reporter « ${item.nom} » à la semaine suivante`
              : `Reporter « ${item.nom} » à demain`
          "
          @click.stop="emit('snooze')"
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
            <circle cx="12" cy="13" r="8" />
            <path d="M12 9v4l2 2" />
            <path d="M5 3 2 6" />
            <path d="m22 6-3-3" />
            <path d="M6.38 18.7 4 21" />
            <path d="M17.64 18.67 20 21" />
          </svg>
        </button>
        <button
          type="button"
          class="todo-item-action"
          title="Modifier"
          aria-label="Modifier l'élément"
          @click.stop="emit('edit')"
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
          class="todo-item-action todo-item-action--danger"
          title="Supprimer"
          aria-label="Supprimer l'élément"
          @click.stop="emit('delete')"
        >
          ✕
        </button>
      </div>
    </div>

    <ul v-if="hasSteps && expanded" ref="stepListRef" class="todo-steps">
      <li
        v-for="(step, index) in item.steps"
        :key="step.id"
        class="todo-step-row"
        :class="{
          'todo-step-row--dragging': draggingStepIndex === index,
          'todo-step-row--over': stepOverIndex === index && draggingStepIndex !== index,
        }"
        :data-reorder-index="index"
      >
        <button
          type="button"
          class="todo-step-handle"
          title="Glisser pour réordonner"
          :aria-label="`Réordonner « ${step.nom} »`"
          @pointerdown="onStepPointerDown(index, $event)"
          @pointermove="onStepPointerMove"
          @pointerup="onStepPointerUp"
          @pointercancel="onStepPointerCancel"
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
        <label class="todo-step" :class="{ 'todo-step--done': step.done }">
          <input
            type="checkbox"
            class="todo-step__input"
            :checked="step.done"
            :aria-label="
              step.done
                ? `Marquer « ${step.nom} » comme non fait`
                : `Marquer « ${step.nom} » comme fait`
            "
            @change="emit('toggle-step', step)"
          />
          <span class="todo-step__label">{{ step.nom }}</span>
        </label>
      </li>
    </ul>
  </article>
</template>

<style scoped>
.todo-item-card {
  display: flex;
  align-items: stretch;
  border-radius: 12px;
  border: 1px solid var(--todo-freq-border, rgba(213, 181, 234, 0.3));
  border-left-width: 4px;
  border-left-color: var(--todo-freq-accent, #ad81be);
  background: var(--todo-freq-bg, rgba(213, 181, 234, 0.08));
  padding: 0.75rem 0.85rem;
  transition:
    opacity 0.15s ease,
    box-shadow 0.15s ease;
}

.todo-item-card--steps {
  flex-direction: column;
  align-items: stretch;
  gap: 0.55rem;
  padding: 0.7rem 0.8rem;
}

.todo-item-card--steps .todo-item-main:not(.todo-item-main--described) {
  align-items: center;
}

.todo-item-card--quantite {
  padding: 0;
  cursor: grab;
}

.todo-item-card--quantite:active {
  cursor: grabbing;
}

.todo-item-card--dragging {
  opacity: 0.55;
  cursor: grabbing;
}

.todo-item-card[draggable='true']:not(.todo-item-card--quantite) {
  cursor: grab;
}

.todo-item-card[draggable='true']:not(.todo-item-card--quantite):active {
  cursor: grabbing;
}

.todo-item-card--done {
  opacity: 0.72;
}

.todo-item-card--compact {
  padding: 0.5rem 0.45rem;
}

.todo-item-card--compact.todo-item-card--quantite {
  padding: 0;
}

.todo-item-card--compact .todo-item-main {
  gap: 0.35rem;
}

.todo-item-card--compact.todo-item-card--quantite .todo-item-main {
  padding: 0.45rem 0.4rem 0.45rem 0.35rem;
}

.todo-item-card--compact .todo-item-quantite {
  padding: 0.4rem 0.3rem;
}

.todo-item-card--compact .todo-item-title {
  font-size: 0.8rem;
  line-height: 1.3;
}

.todo-item-card--compact .todo-item-badge {
  font-size: 0.58rem;
  padding: 0.1rem 0.35rem;
}

.todo-item-card--compact .todo-item-check__input {
  width: 0.95rem;
  height: 0.95rem;
}

.todo-item-card--compact .todo-item-actions {
  flex-direction: row;
  gap: 0.2rem;
}

.todo-item-card--compact .todo-item-action {
  width: 1.45rem;
  height: 1.45rem;
  font-size: 0.75rem;
}

.todo-item-card--compact .todo-item-action svg {
  width: 0.75rem;
  height: 0.75rem;
}

.todo-item-main {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  flex: 1;
  min-width: 0;
}

.todo-item-main--described {
  align-items: flex-start;
}

.todo-item-card--quantite .todo-item-main {
  padding: 0.75rem 0.85rem 0.75rem 0.55rem;
}

.todo-item-quantite {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: space-between;
  align-self: stretch;
  gap: 0.35rem;
  padding: 0.55rem 0.4rem;
  border-radius: 12px 0 0 12px;
  background: color-mix(in srgb, var(--todo-freq-accent, #ad81be) 16%, white);
  border-right: 1px solid var(--todo-freq-border, rgba(213, 181, 234, 0.22));
}

.todo-item-quantite__btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.85rem;
  height: 1.85rem;
  flex-shrink: 0;
  border: none;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.7);
  color: #ad81be;
  font-size: 1rem;
  font-weight: 800;
  line-height: 1;
  cursor: pointer;
}

.todo-item-quantite__btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.todo-item-quantite__btn:not(:disabled):hover {
  background: #fff;
}

.todo-item-quantite__value {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 2.4rem;
  text-align: center;
  font-size: 0.82rem;
  font-weight: 800;
  color: #2c3e50;
  line-height: 1.2;
}

.todo-item-card--done .todo-item-quantite__value {
  color: #72a098;
}

.todo-item-check {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  cursor: pointer;
}

.todo-item-main--described .todo-item-check {
  margin-top: 0.18rem;
}

.todo-item-check__input {
  width: 1.1rem;
  height: 1.1rem;
  accent-color: var(--todo-freq-accent, #ad81be);
  cursor: pointer;
}

.todo-step-toggle {
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.85rem;
  height: 1.85rem;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: color-mix(in srgb, var(--todo-freq-accent, #ad81be) 16%, white);
  color: var(--todo-freq-accent, #ad81be);
  cursor: pointer;
}

.todo-step-toggle:hover {
  background: color-mix(in srgb, var(--todo-freq-accent, #ad81be) 26%, white);
}

.todo-step-chevron {
  width: 0.95rem;
  height: 0.95rem;
  transition: transform 0.16s ease;
}

.todo-step-chevron--open {
  transform: rotate(90deg);
}

.todo-step-count {
  flex-shrink: 0;
  padding: 0.12rem 0.48rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--todo-freq-accent, #ad81be) 16%, white);
  color: var(--todo-freq-accent, #ad81be);
  font-size: 0.75rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.02em;
}

.todo-step-track {
  display: block;
  height: 0.28rem;
  margin-top: 0.4rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--todo-freq-accent, #ad81be) 16%, white);
  overflow: hidden;
}

.todo-step-track__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--todo-freq-accent, #ad81be);
  transition: width 0.2s ease;
}

.todo-item-fold {
  display: block;
  padding: 0;
  border: none;
  background: transparent;
  text-align: left;
  cursor: pointer;
  font: inherit;
  color: inherit;
}

.todo-item-fold .todo-item-description {
  display: block;
}

.todo-item-content {
  flex: 1;
  min-width: 0;
}

.todo-steps {
  list-style: none;
  margin: 0;
  padding: 0.15rem 0 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.todo-step-row {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  padding: 0.28rem 0.55rem 0.28rem 0.2rem;
  border-radius: 10px;
  background: color-mix(in srgb, white 78%, var(--todo-freq-bg, rgba(213, 181, 234, 0.08)));
  border: 1px solid color-mix(in srgb, var(--todo-freq-border, rgba(213, 181, 234, 0.35)) 85%, transparent);
}

.todo-step-row--dragging {
  opacity: 0.45;
}

.todo-step-row--over {
  box-shadow: inset 0 2px 0 var(--todo-freq-accent, #ad81be);
}

.todo-step-handle {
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
  color: color-mix(in srgb, var(--todo-freq-accent, #ad81be) 70%, #8c98a4);
  cursor: grab;
  touch-action: none;
}

.todo-step-handle:active {
  cursor: grabbing;
}

.todo-step-handle svg {
  width: 0.85rem;
  height: 0.85rem;
}

.todo-step {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.5rem;
  cursor: pointer;
}

.todo-step__input {
  width: 1.05rem;
  height: 1.05rem;
  flex-shrink: 0;
  accent-color: var(--todo-freq-accent, #ad81be);
  cursor: pointer;
}

.todo-step__label {
  font-size: 0.92rem;
  font-weight: 700;
  color: #2c3e50;
  line-height: 1.35;
  word-break: break-word;
}

.todo-step--done .todo-step__label {
  color: #8c98a4;
  text-decoration: line-through;
}

.todo-item-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem;
}

.todo-item-fold .todo-item-title {
  display: inline;
}

.todo-item-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: #2c3e50;
  line-height: 1.35;
  word-break: break-word;
}

.todo-item-card--done .todo-item-title {
  color: #8c98a4;
  text-decoration: line-through;
}

.todo-item-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.15rem 0.45rem;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--todo-freq-accent, #d4a06a);
  background: color-mix(in srgb, var(--todo-freq-accent, #d4a06a) 24%, white);
}

.todo-item-card--compact .todo-item-description {
  margin-top: 0.2rem;
  font-size: 0.75rem;
  line-height: 1.35;
}

.todo-item-description {
  margin: 0.35rem 0 0;
  font-size: 0.88rem;
  color: #6c757d;
  line-height: 1.45;
  word-break: break-word;
}

.todo-item-card--done .todo-item-description {
  text-decoration: line-through;
}

.todo-item-actions {
  flex-shrink: 0;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 0.25rem;
}

.todo-item-main--described .todo-item-actions {
  margin-top: 0.02rem;
}

.todo-item-action {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 1.75rem;
  height: 1.75rem;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: rgba(213, 181, 234, 0.15);
  color: #ad81be;
  font-size: 0.85rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease;
}

.todo-item-action svg {
  width: 0.9rem;
  height: 0.9rem;
}

.todo-item-action:hover {
  background: rgba(213, 181, 234, 0.28);
}

.todo-item-action--danger {
  color: #c0392b;
  background: rgba(192, 57, 43, 0.1);
}

.todo-item-action--danger:hover {
  background: rgba(192, 57, 43, 0.18);
}

@media (prefers-color-scheme: dark) {
  .todo-item-card {
    background: var(--todo-freq-bg, rgba(213, 181, 234, 0.08));
    border: 1px solid var(--todo-freq-border, rgba(213, 181, 234, 0.2));
    border-left-width: 4px;
    border-left-color: var(--todo-freq-accent, #ad81be);
  }

  .todo-item-title {
    color: #f0e8f8;
  }

  .todo-item-description {
    color: #adb5bd;
  }

  .todo-item-badge {
    background: color-mix(in srgb, var(--todo-freq-accent, #d4a06a) 32%, transparent);
  }

  .todo-item-quantite {
    background: color-mix(in srgb, var(--todo-freq-accent, #ad81be) 24%, transparent);
    border-right-color: rgba(213, 181, 234, 0.22);
  }

  .todo-item-quantite__btn {
    background: rgba(255, 255, 255, 0.1);
    border: 1px solid rgba(213, 181, 234, 0.28);
    color: var(--todo-freq-accent, #d5b5ea);
  }

  .todo-item-quantite__btn:not(:disabled):hover {
    background: rgba(255, 255, 255, 0.18);
  }

  .todo-item-quantite__value {
    color: #f0e8f8;
  }

  .todo-item-card--done .todo-item-quantite__value {
    color: #95d1aa;
  }

  .todo-step-toggle,
  .todo-step-count,
  .todo-step-track {
    background: color-mix(in srgb, var(--todo-freq-accent, #d5b5ea) 28%, transparent);
  }

  .todo-step-count,
  .todo-step-toggle {
    color: var(--todo-freq-accent, #d5b5ea);
  }

  .todo-step__label {
    color: #f0e8f8;
  }

  .todo-step-row {
    background: rgba(255, 255, 255, 0.06);
  }

  .todo-step--done .todo-step__label {
    color: #adb5bd;
  }
}
</style>
