<script setup>
import { ref } from 'vue'
import { parseStandaloneImageNote } from '../../services/notes/noteImages.js'

const NOTE_DND_MIME = 'application/x-betterme-note-id'

defineProps({
  node: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  selectedNoteId: { type: String, default: null },
  isFolderExpanded: { type: Function, required: true },
  /** Pendant une recherche : dossiers toujours ouverts + extraits affichés. */
  searchActive: { type: Boolean, default: false },
  searchQuery: { type: String, default: '' },
})

const emit = defineEmits([
  'select-note',
  'toggle-folder',
  'create-note',
  'create-folder',
  'rename-folder',
  'rename-note',
  'delete-note',
  'delete-folder',
  'note-context-menu',
  'folder-context-menu',
  'sidebar-context-menu',
  'move-note',
  'toggle-pin',
  'open-search-occurrence',
  'import-images',
])

const folderDropActive = ref(false)

function onNoteDragStart(event, noteId) {
  if (!event?.dataTransfer || !noteId) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData(NOTE_DND_MIME, noteId)
  event.dataTransfer.setData('text/plain', noteId)
}

function onFolderDragOver(event) {
  if (!event?.dataTransfer) return
  const types = [...(event.dataTransfer.types || [])]
  const hasFiles = types.includes('Files')
  const hasNote = types.includes(NOTE_DND_MIME) || types.includes('text/plain')
  if (!hasFiles && !hasNote) return
  event.preventDefault()
  event.dataTransfer.dropEffect = hasFiles && !types.includes(NOTE_DND_MIME) ? 'copy' : 'move'
  folderDropActive.value = true
}

function onFolderDragLeave(event) {
  const related = event.relatedTarget
  if (related instanceof Node && event.currentTarget?.contains?.(related)) return
  folderDropActive.value = false
}

function onFolderDrop(event, folderId) {
  folderDropActive.value = false
  if (!event?.dataTransfer) return
  event.preventDefault()
  event.stopPropagation()
  const types = [...(event.dataTransfer.types || [])]
  if (types.includes('Files')) {
    const files = [...(event.dataTransfer.files || [])]
    if (files.length && folderId) emit('import-images', { folderId, files })
    return
  }
  const noteId =
    event.dataTransfer.getData(NOTE_DND_MIME) || event.dataTransfer.getData('text/plain')
  if (!noteId || !folderId) return
  emit('move-note', { noteId, folderId })
}

function isImageNote(node) {
  return node?.type === 'note' && Boolean(parseStandaloneImageNote(node.content_md))
}
</script>

<template>
  <div class="notes-tree-node" :style="{ '--depth': depth }">
    <template v-if="node.type === 'folder'">
      <div
        class="notes-tree-node__row notes-tree-node__row--folder"
        :class="{ 'notes-tree-node__row--drop': folderDropActive }"
        @dragover="onFolderDragOver"
        @dragleave="onFolderDragLeave"
        @drop="onFolderDrop($event, node.id)"
        @contextmenu.prevent.stop="$emit('folder-context-menu', { folderId: node.id, event: $event })"
      >
        <button
          type="button"
          class="notes-tree-node__main"
          :aria-expanded="isFolderExpanded(node.id)"
          @click="$emit('toggle-folder', node.id)"
        >
          <span class="notes-tree-node__chevron" :class="{ 'notes-tree-node__chevron--open': isFolderExpanded(node.id) }">
            ▸
          </span>
          <svg
            class="notes-tree-node__icon"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            aria-hidden="true"
          >
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>
          <span class="notes-tree-node__label" :title="node.name">{{ node.name }}</span>
        </button>
        <div class="notes-tree-node__actions notes-tree-node__actions--folder">
          <button
            type="button"
            class="notes-tree-node__action--extra"
            title="Nouvelle note"
            aria-label="Nouvelle note"
            @click.stop="$emit('create-note', node.id)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <line x1="9" y1="14" x2="15" y2="14" />
            </svg>
          </button>
          <button
            type="button"
            class="notes-tree-node__action--extra"
            title="Sous-dossier"
            aria-label="Créer un sous-dossier"
            @click.stop="$emit('create-folder', node.id)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <line x1="9" y1="14" x2="15" y2="14" />
            </svg>
          </button>
          <button
            type="button"
            title="Renommer"
            aria-label="Renommer le dossier"
            @click.stop="$emit('rename-folder', node)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3 2.12 2.12 0 0 1 0 3L7 19l-4 1 1-4Z" />
            </svg>
          </button>
          <button
            type="button"
            title="Supprimer"
            aria-label="Supprimer le dossier"
            @click.stop="$emit('delete-folder', node.id)"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              <line x1="10" y1="11" x2="10" y2="17" />
              <line x1="14" y1="11" x2="14" y2="17" />
            </svg>
          </button>
        </div>
      </div>
      <div
        v-if="searchActive || isFolderExpanded(node.id)"
        class="notes-tree-node__children"
      >
        <NotesTreeNode
          v-for="child in node.children"
          :key="`${child.type}-${child.id}`"
          :node="child"
          :depth="depth + 1"
          :selected-note-id="selectedNoteId"
          :is-folder-expanded="isFolderExpanded"
          :search-active="searchActive"
          :search-query="searchQuery"
          @select-note="(id, ev) => $emit('select-note', id, ev)"
          @toggle-folder="$emit('toggle-folder', $event)"
          @create-note="$emit('create-note', $event)"
          @create-folder="$emit('create-folder', $event)"
          @rename-folder="$emit('rename-folder', $event)"
          @rename-note="$emit('rename-note', $event)"
          @delete-note="$emit('delete-note', $event)"
          @delete-folder="$emit('delete-folder', $event)"
          @note-context-menu="$emit('note-context-menu', $event)"
          @folder-context-menu="$emit('folder-context-menu', $event)"
          @sidebar-context-menu="$emit('sidebar-context-menu', $event)"
          @move-note="$emit('move-note', $event)"
          @toggle-pin="$emit('toggle-pin', $event)"
          @open-search-occurrence="$emit('open-search-occurrence', $event)"
          @import-images="$emit('import-images', $event)"
        />
      </div>
    </template>

    <template v-else>
      <div class="notes-tree-node__note-block">
        <div
          class="notes-tree-node__row notes-tree-node__row--note"
          :class="{
            'notes-tree-node__row--active': selectedNoteId === node.id,
            'notes-tree-node__row--pinned': node.is_pinned,
          }"
          draggable="true"
          title="Glisser vers un dossier pour déplacer"
          @dragstart="onNoteDragStart($event, node.id)"
          @contextmenu.prevent.stop="$emit('note-context-menu', { noteId: node.id, event: $event })"
        >
          <button
            type="button"
            class="notes-tree-node__main"
            @click="$emit('select-note', node.id, $event)"
          >
            <span class="notes-tree-node__chevron notes-tree-node__chevron--spacer" />
            <svg
              v-if="node.type === 'mindmap'"
              class="notes-tree-node__icon"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <circle cx="12" cy="5" r="2.2" />
              <circle cx="5" cy="18" r="2.2" />
              <circle cx="19" cy="18" r="2.2" />
              <path d="M12 7.2v3.2L6.6 16" />
              <path d="M12 10.4 17.4 16" />
            </svg>
            <svg
              v-else-if="isImageNote(node)"
              class="notes-tree-node__icon"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            <svg
              v-else
              class="notes-tree-node__icon"
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              aria-hidden="true"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            <span class="notes-tree-node__label" :title="node.title">{{ node.title }}</span>
          </button>
          <div class="notes-tree-node__actions">
            <button
              type="button"
              class="notes-tree-node__action--extra"
              :class="{ 'notes-tree-node__pin--on': node.is_pinned }"
              :title="node.is_pinned ? 'Désépingler' : 'Épingler'"
              :aria-label="
                node.is_pinned
                  ? node.type === 'mindmap'
                    ? 'Désépingler la Mind Map'
                    : 'Désépingler la note'
                  : node.type === 'mindmap'
                    ? 'Épingler la Mind Map'
                    : 'Épingler la note'
              "
              @click.stop="$emit('toggle-pin', node.id)"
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
                <path d="M12 17v5" />
                <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
              </svg>
            </button>
            <button
              type="button"
              title="Renommer"
              aria-label="Renommer la note"
              @click.stop="$emit('rename-note', node)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3 2.12 2.12 0 0 1 0 3L7 19l-4 1 1-4Z" />
              </svg>
            </button>
            <button
              type="button"
              title="Supprimer"
              aria-label="Supprimer la note"
              @click.stop="$emit('delete-note', node.id)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                <line x1="10" y1="11" x2="10" y2="17" />
                <line x1="14" y1="11" x2="14" y2="17" />
              </svg>
            </button>
          </div>
        </div>
        <ul
          v-if="searchActive && node.searchSnippets?.length"
          class="notes-tree-node__snippets"
          :style="{ '--depth': depth }"
        >
          <li v-for="(snippet, idx) in node.searchSnippets" :key="`${node.id}-snip-${idx}`">
            <button
              type="button"
              class="notes-tree-node__snippet"
              :title="'Aller à cette occurrence'"
              @click.stop="
                $emit('open-search-occurrence', {
                  noteId: node.id,
                  start: snippet.start,
                  end: snippet.end,
                })
              "
            >
              {{ snippet.text }}
            </button>
          </li>
        </ul>
        <p
          v-else-if="searchActive && node.titleMatch && !node.searchSnippets?.length"
          class="notes-tree-node__snippet notes-tree-node__snippet--meta"
          :style="{ '--depth': depth }"
        >
          Correspondance dans le titre
        </p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.notes-tree-node {
  min-width: 0;
  max-width: 100%;
}

.notes-tree-node__note-block {
  min-width: 0;
  max-width: 100%;
}

.notes-tree-node__snippets {
  list-style: none;
  margin: 0 0 0.25rem;
  padding: 0 0.35rem 0.15rem calc(var(--depth) * 0.7rem + 2.05rem);
  display: grid;
  gap: 0.15rem;
}

.notes-tree-node__snippet {
  width: 100%;
  margin: 0;
  padding: 0.2rem 0.35rem;
  border: none;
  border-radius: 4px;
  background: rgba(0, 0, 0, 0.04);
  color: var(--notes-vault-text-muted, #7a668c);
  font: inherit;
  font-size: 0.68rem;
  line-height: 1.35;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.notes-tree-node__snippet:hover {
  background: var(--notes-vault-selection-hover, rgba(213, 181, 234, 0.28));
  color: var(--notes-vault-text, #3b2a4a);
}

.notes-tree-node__snippet--meta {
  margin: 0 0 0.25rem;
  padding-left: calc(var(--depth) * 0.7rem + 2.05rem);
  font-style: italic;
  background: transparent;
  cursor: default;
  display: block;
  -webkit-line-clamp: unset;
}

.notes-tree-node__row {
  display: flex;
  align-items: center;
  gap: 0.1rem;
  border-radius: 6px;
  padding-left: calc(var(--depth) * 0.7rem);
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
}

.notes-tree-node__row:hover {
  background: var(--notes-vault-selection-hover, rgba(255, 255, 255, 0.45));
}

.notes-tree-node__row--active {
  background: var(--notes-vault-selection-bg, rgba(213, 181, 234, 0.55));
}

.notes-tree-node__row--drop {
  background: var(--notes-vault-drop-bg, rgba(173, 129, 190, 0.35));
  outline: 1px dashed var(--notes-vault-color, #8e6aa8);
}

.notes-tree-node__row--note {
  cursor: grab;
}

.notes-tree-node__row--note:active {
  cursor: grabbing;
}

.notes-tree-node__row--pinned .notes-tree-node__label {
  font-weight: 650;
}

.notes-tree-node__pin--on {
  color: var(--notes-vault-color, #8e6aa8) !important;
}

.notes-tree-node__main {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 0.3rem;
  border: none;
  background: transparent;
  text-align: left;
  padding: 0.18rem 0.15rem;
  cursor: inherit;
  color: var(--notes-vault-text, #3b2a4a);
  font: inherit;
  font-size: 0.8rem;
  overflow: hidden;
}

.notes-tree-node__row--folder .notes-tree-node__main {
  cursor: pointer;
}

.notes-tree-node__chevron {
  width: 0.9rem;
  flex-shrink: 0;
  display: inline-flex;
  justify-content: center;
  transition: transform 0.12s ease;
  color: var(--notes-vault-icon, #7a668c);
  font-size: 0.75rem;
}

.notes-tree-node__chevron--open {
  transform: rotate(90deg);
}

.notes-tree-node__chevron--spacer {
  visibility: hidden;
}

.notes-tree-node__icon {
  width: 0.8rem;
  height: 0.8rem;
  flex-shrink: 0;
  color: var(--notes-vault-icon, #7a668c);
}

.notes-tree-node__label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notes-tree-node__actions {
  display: none;
  flex-shrink: 0;
  align-items: center;
  gap: 0.05rem;
  padding-right: 0.15rem;
}

.notes-tree-node__row:hover .notes-tree-node__actions,
.notes-tree-node__row--pinned .notes-tree-node__actions {
  display: inline-flex;
}

/* Actions secondaires dossier : visibles au survol (avec le reste) */
.notes-tree-node__actions--folder .notes-tree-node__action--extra {
  display: inline-flex;
}

.notes-tree-node__actions button {
  border: none;
  background: transparent;
  cursor: pointer;
  border-radius: 4px;
  padding: 0.2rem;
  color: var(--notes-vault-icon, #6d5a7e);
  line-height: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.notes-tree-node__actions button svg {
  width: 0.85rem;
  height: 0.85rem;
  display: block;
}

.notes-tree-node__actions button:hover {
  background: var(--notes-vault-icon-hover-bg, rgba(255, 255, 255, 0.7));
  color: var(--notes-vault-color, #4a3560);
}

.notes-tree-node__children {
  display: grid;
  min-width: 0;
}

@media (prefers-color-scheme: dark) {
  .notes-tree-node__row:hover {
    background: var(--notes-vault-selection-hover, rgba(213, 181, 234, 0.12));
  }

  .notes-tree-node__row--active {
    background: var(--notes-vault-selection-bg, rgba(173, 129, 190, 0.35));
  }

  .notes-tree-node__row--drop {
    background: var(--notes-vault-drop-bg, rgba(173, 129, 190, 0.45));
    outline-color: var(--notes-vault-color, #c4a8e0);
  }

  .notes-tree-node__main {
    color: var(--notes-vault-text, #f0e8f8);
  }

  .notes-tree-node__chevron,
  .notes-tree-node__icon {
    color: var(--notes-vault-icon, #b8a8c8);
  }

  .notes-tree-node__actions button {
    color: var(--notes-vault-icon, #b8a8c8);
  }

  .notes-tree-node__actions button:hover {
    background: var(--notes-vault-icon-hover-bg, rgba(213, 181, 234, 0.18));
    color: var(--notes-vault-color, #f0e8f8);
  }

  .notes-tree-node__snippet {
    background: rgba(255, 255, 255, 0.06);
    color: var(--notes-vault-text-muted, #c5b8d2);
  }
}
</style>
