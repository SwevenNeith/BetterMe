<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { BaseEdge, EdgeLabelRenderer } from '@vue-flow/core'
import { mindMapEdgeGeometry } from '../../utils/notes/mindMapEdgeRoute.js'

const props = defineProps({
  id: { type: String, required: true },
  sourceX: { type: Number, required: true },
  sourceY: { type: Number, required: true },
  targetX: { type: Number, required: true },
  targetY: { type: Number, required: true },
  sourcePosition: { type: String, required: true },
  targetPosition: { type: String, required: true },
  markerEnd: { type: String, default: undefined },
  data: { type: Object, default: () => ({}) },
  selected: { type: Boolean, default: false },
})

const draft = ref(props.data?.label || '')
const inputEl = ref(null)

const path = computed(() =>
  mindMapEdgeGeometry({
    sourceX: props.sourceX,
    sourceY: props.sourceY,
    targetX: props.targetX,
    targetY: props.targetY,
    sourcePosition: props.sourcePosition,
    targetPosition: props.targetPosition,
    offset: props.data?.routeOffset || 0,
    labelT: props.data?.labelT ?? 0.5,
    labelShift: props.data?.labelShift || 0,
    arrowLength: props.data?.arrow ? 13 : 0,
  }),
)

const emphasized = computed(() => Boolean(props.selected || props.data?.emphasized))

const edgeStyle = computed(() => ({
  stroke: props.data?.stroke || (emphasized.value ? '#e4572e' : '#5a3480'),
  strokeWidth: props.data?.strokeWidth || (emphasized.value ? 3.2 : 2.5),
  strokeDasharray: props.data?.dashed ? '7 5' : undefined,
}))

watch(
  () => props.data?.editing,
  async (editing) => {
    if (!editing) return
    const seed = props.data?.editSeed || ''
    draft.value = seed ? `${props.data?.label || ''}${seed}` : props.data?.label || ''
    await nextTick()
    inputEl.value?.focus()
    if (seed) {
      const end = draft.value.length
      inputEl.value?.setSelectionRange(end, end)
    } else {
      inputEl.value?.select()
    }
  },
)

function commit() {
  props.data?.onCommitLabel?.(props.id, draft.value)
}

function onKeydown(event) {
  event.stopPropagation()
  if (event.key === 'Escape') {
    event.preventDefault()
    props.data?.onCancelLabel?.(props.id)
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    commit()
  }
}
</script>

<template>
  <BaseEdge :id="id" :path="path.path" :style="edgeStyle" :interaction-width="28" />
  <polygon
    v-if="path.arrowPoints"
    class="mm-edge-arrow"
    :points="path.arrowPoints"
    :fill="edgeStyle.stroke"
  />
  <EdgeLabelRenderer>
    <div
      v-if="data?.editing || data?.label"
      class="mm-edge-label nodrag nopan"
      :class="{ 'mm-edge-label--active': data?.emphasized }"
      :style="{
        transform: `translate(-50%, -50%) translate(${path.labelX}px, ${path.labelY}px)`,
      }"
    >
      <input
        v-if="data?.editing"
        ref="inputEl"
        v-model="draft"
        class="mm-edge-label__input"
        maxlength="80"
        aria-label="Libellé de la liaison"
        @blur="commit"
        @keydown="onKeydown"
      />
      <span v-else @dblclick.stop="data?.onEditLabel?.(id)">{{ data.label }}</span>
    </div>
  </EdgeLabelRenderer>
</template>

<style scoped>
.mm-edge-arrow {
  pointer-events: none;
}

.mm-edge-label {
  position: absolute;
  pointer-events: all;
  padding: 0.16rem 0.48rem;
  border-radius: 999px;
  background: #fff;
  border: 1px solid #c4aed6;
  color: #3a2750;
  font-size: 0.84rem;
  font-weight: 650;
  line-height: 1.2;
  box-shadow: 0 1px 4px rgba(70, 40, 100, 0.14);
}

.mm-edge-label--active {
  border-color: #e4572e;
  color: #9a3412;
}

.mm-edge-label__input {
  width: 7.5rem;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  outline: none;
}

@media (prefers-color-scheme: dark) {
  .mm-edge-label {
    background: #2a2238;
    border-color: rgba(230, 212, 242, 0.55);
    color: #f7eefc;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);
  }

  .mm-edge-label--active {
    border-color: #ffb15a;
    color: #ffd7a8;
  }
}
</style>
