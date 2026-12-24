<script setup>
import { computed } from 'vue'

const props = defineProps({
  modelValue: { type: Number, default: null },
  readonly: { type: Boolean, default: false },
})

const emit = defineEmits(['update:modelValue'])

const stars = [0, 1, 2, 3, 4]

const display = computed(() => {
  const value = Number(props.modelValue)
  return Number.isFinite(value) ? Math.max(0, Math.min(5, value)) : 0
})

function fill(index) {
  if (display.value >= index + 1) return 1
  if (display.value >= index + 0.5) return 0.5
  return 0
}

function onClick(index, event) {
  if (props.readonly) return
  const rect = event.currentTarget.getBoundingClientRect()
  const half = event.clientX - rect.left < rect.width / 2
  const next = index + (half ? 0.5 : 1)
  emit('update:modelValue', props.modelValue === next ? Math.max(0.5, next - 0.5) : next)
}
</script>

<template>
  <div class="bs-stars" role="group" aria-label="Note sur 5">
    <button
      v-for="index in stars"
      :key="index"
      type="button"
      class="bs-stars__btn"
      :disabled="readonly"
      :aria-label="`Note ${index + 1} sur 5`"
      @click="onClick(index, $event)"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
          class="bs-stars__outline"
          d="M12 2.6 14.7 9l6.8.6-5.2 4.5 1.6 6.6L12 17.3 6.1 20.7l1.6-6.6L2.5 9.6 9.3 9 12 2.6z"
        />
        <path
          v-if="fill(index) > 0"
          class="bs-stars__fill"
          :class="{ 'bs-stars__fill--half': fill(index) === 0.5 }"
          d="M12 2.6 14.7 9l6.8.6-5.2 4.5 1.6 6.6L12 17.3 6.1 20.7l1.6-6.6L2.5 9.6 9.3 9 12 2.6z"
        />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.bs-stars {
  display: flex;
  gap: 0.15rem;
}
.bs-stars__btn {
  width: 1.8rem;
  height: 1.8rem;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.bs-stars__btn:disabled {
  cursor: default;
}
.bs-stars__btn svg {
  width: 1.55rem;
  height: 1.55rem;
}
.bs-stars__outline {
  fill: none;
  stroke: #d39a1c;
  stroke-width: 1.4;
}
.bs-stars__fill {
  fill: #f0b429;
}
.bs-stars__fill--half {
  clip-path: inset(0 50% 0 0);
}
</style>
