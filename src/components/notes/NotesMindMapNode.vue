<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { Handle, Position, useVueFlow } from '@vue-flow/core'
import {
  isMindMapSubjectNode,
  mindMapNodeAccent,
  mindMapNodeBackground,
  mindMapNodeColors,
  resolveMindMapNodeAppearance,
} from '../../constants/notes/mindMap.js'
import { parseNoteWikiHref } from '../../utils/common/renderMarkdown.js'
import {
  filterWikiSuggestions,
  findOpenWikiQuery,
  getTextareaCaretViewportPoint,
} from '../../utils/notes/noteWikiAutocomplete.js'

const props = defineProps({
  id: { type: String, required: true },
  data: { type: Object, required: true },
  selected: { type: Boolean, default: false },
})

const meta = computed(() => resolveMindMapNodeAppearance(props.data))
const nodeColors = computed(() => mindMapNodeColors(props.data, meta.value.color))
const nodeDark = computed(() => Boolean(props.data?.dark))
const nodeStyle = computed(() => {
  const background = mindMapNodeBackground(nodeColors.value, { dark: nodeDark.value })
  const style = {
    '--mm-color': mindMapNodeAccent(nodeColors.value[0], { dark: nodeDark.value }),
    '--mm-bg': background,
    background,
  }
  if (boxSize.value) {
    style.width = `${boxSize.value.width}px`
    style.height = `${boxSize.value.height}px`
  }
  return style
})
const nodeShape = computed(() => props.data?.shape || 'rounded')
const nodeRotation = computed(() => {
  const rotation = Number(props.data?.rotation) || 0
  return [0, 90, 180, 270].includes(rotation) ? rotation : 0
})
const editingField = computed(() => props.data?.editingField || '')
const textDraft = ref(props.data?.text || '')
const typeDraft = ref(meta.value.label)
const textEl = ref(null)
const typeEl = ref(null)
const bodyEl = ref(null)
const boxSize = ref(null)
const wikiSuggest = ref(null)
const { updateNodeInternals } = useVueFlow()
let wikiBlurTimer = 0
let resizeObserver = null

watch(
  () => props.data?.text,
  (text) => {
    if (editingField.value !== 'text') textDraft.value = text || ''
  },
)

watch(
  () => meta.value.label,
  (label) => {
    if (editingField.value !== 'type') typeDraft.value = label
  },
)

watch(editingField, async (field) => {
  closeWikiSuggest()
  if (field === 'text') {
    const seed = props.data?.editSeed || ''
    textDraft.value = seed ? `${props.data?.text || ''}${seed}` : props.data?.text || ''
    await nextTick()
    textEl.value?.focus()
    if (seed) {
      const end = textDraft.value.length
      textEl.value?.setSelectionRange(end, end)
    } else {
      textEl.value?.select()
    }
  }
  if (field === 'type') {
    typeDraft.value = meta.value.label
    await nextTick()
    typeEl.value?.focus()
    typeEl.value?.select()
  }
})

function activeEditor(kind = editingField.value) {
  return kind === 'type' ? typeEl.value : textEl.value
}

function activeDraft(kind = editingField.value) {
  return kind === 'type' ? typeDraft.value : textDraft.value
}

function closeWikiSuggest() {
  wikiSuggest.value = null
}

function refreshWikiSuggest(kind = editingField.value) {
  const editor = activeEditor(kind)
  if (!editor || !props.data?.enableWikiLinks || (kind !== 'text' && kind !== 'type')) {
    closeWikiSuggest()
    return
  }
  const cursor = editor.selectionStart ?? 0
  if (editor.selectionEnd !== cursor) {
    closeWikiSuggest()
    return
  }
  const open = findOpenWikiQuery(activeDraft(kind), cursor)
  if (!open) {
    closeWikiSuggest()
    return
  }
  const items = filterWikiSuggestions(props.data?.notes || [], open.query, null)
  if (!items.length) {
    closeWikiSuggest()
    return
  }
  let top = 120
  let left = 120
  try {
    const point = getTextareaCaretViewportPoint(editor, cursor)
    top = Math.min(window.innerHeight - 220, Math.max(8, point.top + 4))
    left = Math.min(window.innerWidth - 280, Math.max(8, point.left))
  } catch {
    const rect = editor.getBoundingClientRect()
    top = rect.top + 48
    left = rect.left + 16
  }
  const prevIndex = wikiSuggest.value?.index ?? 0
  wikiSuggest.value = {
    kind,
    start: open.start,
    query: open.query,
    items,
    index: Math.min(prevIndex, items.length - 1),
    top,
    left,
  }
}

function applyWikiSuggestion(note) {
  window.clearTimeout(wikiBlurTimer)
  const suggest = wikiSuggest.value
  const editor = activeEditor(suggest?.kind)
  if (!suggest || !editor || !note?.title) return
  const cursor = editor.selectionStart ?? 0
  const insertion = `[[${note.title}]]`
  const draft = activeDraft(suggest.kind)
  const next = `${draft.slice(0, suggest.start)}${insertion}${draft.slice(cursor)}`
  if (suggest.kind === 'type') typeDraft.value = next
  else textDraft.value = next
  closeWikiSuggest()
  void nextTick(() => {
    const el = activeEditor(suggest.kind)
    if (!el) return
    el.focus()
    const caret = suggest.start + insertion.length
    el.setSelectionRange(caret, caret)
  })
}

function commitText() {
  if (wikiSuggest.value) return
  props.data?.onCommitText?.(props.id, textDraft.value)
}

function commitType() {
  if (wikiSuggest.value) return
  props.data?.onCommitType?.(props.id, typeDraft.value)
}

function onEditorBlur(kind) {
  window.clearTimeout(wikiBlurTimer)
  wikiBlurTimer = window.setTimeout(() => {
    closeWikiSuggest()
    if (kind === 'type') props.data?.onCommitType?.(props.id, typeDraft.value)
    else props.data?.onCommitText?.(props.id, textDraft.value)
  }, 180)
}

function fitTextarea() {
  const el = textEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.max(28, el.scrollHeight)}px`
}

function syncNodeSize() {
  fitTextarea()
  const body = bodyEl.value
  let next = null
  if (body && nodeShape.value === 'diamond') {
    const width = body.offsetWidth
    const height = body.offsetHeight
    const pad = 36
    next = {
      width: Math.ceil(width + height + pad),
      height: Math.ceil(height + width + pad),
    }
  }
  const changed =
    (!boxSize.value && next) ||
    (boxSize.value && !next) ||
    (boxSize.value &&
      next &&
      (boxSize.value.width !== next.width || boxSize.value.height !== next.height))
  if (changed) {
    boxSize.value = next
    void nextTick(() => updateNodeInternals?.(props.id))
  }
}

function onEditorInput(kind) {
  window.clearTimeout(wikiBlurTimer)
  void nextTick(() => {
    refreshWikiSuggest(kind)
    syncNodeSize()
  })
}

function onWikiOrEdit(event, kind) {
  const anchor = event.target?.closest?.('a')
  if (anchor) {
    const parsed = parseNoteWikiHref(anchor.getAttribute('href'))
    if (parsed?.kind === 'note') {
      event.preventDefault()
      props.data?.onOpenWikiLink?.(parsed.noteId)
      return
    }
  }
  props.data?.onStartEdit?.(props.id, kind)
}

function onKeydown(event, kind) {
  event.stopPropagation()
  const suggest = wikiSuggest.value
  if (suggest?.items?.length) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      wikiSuggest.value = {
        ...suggest,
        index: (suggest.index + 1) % suggest.items.length,
      }
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      wikiSuggest.value = {
        ...suggest,
        index: (suggest.index - 1 + suggest.items.length) % suggest.items.length,
      }
      return
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault()
      applyWikiSuggestion(suggest.items[suggest.index])
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      closeWikiSuggest()
      return
    }
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    props.data?.onCancelEdit?.(props.id)
  }
  if (event.key === 'Enter' && (kind === 'type' || !event.shiftKey)) {
    event.preventDefault()
    if (kind === 'type') commitType()
    else commitText()
  }
}

const sides = [
  { id: 'left', position: Position.Left },
  { id: 'right', position: Position.Right },
  { id: 'top', position: Position.Top },
  { id: 'bottom', position: Position.Bottom },
]

watch(
  [nodeShape, nodeRotation, editingField, textDraft, typeDraft, () => props.data?.text, () => meta.value.label],
  () => {
    void nextTick(() => {
      syncNodeSize()
      updateNodeInternals?.(props.id)
    })
  },
)

onMounted(() => {
  resizeObserver = new ResizeObserver(() => syncNodeSize())
  if (bodyEl.value) resizeObserver.observe(bodyEl.value)
  void nextTick(() => syncNodeSize())
})

onUnmounted(() => {
  resizeObserver?.disconnect()
})
</script>

<template>
  <div
    class="mm-node"
    :class="[
      `mm-node--${nodeShape}`,
      `mm-node--turn-${nodeRotation}`,
      {
        'mm-node--selected': selected,
        'mm-node--collapsed': data.collapsed,
        'mm-node--subject': isMindMapSubjectNode(data),
      },
    ]"
    :style="nodeStyle"
  >
    <Handle
      v-for="side in sides"
      :id="`${side.id}-target`"
      :key="`${side.id}-target`"
      class="mm-node__handle"
      type="target"
      :position="side.position"
    />
    <Handle
      v-for="side in sides"
      :id="`${side.id}-source`"
      :key="`${side.id}-source`"
      class="mm-node__handle"
      type="source"
      :position="side.position"
    />
    <div ref="bodyEl" class="mm-node__body">
      <div class="mm-node__head">
        <span class="mm-node__icon" aria-hidden="true">{{ meta.icon }}</span>
        <input
          v-if="editingField === 'type'"
          ref="typeEl"
          v-model="typeDraft"
          class="mm-node__type-input nodrag nopan"
          maxlength="120"
          aria-label="Type de la bulle"
          @blur="onEditorBlur('type')"
          @input="onEditorInput('type')"
          @keyup="onEditorInput('type')"
          @click="onEditorInput('type')"
          @keydown="onKeydown($event, 'type')"
        />
        <button
          v-else
          type="button"
          class="mm-node__kind nodrag nopan"
          @click.stop="onWikiOrEdit($event, 'type')"
        >
          <span v-if="data.typeHtml" class="mm-node__rich" v-html="data.typeHtml" />
          <template v-else>{{ meta.label }}</template>
        </button>
      </div>
      <textarea
        v-if="editingField === 'text'"
        ref="textEl"
        v-model="textDraft"
        class="mm-node__input nodrag nopan"
        rows="1"
        @blur="onEditorBlur('text')"
        @input="onEditorInput('text')"
        @keyup="onEditorInput('text')"
        @click="onEditorInput('text')"
        @keydown="onKeydown($event, 'text')"
      />
      <button
        v-else
        type="button"
        class="mm-node__text nodrag nopan"
        @click.stop="onWikiOrEdit($event, 'text')"
      >
        <span v-if="data.textHtml" class="mm-node__rich" v-html="data.textHtml" />
        <template v-else>{{ data.text || 'Écrire…' }}</template>
      </button>
    </div>
    <Teleport to="body">
      <div
        v-if="wikiSuggest?.items?.length"
        class="mm-wiki-suggest"
        role="listbox"
        :style="{ top: `${wikiSuggest.top}px`, left: `${wikiSuggest.left}px` }"
        @mousedown.prevent
      >
        <p class="mm-wiki-suggest__hint">Notes · [[{{ wikiSuggest.query || '…' }}]]</p>
        <button
          v-for="(item, idx) in wikiSuggest.items"
          :key="item.id"
          type="button"
          class="mm-wiki-suggest__item"
          :class="{ 'mm-wiki-suggest__item--active': idx === wikiSuggest.index }"
          role="option"
          :aria-selected="idx === wikiSuggest.index"
          @mousedown.prevent="applyWikiSuggestion(item)"
        >
          {{ item.title }}
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.mm-node {
  position: relative;
  box-sizing: border-box;
  width: max-content;
  min-width: 160px;
  max-width: 280px;
  padding: 0.55rem 0.7rem 0.6rem;
  border: 1.5px solid var(--mm-color, #ad81be);
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 4px 14px rgba(80, 50, 110, 0.08);
  color: #3d3150;
}

.mm-node__body {
  width: max-content;
  min-width: 132px;
  max-width: 248px;
}

.mm-node--turn-0:not(.mm-node--diamond),
.mm-node--turn-180:not(.mm-node--diamond) {
  min-width: 180px;
  max-width: 280px;
}

.mm-node--turn-90:not(.mm-node--diamond),
.mm-node--turn-270:not(.mm-node--diamond) {
  min-width: 108px;
  max-width: 148px;
  min-height: 160px;
}

.mm-node--turn-90:not(.mm-node--diamond) .mm-node__body,
.mm-node--turn-270:not(.mm-node--diamond) .mm-node__body {
  min-width: 84px;
  max-width: 116px;
}

.mm-node--subject:not(.mm-node--diamond) {
  min-width: 220px;
  max-width: 340px;
  padding: 0.75rem 0.95rem 0.8rem;
  border-width: 2px;
}

.mm-node--subject:not(.mm-node--diamond) .mm-node__body {
  min-width: 168px;
  max-width: 300px;
}

.mm-node--subject .mm-node__icon {
  font-size: 1.15rem;
}

.mm-node--subject .mm-node__text,
.mm-node--subject .mm-node__input {
  font-size: 1rem;
  font-weight: 650;
}

.mm-node--subject.mm-node--turn-0:not(.mm-node--diamond),
.mm-node--subject.mm-node--turn-180:not(.mm-node--diamond) {
  min-width: 220px;
  max-width: 340px;
}

.mm-node--subject.mm-node--turn-90:not(.mm-node--diamond),
.mm-node--subject.mm-node--turn-270:not(.mm-node--diamond) {
  min-width: 132px;
  max-width: 180px;
  min-height: 200px;
}

.mm-node--subject.mm-node--turn-90:not(.mm-node--diamond) .mm-node__body,
.mm-node--subject.mm-node--turn-270:not(.mm-node--diamond) .mm-node__body {
  min-width: 100px;
  max-width: 140px;
}

.mm-node--subject.mm-node--diamond .mm-node__body {
  min-width: 108px;
  max-width: 240px;
}

.mm-node--pill.mm-node--turn-90,
.mm-node--pill.mm-node--turn-270 {
  padding: 1.35rem 0.7rem 1.4rem;
}

.mm-node--rect {
  border-radius: 4px;
}

.mm-node--pill {
  border-radius: 999px;
  padding: 0.7rem 1.35rem 0.75rem;
}

.mm-node--pill .mm-node__body {
  max-width: 220px;
}

.mm-node--dashed {
  border-style: dashed;
}

.mm-node--diamond {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  max-width: none;
  border-color: transparent;
  background: transparent !important;
  box-shadow: none;
  padding: 0;
}

.mm-node--diamond .mm-node__body {
  min-width: 88px;
  max-width: 200px;
}

.mm-node--diamond::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 0;
  background: var(--mm-bg, #fff);
  border: 1.5px solid var(--mm-color, #ad81be);
  clip-path: polygon(50% 0, 100% 50%, 50% 100%, 0 50%);
}

.mm-node--diamond.mm-node--selected::before {
  box-shadow: 0 0 0 3px rgba(173, 129, 190, 0.35);
}

.mm-node--diamond > :not(.vue-flow__handle) {
  position: relative;
  z-index: 1;
}

.mm-node--selected {
  box-shadow: 0 0 0 3px rgba(173, 129, 190, 0.35);
}

.mm-node--collapsed {
  border-style: dashed;
}

.mm-node__head {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-bottom: 0.2rem;
}

.mm-node__icon {
  font-size: 0.95rem;
}

.mm-node__kind,
.mm-node__type-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  padding: 0;
  font: inherit;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
  color: var(--mm-color, #ad81be);
  cursor: text;
}

.mm-node__type-input {
  border-bottom: 1px solid var(--mm-color, #ad81be);
  text-transform: none;
}

.mm-node__fold {
  width: 1.3rem;
  height: 1.3rem;
  border: 0;
  border-radius: 999px;
  background: rgba(173, 129, 190, 0.16);
  color: #5c4570;
  cursor: pointer;
}

.mm-node__text,
.mm-node__input {
  display: block;
  margin: 0;
  width: 100%;
  border: 0;
  background: transparent;
  padding: 0;
  font: inherit;
  font-size: 0.86rem;
  line-height: 1.3;
  text-align: left;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  color: inherit;
  cursor: text;
}

.mm-node__input {
  resize: none;
  overflow: hidden;
  border: 1px solid #e0d4ee;
  border-radius: 8px;
  padding: 0.25rem 0.35rem;
  background: #faf7fd;
}

.mm-node__rich :deep(.note-wikilink) {
  color: #5a3d7a;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.mm-node__rich :deep(.note-wikilink--missing) {
  color: #a33;
}

.mm-wiki-suggest {
  position: fixed;
  z-index: 1300;
  min-width: 200px;
  max-width: min(320px, calc(100vw - 1rem));
  max-height: 220px;
  overflow: auto;
  padding: 0.3rem;
  border-radius: 10px;
  background: #f7f4ef;
  border: 1px solid #e4ddd2;
  box-shadow: 0 12px 32px rgba(40, 30, 20, 0.16);
  color: #3a342c;
  font-size: 0.86rem;
}

.mm-wiki-suggest__hint {
  margin: 0.15rem 0.45rem 0.35rem;
  font-size: 0.72rem;
  color: #7a7164;
}

.mm-wiki-suggest__item {
  display: block;
  width: 100%;
  border: none;
  background: transparent;
  text-align: left;
  padding: 0.4rem 0.5rem;
  border-radius: 6px;
  font: inherit;
  color: inherit;
  cursor: pointer;
}

.mm-wiki-suggest__item:hover,
.mm-wiki-suggest__item--active {
  background: #ebe4d8;
}

.mm-node__handle {
  width: 14px;
  height: 14px;
  background: var(--mm-color, #ad81be);
  border: 2px solid #fff;
  opacity: 0.35;
}

.mm-node:hover .mm-node__handle,
.mm-node--selected .mm-node__handle {
  opacity: 1;
}

.mm-node__handle::before {
  content: '';
  position: absolute;
  inset: -10px;
}

@media (prefers-color-scheme: dark) {
  .mm-node {
    color: #f3eaf8;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
  }

  .mm-node__input {
    background: #221a2e;
    border-color: rgba(213, 181, 234, 0.28);
    color: #f3eaf8;
  }

  .mm-node__fold {
    color: #e6d4f2;
  }

  .mm-node__handle {
    border-color: #241c30;
  }

  .mm-node__rich :deep(.note-wikilink) {
    color: #d7c4ea;
  }

  .mm-node__rich :deep(.note-wikilink--missing) {
    color: #f0a0a0;
  }

  .mm-wiki-suggest {
    background: #2a2238;
    border-color: rgba(213, 181, 234, 0.28);
    color: #f3eaf8;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  }

  .mm-wiki-suggest__hint {
    color: #c5b4d4;
  }

  .mm-wiki-suggest__item:hover,
  .mm-wiki-suggest__item--active {
    background: #3a2d4c;
  }
}
</style>
