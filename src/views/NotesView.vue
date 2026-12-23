<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { supabase } from '../lib/supabase.js'
import { APP_PAGE_IDS } from '../constants/common/appPages.js'
import { usePageDisplayLabel } from '../composables/usePageDisplayLabel.js'
import {
  TAB_HIDDEN_EVENT,
  setMutationInProgress,
} from '../composables/useAppTabResume.js'
import { withTimeout } from '../utils/common/asyncTimeout.js'
import {
  createNote,
  deleteNote,
  ensureMarkdownTutorial,
  getNote,
  listNotes,
  updateNote,
} from '../services/notes/notes.js'
import {
  createMindMap,
  deleteMindMap,
  listMindMaps,
  updateMindMap,
} from '../services/notes/mindMaps.js'
import {
  extractImageFilesFromDataTransfer,
  isJpegOrPngFile,
  parseStandaloneImageNote,
  uploadNoteImage,
} from '../services/notes/noteImages.js'
import {
  createNoteFolder,
  deleteNoteFolder,
  listNoteFolders,
  updateNoteFolder,
} from '../services/notes/noteFolders.js'
import { buildNotesTree, flattenFolderOptions } from '../utils/notes/notesTree.js'
import { parseNoteWikiHref, renderMarkdownToSafeHtml } from '../utils/common/renderMarkdown.js'
import {
  buildHeadingTree,
  extractMarkdownHeadings,
} from '../utils/notes/noteTableOfContents.js'
import { mountNoteWidgets, NOTE_WIDGET_INDEX_ATTR, NOTE_WIDGET_PLACEHOLDER_CLASS } from '../utils/notes/noteWidgets.js'
import {
  buildTierListFence,
  createDefaultTierList,
  createTierListItem,
  replaceNoteTierListAt,
  resolveTierListTheme,
} from '../utils/notes/noteTierLists.js'
import { mountNoteTierLists } from '../utils/notes/noteTierListsMount.js'
import {
  buildNoteChartFence,
  createDefaultNoteChart,
  replaceNoteChartAt,
} from '../utils/notes/noteCharts.js'
import { mountNoteCharts } from '../utils/notes/noteChartsMount.js'
import { exportNoteAsPdf } from '../utils/notes/notePdfExport.js'
import NotesTreeNode from '../components/notes/NotesTreeNode.vue'
import NotesEditorContextMenu from '../components/notes/NotesEditorContextMenu.vue'
import NotesTableOfContentsTree from '../components/notes/NotesTableOfContentsTree.vue'
import AppConfirmDialog from '../components/common/AppConfirmDialog.vue'
import NotesExtensionsModal from '../components/notes/NotesExtensionsModal.vue'
import NotesAuteurSettingsModal from '../components/notes/NotesAuteurSettingsModal.vue'
import NotesAuteurWorkspace from '../components/notes/NotesAuteurWorkspace.vue'
import NotesMindMapWorkspace from '../components/notes/NotesMindMapWorkspace.vue'
import NotesTemplateSettingsModal from '../components/notes/NotesTemplateSettingsModal.vue'
import NotesGraphView from '../components/notes/NotesGraphView.vue'
import NotesTabsBar from '../components/notes/NotesTabsBar.vue'
import {
  isNotesExtensionEnabled,
  mergeNotesExtensionPrefs,
} from '../services/notes/notesExtensions.js'
import { createDefaultNotesExtensionPrefs } from '../constants/notes/notesExtensions.js'
import { createDefaultNoteTemplatePrefs } from '../constants/notes/noteTemplates.js'
import { resolveTemplateContent } from '../services/notes/noteTemplateExtension.js'
import {
  loadVaultExtensionPrefs,
  loadVaultTemplatePrefs,
  loadVaultAuteurPrefs,
  loadVaultAuteurWorld,
  loadNotesGraphFilters,
  saveNotesGraphFilters,
  saveVaultExtensionPrefs,
  saveVaultTemplatePrefs,
  saveVaultAuteurPrefs,
  saveVaultAuteurWorld,
  ensureVaultSettings,
  removeVaultSettings,
} from '../services/notes/noteVaultSettings.js'
import {
  AUTEUR_EXTENSION_ID,
  AUTEUR_MODULE_IDS,
  AUTEUR_NOTE_MODULES,
  AUTEUR_WORLD_MODULES,
  createDefaultAuteurPrefs,
  isNoteExcludedFromAuteurModule,
  mergeAuteurPrefs,
} from '../constants/notes/auteurModules.js'
import { createDefaultAuteurWorld, mergeAuteurWorld } from '../constants/notes/auteurWorld.js'
import { noteReadingStats } from '../utils/notes/auteurText.js'
import { resolveSessionUser } from '../utils/auth/sessionUser.js'
import {
  createDefaultNotesGraphFilters,
  filterNotesForGraph,
} from '../constants/notes/notesGraphFilters.js'
import {
  expandEmojiShortcodeAtCaret,
  loadEmojiShortcodeMap,
} from '../utils/notes/emojiShortcodes.js'
import {
  createNoteVault,
  deleteNoteVault,
  listNoteVaults,
  updateNoteVault,
} from '../services/notes/noteVaults.js'
import { vaultThemeStyle, normalizeVaultIcon } from '../constants/notes/noteVaults.js'
import { usePrefersDark } from '../composables/usePrefersDark.js'
import NotesVaultThemeModal from '../components/notes/NotesVaultThemeModal.vue'
import RabbitHoleThoughtModal from '../components/notes/RabbitHoleThoughtModal.vue'
import DictionaryEntryModal from '../components/dictionnaire/DictionaryEntryModal.vue'
import DictionaryLinkEntryModal from '../components/dictionnaire/DictionaryLinkEntryModal.vue'
import { RABBIT_HOLE_EXTENSION_ID } from '../constants/notes/rabbitHole.js'
import {
  formatNoteSelection,
  replaceNoteSelection,
  applyBlockFormat,
  adjustNoteLineIndent,
  handleNoteListEnter,
  insertAtSelection,
  eraseHighlightInRange,
  deriveNoteTitleFromSelection,
  selectionHasHighlight,
} from '../utils/notes/noteSelectionFormat.js'
import {
  filterWikiSuggestions,
  findOpenWikiQuery,
  getTextareaCaretViewportPoint,
} from '../utils/notes/noteWikiAutocomplete.js'
import {
  extractNoteSearchSnippets,
  resolveSearchOccurrence,
} from '../utils/notes/noteSearchSnippets.js'
import {
  isSpellcheckableSelection,
  spellcheckSelection,
} from '../services/notes/noteSpellcheck.js'
import {
  TEXT_COLOR_PRESETS,
  rememberRecentTextColor,
} from '../utils/common/richNoteTextColors.js'
import { listDictionaryEntries } from '../services/dictionnaire/dictionaryEntries.js'
import { listDictionaryAliases } from '../services/dictionnaire/dictionaryAliases.js'
import {
  annotateHtmlWithDictionary,
  buildDictionaryLookup,
  formatDictionaryTooltip,
  lookupDictionarySelection,
} from '../utils/dictionnaire/dictionaryLookup.js'
import {
  createDashboardExcerptId,
  derivePinnedNotePartTitle,
  findAndWrapDashboardExcerpt,
  notifyNoteUpdated,
  stripUnreferencedDashboardPinMarkers,
  wrapDashboardExcerptAtRange,
  wrapDashboardExcerptAtWidgetIndex,
} from '../constants/dashboard/dashboardPinnedNotes.js'
import {
  NOTE_STATUS_OPTIONS,
  NOTE_STATUS_TODOS_EXTENSION_ID,
} from '../constants/notes/noteStatus.js'
import {
  addDashboardPinnedNote,
  loadDashboardVisibility,
  saveDashboardVisibility,
} from '../services/dashboard/dashboardVisibility.js'
import {
  applyNoteStatusChange,
  rolloverOverdueNoteTodos,
  syncLinkedTodoTitle,
} from '../services/notes/noteTodoSync.js'

const GRAPH_TAB = { type: 'graph', id: 'graph' }

defineOptions({ name: 'NotesView' })

const { pageTitle } = usePageDisplayLabel(APP_PAGE_IDS.NOTES, undefined, { setDocumentTitle: true })

const route = useRoute()
const router = useRouter()

const userId = ref(null)
const isLoading = ref(true)
const errorMessage = ref('')
const folders = ref([])
const notes = ref([])
const vaults = ref([])
const activeVaultId = ref(null)
const vaultThemeModalOpen = ref(false)
const vaultThemeModalMode = ref('create')
const vaultThemeTarget = ref(null)
const expandedFolderIds = ref(new Set())
const vaultsSectionCollapsed = ref(false)
const selectedNoteId = ref(null)
const selectedNote = ref(null)
const draftTitle = ref('')
const draftContent = ref('')
const noteReading = computed(() => noteReadingStats(draftContent.value))
const standaloneImage = computed(() => parseStandaloneImageNote(draftContent.value))
const draftFolderId = ref(null)
const draftStatus = ref('')
const viewMode = ref('edit') // edit | preview
const isSaving = ref(false)
const isPastingImage = ref(false)
const saveError = ref('')
const saveStatus = ref('')
const dirty = ref(false)
const treeQuery = ref('')
const sidebarCollapsed = ref(false)
const tocOpen = ref(false)
const isMobileNotes = ref(false)
const editorEl = ref(null)
/** @type {import('vue').Ref<null | {
 *   start: number,
 *   query: string,
 *   items: { id: string, title: string }[],
 *   index: number,
 *   top: number,
 *   left: number,
 * }>} */
const wikiSuggest = ref(null)
const previewEl = ref(null)
const dictionaryEntries = ref([])
const dictionaryAliases = ref([])
const dictionaryEntryModalOpen = ref(false)
const dictionaryLinkModalOpen = ref(false)
const dictionaryModalWord = ref('')
const dictionaryEditEntry = ref(null)
const rabbitHoleModalOpen = ref(false)
const rabbitHoleSelectedText = ref('')
/** @type {import('vue').Ref<{ x: number, y: number, word: string } | null>} */
const editorContextMenu = ref(null)
const dashboardPinMessage = ref('')
let dashboardPinMessageTimer = null
let cursorPreviewSyncTimer = 0
/** @type {import('vue').Ref<{ loading: boolean, message: string, suggestions: string[], offset: number, length: number } | null>} */
const spellcheckMenu = ref(null)
let spellcheckMenuToken = 0
const NOTE_DND_MIME = 'application/x-betterme-note-id'
const treeRootDropActive = ref(false)
const treeRootDropFiles = ref(false)
const imageImporting = ref(false)
const imageFileInput = ref(null)
const contextMenuCanPaste = ref(false)
const HIGHLIGHT_COLOR_PRESETS = [
  '#fff3a3',
  '#ffe599',
  '#f9cb9c',
  '#f4cccc',
  '#d9ead3',
  '#cfe2f3',
  '#d9d2e9',
  '#ead1dc',
  '#efefef',
  '#ffff00',
]
/** @type {import('vue').Ref<{ x: number, y: number, text: string } | null>} */
const dictionaryTooltip = ref(null)
const extensionsOpen = ref(false)
const templateSettingsOpen = ref(false)
const auteurSettingsOpen = ref(false)
const auteurWorkspaceOpen = ref(false)
const auteurWorldViewOpen = ref(false)
const mindMapOpen = ref(false)
const mindMapWorkspaceRef = ref(null)
const mindMaps = ref([])
const selectedMindMapId = ref(null)
const mindMapTitle = ref('')
const mindMapSaveLabel = ref('')
const sidebarMenu = ref(null)
const extensionPrefs = ref(createDefaultNotesExtensionPrefs())
const templatePrefs = ref(createDefaultNoteTemplatePrefs())
const auteurPrefs = ref(createDefaultAuteurPrefs())
const auteurWorld = ref(createDefaultAuteurWorld())
const graphFilters = ref(createDefaultNotesGraphFilters())
const editorSelectionText = ref('')
/** @type {Map<string, string> | null} */
let emojiShortcodeMap = null
/** @type {import('vue').Ref<Array<{ type: 'note' | 'graph', id: string }>>} */
const openTabs = ref([])
/** @type {import('vue').Ref<Record<string, { title: string, content: string, folderId: string | null, dirty: boolean, viewMode: string, saveStatus: string, saveError: string }>>} */
const noteSessions = ref({})
let switchingTabs = false

const isGraphView = computed(() => {
  const name = route.name?.toString() ?? ''
  return (
    name === 'notes-graph' ||
    name === 'embed-notes-graph' ||
    name === 'notes-vault-graph' ||
    name === 'embed-notes-vault-graph'
  )
})

function isEmbedRoute() {
  return route.name?.toString().startsWith('embed-') ?? false
}

function routeName(base) {
  return isEmbedRoute() ? `embed-${base}` : base
}

const activeVault = computed(() =>
  activeVaultId.value ? vaults.value.find((vault) => vault.id === activeVaultId.value) ?? null : null,
)

const prefersDark = usePrefersDark()
const activeVaultStyle = computed(() =>
  vaultThemeStyle(activeVault.value, { dark: prefersDark.value }),
)

const contextFolders = computed(() =>
  folders.value.filter((folder) => (folder.vault_id ?? null) === (activeVaultId.value ?? null)),
)

const contextNotes = computed(() =>
  notes.value.filter((note) => (note.vault_id ?? null) === (activeVaultId.value ?? null)),
)

const contextMindMaps = computed(() => {
  if (!mindMapEnabled.value) return []
  return mindMaps.value.filter((map) => (map.vaultId ?? null) === (activeVaultId.value ?? null))
})

const sidebarSelectedId = computed(() => selectedMindMapId.value || selectedNoteId.value)

const vaultSummaries = computed(() =>
  vaults.value.map((vault) => {
    const vaultFolders = folders.value.filter((folder) => folder.vault_id === vault.id)
    const vaultNotes = notes.value.filter((note) => note.vault_id === vault.id)
    return {
      ...vault,
      folderCount: vaultFolders.length,
      noteCount: vaultNotes.length,
    }
  }),
)

function normalizeViewMode(mode) {
  return mode === 'preview' ? 'preview' : 'edit'
}

const effectiveViewMode = computed(() => normalizeViewMode(viewMode.value))

const defaultViewMode = 'edit'

const MOBILE_NOTES_MQ = '(max-width: 900px)'
let mobileNotesMql = null

function syncMobileNotesLayout() {
  if (typeof window === 'undefined') return
  const mobile = window.matchMedia(MOBILE_NOTES_MQ).matches
  const becameMobile = mobile && !isMobileNotes.value
  isMobileNotes.value = mobile
  if (becameMobile) {
    sidebarCollapsed.value = true
  }
  if (viewMode.value === 'split') {
    viewMode.value = 'edit'
  }
}

function closeMobileDrawer() {
  if (isMobileNotes.value) sidebarCollapsed.value = true
}

const activeTabKey = computed(() => {
  if (isGraphView.value) return 'graph'
  if (mindMapOpen.value && selectedMindMapId.value) return `mindmap:${selectedMindMapId.value}`
  if (selectedNoteId.value) return `note:${selectedNoteId.value}`
  return ''
})

const tabItems = computed(() =>
  openTabs.value.map((tab) => {
    if (tab.type === 'graph') {
      return {
        ...tab,
        key: 'graph',
        label: activeVault.value ? `Vue · ${activeVault.value.name}` : 'Vue globale',
      }
    }
    if (tab.type === 'mindmap') {
      const live =
        mindMapOpen.value && tab.id === selectedMindMapId.value
          ? String(mindMapTitle.value ?? '').trim()
          : ''
      const fromList = mindMaps.value.find((map) => map.id === tab.id)?.titre
      return {
        ...tab,
        key: `mindmap:${tab.id}`,
        label: live || String(fromList || 'Mind Map').trim() || 'Mind Map',
      }
    }
    const fromDraft =
      tab.id === selectedNoteId.value && !isGraphView.value
        ? String(draftTitle.value ?? '').trim()
        : ''
    const fromList = notes.value.find((note) => note.id === tab.id)?.title
    const fromSession = noteSessions.value[tab.id]?.title
    return {
      ...tab,
      key: `note:${tab.id}`,
      label: fromDraft || String(fromSession || fromList || 'Note').trim() || 'Note',
    }
  }),
)

const promptOpen = ref(false)
const promptKind = ref('note') // note | folder | rename-folder | rename-note
const promptParentId = ref(null)
const promptTargetId = ref(null)
const promptValue = ref('')
const promptError = ref('')
const promptSubmitting = ref(false)

const confirmState = ref({
  open: false,
  title: 'Confirmation',
  message: '',
  confirmLabel: 'Confirmer',
  cancelLabel: 'Annuler',
  danger: false,
  resolve: null,
})

let saveTimer = null

/**
 * @param {{ title?: string, message: string, confirmLabel?: string, cancelLabel?: string, danger?: boolean }} options
 * @returns {Promise<boolean>}
 */
function askConfirm(options) {
  return new Promise((resolve) => {
    confirmState.value = {
      open: true,
      title: options.title || 'Confirmation',
      message: options.message || '',
      confirmLabel: options.confirmLabel || 'Confirmer',
      cancelLabel: options.cancelLabel || 'Annuler',
      danger: Boolean(options.danger),
      resolve,
    }
  })
}

function resolveConfirm(ok) {
  const resolve = confirmState.value.resolve
  confirmState.value = {
    ...confirmState.value,
    open: false,
    resolve: null,
  }
  resolve?.(Boolean(ok))
}

function isExtEnabled(extensionId) {
  return isNotesExtensionEnabled(extensionPrefs.value, extensionId)
}

const auteurEnabled = computed(() => isExtEnabled(AUTEUR_EXTENSION_ID))
const mindMapEnabled = computed(() => isExtEnabled('mind-map'))

const mindMapVisible = computed(() => {
  if (!mindMapOpen.value || !mindMapEnabled.value || !selectedMindMapId.value) return false
  const map = mindMaps.value.find((item) => item.id === selectedMindMapId.value)
  if (!map) return true
  return (map.vaultId ?? null) === (activeVaultId.value ?? null)
})

const auteurEnabledModules = computed(() =>
  Object.fromEntries(
    AUTEUR_MODULE_IDS.map((id) => [id, isExtEnabled(`auteur-${id}`)]),
  ),
)

const auteurNoteModulesEnabled = computed(() =>
  AUTEUR_NOTE_MODULES.some((m) => auteurEnabledModules.value[m.id]),
)

const auteurWorldModulesEnabled = computed(() =>
  AUTEUR_WORLD_MODULES.some((m) => auteurEnabledModules.value[m.id]),
)

const auteurNoteModulesForSelected = computed(() => {
  if (!selectedNote.value) return {}
  return Object.fromEntries(
    AUTEUR_NOTE_MODULES.map((m) => [
      m.id,
      Boolean(auteurEnabledModules.value[m.id]) &&
        !isNoteExcludedFromAuteurModule(auteurPrefs.value, m.id, selectedNote.value),
    ]),
  )
})

const selectedNoteExcludedFromAuteur = computed(() => {
  if (!selectedNote.value || !auteurNoteModulesEnabled.value) return false
  return !Object.values(auteurNoteModulesForSelected.value).some(Boolean)
})

const showAuteurNoteButton = computed(
  () =>
    auteurEnabled.value &&
    Boolean(selectedNote.value) &&
    Object.values(auteurNoteModulesForSelected.value).some(Boolean),
)

watch(auteurEnabled, (on) => {
  if (!on) {
    auteurWorkspaceOpen.value = false
    auteurSettingsOpen.value = false
    auteurWorldViewOpen.value = false
  }
})

async function openAuteurWorldView() {
  if (!auteurEnabled.value || !auteurWorldModulesEnabled.value) return
  auteurWorkspaceOpen.value = false
  mindMapOpen.value = false
  tocOpen.value = false
  auteurWorldViewOpen.value = true
  if (isGraphView.value) {
    await router.push({
      name: routeName(activeVaultId.value ? 'notes-vault' : 'notes'),
      params: activeVaultId.value ? { vaultId: activeVaultId.value } : {},
    })
  }
}

function closeAuteurWorldView() {
  auteurWorldViewOpen.value = false
}

watch(mindMapEnabled, (on) => {
  if (!on) {
    mindMapOpen.value = false
    selectedMindMapId.value = null
    mindMapTitle.value = ''
    mindMapSaveLabel.value = ''
    openTabs.value = openTabs.value.filter((tab) => tab.type !== 'mindmap')
    persistOpenTabs()
  }
})

function onMindMapTitleInput(event) {
  const value = event.target.value
  mindMapTitle.value = value
  if (selectedMindMapId.value) {
    mindMaps.value = mindMaps.value.map((map) =>
      map.id === selectedMindMapId.value ? { ...map, titre: value } : map,
    )
  }
  mindMapWorkspaceRef.value?.setMapTitle?.(value)
}

function onMindMapTitleUpdate(value) {
  mindMapTitle.value = value || ''
}

async function closeOpenMindMap() {
  if (!mindMapOpen.value && !selectedMindMapId.value) return
  await mindMapWorkspaceRef.value?.flushSave?.()
  mindMapOpen.value = false
  selectedMindMapId.value = null
  mindMapTitle.value = ''
  mindMapSaveLabel.value = ''
}

async function openMindMap(mapId, { openTab = true, newTab = false } = {}) {
  if (!mindMapEnabled.value || !mapId) return
  const listedMap = mindMaps.value.find((map) => map.id === mapId)
  if (listedMap && (listedMap.vaultId ?? null) !== (activeVaultId.value ?? null)) return
  const previousId = selectedNoteId.value || (mindMapOpen.value ? selectedMindMapId.value : null)
  const wasGraphView = isGraphView.value
  if (selectedNoteId.value && selectedNoteId.value !== mapId) {
    stashCurrentNoteSession()
    if (dirty.value) await flushSave()
  }
  if (mindMapOpen.value && selectedMindMapId.value && selectedMindMapId.value !== mapId) {
    await mindMapWorkspaceRef.value?.flushSave?.()
  }
  auteurWorkspaceOpen.value = false
  auteurWorldViewOpen.value = false
  tocOpen.value = false
  selectedNoteId.value = null
  selectedNote.value = null
  const listed = mindMaps.value.find((map) => map.id === mapId)
  mindMapTitle.value = listed?.titre || ''
  mindMapSaveLabel.value = ''
  selectedMindMapId.value = mapId
  mindMapOpen.value = true
  if (openTab) {
    ensureMindMapTab(mapId, {
      newTab,
      replaceId: newTab ? null : previousId,
      replaceGraph: !newTab && wasGraphView,
    })
  }
  closeMobileDrawer()
  const onNoteRoute = typeof route.params.noteId === 'string' && Boolean(route.params.noteId)
  if (isGraphView.value || onNoteRoute) {
    await router.push({
      name: routeName(activeVaultId.value ? 'notes-vault' : 'notes'),
      params: activeVaultId.value ? { vaultId: activeVaultId.value } : {},
    })
  }
}

async function closeMindMapView() {
  await mindMapWorkspaceRef.value?.flushSave?.()
  mindMapOpen.value = false
  selectedMindMapId.value = null
}

function onMindMapOpenNote(noteId) {
  mindMapOpen.value = false
  selectedMindMapId.value = null
  void selectNote(noteId)
}

function onMindMapUpdated(payload) {
  if (!payload?.id) return
  mindMaps.value = mindMaps.value.map((map) =>
    map.id === payload.id ? { ...map, titre: payload.titre || map.titre } : map,
  )
}

function closeSidebarMenu() {
  sidebarMenu.value = null
}

function openSidebarMenu(event, folderId = null) {
  if (!event) return
  event.preventDefault()
  sidebarMenu.value = {
    x: Math.min(event.clientX, window.innerWidth - 220),
    y: Math.min(event.clientY, window.innerHeight - 160),
    folderId: folderId ?? null,
  }
}

function onTreeFolderContextMenu({ folderId, event }) {
  openSidebarMenu(event, folderId)
}

function onSidebarContextMenu(event) {
  if (event.target?.closest?.('.notes-tree-node__row')) return
  openSidebarMenu(event, null)
}

const showNoteStatus = computed(() => isExtEnabled(NOTE_STATUS_TODOS_EXTENSION_ID))
const noteStatusOptions = NOTE_STATUS_OPTIONS

function updateExtensionPrefs(nextPrefs) {
  extensionPrefs.value = mergeNotesExtensionPrefs(nextPrefs)
  if (!userId.value) return
  void (async () => {
    try {
      extensionPrefs.value = await saveVaultExtensionPrefs(
        supabase,
        userId.value,
        activeVaultId.value,
        nextPrefs,
      )
    } catch (err) {
      console.error(err)
      errorMessage.value = err.message || 'Impossible d’enregistrer les extensions.'
    }
  })()
}

function onExtensionConfigure(extensionId) {
  if (extensionId === 'templates') {
    templateSettingsOpen.value = true
  }
  if (extensionId === AUTEUR_EXTENSION_ID) {
    auteurSettingsOpen.value = true
  }
}

async function onAuteurSettingsSave({ auteurPrefs: nextPrefs, extensionPrefs: nextExt }) {
  if (!userId.value) return
  try {
    auteurPrefs.value = await saveVaultAuteurPrefs(
      supabase,
      userId.value,
      activeVaultId.value,
      nextPrefs,
    )
    await updateExtensionPrefs(nextExt)
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible d’enregistrer les paramètres Auteur.'
  }
}

async function onAuteurWorldUpdate(nextWorld) {
  auteurWorld.value = mergeAuteurWorld(nextWorld)
  if (!userId.value) return
  try {
    auteurWorld.value = await saveVaultAuteurWorld(
      supabase,
      userId.value,
      activeVaultId.value,
      auteurWorld.value,
    )
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible d’enregistrer le monde Auteur.'
  }
}

let auteurLocateTimer = 0

function onAuteurJumpTo({ start, end }) {
  if (start == null) return
  viewMode.value = 'edit'
  nextTick(() => {
    const from = Number(start)
    const to = Number.isFinite(Number(end)) ? Number(end) : from
    focusEditorAtRange(from, to)
    const editor = editorEl.value
    if (!editor) return
    editor.classList.add('notes-page__editor--locate')
    window.clearTimeout(auteurLocateTimer)
    auteurLocateTimer = window.setTimeout(() => {
      editor.classList.remove('notes-page__editor--locate')
    }, 1800)
  })
}

function onAuteurReplaceWord({ from, to, start: at, end: toEnd }) {
  const editor = editorEl.value
  if (!editor || !from || to == null) return
  const value = editor.value
  const start = editor.selectionStart
  const end = editor.selectionEnd
  let next = value
  let caret = 0
  if (Number.isFinite(at) && Number.isFinite(toEnd) && value.slice(at, toEnd) === from) {
    next = value.slice(0, at) + to + value.slice(toEnd)
    caret = at
  } else if (start !== end && value.slice(start, end) === from) {
    next = value.slice(0, start) + to + value.slice(end)
    caret = start
  } else {
    const idx = value.indexOf(from)
    if (idx < 0) return
    next = value.slice(0, idx) + to + value.slice(idx + from.length)
    caret = idx
  }
  draftContent.value = next
  viewMode.value = 'edit'
  nextTick(() => {
    editor.focus()
    editor.setSelectionRange(caret, caret + to.length)
  })
}

function captureEditorSelection() {
  const editor = editorEl.value
  if (!editor) {
    editorSelectionText.value = ''
    return
  }
  const { selectionStart: a, selectionEnd: b, value } = editor
  editorSelectionText.value = a !== b ? value.slice(a, b) : ''
}

async function onTemplateSettingsSave(nextPrefs) {
  if (!userId.value) return
  try {
    templatePrefs.value = await saveVaultTemplatePrefs(
      supabase,
      userId.value,
      activeVaultId.value,
      nextPrefs,
    )
    if (nextPrefs.folder) {
      const existing = folders.value.some((folder) => folder.id === nextPrefs.folder.id)
      folders.value = existing
        ? folders.value.map((folder) =>
            folder.id === nextPrefs.folder.id ? nextPrefs.folder : folder,
          )
        : [...folders.value, nextPrefs.folder]
      const nextExpanded = new Set(expandedFolderIds.value)
      nextExpanded.add(nextPrefs.folder.id)
      expandedFolderIds.value = nextExpanded
    }
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible d’enregistrer les paramètres Templates.'
  }
}

function resolveInitialNoteContent({ title, folderId }) {
  if (!isExtEnabled('templates')) return ''
  return resolveTemplateContent(templatePrefs.value, contextNotes.value, { title, folderId })
}

async function createNoteFromContext({ title, folderId }) {
  const contentMd = resolveInitialNoteContent({ title, folderId })
  return createNote(supabase, userId.value, {
    title,
    contentMd,
    folderId,
    vaultId: activeVaultId.value,
  })
}

function tabsStorageKey(uid) {
  const vaultKey = activeVaultId.value ?? 'root'
  return `betterme-notes-open-tabs:${uid || 'anon'}:${vaultKey}`
}

function persistOpenTabs() {
  if (!userId.value) return
  try {
    localStorage.setItem(tabsStorageKey(userId.value), JSON.stringify(openTabs.value))
  } catch {
    // ignore
  }
}

function loadPersistedOpenTabs(uid) {
  try {
    const raw = localStorage.getItem(tabsStorageKey(uid))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (tab) =>
        tab &&
        (tab.type === 'graph' || tab.type === 'note' || tab.type === 'mindmap') &&
        typeof tab.id === 'string' &&
        tab.id,
    )
  } catch {
    return []
  }
}

function vaultsCollapsedStorageKey(uid) {
  return `betterme-notes-vaults-collapsed:${uid || 'anon'}`
}

function loadVaultsSectionCollapsed(uid) {
  try {
    return localStorage.getItem(vaultsCollapsedStorageKey(uid)) === '1'
  } catch {
    return false
  }
}

function persistVaultsSectionCollapsed() {
  if (!userId.value) return
  try {
    localStorage.setItem(
      vaultsCollapsedStorageKey(userId.value),
      vaultsSectionCollapsed.value ? '1' : '0',
    )
  } catch {
    // ignore
  }
}

function ensureNoteTab(noteId, { newTab = false, replaceId = null, replaceGraph = false } = {}) {
  if (!noteId) return
  if (openTabs.value.some((tab) => tab.type === 'note' && tab.id === noteId)) {
    persistOpenTabs()
    return
  }

  if (newTab) {
    openTabs.value = [...openTabs.value, { type: 'note', id: noteId }]
    persistOpenTabs()
    return
  }

  let replaceIdx = -1
  if (replaceGraph) {
    replaceIdx = openTabs.value.findIndex((tab) => tab.type === 'graph')
  }
  if (replaceIdx < 0 && replaceId) {
    replaceIdx = openTabs.value.findIndex(
      (tab) => (tab.type === 'note' || tab.type === 'mindmap') && tab.id === replaceId,
    )
  }

  if (replaceIdx >= 0) {
    const replaced = openTabs.value[replaceIdx]
    const next = [...openTabs.value]
    next[replaceIdx] = { type: 'note', id: noteId }
    openTabs.value = next
    if (replaced?.type === 'note' && replaced.id && replaced.id !== noteId) {
      const sessions = { ...noteSessions.value }
      delete sessions[replaced.id]
      noteSessions.value = sessions
    }
  } else {
    openTabs.value = [...openTabs.value, { type: 'note', id: noteId }]
  }
  persistOpenTabs()
}

function ensureMindMapTab(mapId, { newTab = false, replaceId = null, replaceGraph = false } = {}) {
  if (!mapId) return
  if (openTabs.value.some((tab) => tab.type === 'mindmap' && tab.id === mapId)) {
    persistOpenTabs()
    return
  }

  if (newTab) {
    openTabs.value = [...openTabs.value, { type: 'mindmap', id: mapId }]
    persistOpenTabs()
    return
  }

  let replaceIdx = -1
  if (replaceGraph) {
    replaceIdx = openTabs.value.findIndex((tab) => tab.type === 'graph')
  }
  if (replaceIdx < 0 && replaceId) {
    replaceIdx = openTabs.value.findIndex(
      (tab) =>
        (tab.type === 'note' || tab.type === 'mindmap') && tab.id === replaceId,
    )
  }

  if (replaceIdx >= 0) {
    const replaced = openTabs.value[replaceIdx]
    const next = [...openTabs.value]
    next[replaceIdx] = { type: 'mindmap', id: mapId }
    openTabs.value = next
    if (replaced?.type === 'note' && replaced.id && replaced.id !== mapId) {
      const sessions = { ...noteSessions.value }
      delete sessions[replaced.id]
      noteSessions.value = sessions
    }
  } else {
    openTabs.value = [...openTabs.value, { type: 'mindmap', id: mapId }]
  }
  persistOpenTabs()
}

function ensureGraphTab() {
  if (openTabs.value.some((tab) => tab.type === 'graph')) return
  openTabs.value = [...openTabs.value, { ...GRAPH_TAB }]
  persistOpenTabs()
}

function removeNoteTab(noteId) {
  openTabs.value = openTabs.value.filter((tab) => !(tab.type === 'note' && tab.id === noteId))
  persistOpenTabs()
}

function pruneOpenTabs(noteRows, mapRows = contextMindMaps.value) {
  const noteIds = new Set((noteRows ?? []).map((note) => note.id))
  const mapIds = new Set((mapRows ?? []).map((map) => map.id))
  openTabs.value = openTabs.value.filter(
    (tab) =>
      tab.type === 'graph' ||
      (tab.type === 'note' && noteIds.has(tab.id)) ||
      (tab.type === 'mindmap' && mapIds.has(tab.id)),
  )
  persistOpenTabs()
}

function pruneOpenTabsForContext() {
  pruneOpenTabs(contextNotes.value)
}

function stashCurrentNoteSession() {
  if (!selectedNoteId.value) return
  noteSessions.value = {
    ...noteSessions.value,
    [selectedNoteId.value]: {
      title: draftTitle.value,
      content: draftContent.value,
      folderId: draftFolderId.value,
      status: draftStatus.value,
      dirty: dirty.value,
      viewMode: viewMode.value,
      saveStatus: saveStatus.value,
      saveError: saveError.value,
    },
  }
}

function applyNoteToEditor(note) {
  const session = noteSessions.value[note.id]
  selectedNoteId.value = note.id
  selectedNote.value = note
  if (session) {
    draftTitle.value = session.title
    draftContent.value = session.content
    draftFolderId.value = session.folderId
    draftStatus.value = session.status ?? note.status ?? ''
    dirty.value = Boolean(session.dirty)
    viewMode.value = normalizeViewMode(session.viewMode || defaultViewMode)
    saveStatus.value = session.saveStatus || ''
    saveError.value = session.saveError || ''
  } else {
    draftTitle.value = note.title
    draftContent.value = note.content_md
    draftFolderId.value = note.folder_id
    draftStatus.value = note.status || ''
    dirty.value = false
    viewMode.value = defaultViewMode
    saveStatus.value = ''
    saveError.value = ''
  }
}

async function activateTab(tab) {
  if (!tab) return
  if (tab.type === 'graph') {
    await openGraphView()
    return
  }
  if (tab.type === 'mindmap') {
    await openMindMap(tab.id, { openTab: false })
    return
  }
  await selectNote(tab.id)
}

async function closeTab(tab) {
  if (!tab) return
  const key =
    tab.type === 'graph' ? 'graph' : tab.type === 'mindmap' ? `mindmap:${tab.id}` : `note:${tab.id}`
  const wasActive = activeTabKey.value === key
  const index = openTabs.value.findIndex((item) =>
    tab.type === 'graph'
      ? item.type === 'graph'
      : item.type === tab.type && item.id === tab.id,
  )

  if (wasActive && tab.type === 'note' && dirty.value) {
    await flushSave()
  }
  if (wasActive && tab.type === 'note') {
    stashCurrentNoteSession()
  }
  if (wasActive && tab.type === 'mindmap') {
    await mindMapWorkspaceRef.value?.flushSave?.()
  }

  openTabs.value = openTabs.value.filter((item) =>
    tab.type === 'graph' ? item.type !== 'graph' : !(item.type === tab.type && item.id === tab.id),
  )
  persistOpenTabs()

  if (wasActive && tab.type === 'mindmap') {
    mindMapOpen.value = false
    selectedMindMapId.value = null
    mindMapTitle.value = ''
    mindMapSaveLabel.value = ''
  }

  if (tab.type === 'note') {
    const nextSessions = { ...noteSessions.value }
    delete nextSessions[tab.id]
    noteSessions.value = nextSessions
  }

  if (!wasActive) return

  const fallback =
    openTabs.value[Math.min(Math.max(index, 0), openTabs.value.length - 1)] ?? openTabs.value[0] ?? null

  if (fallback) {
    await activateTab(fallback)
    return
  }

  clearSelection()
  await navigateToNotesHome()
}

async function navigateToNotesHome() {
  if (activeVaultId.value) {
    await router.replace({
      name: routeName('notes-vault'),
      params: { vaultId: activeVaultId.value },
    })
    return
  }
  await router.replace({ name: routeName('notes') })
}

const tree = computed(() =>
  buildNotesTree(contextFolders.value, contextNotes.value, null, contextMindMaps.value),
)

const filteredTree = computed(() => {
  if (!isExtEnabled('tree-search')) return tree.value
  const q = treeQuery.value.trim().toLowerCase()
  if (!q) return tree.value
  return filterTree(tree.value, q)
})

const showTreeSearch = computed(() => isExtEnabled('tree-search'))

const activeNoteHeadings = computed(() => {
  if (!selectedNote.value) return []
  return extractMarkdownHeadings(draftContent.value)
})

const activeNoteTocTree = computed(() => buildHeadingTree(activeNoteHeadings.value))

function toggleTableOfContents() {
  if (!selectedNote.value || isGraphView.value) return
  tocOpen.value = !tocOpen.value
  if (tocOpen.value && isMobileNotes.value) {
    sidebarCollapsed.value = false
  }
}

function closeTableOfContents() {
  tocOpen.value = false
}

function scrollEditorToHeadingLine(lineIndex) {
  const el = editorEl.value
  if (!el || lineIndex == null || lineIndex < 0) return

  const lines = String(el.value ?? '').split('\n')
  let pos = 0
  for (let i = 0; i < lineIndex && i < lines.length; i += 1) {
    pos += lines[i].length + 1
  }

  el.focus()
  el.setSelectionRange(pos, pos)

  const style = window.getComputedStyle(el)
  const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.4 || 20
  const paddingTop = Number.parseFloat(style.paddingTop) || 0
  el.scrollTop = Math.max(0, lineIndex * lineHeight - el.clientHeight * 0.25 + paddingTop)
}

/**
 * Place le curseur / la sélection sur une plage dans l’éditeur et scroll jusqu’à elle.
 * @param {number} start
 * @param {number} end
 */
function focusEditorAtRange(start, end) {
  const el = editorEl.value
  if (!el) return
  const text = String(el.value ?? '')
  const from = Math.max(0, Math.min(Number(start) || 0, text.length))
  const to = Math.max(from, Math.min(Number(end) || from, text.length))

  el.focus()
  el.setSelectionRange(from, to)

  const before = text.slice(0, from)
  const lineIndex = before.split('\n').length - 1
  const style = window.getComputedStyle(el)
  const lineHeight = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.4 || 20
  const paddingTop = Number.parseFloat(style.paddingTop) || 0
  el.scrollTop = Math.max(0, lineIndex * lineHeight - el.clientHeight * 0.3 + paddingTop)
}

/**
 * Ouvre une note et saute à une occurrence de recherche.
 * @param {{ noteId: string, start?: number, end?: number, query?: string }} payload
 */
async function openNoteAtSearchOccurrence(payload) {
  const noteId = payload?.noteId
  if (!noteId) return

  const query = String(payload.query ?? treeQuery.value ?? '').trim()
  await selectNote(noteId, { newTab: false })
  viewMode.value = 'edit'
  await nextTick()
  await nextTick()

  const hit =
    resolveSearchOccurrence(draftContent.value, query, payload.start) ||
    (Number.isFinite(payload.start) && Number.isFinite(payload.end)
      ? { start: payload.start, end: payload.end }
      : null)
  if (!hit) return
  focusEditorAtRange(hit.start, hit.end)

  if (isMobileNotes.value) {
    sidebarCollapsed.value = true
  }
}

async function goToNoteHeading(heading) {
  if (!heading?.id || !selectedNote.value) return

  if (effectiveViewMode.value === 'edit') {
    viewMode.value = 'preview'
  }

  await nextTick()
  scrollEditorToHeadingLine(heading.lineIndex)

  const preview = previewEl.value
  if (preview) {
    await nextTick()
    const target = preview.querySelector(`#${CSS.escape(heading.id)}`)
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  if (isMobileNotes.value) {
    tocOpen.value = false
    sidebarCollapsed.value = true
  }
}

watch(selectedNoteId, () => {
  tocOpen.value = false
})

watch(isGraphView, (open) => {
  if (open) tocOpen.value = false
})

const folderOptions = computed(() =>
  flattenFolderOptions(contextFolders.value).map((opt) => ({
    id: opt.id ?? '',
    label: opt.label,
  })),
)

const draftFolderSelect = computed({
  get: () => draftFolderId.value ?? '',
  set: (value) => {
    draftFolderId.value = value === '' || value == null ? null : value
  },
})

const renderedPreview = computed(() =>
  renderMarkdownToSafeHtml(draftContent.value, {
    notes: contextNotes.value,
    enableWikiLinks: isExtEnabled('wikilinks'),
    breaks: isExtEnabled('line-breaks'),
    enableHtmlWidgets: isExtEnabled('html-widgets'),
    enableTierLists: isExtEnabled('tier-lists'),
    enableCharts: isExtEnabled('charts'),
  }),
)

const previewWidgets = computed(() => renderedPreview.value.widgets)
const previewTierLists = computed(() => renderedPreview.value.tierLists ?? [])
const previewCharts = computed(() => renderedPreview.value.charts ?? [])

const previewHtml = computed(() => {
  let html = renderedPreview.value.html
  if (isExtEnabled('dictionary-hints') && dictionaryLookup.value.size) {
    html = annotateHtmlWithDictionary(html, dictionaryLookup.value)
  }
  return html
})

let unmountPreviewWidgets = /** @type {null | (() => void)} */ (null)
let unmountPreviewTierLists = /** @type {null | (() => void)} */ (null)
let unmountPreviewCharts = /** @type {null | (() => void)} */ (null)
/**
 * Évite de démonter les tier lists / charts quand on synchronise depuis le widget.
 * Reste true jusqu’au prochain cycle de watch (sinon le flush post remonte et vole le focus).
 */
let syncingTierListFromPreview = false
let syncingChartFromPreview = false
/** Après un remontage forcé, refocus l’input d’ajout si l’utilisateur était en train d’ajouter. */
let pendingTierListDraftFocus = false
const pdfExportBusy = ref(false)
const pdfExportError = ref('')

function remountPreviewWidgets() {
  if (unmountPreviewWidgets) {
    unmountPreviewWidgets()
    unmountPreviewWidgets = null
  }
  if (!previewEl.value || !isExtEnabled('html-widgets')) return
  unmountPreviewWidgets = mountNoteWidgets(previewEl.value, previewWidgets.value)
}

function remountPreviewTierLists() {
  if (unmountPreviewTierLists) {
    unmountPreviewTierLists()
    unmountPreviewTierLists = null
  }
  if (!previewEl.value || !isExtEnabled('tier-lists')) return
  const autofocusDraft = pendingTierListDraftFocus
  pendingTierListDraftFocus = false
  unmountPreviewTierLists = mountNoteTierLists(previewEl.value, previewTierLists.value, {
    theme: resolveTierListTheme(activeVaultStyle.value),
    readonly: false,
    autofocusDraft,
    onChange: (index, data) => {
      const active = typeof document !== 'undefined' ? document.activeElement : null
      pendingTierListDraftFocus = Boolean(
        active instanceof HTMLElement && active.classList.contains('notes-tierlist__input'),
      )
      syncingTierListFromPreview = true
      const result = replaceNoteTierListAt(draftContent.value, index, data)
      if (result.changed) {
        draftContent.value = result.content
        markDirty()
      }
    },
  })
}

function remountPreviewCharts() {
  if (unmountPreviewCharts) {
    unmountPreviewCharts()
    unmountPreviewCharts = null
  }
  if (!previewEl.value || !isExtEnabled('charts')) return
  unmountPreviewCharts = mountNoteCharts(previewEl.value, previewCharts.value, {
    readonly: false,
    onChange: (index, data) => {
      syncingChartFromPreview = true
      const result = replaceNoteChartAt(draftContent.value, index, data)
      if (result.changed) {
        draftContent.value = result.content
        markDirty()
      }
    },
  })
}

function remountPreviewInteractive() {
  remountPreviewWidgets()
  remountPreviewTierLists()
  remountPreviewCharts()
}

const dictionaryLookup = computed(() =>
  buildDictionaryLookup(dictionaryEntries.value, dictionaryAliases.value),
)

const dictionaryEntriesById = computed(() => {
  const map = new Map()
  for (const entry of dictionaryEntries.value) {
    map.set(entry.id, entry)
  }
  return map
})

const editorContextSelectionHit = computed(() => {
  if (!editorContextMenu.value?.word) return null
  return lookupDictionarySelection(editorContextMenu.value.word, dictionaryLookup.value)
})

const noteCountLabel = computed(() => {
  const n = contextNotes.value.length + contextMindMaps.value.length
  const f = contextFolders.value.length
  const parts = []
  if (activeVault.value) parts.push(activeVault.value.name)
  if (f) parts.push(`${f} dossier${f > 1 ? 's' : ''}`)
  parts.push(`${n} note${n > 1 ? 's' : ''}`)
  return parts.join(' · ')
})

const graphNotes = computed(() =>
  filterNotesForGraph(contextNotes.value, contextFolders.value, graphFilters.value),
)

function noteMatchesTreeQuery(node, query) {
  if (!query) return true
  if (String(node.title ?? '')
    .toLowerCase()
    .includes(query)) {
    return true
  }
  return String(node.content_md ?? '')
    .toLowerCase()
    .includes(query)
}

function filterTree(nodes, query) {
  const result = []
  for (const node of nodes) {
    if (node.type === 'folder') {
      const children = filterTree(node.children ?? [], query)
      if (node.name.toLowerCase().includes(query) || children.length) {
        result.push({ ...node, children })
      }
    } else if (noteMatchesTreeQuery(node, query)) {
      const snippets = extractNoteSearchSnippets(node.content_md, query, {
        limit: 3,
        radius: 36,
      })
      result.push({
        ...node,
        searchSnippets: snippets,
        titleMatch: String(node.title ?? '')
          .toLowerCase()
          .includes(query),
      })
    }
  }
  return result
}

function isFolderExpanded(id) {
  return expandedFolderIds.value.has(id)
}

function toggleFolder(id) {
  const next = new Set(expandedFolderIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expandedFolderIds.value = next
}

const hasContextFolders = computed(() => contextFolders.value.length > 0)

const allFoldersExpanded = computed(() => {
  const ids = contextFolders.value.map((folder) => folder.id)
  if (!ids.length) return false
  return ids.every((id) => expandedFolderIds.value.has(id))
})

function toggleAllFolders() {
  const ids = contextFolders.value.map((folder) => folder.id)
  if (!ids.length) return
  if (allFoldersExpanded.value) {
    expandedFolderIds.value = new Set()
    return
  }
  expandedFolderIds.value = new Set(ids)
}

function toggleVaultsSection() {
  vaultsSectionCollapsed.value = !vaultsSectionCollapsed.value
  persistVaultsSectionCollapsed()
}

function expandAncestorsOfNote(noteId) {
  const note = notes.value.find((n) => n.id === noteId)
  if (!note?.folder_id) return
  const next = new Set(expandedFolderIds.value)
  let folderId = note.folder_id
  while (folderId) {
    next.add(folderId)
    folderId = folders.value.find((f) => f.id === folderId)?.parent_id ?? null
  }
  expandedFolderIds.value = next
}

async function loadVaultPrefs() {
  if (!userId.value) return
  try {
    const [extensions, templates, filters, aPrefs, aWorld] = await Promise.all([
      loadVaultExtensionPrefs(supabase, userId.value, activeVaultId.value),
      loadVaultTemplatePrefs(supabase, userId.value, activeVaultId.value),
      loadNotesGraphFilters(supabase, userId.value),
      loadVaultAuteurPrefs(supabase, userId.value, activeVaultId.value),
      loadVaultAuteurWorld(supabase, userId.value, activeVaultId.value),
    ])
    extensionPrefs.value = extensions
    templatePrefs.value = templates
    graphFilters.value = filters
    auteurPrefs.value = mergeAuteurPrefs(aPrefs)
    auteurWorld.value = mergeAuteurWorld(aWorld)
  } catch (err) {
    console.error(err)
    extensionPrefs.value = createDefaultNotesExtensionPrefs()
    templatePrefs.value = createDefaultNoteTemplatePrefs()
    graphFilters.value = createDefaultNotesGraphFilters()
    auteurPrefs.value = createDefaultAuteurPrefs()
    auteurWorld.value = createDefaultAuteurWorld()
  }
}

async function onGraphFiltersUpdate(next) {
  graphFilters.value = next
  if (!userId.value) return
  try {
    graphFilters.value = await saveNotesGraphFilters(supabase, userId.value, next)
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible d’enregistrer les filtres de la vue globale.'
  }
}

async function openVault(vaultId, { syncRoute = true } = {}) {
  if (!vaultId) {
    await leaveVault({ syncRoute })
    return
  }
  const vault = vaults.value.find((item) => item.id === vaultId)
  if (!vault) return

  if (selectedNoteId.value) {
    stashCurrentNoteSession()
    if (dirty.value) await flushSave()
  }
  await closeOpenMindMap()

  activeVaultId.value = vaultId
  if (userId.value) {
    openTabs.value = loadPersistedOpenTabs(userId.value)
  }
  await loadVaultPrefs()
  pruneOpenTabsForContext()
  clearSelection()

  if (syncRoute) {
    await router.push({ name: routeName('notes-vault'), params: { vaultId } })
  }
  closeMobileDrawer()
}

async function leaveVault({ syncRoute = true } = {}) {
  if (selectedNoteId.value) {
    stashCurrentNoteSession()
    if (dirty.value) await flushSave()
  }
  await closeOpenMindMap()

  activeVaultId.value = null
  if (userId.value) {
    openTabs.value = loadPersistedOpenTabs(userId.value)
  }
  await loadVaultPrefs()
  pruneOpenTabsForContext()
  clearSelection()

  if (syncRoute) {
    await router.push({ name: routeName('notes') })
  }
  closeMobileDrawer()
}

async function onCreateVault(payload) {
  if (!userId.value) return
  try {
    const vault = await createNoteVault(supabase, userId.value, payload)
    const merged = {
      ...vault,
      icon: normalizeVaultIcon(payload.icon ?? vault.icon),
    }
    await ensureVaultSettings(supabase, userId.value, merged.id)
    vaults.value = [...vaults.value, merged]
    await openVault(merged.id)
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible de créer le coffre.'
  }
}

function openVaultThemeCreate() {
  vaultThemeModalMode.value = 'create'
  vaultThemeTarget.value = null
  vaultThemeModalOpen.value = true
}

function openVaultThemeEditor(vault) {
  if (!vault) return
  vaultThemeModalMode.value = 'edit'
  vaultThemeTarget.value = vault
  vaultThemeModalOpen.value = true
}

async function onSaveVaultTheme(payload) {
  if (!userId.value) return
  try {
    if (payload.vaultId) {
      const updated = await updateNoteVault(supabase, userId.value, payload.vaultId, payload)
      const merged = {
        ...updated,
        icon: normalizeVaultIcon(payload.icon ?? updated.icon),
      }
      vaults.value = vaults.value.map((item) => (item.id === merged.id ? merged : item))
    } else {
      await onCreateVault(payload)
    }
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible d’enregistrer le thème du coffre.'
  }
}

async function onDeleteVault(vaultId) {
  const vault = vaults.value.find((item) => item.id === vaultId)
  if (!vault || !userId.value) return
  const ok = await askConfirm({
    title: 'Supprimer le coffre',
    message: `Supprimer le coffre « ${vault.name} » et tout son contenu ?\nCette action est définitive.`,
    confirmLabel: 'Supprimer',
    danger: true,
  })
  if (!ok) return

  try {
    if (activeVaultId.value === vaultId) {
      await closeOpenMindMap()
      activeVaultId.value = null
      clearSelection()
    }
    await deleteNoteVault(supabase, userId.value, vaultId)
    await removeVaultSettings(supabase, userId.value, vaultId)
    vaults.value = vaults.value.filter((item) => item.id !== vaultId)
    const [folderRows, noteRows] = await Promise.all([
      listNoteFolders(supabase, userId.value),
      listNotes(supabase, userId.value),
    ])
    folders.value = folderRows
    notes.value = noteRows
    pruneOpenTabsForContext()
    if (!activeVaultId.value) {
      await router.push({ name: routeName('notes') })
    }
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Suppression du coffre impossible.'
  }
}

async function loadAll() {
  if (!userId.value) return
  isLoading.value = true
  errorMessage.value = ''
  try {
    await ensureMarkdownTutorial(supabase, userId.value)
    const [folderRows, noteRows, vaultRows] = await Promise.all([
      listNoteFolders(supabase, userId.value),
      listNotes(supabase, userId.value),
      listNoteVaults(supabase, userId.value),
    ])
    folders.value = folderRows
    notes.value = noteRows
    vaults.value = vaultRows
    try {
      mindMaps.value = await listMindMaps(supabase, userId.value)
    } catch (mindMapErr) {
      console.error(mindMapErr)
      mindMaps.value = []
    }

    try {
      await rolloverOverdueNoteTodos(supabase, userId.value)
      // Recharger les notes si le rollover a modifié des statuts / liens
      notes.value = await listNotes(supabase, userId.value)
    } catch (rolloverErr) {
      console.error('note todo rollover:', rolloverErr)
    }

    const routeVaultId =
      typeof route.params.vaultId === 'string' && route.params.vaultId
        ? route.params.vaultId
        : null
    if (routeVaultId && vaultRows.some((vault) => vault.id === routeVaultId)) {
      activeVaultId.value = routeVaultId
    } else if (routeVaultId) {
      activeVaultId.value = null
    }

    if (!openTabs.value.length) {
      openTabs.value = loadPersistedOpenTabs(userId.value)
    }

    const scopedNotes = noteRows.filter(
      (note) => (note.vault_id ?? null) === (activeVaultId.value ?? null),
    )
    pruneOpenTabs(scopedNotes)
    const ids = new Set(scopedNotes.map((n) => n.id))

    if (isGraphView.value) {
      ensureGraphTab()
      const keepId =
        (selectedNoteId.value && scopedNotes.some((n) => n.id === selectedNoteId.value)
          ? selectedNoteId.value
          : null) ||
        scopedNotes.find((n) => n.system_key === 'markdown-tutorial')?.id ||
        scopedNotes[0]?.id ||
        null
      if (keepId) await selectNote(keepId, { syncRoute: false, openTab: false })
      else clearSelection()
    } else {
      const routeNoteId = typeof route.params.noteId === 'string' ? route.params.noteId : null
      if (routeNoteId && noteRows.some((n) => n.id === routeNoteId)) {
        const note = noteRows.find((n) => n.id === routeNoteId)
        if ((note?.vault_id ?? null) !== (activeVaultId.value ?? null)) {
          activeVaultId.value = note?.vault_id ?? null
          await loadVaultPrefs()
          openTabs.value = loadPersistedOpenTabs(userId.value)
        }
        await selectNote(routeNoteId, { syncRoute: false })
      } else if (selectedNoteId.value && scopedNotes.some((n) => n.id === selectedNoteId.value)) {
        await selectNote(selectedNoteId.value, { syncRoute: false })
      } else if (
        openTabs.value.some(
          (tab) =>
            (tab.type === 'note' && ids.has(tab.id)) ||
            (tab.type === 'mindmap' && contextMindMaps.value.some((map) => map.id === tab.id)),
        )
      ) {
        const firstTab = openTabs.value.find(
          (tab) =>
            (tab.type === 'note' && ids.has(tab.id)) ||
            (tab.type === 'mindmap' && contextMindMaps.value.some((map) => map.id === tab.id)),
        )
        if (firstTab?.type === 'mindmap') await openMindMap(firstTab.id, { openTab: false })
        else if (firstTab) await selectNote(firstTab.id)
      } else {
        const tutorial = scopedNotes.find((n) => n.system_key === 'markdown-tutorial')
        const first =
          tutorial ?? scopedNotes.slice().sort((a, b) => a.title.localeCompare(b.title, 'fr'))[0]
        if (first) await selectNote(first.id)
        else clearSelection()
      }
    }
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible de charger les notes.'
    folders.value = []
    notes.value = []
    vaults.value = []
  } finally {
    isLoading.value = false
  }
}

function clearSelection() {
  selectedNoteId.value = null
  selectedNote.value = null
  draftTitle.value = ''
  draftContent.value = ''
  draftFolderId.value = null
  draftStatus.value = ''
  dirty.value = false
  saveStatus.value = ''
  saveError.value = ''
}

async function onDraftStatusChange() {
  if (!userId.value || !selectedNoteId.value || !showNoteStatus.value) return
  const previousStatus = selectedNote.value?.status || ''
  try {
    const base = {
      ...(selectedNote.value || {}),
      id: selectedNoteId.value,
      title: draftTitle.value,
      vault_id: selectedNote.value?.vault_id ?? activeVaultId.value,
      status: previousStatus,
      status_set_at: selectedNote.value?.status_set_at ?? null,
      todo_item_id: selectedNote.value?.todo_item_id ?? null,
    }
    const updated = await applyNoteStatusChange(
      supabase,
      userId.value,
      base,
      draftStatus.value,
    )
    selectedNote.value = updated
    draftStatus.value = updated.status || ''
    notes.value = notes.value.map((n) => (n.id === updated.id ? { ...n, ...updated } : n))
  } catch (err) {
    console.error(err)
    draftStatus.value = previousStatus
    errorMessage.value =
      err.message ||
      'Impossible de mettre à jour le statut. Vérifie scripts/migrate-notes-status-todos.sql.'
  }
}

async function selectNote(noteId, { syncRoute = true, openTab = true, newTab = false } = {}) {
  if (!noteId || !userId.value) return
  if (mindMaps.value.some((map) => map.id === noteId)) {
    await openMindMap(noteId, { newTab })
    return
  }
  auteurWorldViewOpen.value = false
  const previousMindMapId = mindMapOpen.value ? selectedMindMapId.value : null
  if (previousMindMapId) {
    await mindMapWorkspaceRef.value?.flushSave?.()
  }
  mindMapOpen.value = false
  selectedMindMapId.value = null
  mindMapTitle.value = ''
  mindMapSaveLabel.value = ''

  const listed = notes.value.find((note) => note.id === noteId)
  if (listed && (listed.vault_id ?? null) !== (activeVaultId.value ?? null)) {
    activeVaultId.value = listed.vault_id ?? null
    if (userId.value) openTabs.value = loadPersistedOpenTabs(userId.value)
    await loadVaultPrefs()
    pruneOpenTabsForContext()
  }

  const previousNoteId = selectedNoteId.value || previousMindMapId
  const wasGraphView = isGraphView.value

  if (selectedNoteId.value && selectedNoteId.value !== noteId) {
    stashCurrentNoteSession()
    if (dirty.value) await flushSave()
  }

  try {
    let note = await getNote(supabase, userId.value, noteId)
    if (!note) return

    try {
      const visibility = await loadDashboardVisibility(supabase, userId.value)
      const keepExcerptIds = Object.values(visibility?.pins || {})
        .filter((pin) => pin?.noteId === note.id)
        .map((pin) => pin?.excerptId)
        .filter(Boolean)
      const original = String(note.content_md ?? '')
      const cleaned = stripUnreferencedDashboardPinMarkers(original, keepExcerptIds)
      if (cleaned !== original) {
        note = await updateNote(supabase, userId.value, note.id, {
          contentMd: cleaned,
        })
        notes.value = notes.value.map((n) =>
          n.id === note.id ? { ...n, ...note } : n,
        )
        notifyNoteUpdated({
          noteId: note.id,
          title: note.title,
          contentMd: cleaned,
        })
      }
    } catch (healErr) {
      console.warn('heal dashboard pin markers:', healErr)
    }

    switchingTabs = true
    applyNoteToEditor(note)
    await nextTick()
    switchingTabs = false
    expandAncestorsOfNote(note.id)
    if (openTab) {
      ensureNoteTab(note.id, {
        newTab,
        replaceId: newTab ? null : previousNoteId,
        replaceGraph: !newTab && wasGraphView,
      })
    }
    if (syncRoute) {
      const onGraph = isGraphView.value
      if (activeVaultId.value) {
        const name = routeName('notes-vault-detail')
        if (onGraph || route.params.noteId !== note.id) {
          await router.push({
            name,
            params: { vaultId: activeVaultId.value, noteId: note.id },
          })
        }
      } else {
        const name = routeName('notes-detail')
        if (onGraph || route.params.noteId !== note.id) {
          await router.push({ name, params: { noteId: note.id } })
        }
      }
    }
    closeMobileDrawer()
  } catch (err) {
    switchingTabs = false
    console.error(err)
    saveError.value = err.message || 'Impossible d’ouvrir la note.'
  }
}

function onTreeSelectNote(noteId, event) {
  if (mindMaps.value.some((map) => map.id === noteId)) {
    const newTab = Boolean(event?.ctrlKey || event?.metaKey)
    void openMindMap(noteId, { newTab })
    return
  }
  const newTab = Boolean(event?.ctrlKey || event?.metaKey)
  void selectNote(noteId, { newTab })
}

/**
 * @param {{ noteId: string, start: number, end: number }} payload
 */
function onTreeSearchOccurrence(payload) {
  void openNoteAtSearchOccurrence({
    ...payload,
    query: treeQuery.value.trim(),
  })
}

function openNoteInNewTab(noteId) {
  closeEditorContextMenu()
  if (!noteId) return
  if (mindMaps.value.some((map) => map.id === noteId)) {
    void openMindMap(noteId, { newTab: true })
    return
  }
  void selectNote(noteId, { newTab: true })
}

async function openGraphView() {
  auteurWorldViewOpen.value = false
  auteurWorkspaceOpen.value = false
  if (mindMapOpen.value) {
    await mindMapWorkspaceRef.value?.flushSave?.()
  }
  mindMapOpen.value = false
  selectedMindMapId.value = null
  mindMapTitle.value = ''
  mindMapSaveLabel.value = ''
  if (selectedNoteId.value) {
    stashCurrentNoteSession()
    if (dirty.value) await flushSave()
  }
  ensureGraphTab()
  closeMobileDrawer()
  if (isGraphView.value) return
  if (activeVaultId.value) {
    await router.push({
      name: routeName('notes-vault-graph'),
      params: { vaultId: activeVaultId.value },
    })
    return
  }
  await router.push({ name: routeName('notes-graph') })
}

function markDirty() {
  dirty.value = true
  saveStatus.value = 'Modifications non enregistrées…'
  scheduleSave()
}

function scheduleSave() {
  if (!isExtEnabled('auto-save')) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    void flushSave()
  }, 700)
}

async function flushSave() {
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  if (!userId.value || !selectedNoteId.value || !dirty.value || isSaving.value) return

  const title = draftTitle.value.trim()
  if (!title) {
    saveError.value = 'Le titre ne peut pas être vide.'
    return
  }

  isSaving.value = true
  saveError.value = ''
  saveStatus.value = 'Enregistrement…'
  setMutationInProgress(true)
  try {
    const updated = await updateNote(supabase, userId.value, selectedNoteId.value, {
      title,
      contentMd: draftContent.value,
      folderId: draftFolderId.value,
    })
    selectedNote.value = updated
    notes.value = notes.value.map((n) => (n.id === updated.id ? { ...n, ...updated } : n))
    dirty.value = false
    saveStatus.value = 'Enregistré'
    noteSessions.value = {
      ...noteSessions.value,
      [updated.id]: {
        title: draftTitle.value,
        content: draftContent.value,
        folderId: draftFolderId.value,
        status: draftStatus.value,
        dirty: false,
        viewMode: viewMode.value,
        saveStatus: 'Enregistré',
        saveError: '',
      },
    }
    if (showNoteStatus.value) {
      try {
        await syncLinkedTodoTitle(supabase, userId.value, {
          ...updated,
          title,
          status: draftStatus.value || updated.status,
        })
      } catch (syncErr) {
        console.error(syncErr)
      }
    }
    notifyNoteUpdated({
      noteId: updated.id,
      title,
      contentMd: draftContent.value,
    })
  } catch (err) {
    console.error(err)
    saveError.value = err.message || 'Échec de l’enregistrement.'
    saveStatus.value = ''
  } finally {
    isSaving.value = false
    setMutationInProgress(false)
  }
}

function openPrompt(kind, { parentId = null, targetId = null, initial = '' } = {}) {
  promptKind.value = kind
  promptParentId.value = parentId
  promptTargetId.value = targetId
  promptValue.value = initial
  promptError.value = ''
  promptSubmitting.value = false
  promptOpen.value = true
}

function closePrompt(force = false) {
  if (!force && promptSubmitting.value) return
  promptOpen.value = false
  promptValue.value = ''
  promptError.value = ''
  if (!force) promptSubmitting.value = false
}

function siblingFolderExists(name, parentId, ignoreId = null) {
  const key = String(name ?? '').trim().toLowerCase()
  const parent = parentId ?? null
  const vault = activeVaultId.value ?? null
  return folders.value.some((folder) => {
    if (ignoreId && folder.id === ignoreId) return false
    if ((folder.parent_id ?? null) !== parent) return false
    if ((folder.vault_id ?? null) !== vault) return false
    return folder.name.trim().toLowerCase() === key
  })
}

const promptTitle = computed(() => {
  switch (promptKind.value) {
    case 'folder':
      return 'Nouveau dossier'
    case 'note':
      return 'Nouvelle note'
    case 'mindmap':
      return 'Nouvelle Mind Map'
    case 'rename-folder':
      return 'Renommer le dossier'
    case 'rename-note':
      return 'Renommer la note'
    case 'rename-mindmap':
      return 'Renommer la Mind Map'
    default:
      return 'Saisie'
  }
})

async function submitPrompt() {
  if (promptSubmitting.value) return
  if (!userId.value) {
    promptError.value = 'Session introuvable. Recharge la page puis réessaie.'
    return
  }
  const value = promptValue.value.trim()
  if (!value) {
    promptError.value = 'Ce champ est requis.'
    return
  }

  promptSubmitting.value = true
  promptError.value = ''
  setMutationInProgress(true)

  try {
    // Réveille la session si l’app sort d’arrière-plan (évite un create “muet”).
    try {
      await withTimeout(supabase.auth.getSession(), 4_000, 'Session lente')
    } catch {
      /* continue — le create a son propre timeout */
    }

    if (promptKind.value === 'folder') {
      if (siblingFolderExists(value, promptParentId.value)) {
        promptError.value = 'Un dossier porte déjà ce nom ici.'
        return
      }
      const folder = await withTimeout(
        createNoteFolder(supabase, userId.value, {
          name: value,
          parentId: promptParentId.value,
          vaultId: activeVaultId.value,
        }),
        25_000,
        'Création trop longue. Réessaie.',
      )
      folders.value = [...folders.value, folder]
      if (promptParentId.value) {
        const next = new Set(expandedFolderIds.value)
        next.add(promptParentId.value)
        expandedFolderIds.value = next
      }
    } else if (promptKind.value === 'note') {
      const note = await withTimeout(
        createNoteFromContext({
          title: value,
          folderId: promptParentId.value,
        }),
        25_000,
        'Création trop longue. Réessaie.',
      )
      notes.value = [...notes.value, note]
      closePrompt(true)
      await selectNote(note.id)
      return
    } else if (promptKind.value === 'mindmap') {
      const map = await withTimeout(
        createMindMap(supabase, userId.value, {
          titre: value,
          folderId: promptParentId.value,
          vaultId: activeVaultId.value,
        }),
        25_000,
        'Création trop longue. Réessaie.',
      )
      mindMaps.value = [
        {
          id: map.id,
          titre: map.titre,
          folderId: map.folderId,
          vaultId: map.vaultId,
          isPinned: Boolean(map.isPinned),
          createdAt: map.createdAt,
          updatedAt: map.updatedAt,
        },
        ...mindMaps.value,
      ]
      if (promptParentId.value) {
        const next = new Set(expandedFolderIds.value)
        next.add(promptParentId.value)
        expandedFolderIds.value = next
      }
      closePrompt(true)
      await openMindMap(map.id)
      return
    } else if (promptKind.value === 'rename-folder' && promptTargetId.value) {
      const current = folders.value.find((folder) => folder.id === promptTargetId.value)
      if (siblingFolderExists(value, current?.parent_id ?? null, promptTargetId.value)) {
        promptError.value = 'Un dossier porte déjà ce nom ici.'
        return
      }
      const folder = await withTimeout(
        updateNoteFolder(supabase, userId.value, promptTargetId.value, {
          name: value,
        }),
        25_000,
        'Renommage trop long. Réessaie.',
      )
      folders.value = folders.value.map((f) => (f.id === folder.id ? folder : f))
    } else if (promptKind.value === 'rename-note' && promptTargetId.value) {
      const note = await withTimeout(
        updateNote(supabase, userId.value, promptTargetId.value, { title: value }),
        25_000,
        'Renommage trop long. Réessaie.',
      )
      notes.value = notes.value.map((n) => (n.id === note.id ? note : n))
      if (selectedNoteId.value === note.id) {
        draftTitle.value = note.title
        selectedNote.value = note
      }
    } else if (promptKind.value === 'rename-mindmap' && promptTargetId.value) {
      const map = await withTimeout(
        updateMindMap(supabase, userId.value, promptTargetId.value, { titre: value }),
        25_000,
        'Renommage trop long. Réessaie.',
      )
      mindMaps.value = mindMaps.value.map((item) =>
        item.id === map.id ? { ...item, titre: map.titre } : item,
      )
      if (selectedMindMapId.value === map.id) {
        mindMapTitle.value = map.titre
        mindMapWorkspaceRef.value?.setMapTitle?.(map.titre)
      }
    } else {
      promptError.value = 'Action inconnue.'
      return
    }
    closePrompt(true)
  } catch (err) {
    console.error(err)
    promptError.value = err.message || 'Action impossible.'
  } finally {
    promptSubmitting.value = false
    setMutationInProgress(false)
  }
}

async function onDeleteNote(noteId) {
  const mindMap = mindMaps.value.find((item) => item.id === noteId)
  if (mindMap && userId.value) {
    const ok = await askConfirm({
      title: 'Supprimer la Mind Map',
      message: `Supprimer la Mind Map « ${mindMap.titre} » ?\nCette action est définitive.`,
      confirmLabel: 'Supprimer',
      danger: true,
    })
    if (!ok) return
    try {
      await mindMapWorkspaceRef.value?.flushSave?.()
      await deleteMindMap(supabase, userId.value, noteId)
      mindMaps.value = mindMaps.value.filter((item) => item.id !== noteId)
      const wasSelected = selectedMindMapId.value === noteId || activeTabKey.value === `mindmap:${noteId}`
      const tabIndex = openTabs.value.findIndex((tab) => tab.type === 'mindmap' && tab.id === noteId)
      openTabs.value = openTabs.value.filter((tab) => !(tab.type === 'mindmap' && tab.id === noteId))
      persistOpenTabs()
      if (selectedMindMapId.value === noteId) {
        mindMapOpen.value = false
        selectedMindMapId.value = null
        mindMapTitle.value = ''
        mindMapSaveLabel.value = ''
      }
      if (wasSelected) {
        const fallback =
          openTabs.value[Math.min(Math.max(tabIndex, 0), openTabs.value.length - 1)] ??
          openTabs.value[0] ??
          null
        if (fallback) await activateTab(fallback)
      }
    } catch (err) {
      console.error(err)
      errorMessage.value = err.message || 'Impossible de supprimer la Mind Map.'
    }
    return
  }
  const note = notes.value.find((n) => n.id === noteId)
  if (!note || !userId.value) return
  const ok = await askConfirm({
    title: 'Supprimer la note',
    message: `Supprimer la note « ${note.title} » ?\nCette action est définitive.`,
    confirmLabel: 'Supprimer',
    danger: true,
  })
  if (!ok) return

  try {
    await flushSave()
    await deleteNote(supabase, userId.value, noteId, note)
    notes.value = notes.value.filter((n) => n.id !== noteId)
    const nextSessions = { ...noteSessions.value }
    delete nextSessions[noteId]
    noteSessions.value = nextSessions

    const wasSelected = selectedNoteId.value === noteId || activeTabKey.value === `note:${noteId}`
    const tabIndex = openTabs.value.findIndex((tab) => tab.type === 'note' && tab.id === noteId)
    removeNoteTab(noteId)

    if (wasSelected) {
      const fallback =
        openTabs.value[Math.min(Math.max(tabIndex, 0), openTabs.value.length - 1)] ??
        openTabs.value[0] ??
        null
      if (fallback) {
        await activateTab(fallback)
      } else {
        clearSelection()
        await navigateToNotesHome()
      }
    }
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Suppression impossible.'
  }
}

async function onDeleteFolder(folderId) {
  const folder = folders.value.find((f) => f.id === folderId)
  if (!folder || !userId.value) return
  const ok = await askConfirm({
    title: 'Supprimer le dossier',
    message: `Supprimer le dossier « ${folder.name} » et tout son contenu (sous-dossiers et notes) ?\nCette action est définitive.`,
    confirmLabel: 'Supprimer',
    danger: true,
  })
  if (!ok) return

  try {
    const selectedId = selectedNoteId.value
    const wasOnGraph = isGraphView.value
    await deleteNoteFolder(supabase, userId.value, folderId)
    const [folderRows, noteRows] = await Promise.all([
      listNoteFolders(supabase, userId.value),
      listNotes(supabase, userId.value),
    ])
    folders.value = folderRows
    notes.value = noteRows
    try {
      mindMaps.value = await listMindMaps(supabase, userId.value)
    } catch (mindMapErr) {
      console.error(mindMapErr)
    }
    const selectedMapGone =
      Boolean(selectedMindMapId.value) &&
      !mindMaps.value.some((map) => map.id === selectedMindMapId.value)
    if (selectedMapGone) {
      mindMapOpen.value = false
      selectedMindMapId.value = null
      mindMapTitle.value = ''
      mindMapSaveLabel.value = ''
    }
    pruneOpenTabs(noteRows)
    if (selectedMapGone) {
      const fallback = openTabs.value[0] ?? null
      if (fallback) await activateTab(fallback)
      else {
        clearSelection()
        await navigateToNotesHome()
      }
    }

    const survivingSessions = { ...noteSessions.value }
    for (const id of Object.keys(survivingSessions)) {
      if (!noteRows.some((n) => n.id === id)) delete survivingSessions[id]
    }
    noteSessions.value = survivingSessions

    if (wasOnGraph) {
      ensureGraphTab()
      return
    }

    if (selectedId && !noteRows.some((n) => n.id === selectedId)) {
      const fallback = openTabs.value[0] ?? null
      if (fallback) {
        await activateTab(fallback)
      } else {
        clearSelection()
        await navigateToNotesHome()
      }
    }
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Suppression du dossier impossible.'
  }
}

async function onMoveNoteFolder() {
  markDirty()
  await flushSave()
}

/**
 * Déplace une note vers un dossier (null = racine du coffre courant).
 * @param {string} noteId
 * @param {string | null} folderId
 */
async function moveNoteToFolder(noteId, folderId = null) {
  if (!userId.value || !noteId) return
  const mindMap = mindMaps.value.find((item) => item.id === noteId)
  if (mindMap) {
    const nextFolderId = folderId || null
    if ((mindMap.folderId ?? null) === nextFolderId) return
    if (nextFolderId) {
      const folder = folders.value.find((item) => item.id === nextFolderId)
      if (!folder) return
      if ((folder.vault_id ?? null) !== (mindMap.vaultId ?? null)) {
        errorMessage.value = 'Impossible de déplacer une Mind Map vers un autre coffre.'
        return
      }
    }
    try {
      const updated = await updateMindMap(supabase, userId.value, noteId, { folderId: nextFolderId })
      mindMaps.value = mindMaps.value.map((item) =>
        item.id === noteId ? { ...item, folderId: updated.folderId } : item,
      )
    } catch (err) {
      console.error(err)
      errorMessage.value = err.message || 'Impossible de déplacer la Mind Map.'
    }
    return
  }
  const note = notes.value.find((item) => item.id === noteId)
  if (!note) return

  const nextFolderId = folderId || null
  if ((note.folder_id ?? null) === nextFolderId) return

  if (nextFolderId) {
    const folder = folders.value.find((item) => item.id === nextFolderId)
    if (!folder) return
    if ((folder.vault_id ?? null) !== (note.vault_id ?? null)) {
      errorMessage.value = 'Impossible de déplacer une note vers un autre coffre.'
      return
    }
  }

  try {
    if (selectedNoteId.value === noteId && !isGraphView.value) {
      draftFolderId.value = nextFolderId
      if (nextFolderId) {
        const next = new Set(expandedFolderIds.value)
        next.add(nextFolderId)
        expandedFolderIds.value = next
      }
      return
    }

    const updated = await updateNote(supabase, userId.value, noteId, {
      folderId: nextFolderId,
    })
    notes.value = notes.value.map((item) =>
      item.id === updated.id ? { ...item, ...updated } : item,
    )
    if (noteSessions.value[noteId]) {
      noteSessions.value = {
        ...noteSessions.value,
        [noteId]: {
          ...noteSessions.value[noteId],
          folderId: nextFolderId,
        },
      }
    }
    if (nextFolderId) {
      const next = new Set(expandedFolderIds.value)
      next.add(nextFolderId)
      expandedFolderIds.value = next
    }
    showDashboardPinMessage('Note déplacée.')
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible de déplacer la note.'
  }
}

function onTreeMoveNote({ noteId, folderId }) {
  void moveNoteToFolder(noteId, folderId ?? null)
}

/**
 * Épingle / désépingle une note (tri en haut du dossier).
 * @param {string} noteId
 */
async function toggleNotePinned(noteId) {
  if (!userId.value || !noteId) return
  const mindMap = mindMaps.value.find((item) => item.id === noteId)
  if (mindMap) {
    const nextPinned = !mindMap.isPinned
    try {
      const updated = await updateMindMap(supabase, userId.value, noteId, { isPinned: nextPinned })
      mindMaps.value = mindMaps.value.map((item) =>
        item.id === noteId ? { ...item, isPinned: Boolean(updated.isPinned) } : item,
      )
    } catch (err) {
      console.error(err)
      errorMessage.value = err.message || 'Impossible de modifier l’épingle.'
    }
    return
  }
  const note = notes.value.find((item) => item.id === noteId)
  if (!note) return
  const nextPinned = !note.is_pinned
  try {
    const updated = await updateNote(supabase, userId.value, noteId, { isPinned: nextPinned })
    notes.value = notes.value.map((item) => (item.id === noteId ? updated : item))
    if (selectedNote.value?.id === noteId) {
      selectedNote.value = updated
    }
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible de modifier l’épingle.'
  }
}

function onTreeRootDragOver(event) {
  if (!event?.dataTransfer) return
  const types = [...(event.dataTransfer.types || [])]
  const hasFiles = types.includes('Files')
  const hasNote = types.includes(NOTE_DND_MIME) || types.includes('text/plain')
  if (!hasFiles && !hasNote) return
  // Laisser les dossiers gérer leur propre zone ; racine = zones vides uniquement
  if (event.target instanceof Element && event.target.closest('.notes-tree-node__row')) {
    treeRootDropActive.value = false
    treeRootDropFiles.value = false
    return
  }
  event.preventDefault()
  const fileDrop = hasFiles && !types.includes(NOTE_DND_MIME)
  event.dataTransfer.dropEffect = fileDrop ? 'copy' : 'move'
  treeRootDropActive.value = true
  treeRootDropFiles.value = fileDrop
}

function onTreeRootDragLeave(event) {
  const related = event.relatedTarget
  if (related instanceof Node && event.currentTarget?.contains?.(related)) return
  treeRootDropActive.value = false
  treeRootDropFiles.value = false
}

function onTreeRootDrop(event) {
  treeRootDropActive.value = false
  treeRootDropFiles.value = false
  if (!event?.dataTransfer) return
  event.preventDefault()
  const types = [...(event.dataTransfer.types || [])]
  if (types.includes('Files')) {
    void importImageFiles([...(event.dataTransfer.files || [])], null)
    return
  }
  const noteId =
    event.dataTransfer.getData(NOTE_DND_MIME) || event.dataTransfer.getData('text/plain')
  if (!noteId) return
  void moveNoteToFolder(noteId, null)
}

function imageTitleFromFile(file) {
  const raw = String(file?.name || '').replace(/\.[^.]+$/, '').trim()
  const generic = !raw || /^(image|img|capture|screenshot|pasted-image)$/i.test(raw)
  if (!generic) return raw
  const stamp = new Date().toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
  return `Capture ${stamp}`
}

function uniqueImageTitle(file, folderId) {
  const base = imageTitleFromFile(file)
  const parent = folderId ?? null
  const vault = activeVaultId.value ?? null
  const taken = new Set(
    notes.value
      .filter(
        (note) =>
          (note.folder_id ?? null) === parent && (note.vault_id ?? null) === vault,
      )
      .map((note) => note.title.trim().toLowerCase()),
  )
  if (!taken.has(base.toLowerCase())) return base
  let index = 2
  let candidate = `${base} (${index})`
  while (taken.has(candidate.toLowerCase())) {
    index += 1
    candidate = `${base} (${index})`
  }
  return candidate
}

function openImageFilePicker() {
  imageFileInput.value?.click()
}

function onImageFileInput(event) {
  const input = event.target
  const files = [...(input?.files || [])]
  if (input) input.value = ''
  const folderId = selectedNote.value?.folder_id ?? null
  void importImageFiles(files, folderId)
}

function onTreeImportImages({ folderId, files }) {
  void importImageFiles(files, folderId ?? null)
}

async function importImageFiles(fileList, folderId) {
  if (!userId.value || imageImporting.value) return
  const incoming = [...(fileList || [])]
  const files = incoming.filter(isJpegOrPngFile)
  if (!files.length) {
    errorMessage.value = incoming.length
      ? 'Seuls les fichiers JPG et PNG peuvent être enregistrés ici.'
      : 'Choisis des images JPG ou PNG.'
    return
  }

  imageImporting.value = true
  errorMessage.value = ''
  setMutationInProgress(true)
  let lastId = null
  const rejected = incoming.length - files.length

  try {
    for (const file of files) {
      const title = uniqueImageTitle(file, folderId)
      const created = await createNote(supabase, userId.value, {
        title,
        contentMd: '',
        folderId,
        vaultId: activeVaultId.value,
      })
      try {
        const { markdown } = await uploadNoteImage(supabase, userId.value, created.id, file)
        const updated = await updateNote(supabase, userId.value, created.id, {
          contentMd: markdown,
        })
        notes.value = [...notes.value.filter((note) => note.id !== created.id), updated]
        lastId = updated.id
      } catch (uploadErr) {
        notes.value = notes.value.filter((note) => note.id !== created.id)
        try {
          await deleteNote(supabase, userId.value, created.id, created)
        } catch (cleanupErr) {
          console.error(cleanupErr)
        }
        throw uploadErr
      }
    }

    if (folderId) {
      const next = new Set(expandedFolderIds.value)
      next.add(folderId)
      expandedFolderIds.value = next
    }
    if (lastId) await selectNote(lastId)
    if (rejected > 0) {
      errorMessage.value = `${rejected} fichier${rejected > 1 ? 's' : ''} ignoré${rejected > 1 ? 's' : ''} : seuls JPG et PNG sont acceptés.`
    }
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible d’enregistrer l’image.'
  } finally {
    imageImporting.value = false
    setMutationInProgress(false)
  }
}

function canFormatEditorSelection() {
  const menu = editorContextMenu.value
  if (!menu || menu.source !== 'editor') return false
  if (!String(menu.selectedText ?? '').trim()) return false
  return Number.isFinite(menu.selectionStart) && Number.isFinite(menu.selectionEnd)
}

function editorSelectionHasHighlight() {
  const menu = editorContextMenu.value
  if (!canFormatEditorSelection() || !menu) return false
  return selectionHasHighlight(draftContent.value, menu.selectionStart, menu.selectionEnd)
}

function restoreEditorSelection() {
  const menu = editorContextMenu.value
  const editor = editorEl.value
  if (!editor || !menu) return
  if (!Number.isFinite(menu.selectionStart) || !Number.isFinite(menu.selectionEnd)) return
  editor.focus()
  editor.setSelectionRange(menu.selectionStart, menu.selectionEnd)
}

function applyContentMutation(result, { close = true } = {}) {
  if (!result?.changed && result?.content === draftContent.value) {
    if (close) closeEditorContextMenu()
    return
  }
  draftContent.value = result.content
  markDirty()
  if (close) closeEditorContextMenu()
  void nextTick(() => {
    const editor = editorEl.value
    if (!editor) return
    editor.focus()
    editor.setSelectionRange(result.selectionStart, result.selectionEnd)
  })
}

function applyEditorSelectionFormat(kind, color = '') {
  const menu = editorContextMenu.value
  if (!canFormatEditorSelection() || !menu) return
  const result = formatNoteSelection(
    draftContent.value,
    menu.selectionStart,
    menu.selectionEnd,
    kind,
    color,
  )
  if (!result.changed) {
    closeEditorContextMenu()
    return
  }
  if (color && (kind === 'color' || kind === 'highlight')) {
    rememberRecentTextColor(color)
  }
  applyContentMutation(result)
}

function applyEditorBlockFormat(kind) {
  const menu = editorContextMenu.value
  if (!menu || menu.source !== 'editor') return
  if (!Number.isFinite(menu.selectionStart) || !Number.isFinite(menu.selectionEnd)) return
  const result = applyBlockFormat(
    draftContent.value,
    menu.selectionStart,
    menu.selectionEnd,
    kind,
  )
  applyContentMutation(result)
}

function applyEditorInsert(kind) {
  const menu = editorContextMenu.value
  if (!menu || menu.source !== 'editor') return
  const start = Number.isFinite(menu.selectionStart) ? menu.selectionStart : draftContent.value.length
  const end = Number.isFinite(menu.selectionEnd) ? menu.selectionEnd : start
  let insertion = ''
  let caret = null
  if (kind === 'hr') {
    insertion = '\n\n---\n\n'
  } else if (kind === 'code') {
    const selected = String(menu.selectedText ?? '')
    if (selected) {
      insertion = `\`\`\`\n${selected}\n\`\`\``
    } else {
      insertion = '```\n\n```'
      caret = 4
    }
  } else if (kind === 'table') {
    insertion = '\n\n| Colonne | Colonne |\n| --- | --- |\n|  |  |\n\n'
  } else {
    return
  }
  applyContentMutation(insertAtSelection(draftContent.value, start, end, insertion, caret))
}

/**
 * Insère une TierList (fence ```tierlist) et bascule en aperçu pour l’édition visuelle.
 */
function insertTierListFromContextMenu() {
  if (!isExtEnabled('tier-lists') || !selectedNoteId.value) return
  const menu = editorContextMenu.value
  closeEditorContextMenu()

  const data = createDefaultTierList()
  const selected = String(menu?.selectedText ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  if (selected.length) {
    data.pool = selected.map((label) => createTierListItem(label)).filter(Boolean)
  }

  const editor = editorEl.value
  if (
    editor &&
    menu?.source === 'editor' &&
    Number.isFinite(menu.selectionStart)
  ) {
    const start = menu.selectionStart
    const end = Number.isFinite(menu.selectionEnd) ? menu.selectionEnd : start
    editor.focus()
    editor.setSelectionRange(start, end)
  }

  insertMarkdownAtCursor(buildTierListFence(data))
  viewMode.value = 'preview'
}

/**
 * Insère un graphique (fence ```chart) et bascule en aperçu pour l’édition visuelle.
 */
function insertChartFromContextMenu() {
  if (!isExtEnabled('charts') || !selectedNoteId.value) return
  const menu = editorContextMenu.value
  closeEditorContextMenu()

  const editor = editorEl.value
  if (
    editor &&
    menu?.source === 'editor' &&
    Number.isFinite(menu.selectionStart)
  ) {
    const start = menu.selectionStart
    const end = Number.isFinite(menu.selectionEnd) ? menu.selectionEnd : start
    editor.focus()
    editor.setSelectionRange(start, end)
  }

  insertMarkdownAtCursor(buildNoteChartFence(createDefaultNoteChart()))
  viewMode.value = 'preview'
}

async function onExportNotePdf() {
  if (!selectedNote.value || pdfExportBusy.value) return
  pdfExportBusy.value = true
  pdfExportError.value = ''
  // Snapshot synchrone (pas besoin d’attendre la sauvegarde pour l’export)
  const snapshot = {
    title: draftTitle.value || selectedNote.value.title || 'Note',
    markdown: draftContent.value,
    notes: contextNotes.value,
    enableWikiLinks: isExtEnabled('wikilinks'),
    breaks: isExtEnabled('line-breaks'),
    enableHtmlWidgets: isExtEnabled('html-widgets'),
    enableTierLists: isExtEnabled('tier-lists'),
    enableCharts: isExtEnabled('charts'),
    vaultStyle: activeVaultStyle.value,
  }
  try {
    // Sauvegarde en parallèle : l’export PDF n’utilise plus de pop-up
    const savePromise = dirty.value ? flushSave() : Promise.resolve()
    await exportNoteAsPdf(snapshot)
    await savePromise
  } catch (error) {
    pdfExportError.value =
      error instanceof Error ? error.message : 'Impossible d’exporter la note en PDF.'
  } finally {
    pdfExportBusy.value = false
  }
}

function onContextWikiLink() {
  applyEditorSelectionFormat('wiki')
}

function onContextExternalLink() {
  const menu = editorContextMenu.value
  if (!canFormatEditorSelection() || !menu) return
  const url = window.prompt('URL du lien externe :', 'https://')
  if (url == null) return
  const trimmed = String(url).trim()
  if (!trimmed) return
  applyEditorSelectionFormat('link', trimmed)
}

function onContextSearchSelection() {
  const text = String(editorContextMenu.value?.selectedText ?? '').trim()
  if (!text) return
  treeQuery.value = text
  sidebarCollapsed.value = false
  tocOpen.value = false
  closeEditorContextMenu()
}

async function onContextExtractSelection() {
  if (!userId.value || !canFormatEditorSelection()) return
  const menu = editorContextMenu.value
  const selected = String(menu.selectedText ?? '').trim()
  if (!selected) return

  const title = deriveNoteTitleFromSelection(selected)
  try {
    const note = await createNote(supabase, userId.value, {
      title,
      contentMd: selected,
      folderId: draftFolderId.value,
      vaultId: activeVaultId.value,
    })
    notes.value = [...notes.value, note]
    const result = replaceNoteSelection(
      draftContent.value,
      menu.selectionStart,
      menu.selectionEnd,
      `[[${note.title}]]`,
    )
    applyContentMutation({ ...result, changed: true })
    showDashboardPinMessage(`Note « ${note.title} » créée.`)
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible d’extraire la sélection.'
    closeEditorContextMenu()
  }
}

async function onContextCut() {
  const menu = editorContextMenu.value
  if (!canFormatEditorSelection() || !menu) return
  try {
    await navigator.clipboard.writeText(String(menu.selectedText ?? ''))
  } catch {
    restoreEditorSelection()
    document.execCommand('cut')
    closeEditorContextMenu()
    return
  }
  const result = replaceNoteSelection(
    draftContent.value,
    menu.selectionStart,
    menu.selectionEnd,
    '',
  )
  applyContentMutation({ ...result, changed: true })
}

async function onContextCopy() {
  const text = String(editorContextMenu.value?.selectedText ?? '')
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    restoreEditorSelection()
    document.execCommand('copy')
  }
  closeEditorContextMenu()
}

async function onContextPaste({ plain = false } = {}) {
  const menu = editorContextMenu.value
  if (!menu || menu.source !== 'editor') return
  let text = ''
  try {
    text = await navigator.clipboard.readText()
  } catch {
    restoreEditorSelection()
    document.execCommand('paste')
    closeEditorContextMenu()
    return
  }
  if (plain) text = String(text).replace(/\r\n/g, '\n')
  const start = Number.isFinite(menu.selectionStart) ? menu.selectionStart : draftContent.value.length
  const end = Number.isFinite(menu.selectionEnd) ? menu.selectionEnd : start
  const result = replaceNoteSelection(draftContent.value, start, end, text)
  applyContentMutation({ ...result, changed: true })
}

function onContextSelectAll() {
  closeEditorContextMenu()
  void nextTick(() => {
    const editor = editorEl.value
    if (!editor) return
    editor.focus()
    editor.setSelectionRange(0, editor.value.length)
  })
}

function onContextHighlight() {
  applyEditorSelectionFormat('highlight', '#fff3a3')
}

function onContextEraseHighlight() {
  const menu = editorContextMenu.value
  if (!canFormatEditorSelection() || !menu) return
  const result = eraseHighlightInRange(
    draftContent.value,
    menu.selectionStart,
    menu.selectionEnd,
  )
  applyContentMutation(result)
}

function onContextColor({ kind, color }) {
  applyEditorSelectionFormat(kind, color)
}

async function refreshClipboardPasteState() {
  contextMenuCanPaste.value = false
  if (!navigator.clipboard?.readText) return
  try {
    const text = await navigator.clipboard.readText()
    contextMenuCanPaste.value = Boolean(String(text ?? '').length)
  } catch {
    // Permission refusée : on laisse coller via execCommand si possible
    contextMenuCanPaste.value = true
  }
}

async function refreshSpellcheckForMenu(selectedText) {
  const token = ++spellcheckMenuToken
  if (!isSpellcheckableSelection(selectedText)) {
    spellcheckMenu.value = null
    return
  }
  spellcheckMenu.value = { loading: true, message: '', suggestions: [], offset: 0, length: 0 }
  const result = await spellcheckSelection(selectedText)
  if (token !== spellcheckMenuToken) return
  if (!result?.suggestions?.length) {
    spellcheckMenu.value = null
    return
  }
  spellcheckMenu.value = {
    loading: false,
    message: result.message,
    suggestions: result.suggestions,
    offset: Number(result.offset) || 0,
    length: Number(result.length) || String(selectedText).trim().length,
  }
}

function applySpellSuggestion(replacement) {
  const menu = editorContextMenu.value
  const spell = spellcheckMenu.value
  if (!menu || menu.source !== 'editor' || !spell) return
  if (!Number.isFinite(menu.selectionStart) || !Number.isFinite(menu.selectionEnd)) return

  const slice = String(draftContent.value ?? '').slice(menu.selectionStart, menu.selectionEnd)
  const selected = String(menu.selectedText ?? '')
  const local = selected ? slice.indexOf(selected) : 0
  const base = menu.selectionStart + (local >= 0 ? local : 0)
  const from = base + (Number(spell.offset) || 0)
  const to = from + (Number(spell.length) || selected.length || slice.length)

  const result = replaceNoteSelection(draftContent.value, from, to, replacement)
  draftContent.value = result.content
  markDirty()
  closeEditorContextMenu()
  void nextTick(() => {
    const editor = editorEl.value
    if (!editor) return
    editor.focus()
    editor.setSelectionRange(result.selectionStart, result.selectionEnd)
  })
}

function insertEmojiAtCaret(emoji) {
  const unicode = String(emoji ?? '')
  if (!unicode) return
  const menu = editorContextMenu.value
  const editor = editorEl.value
  const start = Number.isFinite(menu?.selectionStart)
    ? menu.selectionStart
    : editor?.selectionStart ?? draftContent.value.length
  const end = Number.isFinite(menu?.selectionEnd)
    ? menu.selectionEnd
    : editor?.selectionEnd ?? start
  applyContentMutation(insertAtSelection(draftContent.value, start, end, unicode))
}

async function onEditorInput() {
  const editor = editorEl.value
  if (!editor) return
  const caret = editor.selectionStart ?? draftContent.value.length
  if (!emojiShortcodeMap) {
    emojiShortcodeMap = await loadEmojiShortcodeMap()
  }
  const result = expandEmojiShortcodeAtCaret(draftContent.value, caret, emojiShortcodeMap)
  if (result.changed) {
    draftContent.value = result.content
    markDirty()
    await nextTick()
    editor.focus()
    editor.setSelectionRange(result.caret, result.caret)
  }
  refreshWikiSuggest()
}

async function loadDictionary() {
  if (!userId.value) return
  try {
    const [entries, aliases] = await Promise.all([
      listDictionaryEntries(supabase, userId.value),
      listDictionaryAliases(supabase, userId.value),
    ])
    dictionaryEntries.value = entries
    dictionaryAliases.value = aliases
  } catch (err) {
    console.error(err)
  }
}

function isValidDictionarySelection(value) {
  const trimmed = String(value ?? '').trim()
  return Boolean(trimmed) && trimmed.length <= 120
}

/**
 * Étend la sélection éditeur pour englober les fences widget intersectées.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 */
function expandEditorSelectionToWidgetFences(text, start, end) {
  if (start === end) return { text: '', start, end }
  const fenceRe = /^```(?:widget|interactive|html-run)[ \t]*\r?\n[\s\S]*?```/gm
  let from = start
  let to = end
  let match
  while ((match = fenceRe.exec(text))) {
    const fenceStart = match.index
    const fenceEnd = match.index + match[0].length
    if (fenceEnd > start && fenceStart < end) {
      from = Math.min(from, fenceStart)
      to = Math.max(to, fenceEnd)
    }
  }
  return { text: text.slice(from, to), start: from, end: to }
}

/**
 * @param {MouseEvent} event
 * @param {Selection | null} selection
 * @returns {{ markdown: string, widgetIndices: number[] }}
 */
function collectPreviewWidgetMarkdown(event, selection) {
  const root = previewEl.value
  if (!root) return { markdown: '', widgetIndices: [] }

  /** @type {Set<number>} */
  const indices = new Set()
  const target = event.target
  if (target instanceof Element) {
    const host = target.closest(`.${NOTE_WIDGET_PLACEHOLDER_CLASS}`)
    if (host instanceof HTMLElement && root.contains(host)) {
      const index = Number(host.getAttribute(NOTE_WIDGET_INDEX_ATTR))
      if (Number.isFinite(index) && index >= 0) indices.add(index)
    }
  }

  if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0)
    root.querySelectorAll(`.${NOTE_WIDGET_PLACEHOLDER_CLASS}`).forEach((host) => {
      if (!(host instanceof HTMLElement)) return
      try {
        if (!range.intersectsNode(host)) return
      } catch {
        return
      }
      const index = Number(host.getAttribute(NOTE_WIDGET_INDEX_ATTR))
      if (Number.isFinite(index) && index >= 0) indices.add(index)
    })
  }

  const widgetIndices = [...indices].sort((a, b) => a - b)
  const markdown = widgetIndices
    .map((index) => previewWidgets.value[index])
    .filter((source) => typeof source === 'string' && source.length)
    .map((source) => `\`\`\`widget\n${source}\n\`\`\``)
    .join('\n\n')

  return { markdown, widgetIndices }
}

function openNoteContextMenu(event, selectedText = '', extras = {}) {
  if (!selectedNoteId.value && !extras.noteId) return
  event.preventDefault()
  const trimmed = String(selectedText ?? '').trim()
  const widgetIndices = Array.isArray(extras.widgetIndices)
    ? extras.widgetIndices.filter((n) => Number.isFinite(n) && n >= 0)
    : []
  const source = extras.source || 'editor'
  editorContextMenu.value = {
    x: event.clientX,
    y: event.clientY,
    word: isValidDictionarySelection(trimmed) ? trimmed : '',
    selectedText: trimmed,
    selectionStart:
      Number.isFinite(extras.selectionStart) ? extras.selectionStart : null,
    selectionEnd: Number.isFinite(extras.selectionEnd) ? extras.selectionEnd : null,
    widgetIndices,
    noteId: extras.noteId || selectedNoteId.value,
    noteTitle: extras.noteTitle || '',
    vaultId: extras.vaultId ?? activeVaultId.value,
    contentMd: extras.contentMd ?? null,
    source,
  }
  void refreshClipboardPasteState()
  if (
    source === 'editor' &&
    Number.isFinite(extras.selectionStart) &&
    Number.isFinite(extras.selectionEnd) &&
    extras.selectionStart !== extras.selectionEnd
  ) {
    void refreshSpellcheckForMenu(trimmed)
  } else {
    spellcheckMenuToken += 1
    spellcheckMenu.value = null
  }
}

function onEditorContextMenu(event) {
  const el = editorEl.value
  if (!el || !selectedNoteId.value) return
  const start = el.selectionStart ?? 0
  const end = el.selectionEnd ?? 0
  const expanded =
    start !== end
      ? expandEditorSelectionToWidgetFences(el.value, start, end)
      : { text: '', start, end }
  openNoteContextMenu(event, expanded.text, {
    source: 'editor',
    selectionStart: expanded.start,
    selectionEnd: expanded.end,
  })
}

function onPreviewContextMenu(event) {
  if (!selectedNoteId.value) return
  const selection = window.getSelection()
  const selected = selection?.toString() ?? ''
  if (selected && !previewEl.value?.contains(selection?.anchorNode ?? null)) return
  const { markdown: widgetMd, widgetIndices } = collectPreviewWidgetMarkdown(
    event,
    selection,
  )
  const payload = widgetMd
    ? selected.trim()
      ? `${selected.trim()}\n\n${widgetMd}`
      : widgetMd
    : selected
  openNoteContextMenu(event, payload, {
    source: 'preview',
    widgetIndices,
  })
}

function onTreeNoteContextMenu({ noteId, event }) {
  if (!noteId || !event) return
  const mindMap = mindMaps.value.find((item) => item.id === noteId)
  if (mindMap) {
    openSidebarMenu(event, mindMap.folderId ?? null)
    sidebarMenu.value = { ...sidebarMenu.value, mapId: mindMap.id, mapTitle: mindMap.titre }
    return
  }
  const note = notes.value.find((item) => item.id === noteId)
  if (!note) return
  const isCurrent =
    noteId === selectedNoteId.value && !isGraphView.value
  openNoteContextMenu(event, '', {
    source: 'sidebar',
    noteId: note.id,
    noteTitle: isCurrent
      ? String(draftTitle.value ?? '').trim() || note.title
      : note.title,
    vaultId: note.vault_id ?? activeVaultId.value,
    contentMd: isCurrent ? draftContent.value : note.content_md ?? '',
  })
}

function closeEditorContextMenu() {
  editorContextMenu.value = null
  spellcheckMenuToken += 1
  spellcheckMenu.value = null
  contextMenuCanPaste.value = false
}

function showDashboardPinMessage(message) {
  dashboardPinMessage.value = message
  if (dashboardPinMessageTimer) clearTimeout(dashboardPinMessageTimer)
  dashboardPinMessageTimer = setTimeout(() => {
    dashboardPinMessage.value = ''
    dashboardPinMessageTimer = null
  }, 2800)
}

async function pinNoteToDashboard() {
  if (!userId.value || !editorContextMenu.value) return
  const menu = editorContextMenu.value
  const noteId = menu.noteId || selectedNoteId.value
  if (!noteId) return

  const selectedText = String(menu.selectedText ?? '').trim()
  const isSidebar = menu.source === 'sidebar'
  const isCurrentNote = noteId === selectedNoteId.value && !isGraphView.value

  let contentMd = selectedText
  let noteTitle = String(draftTitle.value ?? '').trim() || 'Sans titre'
  let vaultId = activeVaultId.value
  let partTitle = selectedText ? derivePinnedNotePartTitle(selectedText) : ''
  let excerptId = ''
  let widgetIndex = null
  let fullNoteContent = isCurrentNote ? draftContent.value : String(menu.contentMd ?? '')
  const menuWidgetIndices = Array.isArray(menu.widgetIndices) ? menu.widgetIndices : []

  if (isSidebar || !selectedText) {
    partTitle = ''
    excerptId = ''
    widgetIndex = null
    if (isCurrentNote) {
      contentMd = draftContent.value
      fullNoteContent = draftContent.value
      noteTitle = String(draftTitle.value ?? '').trim() || 'Sans titre'
      vaultId = activeVaultId.value
    } else if (isSidebar) {
      contentMd = String(menu.contentMd ?? '')
      fullNoteContent = contentMd
      noteTitle = String(menu.noteTitle ?? '').trim() || 'Sans titre'
      vaultId = menu.vaultId ?? activeVaultId.value
      if (!contentMd) {
        try {
          const note = await getNote(supabase, userId.value, noteId)
          contentMd = note?.content_md ?? ''
          fullNoteContent = contentMd
          noteTitle = String(note?.title ?? noteTitle).trim() || 'Sans titre'
          vaultId = note?.vault_id ?? vaultId
        } catch (err) {
          console.error(err)
        }
      }
    } else {
      contentMd = draftContent.value
      fullNoteContent = draftContent.value
    }
  } else {
    // Extrait : balises dans la note pour rester lié au contenu live.
    excerptId = createDashboardExcerptId()
    if (!fullNoteContent && !isCurrentNote) {
      try {
        const note = await getNote(supabase, userId.value, noteId)
        fullNoteContent = note?.content_md ?? ''
        noteTitle = String(note?.title ?? noteTitle).trim() || 'Sans titre'
        vaultId = note?.vault_id ?? vaultId
      } catch (err) {
        console.error(err)
      }
    }

    const selStart = menu.selectionStart
    const selEnd = menu.selectionEnd
    let wrapped = null

    if (menuWidgetIndices.length === 1) {
      wrapped = wrapDashboardExcerptAtWidgetIndex(
        fullNoteContent,
        menuWidgetIndices[0],
        excerptId,
      )
      if (wrapped) widgetIndex = wrapped.widgetIndex
    }

    if (
      !wrapped &&
      isCurrentNote &&
      Number.isFinite(selStart) &&
      Number.isFinite(selEnd) &&
      selStart !== selEnd
    ) {
      wrapped = wrapDashboardExcerptAtRange(
        fullNoteContent,
        selStart,
        selEnd,
        excerptId,
      )
    }

    if (!wrapped) {
      wrapped = findAndWrapDashboardExcerpt(fullNoteContent, selectedText, excerptId)
    }

    if (wrapped) {
      fullNoteContent = wrapped.contentMd
      contentMd = wrapped.excerptMd
      partTitle = derivePinnedNotePartTitle(contentMd) || partTitle
      if (Number.isFinite(wrapped.widgetIndex)) {
        widgetIndex = wrapped.widgetIndex
      } else if (menuWidgetIndices.length === 1) {
        widgetIndex = menuWidgetIndices[0]
      }

      try {
        const updated = await updateNote(supabase, userId.value, noteId, {
          contentMd: fullNoteContent,
        })
        if (isCurrentNote) {
          draftContent.value = fullNoteContent
          selectedNote.value = updated
          notes.value = notes.value.map((n) =>
            n.id === updated.id ? { ...n, ...updated } : n,
          )
          dirty.value = false
        } else {
          notes.value = notes.value.map((n) =>
            n.id === updated.id ? { ...n, ...updated } : n,
          )
        }
        notifyNoteUpdated({
          noteId,
          title: noteTitle,
          contentMd: fullNoteContent,
        })
      } catch (err) {
        console.error(err)
        errorMessage.value =
          err.message || 'Impossible de lier l’extrait dans la note.'
        closeEditorContextMenu()
        return
      }
    } else {
      // Impossible de localiser l’extrait : snapshot + index widget si possible.
      excerptId = ''
      contentMd = selectedText
      widgetIndex = menuWidgetIndices.length === 1 ? menuWidgetIndices[0] : null
    }
  }

  closeEditorContextMenu()
  try {
    const current = await loadDashboardVisibility(supabase, userId.value)
    const { visibility } = addDashboardPinnedNote(current, {
      noteId,
      vaultId,
      noteTitle,
      partTitle,
      excerptId,
      widgetIndex,
      contentMd,
    })
    await saveDashboardVisibility(supabase, userId.value, visibility)
    showDashboardPinMessage(
      partTitle
        ? excerptId || widgetIndex != null
          ? 'Extrait lié au Dashboard (mis à jour avec la note).'
          : 'Extrait ajouté au Dashboard (copie figée).'
        : 'Note ajoutée au Dashboard.',
    )
  } catch (err) {
    console.error(err)
    errorMessage.value = err.message || 'Impossible d’ajouter cette note au Dashboard.'
  }
}

function openDictionaryEntryModal(word) {
  dictionaryEditEntry.value = null
  dictionaryModalWord.value = word
  dictionaryEntryModalOpen.value = true
  closeEditorContextMenu()
}

function openRabbitHoleModal() {
  if (!isExtEnabled(RABBIT_HOLE_EXTENSION_ID) || !editorContextMenu.value) return
  const selected = String(editorContextMenu.value.selectedText ?? '').trim()
  if (!selected) return
  rabbitHoleSelectedText.value = selected
  rabbitHoleModalOpen.value = true
  closeEditorContextMenu()
}

function onRabbitHoleThoughtSaved(note) {
  if (!note?.id) return
  const existing = notes.value.find((item) => item.id === note.id)
  notes.value = existing
    ? notes.value.map((item) => (item.id === note.id ? { ...item, ...note } : item))
    : [...notes.value, note]

  if (selectedNoteId.value === note.id && !dirty.value) {
    selectedNote.value = note
    draftTitle.value = note.title
    draftContent.value = note.content_md ?? ''
    saveStatus.value = 'Pensée ajoutée.'
  } else if (noteSessions.value[note.id] && !noteSessions.value[note.id].dirty) {
    noteSessions.value = {
      ...noteSessions.value,
      [note.id]: {
        ...noteSessions.value[note.id],
        title: note.title,
        content: note.content_md ?? '',
      },
    }
  }

  showDashboardPinMessage('Pensée ajoutée au Rabbit Hole.')
}

function openDictionaryLinkModal(word) {
  dictionaryModalWord.value = word
  dictionaryLinkModalOpen.value = true
  closeEditorContextMenu()
}

function onDictionaryEntrySaved(entry) {
  const index = dictionaryEntries.value.findIndex((item) => item.id === entry.id)
  if (index >= 0) {
    dictionaryEntries.value = dictionaryEntries.value.map((item) =>
      item.id === entry.id ? entry : item,
    )
  } else {
    dictionaryEntries.value = [...dictionaryEntries.value, entry]
  }
}

function onDictionaryAliasLinked(alias) {
  dictionaryAliases.value = [...dictionaryAliases.value, alias]
}

function hideDictionaryTooltip() {
  dictionaryTooltip.value = null
}

function onPreviewMouseOver(event) {
  if (!isExtEnabled('dictionary-hints')) {
    hideDictionaryTooltip()
    return
  }
  const term = event.target?.closest?.('.notes-dict-term')
  if (!term || !previewEl.value?.contains(term)) {
    hideDictionaryTooltip()
    return
  }
  const entryId = term.getAttribute('data-dict-id')
  const entry = dictionaryEntriesById.value.get(entryId)
  if (!entry) {
    hideDictionaryTooltip()
    return
  }
  const alias = term.getAttribute('data-dict-alias')
  const hit = lookupDictionarySelection(alias || term.textContent, dictionaryLookup.value)
  if (!hit) {
    hideDictionaryTooltip()
    return
  }
  const rect = term.getBoundingClientRect()
  dictionaryTooltip.value = {
    x: rect.left + rect.width / 2,
    y: rect.top,
    text: formatDictionaryTooltip(hit),
  }
}

function onGlobalPointerDown(event) {
  if (!editorContextMenu.value) return
  const target = event.target
  if (
    target instanceof Element &&
    (target.closest('.notes-ctx') ||
      target.closest('.notes-dict-context') ||
      target.closest('emoji-picker'))
  ) {
    return
  }
  closeEditorContextMenu()
}

function onGlobalKeyDown(event) {
  if (event.key === 'Escape') {
    closeEditorContextMenu()
    hideDictionaryTooltip()
  }
}

function onPreviewClick(event) {
  const anchor = event.target?.closest?.('a')
  if (!anchor) return
  const parsed = parseNoteWikiHref(anchor.getAttribute('href'))
  if (!parsed) return
  event.preventDefault()
  if (parsed.kind === 'note') {
    if (!isExtEnabled('wikilinks')) return
    void selectNote(parsed.noteId, {
      newTab: Boolean(event.ctrlKey || event.metaKey),
    })
    return
  }
  if (parsed.kind === 'missing') {
    if (!isExtEnabled('wikilinks') || !isExtEnabled('create-from-missing-link')) return
    void (async () => {
      const create = await askConfirm({
        title: 'Créer la note',
        message: `La note « ${parsed.title} » n’existe pas encore.\nVeux-tu la créer ?`,
        confirmLabel: 'Créer',
      })
      if (!create || !userId.value) return
      try {
        const note = await createNoteFromContext({
          title: parsed.title,
          folderId: draftFolderId.value,
        })
        notes.value = [...notes.value, note]
        await selectNote(note.id)
      } catch (err) {
        console.error(err)
        saveError.value = err.message || 'Impossible de créer la note liée.'
      }
    })()
  }
}

/**
 * Insère du Markdown à la position du curseur dans l’éditeur.
 * @param {string} markdown
 */
function insertMarkdownAtCursor(markdown) {
  const el = editorEl.value
  const content = draftContent.value ?? ''
  const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : content.length
  const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : start
  const before = content.slice(0, start)
  const after = content.slice(end)
  const padBefore = before && !/\n\n$/.test(before) ? (before.endsWith('\n') ? '\n' : '\n\n') : ''
  const padAfter = after && !after.startsWith('\n') ? '\n\n' : after.startsWith('\n\n') ? '' : '\n'
  const block = `${padBefore}${markdown}${padAfter}`
  draftContent.value = `${before}${block}${after}`
  markDirty()
  const caret = before.length + block.length
  void nextTick(() => {
    const editor = editorEl.value
    if (!editor) return
    editor.focus()
    editor.setSelectionRange(caret, caret)
  })
}

/**
 * @param {File[]} files
 */
async function insertPastedNoteImages(files) {
  if (!files.length) return
  if (!userId.value || !selectedNoteId.value) {
    saveError.value = 'Ouvre une note pour coller une image.'
    return
  }
  if (isPastingImage.value) return

  isPastingImage.value = true
  saveError.value = ''
  const previousStatus = saveStatus.value
  saveStatus.value = files.length > 1 ? 'Import des images…' : 'Import de l’image…'

  try {
    for (const file of files) {
      const { markdown } = await uploadNoteImage(
        supabase,
        userId.value,
        selectedNoteId.value,
        file,
      )
      insertMarkdownAtCursor(markdown)
    }
    saveStatus.value = dirty.value ? 'Modifications non enregistrées…' : previousStatus || 'Image ajoutée'
  } catch (err) {
    console.error(err)
    saveError.value = err.message || 'Impossible d’insérer l’image.'
    saveStatus.value = previousStatus
  } finally {
    isPastingImage.value = false
  }
}

/**
 * @param {ClipboardEvent} event
 */
function closeWikiSuggest() {
  wikiSuggest.value = null
}

function onEditorBlur() {
  flushSave()
  window.setTimeout(() => closeWikiSuggest(), 180)
}

function refreshWikiSuggest() {
  const editor = editorEl.value
  if (!editor || !isExtEnabled('wikilinks') || effectiveViewMode.value === 'preview') {
    closeWikiSuggest()
    return
  }
  const cursor = editor.selectionStart ?? 0
  if (editor.selectionEnd !== cursor) {
    closeWikiSuggest()
    return
  }
  const open = findOpenWikiQuery(draftContent.value, cursor)
  if (!open) {
    closeWikiSuggest()
    return
  }
  const items = filterWikiSuggestions(contextNotes.value, open.query, selectedNoteId.value)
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
    start: open.start,
    query: open.query,
    items,
    index: Math.min(prevIndex, items.length - 1),
    top,
    left,
  }
}

/**
 * @param {{ id: string, title: string }} note
 */
function applyWikiSuggestion(note) {
  const editor = editorEl.value
  const suggest = wikiSuggest.value
  if (!editor || !suggest || !note?.title) return
  const cursor = editor.selectionStart ?? 0
  const insertion = `[[${note.title}]]`
  const result = replaceNoteSelection(draftContent.value, suggest.start, cursor, insertion)
  draftContent.value = result.content
  markDirty()
  closeWikiSuggest()
  void nextTick(() => {
    const el = editorEl.value
    if (!el) return
    el.focus()
    const caret = suggest.start + insertion.length
    el.setSelectionRange(caret, caret)
  })
}

/**
 * Tab / Shift+Tab : indentation (listes multi-niveaux + tabulations).
 * Entrée sur une liste : continue au même niveau (vide = désindente / sort).
 * Autocomplétion [[wikilinks]].
 * @param {KeyboardEvent} event
 */
function onEditorKeyDown(event) {
  const editor = editorEl.value
  if (!editor || event.isComposing) return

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

  if (event.key === 'Tab') {
    event.preventDefault()
    const result = adjustNoteLineIndent(
      draftContent.value,
      editor.selectionStart ?? 0,
      editor.selectionEnd ?? 0,
      event.shiftKey ? 'outdent' : 'indent',
    )
    if (result.changed) applyContentMutation(result, { close: false })
    return
  }

  if (
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  ) {
    const start = editor.selectionStart ?? 0
    const end = editor.selectionEnd ?? start
    if (start !== end) return
    const result = handleNoteListEnter(draftContent.value, start)
    if (!result.changed) return
    event.preventDefault()
    applyContentMutation(result, { close: false })
  }
}

function onEditorSelectOrKeyUp() {
  captureEditorSelection()
  void nextTick(() => refreshWikiSuggest())
}

function clipboardImageFiles(data) {
  return extractImageFilesFromDataTransfer(data).filter(isJpegOrPngFile)
}

function pasteTargetIsTextField(target) {
  return target instanceof Element && Boolean(target.closest('input, textarea, select, [contenteditable="true"]'))
}

function onVaultImagePaste(event) {
  const files = clipboardImageFiles(event.clipboardData)
  if (!files.length) return
  if (pasteTargetIsTextField(event.target) && !(event.target instanceof Element && event.target.closest('.notes-page__editor'))) {
    return
  }
  event.preventDefault()
  const folderId = selectedNote.value?.folder_id ?? null
  void importImageFiles(files, folderId)
}

function onEditorPaste(event) {
  if (!clipboardImageFiles(event.clipboardData).length) return
  // L’enregistrement est fait une seule fois par onVaultImagePaste.
  event.preventDefault()
}

/**
 * @param {DragEvent} event
 */
function onEditorDragOver(event) {
  if (!extractImageFilesFromDataTransfer(event.dataTransfer).length) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

/**
 * @param {DragEvent} event
 */
function onEditorDrop(event) {
  const files = extractImageFilesFromDataTransfer(event.dataTransfer)
  if (!files.length) return
  event.preventDefault()
  void insertPastedNoteImages(files)
}

function onTreeCreateNote(folderId) {
  openPrompt('note', { parentId: folderId })
}

function onTreeCreateFolder(folderId) {
  openPrompt('folder', { parentId: folderId })
}

function onTreeRenameFolder(folder) {
  openPrompt('rename-folder', { targetId: folder.id, initial: folder.name })
}

function onTreeRenameNote(note) {
  if (note?.type === 'mindmap' || mindMaps.value.some((item) => item.id === note?.id)) {
    openPrompt('rename-mindmap', { targetId: note.id, initial: note.title })
    return
  }
  openPrompt('rename-note', { targetId: note.id, initial: note.title })
}

onMounted(async () => {
  syncMobileNotesLayout()
  if (typeof window !== 'undefined') {
    mobileNotesMql = window.matchMedia(MOBILE_NOTES_MQ)
    mobileNotesMql.addEventListener('change', syncMobileNotesLayout)
    window.addEventListener('pointerdown', onGlobalPointerDown, true)
    window.addEventListener('keydown', onGlobalKeyDown)
    window.addEventListener('paste', onVaultImagePaste)
    window.addEventListener(TAB_HIDDEN_EVENT, onNotesTabHidden)
  }
  const user = await resolveSessionUser()
  if (user) userId.value = user.id
})

function onNotesTabHidden() {
  // Sécurise les saisies avant mise en arrière-plan (sans recharger la vue).
  if (dirty.value) void flushSave()
}

onUnmounted(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('pointerdown', onGlobalPointerDown, true)
    window.removeEventListener('keydown', onGlobalKeyDown)
    window.removeEventListener('paste', onVaultImagePaste)
    window.removeEventListener(TAB_HIDDEN_EVENT, onNotesTabHidden)
  }
  if (unmountPreviewWidgets) {
    unmountPreviewWidgets()
    unmountPreviewWidgets = null
  }
  if (unmountPreviewTierLists) {
    unmountPreviewTierLists()
    unmountPreviewTierLists = null
  }
  if (unmountPreviewCharts) {
    unmountPreviewCharts()
    unmountPreviewCharts = null
  }
  if (cursorPreviewSyncTimer) {
    window.clearTimeout(cursorPreviewSyncTimer)
    cursorPreviewSyncTimer = 0
  }
  if (dashboardPinMessageTimer) {
    clearTimeout(dashboardPinMessageTimer)
    dashboardPinMessageTimer = null
  }
  if (mobileNotesMql) {
    mobileNotesMql.removeEventListener('change', syncMobileNotesLayout)
    mobileNotesMql = null
  }
  if (saveTimer) clearTimeout(saveTimer)
  if (dirty.value) void flushSave()
})

watch(userId, (id) => {
  if (!id) return
  void (async () => {
    const routeVaultId =
      typeof route.params.vaultId === 'string' && route.params.vaultId
        ? route.params.vaultId
        : null
    activeVaultId.value = routeVaultId
    openTabs.value = loadPersistedOpenTabs(id)
    vaultsSectionCollapsed.value = loadVaultsSectionCollapsed(id)
    await loadVaultPrefs()
    await Promise.all([loadAll(), loadDictionary()])
    void loadEmojiShortcodeMap().then((map) => {
      emojiShortcodeMap = map
    })
  })()
})

watch(
  [previewHtml, previewWidgets, previewCharts, effectiveViewMode, activeVaultStyle],
  async () => {
    if (syncingTierListFromPreview) {
      // La note a été mise à jour depuis la TierList : ne pas démonter (garde le focus).
      syncingTierListFromPreview = false
      return
    }
    if (syncingChartFromPreview) {
      syncingChartFromPreview = false
      return
    }
    await nextTick()
    remountPreviewInteractive()
  },
  { flush: 'post' },
)

watch(
  () => route.params.vaultId,
  async (vaultId) => {
    const nextVaultId = typeof vaultId === 'string' && vaultId ? vaultId : null
    if (nextVaultId === activeVaultId.value) return
    if (selectedNoteId.value) {
      stashCurrentNoteSession()
      if (dirty.value) await flushSave()
    }
    await closeOpenMindMap()
    activeVaultId.value = nextVaultId
    if (!userId.value) return
    openTabs.value = loadPersistedOpenTabs(userId.value)
    await loadVaultPrefs()
    pruneOpenTabsForContext()
    clearSelection()
  },
)

watch(
  () => route.params.noteId,
  (noteId) => {
    if (typeof noteId === 'string' && noteId && noteId !== selectedNoteId.value) {
      void selectNote(noteId, { syncRoute: false })
    }
  },
)

watch(isGraphView, (active) => {
  if (active) ensureGraphTab()
})

watch(draftTitle, () => {
  if (switchingTabs) return
  if (selectedNote.value && draftTitle.value !== selectedNote.value.title) markDirty()
})

watch(draftContent, () => {
  if (switchingTabs) return
  if (selectedNote.value && draftContent.value !== selectedNote.value.content_md) markDirty()
})

watch(draftFolderId, (value) => {
  if (switchingTabs) return
  if (selectedNote.value && value !== selectedNote.value.folder_id) {
    void onMoveNoteFolder()
  }
})
</script>

<template>
  <div
    class="notes-page"
    :class="{
      'notes-page--sidebar-collapsed': sidebarCollapsed || isMobileNotes,
      'notes-page--mobile': isMobileNotes,
      'notes-page--drawer-open': isMobileNotes && !sidebarCollapsed,
      'notes-page--in-vault': Boolean(activeVault),
    }"
    :style="activeVault ? activeVaultStyle : undefined"
  >
    <div
      v-if="isMobileNotes && !sidebarCollapsed"
      class="notes-page__drawer-overlay"
      @click="sidebarCollapsed = true"
    />

    <aside
      v-show="isMobileNotes || !sidebarCollapsed"
      class="notes-page__sidebar"
      :aria-hidden="isMobileNotes && sidebarCollapsed ? 'true' : undefined"
    >
      <header class="notes-page__sidebar-header">
        <div v-if="activeVault" class="notes-page__vault-nav">
          <button type="button" class="notes-page__back-btn" @click="leaveVault()">
            ← Retour
          </button>
          <span class="notes-page__vault-badge" :style="activeVaultStyle">
            <span class="notes-page__vault-badge-icon" aria-hidden="true">
              {{ normalizeVaultIcon(activeVault.icon) }}
            </span>
            {{ activeVault.name }}
          </span>
        </div>
        <div class="notes-page__sidebar-title-row">
          <h1 class="notes-page__title">
            <span
              v-if="activeVault"
              class="notes-page__vault-title-icon"
              aria-hidden="true"
            >{{ normalizeVaultIcon(activeVault.icon) }}</span>
            {{ activeVault ? activeVault.name : pageTitle }}
          </h1>
          <div class="notes-page__sidebar-title-actions">
            <button
              v-if="activeVault"
              type="button"
              class="notes-page__vault-theme-btn"
              title="Personnaliser le thème"
              aria-label="Personnaliser le thème du coffre"
              @click="openVaultThemeEditor(activeVault)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 2a10 10 0 0 0-10 10c0 1.7 1.4 3 3 3h1.2c.9 0 1.6.7 1.6 1.6 0 .9.7 1.6 1.6 1.6H12a10 10 0 0 0 0-20z" />
                <circle cx="8" cy="11" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="12" cy="8" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="16" cy="11" r="1.1" fill="currentColor" stroke="none" />
                <circle cx="14.5" cy="15" r="1.1" fill="currentColor" stroke="none" />
              </svg>
            </button>
            <button
              type="button"
              class="notes-page__sidebar-toggle"
              title="Masquer la liste"
              aria-label="Masquer la liste des notes"
              @click="sidebarCollapsed = true"
            >
              «
            </button>
          </div>
        </div>
        <p class="notes-page__meta">{{ noteCountLabel }}</p>
        <div class="notes-page__sidebar-actions">
          <button
            type="button"
            class="notes-page__icon-btn"
            title="Nouvelle note"
            aria-label="Nouvelle note"
            @click="openPrompt('note')"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <line x1="9" y1="14" x2="15" y2="14" />
            </svg>
          </button>
          <button
            type="button"
            class="notes-page__icon-btn"
            title="Importer des images JPG ou PNG"
            aria-label="Importer des images JPG ou PNG"
            :disabled="imageImporting || !userId"
            @click="openImageFilePicker"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
          </button>
          <input
            ref="imageFileInput"
            type="file"
            class="notes-page__file-input"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            multiple
            @change="onImageFileInput"
          />
          <button
            type="button"
            class="notes-page__icon-btn"
            title="Nouveau dossier"
            aria-label="Nouveau dossier"
            @click="openPrompt('folder')"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              <line x1="12" y1="11" x2="12" y2="17" />
              <line x1="9" y1="14" x2="15" y2="14" />
            </svg>
          </button>
          <button
            type="button"
            class="notes-page__icon-btn"
            :class="{ 'notes-page__icon-btn--active': allFoldersExpanded }"
            :title="allFoldersExpanded ? 'Tout replier' : 'Tout déplier'"
            :aria-label="allFoldersExpanded ? 'Replier tous les dossiers' : 'Déplier tous les dossiers'"
            :disabled="!hasContextFolders"
            @click="toggleAllFolders"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <template v-if="allFoldersExpanded">
                <polyline points="7 11 12 6 17 11" />
                <polyline points="7 18 12 13 17 18" />
              </template>
              <template v-else>
                <polyline points="7 13 12 18 17 13" />
                <polyline points="7 6 12 11 17 6" />
              </template>
            </svg>
          </button>
          <button
            type="button"
            class="notes-page__icon-btn"
            :class="{ 'notes-page__icon-btn--active': tocOpen }"
            title="Table des matières"
            aria-label="Afficher la table des matières de la note active"
            :disabled="!selectedNote || isGraphView"
            @click="toggleTableOfContents"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="8" y1="6" x2="21" y2="6" />
              <line x1="8" y1="12" x2="21" y2="12" />
              <line x1="8" y1="18" x2="21" y2="18" />
              <line x1="3" y1="6" x2="3.01" y2="6" />
              <line x1="3" y1="12" x2="3.01" y2="12" />
              <line x1="3" y1="18" x2="3.01" y2="18" />
            </svg>
          </button>
          <button
            type="button"
            class="notes-page__icon-btn"
            :class="{ 'notes-page__icon-btn--active': isGraphView }"
            title="Vue globale"
            aria-label="Ouvrir la vue globale des notes"
            @click="openGraphView"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="6" cy="6" r="2.5" />
              <circle cx="18" cy="6" r="2.5" />
              <circle cx="12" cy="18" r="2.5" />
              <line x1="8.2" y1="7.2" x2="10.2" y2="16" />
              <line x1="15.8" y1="7.2" x2="13.8" y2="16" />
              <line x1="8.5" y1="6" x2="15.5" y2="6" />
            </svg>
          </button>
          <button
            v-if="auteurEnabled && auteurWorldModulesEnabled"
            type="button"
            class="notes-page__icon-btn"
            :class="{ 'notes-page__icon-btn--active': auteurWorldViewOpen }"
            title="Monde Auteur (arbre, frise, intrigues, plan)"
            aria-label="Ouvrir le monde narratif Auteur"
            @click="openAuteurWorldView"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              <path d="M12 6v8" />
              <path d="M9 10h6" />
            </svg>
          </button>
        </div>
        <input
          v-if="showTreeSearch"
          v-model="treeQuery"
          type="search"
          class="notes-page__search"
          placeholder="Rechercher (titre ou contenu)…"
          aria-label="Rechercher dans les titres et contenus des notes"
        />
      </header>

      <div v-if="isLoading" class="notes-page__tree-status">Chargement…</div>
      <div v-else-if="errorMessage" class="notes-page__tree-status notes-page__tree-status--error">
        {{ errorMessage }}
      </div>
      <div v-else-if="tocOpen" class="notes-page__tree-scroll notes-page__toc">
        <div class="notes-page__toc-head">
          <h2 class="notes-page__toc-title">Table des matières</h2>
          <button
            type="button"
            class="notes-page__icon-btn"
            title="Fermer"
            aria-label="Fermer la table des matières"
            @click="closeTableOfContents"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <p v-if="!selectedNote" class="notes-page__toc-empty">
          Ouvre une note pour afficher sa table des matières.
        </p>
        <p v-else-if="!activeNoteTocTree.length" class="notes-page__toc-empty">
          Aucun titre dans cette note. Ajoute des titres Markdown (#, ##, …).
        </p>
        <NotesTableOfContentsTree
          v-else
          :nodes="activeNoteTocTree"
          @select="goToNoteHeading"
        />
      </div>
      <div v-else class="notes-page__tree-scroll">
        <section
          v-if="!activeVault"
          class="notes-page__vaults"
          :class="{ 'notes-page__vaults--collapsed': vaultsSectionCollapsed }"
        >
          <div class="notes-page__vaults-head">
            <h2 class="notes-page__vaults-title">Coffres</h2>
            <div class="notes-page__vaults-head-actions">
              <button
                type="button"
                class="notes-page__icon-btn notes-page__vaults-toggle"
                :title="vaultsSectionCollapsed ? 'Afficher les coffres' : 'Masquer les coffres'"
                :aria-label="vaultsSectionCollapsed ? 'Afficher la liste des coffres' : 'Masquer la liste des coffres'"
                :aria-expanded="!vaultsSectionCollapsed"
                @click="toggleVaultsSection"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
              <button
                type="button"
                class="notes-page__icon-btn"
                title="Nouveau coffre"
                aria-label="Nouveau coffre"
                @click="openVaultThemeCreate()"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              </button>
            </div>
          </div>
          <template v-if="!vaultsSectionCollapsed">
          <p class="notes-page__vaults-hint">
            Espaces isolés avec dossiers, notes et extensions dédiées.
          </p>
          <div v-if="vaultSummaries.length" class="notes-page__vaults-grid">
            <button
              v-for="vault in vaultSummaries"
              :key="vault.id"
              type="button"
              class="notes-page__vault-card"
              :style="vaultThemeStyle(vault, { dark: prefersDark })"
              @click="openVault(vault.id)"
            >
              <div class="notes-page__vault-card-head">
                <span class="notes-page__vault-card-icon" aria-hidden="true">
                  {{ normalizeVaultIcon(vault.icon) }}
                </span>
                <span class="notes-page__vault-card-name">{{ vault.name }}</span>
              </div>
              <span class="notes-page__vault-card-meta">
                {{ vault.noteCount }} note{{ vault.noteCount > 1 ? 's' : '' }}
                · {{ vault.folderCount }} dossier{{ vault.folderCount > 1 ? 's' : '' }}
              </span>
              <span
                class="notes-page__vault-card-theme"
                role="button"
                tabindex="0"
                title="Personnaliser le thème"
                @click.stop="openVaultThemeEditor(vault)"
                @keydown.enter.stop.prevent="openVaultThemeEditor(vault)"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 2a10 10 0 0 0-10 10c0 1.7 1.4 3 3 3h1.2c.9 0 1.6.7 1.6 1.6 0 .9.7 1.6 1.6 1.6H12a10 10 0 0 0 0-20z" />
                  <circle cx="8" cy="11" r="1.1" fill="currentColor" stroke="none" />
                  <circle cx="12" cy="8" r="1.1" fill="currentColor" stroke="none" />
                  <circle cx="16" cy="11" r="1.1" fill="currentColor" stroke="none" />
                  <circle cx="14.5" cy="15" r="1.1" fill="currentColor" stroke="none" />
                </svg>
              </span>
              <span
                class="notes-page__vault-card-delete"
                role="button"
                tabindex="0"
                title="Supprimer le coffre"
                @click.stop="onDeleteVault(vault.id)"
                @keydown.enter.stop.prevent="onDeleteVault(vault.id)"
              >
                ×
              </span>
            </button>
          </div>
          <p v-else class="notes-page__vaults-empty">Aucun coffre pour l’instant.</p>
          </template>
        </section>

        <section v-if="!activeVault" class="notes-page__section-label">Hors coffre</section>

        <nav
          class="notes-page__tree"
          :class="{ 'notes-page__tree--drop-root': treeRootDropActive }"
          aria-label="Arborescence des notes"
          @dragover="onTreeRootDragOver"
          @dragleave="onTreeRootDragLeave"
          @drop="onTreeRootDrop"
          @contextmenu="onSidebarContextMenu"
        >
          <p v-if="treeRootDropActive" class="notes-page__tree-drop-hint">
            {{ treeRootDropFiles ? 'Déposer les images JPG ou PNG ici' : 'Déposer ici pour sortir du dossier' }}
          </p>
          <NotesTreeNode
            v-for="node in filteredTree"
            :key="`${node.type}-${node.id}`"
            :node="node"
            :depth="0"
            :selected-note-id="sidebarSelectedId"
            :is-folder-expanded="isFolderExpanded"
            :search-active="Boolean(treeQuery.trim())"
            :search-query="treeQuery.trim()"
            @select-note="onTreeSelectNote"
            @toggle-folder="toggleFolder"
            @create-note="onTreeCreateNote"
            @create-folder="onTreeCreateFolder"
            @rename-folder="onTreeRenameFolder"
            @rename-note="onTreeRenameNote"
            @delete-note="onDeleteNote"
            @delete-folder="onDeleteFolder"
            @note-context-menu="onTreeNoteContextMenu"
            @folder-context-menu="onTreeFolderContextMenu"
            @move-note="onTreeMoveNote"
            @toggle-pin="toggleNotePinned"
            @open-search-occurrence="onTreeSearchOccurrence"
            @import-images="onTreeImportImages"
          />
          <p v-if="!filteredTree.length" class="notes-page__tree-empty">
            {{ activeVault ? 'Ce coffre est vide.' : 'Aucun élément hors coffre.' }}
          </p>
        </nav>
      </div>

      <footer class="notes-page__sidebar-footer">
        <button
          type="button"
          class="notes-page__icon-btn"
          title="Extensions Disponibles"
          aria-label="Ouvrir les extensions disponibles"
          @click="extensionsOpen = true"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 22v-5" />
            <path d="M9 8V2" />
            <path d="M15 8V2" />
            <path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8z" />
          </svg>
        </button>
      </footer>
    </aside>

    <button
      v-if="sidebarCollapsed"
      type="button"
      class="notes-page__sidebar-rail"
      title="Afficher la liste"
      aria-label="Afficher la liste des notes"
      @click="sidebarCollapsed = false"
    >
      <span class="notes-page__sidebar-rail-label">Notes</span>
    </button>

    <section class="notes-page__main">
      <NotesTabsBar
        :tabs="tabItems"
        :active-key="activeTabKey"
        @select="activateTab"
        @close="closeTab"
      />

      <NotesGraphView
        v-if="isGraphView"
        :active="isGraphView"
        :notes="graphNotes"
        :folders="contextFolders"
        :filters="graphFilters"
        :selected-note-id="selectedNoteId"
        :theme-style="activeVault ? activeVaultStyle : null"
        @select-note="onTreeSelectNote"
        @update:filters="onGraphFiltersUpdate"
      />

      <template v-else-if="mindMapVisible">
        <header class="notes-page__editor-header">
          <input
            :value="mindMapTitle"
            type="text"
            class="notes-page__title-input"
            maxlength="200"
            placeholder="Titre de la Mind Map"
            @input="onMindMapTitleInput"
          />
          <p v-if="mindMapSaveLabel" class="notes-page__reading">{{ mindMapSaveLabel }}</p>
        </header>
        <NotesMindMapWorkspace
          ref="mindMapWorkspaceRef"
          :user-id="userId"
          :map-id="selectedMindMapId"
          :notes="contextNotes"
          :enable-wiki-links="isExtEnabled('wikilinks')"
          @close="closeMindMapView"
          @open-note="onMindMapOpenNote"
          @updated="onMindMapUpdated"
          @update:title="onMindMapTitleUpdate"
          @status="mindMapSaveLabel = $event"
        />
      </template>

      <NotesAuteurWorkspace
        v-else-if="auteurWorldViewOpen && auteurEnabled"
        :open="true"
        variant="world"
        layout="page"
        :auteur-prefs="auteurPrefs"
        :auteur-world="auteurWorld"
        :enabled-modules="auteurEnabledModules"
        :notes="contextNotes"
        :theme-style="activeVault ? activeVaultStyle : null"
        @close="closeAuteurWorldView"
        @update:world="onAuteurWorldUpdate"
      />

      <template v-else-if="selectedNote">
        <header class="notes-page__editor-header">
          <input
            v-model="draftTitle"
            type="text"
            class="notes-page__title-input"
            maxlength="200"
            placeholder="Titre de la note"
            @blur="flushSave"
          />
          <p v-if="!standaloneImage" class="notes-page__reading">
            {{ noteReading.wordCount }}
            {{ noteReading.wordCount > 1 ? 'mots' : 'mot' }}
            · {{ noteReading.sentenceCount }}
            {{ noteReading.sentenceCount > 1 ? 'phrases' : 'phrase' }}
            · ~{{ noteReading.readingMinutes }} min de lecture
          </p>
          <div class="notes-page__editor-toolbar">
            <label class="notes-page__folder-label">
              Dossier
              <select v-model="draftFolderSelect" class="notes-page__folder-select">
                <option v-for="opt in folderOptions" :key="opt.id || 'root'" :value="opt.id">
                  {{ opt.label }}
                </option>
              </select>
            </label>
            <label v-if="showNoteStatus" class="notes-page__folder-label">
              Statut
              <select
                v-model="draftStatus"
                class="notes-page__folder-select"
                @change="onDraftStatusChange"
              >
                <option
                  v-for="opt in noteStatusOptions"
                  :key="opt.id || 'none'"
                  :value="opt.id"
                >
                  {{ opt.label }}
                </option>
              </select>
            </label>
            <button
              type="button"
              class="notes-page__pin-btn"
              :class="{ 'notes-page__pin-btn--on': selectedNote?.is_pinned }"
              :title="selectedNote?.is_pinned ? 'Désépingler' : 'Épingler en haut'"
              :aria-pressed="Boolean(selectedNote?.is_pinned)"
              @click="toggleNotePinned(selectedNoteId)"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 17v5" />
                <path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" />
              </svg>
            </button>
            <button
              v-if="!standaloneImage"
              type="button"
              class="notes-page__pin-btn"
              title="Exporter en PDF (même rendu que l’aperçu)"
              :disabled="pdfExportBusy"
              :aria-busy="pdfExportBusy"
              @click="onExportNotePdf"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </button>
            <div
              v-if="!standaloneImage"
              class="notes-page__mode-switch"
              role="group"
              aria-label="Mode d’affichage"
            >
              <button
                type="button"
                class="notes-page__mode"
                :class="{ 'notes-page__mode--active': effectiveViewMode === 'edit' }"
                @click="viewMode = 'edit'"
              >
                Édition
              </button>
              <button
                type="button"
                class="notes-page__mode"
                :class="{ 'notes-page__mode--active': effectiveViewMode === 'preview' }"
                @click="viewMode = 'preview'"
              >
                Aperçu
              </button>
            </div>
            <button
              v-if="showAuteurNoteButton && !standaloneImage"
              type="button"
              class="notes-page__btn"
              :class="{ 'notes-page__btn--primary': auteurWorkspaceOpen }"
              title="Outils Auteur sur cette note"
              @click="auteurWorkspaceOpen = !auteurWorkspaceOpen"
            >
              Auteur
            </button>
            <button
              v-if="!standaloneImage"
              type="button"
              class="notes-page__btn"
              :disabled="isSaving || !dirty"
              @click="flushSave"
            >
              Enregistrer
            </button>
            <button type="button" class="notes-page__btn notes-page__btn--danger" @click="onDeleteNote(selectedNote.id)">
              Supprimer
            </button>
          </div>
          <p v-if="saveError" class="notes-page__save-msg notes-page__save-msg--error">{{ saveError }}</p>
          <p v-else-if="pdfExportError" class="notes-page__save-msg notes-page__save-msg--error">{{ pdfExportError }}</p>
          <p v-else-if="saveStatus" class="notes-page__save-msg">{{ saveStatus }}</p>
        </header>

        <div class="notes-page__workbench">
          <div
            class="notes-page__panes"
            :class="{
              'notes-page__panes--edit': effectiveViewMode === 'edit',
              'notes-page__panes--preview': effectiveViewMode === 'preview',
            }"
          >
            <div v-if="standaloneImage" class="notes-page__image-stage">
              <img
                :src="standaloneImage.url"
                :alt="standaloneImage.alt || draftTitle || 'Image'"
              />
            </div>
            <textarea
              v-else-if="effectiveViewMode !== 'preview'"
              ref="editorEl"
              v-model="draftContent"
              class="notes-page__editor"
              lang="fr"
              spellcheck="true"
              autocomplete="off"
              autocorrect="off"
              autocapitalize="off"
              placeholder="Écris en Markdown… (Tab pour indenter, listes multi-niveaux)"
              @keydown="onEditorKeyDown"
              @input="onEditorInput"
              @keyup="onEditorSelectOrKeyUp"
              @click="onEditorSelectOrKeyUp"
              @paste="onEditorPaste"
              @dragover="onEditorDragOver"
              @drop="onEditorDrop"
              @blur="onEditorBlur"
              @contextmenu="onEditorContextMenu"
            />
            <div
              v-if="!standaloneImage && effectiveViewMode !== 'edit'"
              ref="previewEl"
              class="notes-page__preview markdown-body"
              @click="onPreviewClick"
              @contextmenu="onPreviewContextMenu"
              @mouseover="onPreviewMouseOver"
              @mouseleave="hideDictionaryTooltip"
              v-html="previewHtml"
            />
          </div>
          <NotesAuteurWorkspace
            v-if="showAuteurNoteButton"
            :open="auteurWorkspaceOpen"
            variant="note"
            layout="aside"
            :note-id="selectedNoteId"
            :note-title="draftTitle"
            :content="draftContent"
            :selection="editorSelectionText"
            :note-excluded="selectedNoteExcludedFromAuteur"
            :auteur-prefs="auteurPrefs"
            :auteur-world="auteurWorld"
            :enabled-modules="auteurNoteModulesForSelected"
            :notes="contextNotes"
            :theme-style="activeVault ? activeVaultStyle : null"
            @close="auteurWorkspaceOpen = false"
            @update:world="onAuteurWorldUpdate"
            @jump-to="onAuteurJumpTo"
            @replace-word="onAuteurReplaceWord"
          />
        </div>
      </template>

      <div v-else class="notes-page__empty">
        <p>Sélectionne une note ou crée-en une nouvelle.</p>
        <button type="button" class="notes-page__btn notes-page__btn--primary" @click="openPrompt('note')">
          Créer une note
        </button>
      </div>
    </section>

    <Teleport to="body">
      <div v-if="promptOpen" class="notes-prompt" role="dialog" aria-modal="true" :aria-label="promptTitle">
        <div class="notes-prompt__overlay" @click="closePrompt" />
        <form class="notes-prompt__card" @submit.prevent="submitPrompt" @click.stop>
          <h2 class="notes-prompt__title">{{ promptTitle }}</h2>
          <input
            v-model="promptValue"
            type="text"
            class="notes-prompt__input"
            maxlength="200"
            autofocus
            :disabled="promptSubmitting"
            :placeholder="promptKind.includes('folder') ? 'Nom du dossier' : 'Titre de la note'"
          />
          <p v-if="promptError" class="notes-prompt__error">{{ promptError }}</p>
          <div class="notes-prompt__actions">
            <button
              type="button"
              class="notes-page__btn"
              :disabled="promptSubmitting"
              @click="closePrompt"
            >
              Annuler
            </button>
            <button
              type="submit"
              class="notes-page__btn notes-page__btn--primary"
              :disabled="promptSubmitting"
            >
              {{ promptSubmitting ? 'Création…' : 'Valider' }}
            </button>
          </div>
        </form>
      </div>
    </Teleport>

    <div
      v-if="sidebarMenu"
      class="notes-sidebar-menu"
      :style="{ left: `${sidebarMenu.x}px`, top: `${sidebarMenu.y}px` }"
      @contextmenu.prevent
    >
      <button
        v-if="sidebarMenu.mapId"
        type="button"
        @click="openPrompt('rename-mindmap', { targetId: sidebarMenu.mapId, initial: sidebarMenu.mapTitle }); closeSidebarMenu()"
      >
        Renommer
      </button>
      <button
        v-if="sidebarMenu.mapId"
        type="button"
        @click="onDeleteNote(sidebarMenu.mapId); closeSidebarMenu()"
      >
        Supprimer
      </button>
      <button
        type="button"
        @click="openPrompt('note', { parentId: sidebarMenu.folderId }); closeSidebarMenu()"
      >
        Nouvelle note
      </button>
      <button
        v-if="mindMapEnabled"
        type="button"
        @click="openPrompt('mindmap', { parentId: sidebarMenu.folderId }); closeSidebarMenu()"
      >
        + Nouvelle Mind Map
      </button>
      <button
        type="button"
        @click="openPrompt('folder', { parentId: sidebarMenu.folderId }); closeSidebarMenu()"
      >
        Nouveau dossier
      </button>
    </div>
    <div v-if="sidebarMenu" class="notes-sidebar-menu__backdrop" @click="closeSidebarMenu" @contextmenu.prevent="closeSidebarMenu" />

    <AppConfirmDialog
      :open="confirmState.open"
      :title="confirmState.title"
      :message="confirmState.message"
      :confirm-label="confirmState.confirmLabel"
      :cancel-label="confirmState.cancelLabel"
      :danger="confirmState.danger"
      @confirm="resolveConfirm(true)"
      @cancel="resolveConfirm(false)"
    />

    <NotesExtensionsModal
      :open="extensionsOpen"
      :prefs="extensionPrefs"
      @close="extensionsOpen = false"
      @update:prefs="updateExtensionPrefs"
      @configure="onExtensionConfigure"
    />

    <NotesTemplateSettingsModal
      :open="templateSettingsOpen"
      :prefs="templatePrefs"
      :folders="contextFolders"
      :notes="contextNotes"
      :user-id="userId || ''"
      :vault-id="activeVaultId"
      @close="templateSettingsOpen = false"
      @save="onTemplateSettingsSave"
    />

    <NotesAuteurSettingsModal
      :open="auteurSettingsOpen"
      :prefs="auteurPrefs"
      :extension-prefs="extensionPrefs"
      :folders="contextFolders"
      :notes="contextNotes"
      @close="auteurSettingsOpen = false"
      @save="onAuteurSettingsSave"
    />

    <NotesVaultThemeModal
      :open="vaultThemeModalOpen"
      :mode="vaultThemeModalMode"
      :vault="vaultThemeTarget"
      @close="vaultThemeModalOpen = false"
      @save="onSaveVaultTheme"
    />

    <DictionaryEntryModal
      :open="dictionaryEntryModalOpen"
      :user-id="userId || ''"
      :initial-word="dictionaryModalWord"
      :entry="dictionaryEditEntry"
      @close="dictionaryEntryModalOpen = false"
      @saved="onDictionaryEntrySaved"
    />

    <DictionaryLinkEntryModal
      :open="dictionaryLinkModalOpen"
      :user-id="userId || ''"
      :alias-text="dictionaryModalWord"
      :entries="dictionaryEntries"
      @close="dictionaryLinkModalOpen = false"
      @linked="onDictionaryAliasLinked"
    />

    <RabbitHoleThoughtModal
      :open="rabbitHoleModalOpen"
      :user-id="userId || ''"
      :selected-text="rabbitHoleSelectedText"
      @close="rabbitHoleModalOpen = false"
      @saved="onRabbitHoleThoughtSaved"
    />

    <Teleport to="body">
      <div
        v-if="wikiSuggest?.items?.length"
        class="notes-wiki-suggest"
        role="listbox"
        :style="{ top: `${wikiSuggest.top}px`, left: `${wikiSuggest.left}px` }"
        @mousedown.prevent
      >
        <p class="notes-wiki-suggest__hint">Notes · [[{{ wikiSuggest.query || '…' }}]]</p>
        <button
          v-for="(item, idx) in wikiSuggest.items"
          :key="item.id"
          type="button"
          class="notes-wiki-suggest__item"
          :class="{ 'notes-wiki-suggest__item--active': idx === wikiSuggest.index }"
          role="option"
          :aria-selected="idx === wikiSuggest.index"
          @mousedown.prevent="applyWikiSuggestion(item)"
        >
          {{ item.title }}
        </button>
      </div>
    </Teleport>

    <NotesEditorContextMenu
      :open="Boolean(editorContextMenu)"
      :x="editorContextMenu?.x || 0"
      :y="editorContextMenu?.y || 0"
      :source="editorContextMenu?.source || 'editor'"
      :selected-text="editorContextMenu?.selectedText || ''"
      :word="editorContextMenu?.word || ''"
      :note-id="editorContextMenu?.noteId || ''"
      :has-highlight="editorSelectionHasHighlight()"
      :dictionary-hit-label="editorContextSelectionHit?.word || ''"
      :rabbit-hole-enabled="isExtEnabled(RABBIT_HOLE_EXTENSION_ID)"
      :tier-lists-enabled="isExtEnabled('tier-lists')"
      :charts-enabled="isExtEnabled('charts')"
      :can-paste="contextMenuCanPaste"
      :spellcheck="spellcheckMenu"
      :text-color-presets="TEXT_COLOR_PRESETS.slice(0, 20)"
      :highlight-color-presets="HIGHLIGHT_COLOR_PRESETS"
      @wiki-link="onContextWikiLink"
      @external-link="onContextExternalLink"
      @search="onContextSearchSelection"
      @extract="onContextExtractSelection"
      @format="applyEditorSelectionFormat"
      @block="applyEditorBlockFormat"
      @insert="applyEditorInsert"
      @cut="onContextCut"
      @copy="onContextCopy"
      @paste="onContextPaste()"
      @paste-plain="onContextPaste({ plain: true })"
      @select-all="onContextSelectAll"
      @highlight="onContextHighlight"
      @erase-highlight="onContextEraseHighlight"
      @dictionary-add="openDictionaryEntryModal(editorContextMenu?.word || '')"
      @dictionary-link="openDictionaryLinkModal(editorContextMenu?.word || '')"
      @rabbit-hole="openRabbitHoleModal"
      @tier-list="insertTierListFromContextMenu"
      @chart="insertChartFromContextMenu"
      @dashboard-pin="pinNoteToDashboard"
      @open-tab="openNoteInNewTab(editorContextMenu?.noteId)"
      @spell-suggestion="applySpellSuggestion"
      @color="onContextColor"
      @emoji="insertEmojiAtCaret"
    />

    <p v-if="dashboardPinMessage" class="notes-page__dashboard-pin-toast" role="status">
      {{ dashboardPinMessage }}
    </p>

    <div
      v-if="dictionaryTooltip"
      class="notes-dict-tooltip"
      role="tooltip"
      :style="{ top: `${dictionaryTooltip.y}px`, left: `${dictionaryTooltip.x}px` }"
    >
      {{ dictionaryTooltip.text }}
    </div>
  </div>
</template>

<style scoped>
.notes-page {
  position: relative;
  display: grid;
  grid-template-columns: minmax(180px, 220px) 1fr;
  gap: 0;
  flex: 1;
  width: 100%;
  height: 100vh;
  max-height: 100vh;
  min-height: 0;
  box-sizing: border-box;
  background: #f4f0fa;
  border-radius: 0;
  overflow: hidden;
  border: none;
  border-left: 1px solid #e6ddf2;
}

.notes-page--sidebar-collapsed {
  grid-template-columns: 36px 1fr;
}

.notes-page__sidebar {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: #efe6f8;
  border-right: 1px solid #e0d4ee;
  min-width: 0;
}

.notes-page__sidebar-header {
  padding: 0.65rem 0.65rem 0.5rem;
  border-bottom: 1px solid #e0d4ee;
  flex-shrink: 0;
}

.notes-page__sidebar-title-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.notes-page__sidebar-title-actions {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  flex-shrink: 0;
}

.notes-page__title {
  flex: 1;
  min-width: 0;
  font-size: 1.05rem;
  font-weight: 700;
  color: #3b2a4a;
  margin: 0;
  line-height: 1.2;
}

.notes-page__sidebar-toggle {
  flex-shrink: 0;
  width: 1.6rem;
  height: 1.6rem;
  border: 1px solid #d5c4e6;
  border-radius: 6px;
  background: #fff;
  color: #5a4a68;
  cursor: pointer;
  font: inherit;
  font-size: 0.85rem;
  line-height: 1;
}

.notes-page__sidebar-toggle:hover {
  background: #f7f1fb;
}

.notes-page__sidebar-rail {
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-right: 1px solid #e0d4ee;
  background: #efe6f8;
  color: #5a4a68;
  cursor: pointer;
  padding: 0.4rem 0;
  min-height: 0;
}

.notes-page__sidebar-rail:hover {
  background: #e6daf3;
}

.notes-page__sidebar-rail-label {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  font-size: 0.8rem;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.notes-page__meta {
  margin: 0.2rem 0 0.5rem;
  font-size: 0.72rem;
  color: #6d5a7e;
}

.notes-page--in-vault {
  background: var(--notes-vault-page-bg, #f4f0fa);
  border-color: var(--notes-vault-border-strong, #e6ddf2);
}

.notes-page--in-vault .notes-page__sidebar {
  background: var(--notes-vault-sidebar-bg, #faf7ff);
  border-right-color: var(--notes-vault-border, #e6ddf2);
}

.notes-page--in-vault .notes-page__sidebar-footer {
  border-top-color: var(--notes-vault-border, #e6ddf2);
}

.notes-page--in-vault .notes-page__main {
  background: var(--notes-vault-main-bg, #faf7fd);
}

.notes-page--in-vault :deep(.notes-tabs) {
  background: var(--notes-vault-tabs-bg, #efe6f8);
  border-bottom-color: var(--notes-vault-border, #e0d4ee);
}

.notes-page--in-vault :deep(.notes-tabs__tab) {
  color: var(--notes-vault-text-muted, #6d5a7e);
}

.notes-page--in-vault :deep(.notes-tabs__tab--active) {
  background: var(--notes-vault-main-bg, #faf7fd);
  border-color: var(--notes-vault-border, #e0d4ee);
  color: var(--notes-vault-title-tab, var(--notes-vault-title, var(--notes-vault-color, #3b2a4a)));
}

.notes-page--in-vault :deep(.notes-tabs__tab:hover) {
  background: var(--notes-vault-selection-hover, rgba(255, 255, 255, 0.45));
  color: var(--notes-vault-title-tab, var(--notes-vault-title, var(--notes-vault-color, #3b2a4a)));
}

.notes-page--in-vault :deep(.notes-tabs__close) {
  color: var(--notes-vault-text-muted, #8a779c);
}

.notes-page--in-vault :deep(.notes-tabs__close:hover) {
  background: var(--notes-vault-selection-hover, rgba(60, 40, 80, 0.08));
  color: var(--notes-vault-title-tab, var(--notes-vault-color, #3b2a4a));
}

.notes-page--in-vault .notes-page__editor-header {
  background: var(--notes-vault-header-bg, #f3ebf9);
  border-bottom-color: var(--notes-vault-border, #e6ddf2);
}

.notes-page--in-vault .notes-page__title-input {
  color: var(--notes-vault-title-main, var(--notes-vault-title, var(--notes-vault-color, #3b2a4a)));
}

.notes-page--in-vault .notes-page__title {
  color: var(--notes-vault-title, var(--notes-vault-color, #3b2a4a));
}

.notes-page--in-vault .notes-page__folder-label,
.notes-page--in-vault .notes-page__meta,
.notes-page--in-vault .notes-page__save-msg {
  color: var(--notes-vault-text-muted, #6d5a7e);
}

.notes-page--in-vault .notes-page__folder-select,
.notes-page--in-vault .notes-page__search {
  border-color: var(--notes-vault-border-strong, #d5c4e6);
  background: var(--notes-vault-input-bg, #fff);
  color: var(--notes-vault-input-text, var(--notes-vault-text, #3b2a4a));
}

.notes-page--in-vault .notes-page__icon-btn {
  color: var(--notes-vault-icon, #72a098);
}

.notes-page--in-vault .notes-page__icon-btn:hover {
  color: var(--notes-vault-color, #ad81be);
  background: var(--notes-vault-icon-hover-bg, transparent);
}

.notes-page--in-vault .notes-page__icon-btn--active {
  color: var(--notes-vault-color, #ad81be);
}

.notes-page--in-vault .notes-page__mode-switch {
  border-color: var(--notes-vault-border-strong, #72a098);
  background: var(--notes-vault-mode-bg, #e8f6ee);
}

.notes-page--in-vault .notes-page__mode {
  color: var(--notes-vault-main-text, var(--notes-vault-text, #3d5c50));
}

.notes-page--in-vault .notes-page__mode--active {
  background: var(--notes-vault-mode-active, #95d1aa);
  color: var(--notes-vault-mode-active-text, var(--notes-vault-btn-text, #244438));
}

.notes-page--in-vault .notes-page__btn {
  border-color: var(--notes-vault-border-strong, #d5c4e6);
  background: var(--notes-vault-input-bg, #fff);
  color: var(--notes-vault-input-text, var(--notes-vault-main-text, #3b2a4a));
}

.notes-page--in-vault .notes-page__btn--primary {
  background: var(--notes-vault-btn-bg, #d5b5ea);
  border-color: var(--notes-vault-color, #c5a0dc);
  color: var(--notes-vault-btn-text, #fff);
}

.notes-page--in-vault .notes-page__back-btn {
  border-color: var(--notes-vault-border-strong, rgba(173, 129, 190, 0.35));
  color: var(--notes-vault-input-text, var(--notes-vault-text, #3d2f4a));
  background: var(--notes-vault-input-bg, #fff);
}

.notes-page--in-vault .notes-page__vault-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--notes-vault-btn-text, #3d2f4a);
  background: var(--notes-vault-color, #ad81be);
  border: 1px solid color-mix(in srgb, var(--notes-vault-color, #ad81be) 30%, transparent);
}

.notes-page--in-vault .notes-page__sidebar-rail {
  background: var(--notes-vault-sidebar-bg, #efe6f8);
  border-right-color: var(--notes-vault-border, #e0d4ee);
  color: var(--notes-vault-icon, #ad81be);
}

.notes-page--in-vault .notes-page__editor {
  background: var(--notes-vault-input-bg, #fff);
  color: var(--notes-vault-input-text, var(--notes-vault-main-text, #2f243a));
  border-right-color: var(--notes-vault-border, #e6ddf2);
}

.notes-page--in-vault .notes-page__preview {
  background: var(--notes-vault-main-bg, #faf7fd);
  color: var(--notes-vault-main-text, #2f243a);
}

.notes-page--in-vault .notes-page__empty {
  color: var(--notes-vault-main-text-muted, var(--notes-vault-text-muted, #6d5a7e));
}

.notes-page__vault-nav {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-bottom: 0.45rem;
  flex-wrap: wrap;
}

.notes-page__back-btn {
  border: 1px solid color-mix(in srgb, var(--notes-vault-color, #ad81be) 35%, transparent);
  background: #fff;
  color: #3d2f4a;
  border-radius: 8px;
  padding: 0.28rem 0.55rem;
  font-size: 0.78rem;
  font-weight: 650;
  cursor: pointer;
}

.notes-page__vault-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 700;
  color: #3d2f4a;
  background: color-mix(in srgb, var(--notes-vault-accent, #d5b5ea) 65%, white);
  border: 1px solid color-mix(in srgb, var(--notes-vault-color, #ad81be) 30%, transparent);
  min-width: 0;
}

.notes-page__vault-badge-icon {
  font-size: 0.68rem;
  line-height: 1;
  flex-shrink: 0;
}

.notes-page__vault-title-icon {
  margin-right: 0.3rem;
  font-size: 0.82em;
  line-height: 1;
}

.notes-page__vault-theme-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.6rem;
  height: 1.6rem;
  border-radius: 6px;
  border: 1px solid color-mix(in srgb, var(--notes-vault-color, #ad81be) 35%, transparent);
  background: var(--notes-vault-input-bg, #fff);
  color: var(--notes-vault-icon, #ad81be);
  cursor: pointer;
}

.notes-page__vault-theme-btn svg {
  width: 0.95rem;
  height: 0.95rem;
}

.notes-page__vault-theme-btn:hover {
  background: var(--notes-vault-icon-hover-bg, rgba(255, 255, 255, 0.6));
  color: var(--notes-vault-color, #ad81be);
}

.notes-page__tree-scroll {
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow-x: hidden;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

.notes-page__vaults {
  margin-bottom: 0.75rem;
  padding-bottom: 0.65rem;
  border-bottom: 1px dashed #d5c4e6;
}

.notes-page__vaults--collapsed {
  margin-bottom: 0.45rem;
  padding-bottom: 0.35rem;
}

.notes-page__vaults-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.25rem;
}

.notes-page__vaults--collapsed .notes-page__vaults-head {
  margin-bottom: 0;
}

.notes-page__vaults-head-actions {
  display: flex;
  align-items: center;
  gap: 0.1rem;
  flex-shrink: 0;
}

.notes-page__vaults-head-actions .notes-page__icon-btn {
  width: 1.75rem;
  height: 1.75rem;
}

.notes-page__vaults-head-actions .notes-page__icon-btn svg {
  width: 1rem;
  height: 1rem;
}

.notes-page__vaults-toggle {
  transition: transform 0.15s ease;
}

.notes-page__vaults--collapsed .notes-page__vaults-toggle {
  transform: rotate(-90deg);
}

.notes-page__icon-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.notes-page__icon-btn:disabled:hover {
  color: var(--color-tertiary, #72a098);
  background: transparent;
}

.notes-page__vaults-title {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 800;
  color: #3d2f4a;
  letter-spacing: 0.02em;
  text-transform: uppercase;
}

.notes-page__vaults-hint {
  margin: 0 0 0.35rem;
  font-size: 0.65rem;
  line-height: 1.3;
  color: #8b7a96;
}

.notes-page__vaults-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.45rem;
}

.notes-page__vault-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.15rem;
  width: 100%;
  padding: 0.55rem 0.65rem;
  border-radius: 12px;
  border: 1px solid color-mix(in srgb, var(--notes-vault-color, #ad81be) 35%, transparent);
  background: var(--notes-vault-graph-bg);
  text-align: left;
  cursor: pointer;
  transition: transform 0.12s ease, box-shadow 0.12s ease;
}

.notes-page__vault-card:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px color-mix(in srgb, var(--notes-vault-color, #ad81be) 18%, transparent);
}

.notes-page__vault-card-head {
  display: flex;
  align-items: center;
  gap: 0.32rem;
  width: 100%;
  min-width: 0;
  padding-right: 2.4rem;
}

.notes-page__vault-card-icon {
  font-size: 0.76rem;
  line-height: 1;
  flex-shrink: 0;
}

.notes-page__vault-card-name {
  font-size: 0.84rem;
  font-weight: 750;
  color: #2c2434;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notes-page__vault-card-meta {
  font-size: 0.68rem;
  color: #6d5a7e;
}

.notes-page__vault-card-delete {
  position: absolute;
  top: 0.35rem;
  right: 0.4rem;
  width: 1.25rem;
  height: 1.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  color: #8b7a96;
  font-size: 1rem;
  line-height: 1;
}

.notes-page__vault-card-theme {
  position: absolute;
  top: 0.35rem;
  right: 1.75rem;
  width: 1.25rem;
  height: 1.25rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  color: var(--notes-vault-icon, #8b7a96);
}

.notes-page__vault-card-theme svg {
  width: 0.85rem;
  height: 0.85rem;
}

.notes-page__vault-card-theme:hover {
  background: rgba(0, 0, 0, 0.06);
  color: var(--notes-vault-color, #ad81be);
}

.notes-page__vault-card-delete:hover {
  background: rgba(0, 0, 0, 0.06);
  color: #c0392b;
}

.notes-page__vaults-empty {
  margin: 0;
  font-size: 0.75rem;
  color: #8b7a96;
  font-style: italic;
}

.notes-page__section-label {
  margin: 0 0 0.35rem;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #8b7a96;
}

.notes-page__sidebar-actions {
  display: flex;
  gap: 0.35rem;
  margin-bottom: 0.45rem;
}

.notes-page__toc {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  min-height: 0;
}

.notes-page__toc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.notes-page__toc-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 800;
  color: #ad81be;
}

.notes-page__toc-empty {
  margin: 0;
  padding: 0.75rem 0.15rem;
  font-size: 0.88rem;
  line-height: 1.45;
  color: #8b7a96;
}

.notes-page__icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--color-tertiary, #72a098);
  cursor: pointer;
}

.notes-page__icon-btn:hover {
  color: var(--color-success, #95d1aa);
  background: transparent;
}

.notes-page__icon-btn--active {
  color: var(--color-success, #95d1aa);
}

.notes-page__icon-btn svg {
  width: 1.15rem;
  height: 1.15rem;
}

.notes-page__file-input {
  display: none;
}

.notes-page__icon-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.notes-page__image-stage {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.25rem;
  background: rgba(244, 240, 250, 0.65);
}

.notes-page__image-stage img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  border-radius: 10px;
  box-shadow: 0 10px 28px rgba(44, 62, 80, 0.12);
}

.notes-page__search {
  width: 100%;
  border: 1px solid #d5c4e6;
  border-radius: 6px;
  padding: 0.3rem 0.45rem;
  background: #fff;
  color: #3b2a4a;
  font: inherit;
  font-size: 0.8rem;
}

.notes-page__tree {
  flex: 1;
  min-height: 0;
  min-width: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 0.35rem 0.3rem 0.75rem;
}

.notes-page__sidebar-footer {
  flex-shrink: 0;
  display: flex;
  justify-content: flex-end;
  padding: 0.35rem 0.45rem 0.5rem;
  border-top: 1px solid #e0d4ee;
}

.notes-page__tree-status,
.notes-page__tree-empty {
  padding: 0.75rem;
  color: #6d5a7e;
  font-size: 0.8rem;
}

.notes-sidebar-menu {
  position: fixed;
  z-index: 80;
  min-width: 190px;
  padding: 0.3rem;
  border: 1px solid #e0d4ee;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 10px 28px rgba(70, 40, 100, 0.16);
  display: flex;
  flex-direction: column;
}

.notes-sidebar-menu button {
  border: 0;
  background: transparent;
  text-align: left;
  padding: 0.4rem 0.55rem;
  border-radius: 8px;
  color: #3d3150;
  font: inherit;
  font-size: 0.84rem;
  cursor: pointer;
}

.notes-sidebar-menu button:hover {
  background: #f3eaf8;
}

.notes-sidebar-menu__backdrop {
  position: fixed;
  inset: 0;
  z-index: 79;
}

.notes-page__tree-status--error {
  color: #a33;
}

.notes-page__main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow: hidden;
  background: #faf7fd;
}

.notes-page__editor-header {
  flex-shrink: 0;
  padding: 0.7rem 1rem 0.55rem;
  border-bottom: 1px solid #e6ddf2;
  background: #f3ebf9;
}

.notes-page__title-input {
  width: 100%;
  border: none;
  background: transparent;
  font-size: 1.25rem;
  font-weight: 700;
  color: #3b2a4a;
  margin-bottom: 0.2rem;
  outline: none;
}

.notes-page__reading {
  margin: 0 0 0.55rem;
  font-size: 0.82rem;
  font-weight: 650;
  color: #8a6aa3;
}

.notes-page__editor-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}

.notes-page__folder-label {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.85rem;
  color: #6d5a7e;
}

.notes-page__folder-select {
  border: 1px solid #d5c4e6;
  border-radius: 8px;
  padding: 0.3rem 0.45rem;
  background: #fff;
  font: inherit;
  color: #3b2a4a;
}

.notes-page__pin-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.1rem;
  height: 2.1rem;
  border: 1px solid #d5c4e6;
  border-radius: 8px;
  background: #fff;
  color: #6d5a7e;
  cursor: pointer;
  padding: 0;
}

.notes-page__pin-btn svg {
  width: 1rem;
  height: 1rem;
  display: block;
}

.notes-page__pin-btn:hover,
.notes-page__pin-btn--on {
  color: var(--notes-vault-color, #5b3d7a);
  border-color: var(--notes-vault-color, #ad81be);
  background: rgba(213, 181, 234, 0.25);
}

.notes-page__pin-btn:disabled {
  opacity: 0.55;
  cursor: wait;
}

.notes-page__mode-switch {
  display: inline-flex;
  border: 1px solid var(--color-tertiary, #72a098);
  border-radius: 8px;
  overflow: hidden;
  background: #e8f6ee;
}

.notes-wiki-suggest {
  position: fixed;
  z-index: 1200;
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

.notes-wiki-suggest__hint {
  margin: 0.15rem 0.45rem 0.35rem;
  font-size: 0.72rem;
  color: #7a7164;
}

.notes-wiki-suggest__item {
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

.notes-wiki-suggest__item:hover,
.notes-wiki-suggest__item--active {
  background: #ebe4d8;
}

.notes-page__mode {
  border: none;
  background: transparent;
  padding: 0.35rem 0.65rem;
  font: inherit;
  font-size: 0.85rem;
  color: #3d5c50;
  cursor: pointer;
}

.notes-page__mode--active {
  background: var(--color-success, #95d1aa);
  color: #244438;
  font-weight: 600;
}

.notes-page__btn {
  border: 1px solid #d5c4e6;
  background: #fff;
  color: #3b2a4a;
  border-radius: 8px;
  padding: 0.3rem 0.55rem;
  font: inherit;
  font-size: 0.78rem;
  cursor: pointer;
}

.notes-page__btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.notes-page__btn--primary {
  background: var(--color-primary, #d5b5ea);
  border-color: #c5a0dc;
  font-weight: 600;
}

.notes-page__btn--danger {
  color: #8a3030;
  border-color: #e0b4b4;
  background: #fff5f5;
}

.notes-page__save-msg {
  margin: 0.4rem 0 0;
  font-size: 0.8rem;
  color: #6d5a7e;
}

.notes-page__save-msg--error {
  color: #a33;
}

.notes-page__workbench {
  display: flex;
  flex: 1;
  min-height: 0;
  min-width: 0;
}

.notes-page__workbench .notes-page__panes {
  flex: 1 1 auto;
  min-width: 0;
}

.notes-page__panes {
  flex: 1 1 auto;
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.notes-page__editor,
.notes-page__preview {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  height: auto;
  overflow: auto;
}

.notes-page__editor {
  width: 100%;
  border: none;
  resize: none;
  padding: 1rem 1.1rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.92rem;
  line-height: 1.55;
  color: #2f243a;
  background: #fff;
  outline: none;
}

.notes-page__editor--locate::selection {
  background: #f0b429;
  color: #2a1a12;
}

.notes-page__preview {
  padding: 1rem 1.25rem 2rem;
  background: #faf7fd;
  color: #2f243a;
  -webkit-overflow-scrolling: touch;
}

.notes-page__empty {
  flex: 1;
  display: grid;
  place-content: center;
  gap: 0.75rem;
  text-align: center;
  color: #6d5a7e;
}

.notes-prompt {
  position: fixed;
  inset: 0;
  z-index: 5000;
}

.notes-prompt__overlay {
  position: absolute;
  inset: 0;
  background: rgba(40, 25, 55, 0.35);
}

.notes-prompt__card {
  position: absolute;
  z-index: 1;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  width: min(420px, calc(100vw - 2rem));
  background: #fff;
  border-radius: 14px;
  padding: 1.1rem 1.2rem;
  box-shadow: 0 16px 40px rgba(60, 30, 80, 0.18);
  display: grid;
  gap: 0.75rem;
}

.notes-prompt__title {
  margin: 0;
  font-size: 1.1rem;
  color: #3b2a4a;
}

.notes-prompt__input {
  width: 100%;
  border: 1px solid #d5c4e6;
  border-radius: 8px;
  padding: 0.55rem 0.7rem;
  font: inherit;
}

.notes-prompt__error {
  margin: 0;
  color: #a33;
  font-size: 0.85rem;
}

.notes-prompt__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

:deep(.markdown-body) {
  line-height: 1.65;
}

:deep(.markdown-body h1),
:deep(.markdown-body h2),
:deep(.markdown-body h3),
:deep(.markdown-body h4),
:deep(.markdown-body h5),
:deep(.markdown-body h6) {
  margin: 1.2em 0 0.45em;
  line-height: 1.25;
  color: #3b2a4a;
}

.notes-page--in-vault :deep(.markdown-body h1),
.notes-page--in-vault :deep(.markdown-body h2),
.notes-page--in-vault :deep(.markdown-body h3),
.notes-page--in-vault :deep(.markdown-body h4),
.notes-page--in-vault :deep(.markdown-body h5),
.notes-page--in-vault :deep(.markdown-body h6) {
  color: var(--notes-vault-main-text, #3b2a4a);
}

.notes-page--in-vault :deep(.markdown-body h1) {
  border-bottom-color: var(--notes-vault-border, #e6ddf2);
}

:deep(.markdown-body h1) {
  font-size: 1.7rem;
  border-bottom: 1px solid #e6ddf2;
  padding-bottom: 0.3rem;
}

:deep(.markdown-body h2) {
  font-size: 1.35rem;
}

:deep(.markdown-body p),
:deep(.markdown-body ul),
:deep(.markdown-body ol),
:deep(.markdown-body blockquote),
:deep(.markdown-body pre),
:deep(.markdown-body table) {
  margin: 0.7em 0;
}

:deep(.markdown-body ul),
:deep(.markdown-body ol) {
  padding-left: 1.4rem;
}

:deep(.markdown-body ul ul),
:deep(.markdown-body ol ol),
:deep(.markdown-body ul ol),
:deep(.markdown-body ol ul) {
  margin: 0.25em 0;
  padding-left: 1.25rem;
}

:deep(.markdown-body blockquote) {
  border-left: 3px solid var(--color-primary, #d5b5ea);
  padding: 0.2rem 0.85rem;
  color: #5a4a68;
  background: #f3ebf9;
}

:deep(.markdown-body code) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 0.88em;
  background: #efe6f8;
  padding: 0.1em 0.35em;
  border-radius: 4px;
}

:deep(.markdown-body pre) {
  background: #2a2233;
  color: #f4eef8;
  padding: 0.85rem 1rem;
  border-radius: 10px;
  overflow: auto;
}

:deep(.markdown-body pre code) {
  background: transparent;
  padding: 0;
  color: inherit;
}

:deep(.markdown-body table) {
  border-collapse: collapse;
  width: 100%;
  display: block;
  overflow-x: auto;
}

:deep(.markdown-body th),
:deep(.markdown-body td) {
  border: 1px solid #dccfe9;
  padding: 0.4rem 0.65rem;
}

:deep(.markdown-body th) {
  background: #efe6f8;
  color: #2f243a;
}

.notes-page--in-vault :deep(.markdown-body table th),
.notes-page--in-vault :deep(.markdown-body table td) {
  border-color: var(--notes-vault-table-border, var(--notes-vault-border-strong, #dccfe9));
  color: var(--notes-vault-main-text, #2f243a);
}

.notes-page--in-vault :deep(.markdown-body table th) {
  background: var(--notes-vault-table-header-bg, #efe6f8);
  color: var(--notes-vault-table-header-text, #2f243a);
}

:deep(.markdown-body a) {
  color: #6b4a8a;
}

:deep(.markdown-body a.note-wikilink) {
  color: #5a3d7a;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

:deep(.markdown-body .notes-tierlist-widget) {
  margin: 0.85em 0;
  max-width: 100%;
  min-width: 0;
}

:deep(.markdown-body .notes-tierlist-host) {
  display: block;
  max-width: 100%;
  min-width: 0;
}

:deep(.markdown-body .notes-chart-widget) {
  margin: 0.85em 0;
  max-width: 100%;
  min-width: 0;
}

:deep(.markdown-body .notes-chart-host) {
  display: block;
  max-width: 100%;
  min-width: 0;
}

:deep(.markdown-body .notes-html-widget) {
  margin: 0.85rem 0;
  padding: 0.45rem 0.4rem 0.55rem;
  border-radius: 12px;
  border: 1px solid #e0d4ee;
  background: #fff;
  overflow: visible;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

:deep(.markdown-body .notes-html-widget--full-page) {
  margin: 0;
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  overflow: hidden;
}

:deep(.markdown-body .notes-html-widget__frame) {
  width: 100%;
  max-width: 100%;
  border: 0;
  display: block;
  background: transparent;
  overflow: visible;
}

:deep(.markdown-body a.note-wikilink--missing) {
  color: #a33;
  text-decoration-style: dashed;
}

:deep(.markdown-body .notes-dict-term) {
  border-bottom: 1px dotted #9b7ab8;
  cursor: help;
}

:deep(.markdown-body mark) {
  background: #fff3a3;
  border-radius: 2px;
  padding: 0 0.12em;
  color: inherit;
}

:deep(.markdown-body u) {
  text-underline-offset: 2px;
}

.notes-page__tree--drop-root {
  outline: 1px dashed #8e6aa8;
  outline-offset: -2px;
  border-radius: 8px;
  background: rgba(173, 129, 190, 0.12);
}

.notes-page__tree-drop-hint {
  margin: 0 0 0.35rem;
  padding: 0.35rem 0.5rem;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 650;
  color: #6b5280;
  background: rgba(213, 181, 234, 0.35);
  text-align: center;
}

.notes-page__dashboard-pin-toast {
  position: fixed;
  z-index: 1200;
  left: 50%;
  bottom: 1.25rem;
  transform: translateX(-50%);
  margin: 0;
  padding: 0.55rem 0.95rem;
  border-radius: 999px;
  background: #3b2a4a;
  color: #fff;
  font-size: 0.85rem;
  font-weight: 700;
  box-shadow: 0 10px 28px rgba(58, 34, 86, 0.28);
}

.notes-dict-tooltip {
  position: fixed;
  z-index: 1150;
  transform: translate(-50%, calc(-100% - 8px));
  max-width: min(320px, calc(100vw - 2rem));
  padding: 0.55rem 0.7rem;
  border-radius: 10px;
  background: #2f203f;
  color: #f8f4fc;
  font-size: 0.84rem;
  line-height: 1.4;
  white-space: pre-wrap;
  pointer-events: none;
  box-shadow: 0 10px 24px rgba(24, 16, 36, 0.28);
}

:deep(.markdown-body img) {
  max-width: 100%;
  border-radius: 8px;
}

:deep(.markdown-body hr) {
  border: none;
  border-top: 1px solid #e0d4ee;
  margin: 1.4rem 0;
}

:deep(.markdown-body input[type='checkbox']) {
  margin-right: 0.4rem;
}

@media (max-width: 900px) {
  .notes-page,
  .notes-page--sidebar-collapsed,
  .notes-page--mobile {
    grid-template-columns: 1fr;
    grid-template-rows: 1fr;
    height: 100vh;
    max-height: 100vh;
    min-height: 0;
  }

  .notes-page__drawer-overlay {
    position: absolute;
    inset: 0;
    z-index: 25;
    background: rgba(40, 25, 55, 0.35);
  }

  .notes-page__sidebar {
    position: absolute;
    top: 0;
    left: auto;
    right: 0;
    bottom: 0;
    width: min(300px, 86vw);
    max-height: none;
    z-index: 26;
    border-right: none;
    border-left: 1px solid #e0d4ee;
    border-bottom: none;
    transform: translateX(105%);
    transition: transform 0.2s ease;
    box-shadow: -8px 0 28px rgba(60, 30, 80, 0.16);
    pointer-events: none;
  }

  .notes-page--drawer-open .notes-page__sidebar {
    transform: translateX(0);
    pointer-events: auto;
  }

  .notes-page__sidebar-rail {
    position: absolute;
    top: 50%;
    left: auto;
    right: 0;
    z-index: 20;
    width: 1.55rem;
    min-height: 3.8rem;
    transform: translateY(-50%);
    border: 1px solid rgba(224, 212, 238, 0.55);
    border-right: none;
    border-radius: 10px 0 0 10px;
    background: rgba(239, 230, 248, 0.42);
    color: rgba(90, 74, 104, 0.72);
    box-shadow: none;
    backdrop-filter: blur(4px);
  }

  .notes-page__sidebar-rail:hover,
  .notes-page__sidebar-rail:focus-visible {
    background: rgba(239, 230, 248, 0.92);
    color: #5a4a68;
  }

  .notes-page__sidebar-rail-label {
    writing-mode: vertical-rl;
    transform: none;
    font-size: 0.68rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    opacity: 0.85;
  }

  .notes-page__main {
    padding-right: 1.15rem;
  }

  .notes-page__editor {
    border-right: none;
  }
}

@media (prefers-color-scheme: dark) {
  .notes-page:not(.notes-page--in-vault) {
    background: #1a1524;
    border-left-color: rgba(213, 181, 234, 0.22);
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__sidebar {
    background: #221a2e;
    border-right-color: rgba(213, 181, 234, 0.18);
  }

  .notes-page__sidebar-header {
    border-bottom-color: rgba(213, 181, 234, 0.18);
  }

  .notes-page__title,
  .notes-page__toc-title {
    color: #f0e8f8;
  }

  .notes-page__sidebar-toggle {
    background: #2a2438;
    border-color: rgba(173, 129, 190, 0.4);
    color: #e8dcf5;
  }

  .notes-page__image-stage {
    background: rgba(26, 21, 36, 0.55);
  }

  .notes-page__sidebar-toggle:hover {
    background: #342c44;
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__sidebar-rail {
    background: #221a2e;
    border-right-color: rgba(213, 181, 234, 0.18);
    color: #c5b8d2;
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__sidebar-rail:hover {
    background: #2a2438;
  }

  .notes-page__meta,
  .notes-page__folder-label,
  .notes-page__save-msg,
  .notes-page__tree-status,
  .notes-page__tree-empty,
  .notes-page__vaults-empty,
  .notes-page__section-label,
  .notes-page__toc-empty,
  .notes-page__empty {
    color: #b8a8c8;
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__main {
    background: #1f1a2c;
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__editor-header {
    background: #241c30;
    border-bottom-color: rgba(213, 181, 234, 0.18);
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__title-input {
    color: #f0e8f8;
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__reading {
    color: #d5b5ea;
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__search,
  .notes-page:not(.notes-page--in-vault) .notes-page__folder-select,
  .notes-page:not(.notes-page--in-vault) .notes-page__btn {
    background: #2a2438;
    border-color: rgba(173, 129, 190, 0.4);
    color: #f0e8f8;
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__mode-switch {
    background: #2a2438;
    border-color: rgba(114, 160, 152, 0.45);
  }

  .notes-page__mode {
    color: #c5d8d2;
  }

  .notes-page__mode--active {
    background: rgba(149, 209, 170, 0.35);
    color: #e8f6ee;
  }

  .notes-page__btn--primary {
    background: #ad81be;
    border-color: #9b6fb3;
    color: #fff;
  }

  .notes-page__btn--danger {
    color: #f0b4b4;
    border-color: rgba(192, 57, 43, 0.45);
    background: rgba(80, 30, 30, 0.45);
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__editor {
    background: #1a1524;
    color: #f0e8f8;
    border-right-color: rgba(213, 181, 234, 0.18);
  }

  .notes-page:not(.notes-page--in-vault) .notes-page__preview {
    background: #1f1a2c;
    color: #f0e8f8;
  }

  .notes-page__sidebar-footer {
    border-top-color: rgba(213, 181, 234, 0.18);
  }

  .notes-page__icon-btn {
    color: #9ec4bc;
  }

  .notes-page__icon-btn:hover,
  .notes-page__icon-btn--active {
    color: #b8e0c8;
  }

  .notes-page__vault-card {
    color: #f0e8f8;
  }

  .notes-page__vault-card-name {
    color: #f0e8f8;
  }

  .notes-page__vault-card-meta {
    color: #b8a8c8;
  }

  .notes-page__vault-card-delete:hover {
    background: rgba(255, 255, 255, 0.08);
    color: #f07070;
  }

  .notes-page__back-btn {
    background: #2a2438;
    border-color: rgba(173, 129, 190, 0.4);
    color: #e8dcf5;
  }

  .notes-page--in-vault .notes-page__vault-badge {
    color: var(--notes-vault-btn-text, #f0e8f8);
    background: var(--notes-vault-color, #ad81be);
  }

  .notes-page--in-vault .notes-page__mode--active {
    color: var(--notes-vault-mode-active-text, var(--notes-vault-btn-text, #1a1524));
  }

  .notes-page:not(.notes-page--in-vault) :deep(.markdown-body h1),
  .notes-page:not(.notes-page--in-vault) :deep(.markdown-body h2),
  .notes-page:not(.notes-page--in-vault) :deep(.markdown-body h3),
  .notes-page:not(.notes-page--in-vault) :deep(.markdown-body h4),
  .notes-page:not(.notes-page--in-vault) :deep(.markdown-body h5),
  .notes-page:not(.notes-page--in-vault) :deep(.markdown-body h6) {
    color: #f0e8f8;
  }

  .notes-page:not(.notes-page--in-vault) :deep(.markdown-body h1) {
    border-bottom-color: rgba(213, 181, 234, 0.22);
  }

  .notes-page__pin-btn {
    background: #2a2438;
    border-color: rgba(173, 129, 190, 0.4);
    color: #c5b8d2;
  }

  .notes-page__pin-btn:hover,
  .notes-page__pin-btn--on {
    color: #f0e8f8;
    background: rgba(213, 181, 234, 0.18);
  }

  .notes-wiki-suggest {
    background: #2a2433;
    border-color: rgba(213, 181, 234, 0.22);
    color: #f0e8f8;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.35);
  }

  .notes-wiki-suggest__hint {
    color: #b8a8c8;
  }

  .notes-wiki-suggest__item:hover,
  .notes-wiki-suggest__item--active {
    background: rgba(213, 181, 234, 0.14);
  }

  .notes-page--in-vault :deep(.markdown-body h1),
  .notes-page--in-vault :deep(.markdown-body h2),
  .notes-page--in-vault :deep(.markdown-body h3),
  .notes-page--in-vault :deep(.markdown-body h4),
  .notes-page--in-vault :deep(.markdown-body h5),
  .notes-page--in-vault :deep(.markdown-body h6) {
    color: var(--notes-vault-main-text, #f0e8f8);
  }

  .notes-page--in-vault :deep(.markdown-body h1) {
    border-bottom-color: var(--notes-vault-border, rgba(213, 181, 234, 0.22));
  }

  :deep(.markdown-body blockquote) {
    color: #c5b8d2;
    background: rgba(61, 47, 74, 0.45);
  }

  :deep(.markdown-body code) {
    background: #2a2438;
    color: #e8dcf5;
  }

  :deep(.markdown-body a),
  :deep(.markdown-body a.note-wikilink) {
    color: #d5b5ea;
  }

  :deep(.markdown-body a.note-wikilink--missing) {
    color: #f0a0a0;
  }

  :deep(.markdown-body th),
  :deep(.markdown-body td) {
    border-color: rgba(213, 181, 234, 0.25);
  }

  :deep(.markdown-body th) {
    background: #2a2438;
    color: #f0e8f8;
  }

  .notes-page--in-vault :deep(.markdown-body table th),
  .notes-page--in-vault :deep(.markdown-body table td) {
    border-color: var(--notes-vault-table-border, rgba(213, 181, 234, 0.25));
    color: var(--notes-vault-main-text, #f0e8f8);
  }

  .notes-page--in-vault :deep(.markdown-body table th) {
    background: var(--notes-vault-table-header-bg, #2a2438);
    color: var(--notes-vault-table-header-text, #f0e8f8);
  }

  :deep(.markdown-body .notes-html-widget:not(.notes-html-widget--full-page)) {
    border-color: rgba(213, 181, 234, 0.28);
    background: #241c30;
  }

  .notes-prompt__overlay {
    background: rgba(10, 8, 16, 0.65);
  }

  .notes-prompt__card {
    background: #241c30;
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
  }

  .notes-prompt__title {
    color: #f0e8f8;
  }

  .notes-prompt__input {
    background: #2a2438;
    border-color: rgba(173, 129, 190, 0.4);
    color: #f0e8f8;
  }

  .notes-dict-tooltip {
    background: #2a2438;
    color: #f0e8f8;
  }

  @media (max-width: 900px) {
    .notes-page__sidebar-rail {
      background: rgba(34, 26, 46, 0.75);
      border-color: rgba(213, 181, 234, 0.25);
      color: rgba(232, 220, 245, 0.8);
    }

    .notes-page__sidebar-rail:hover,
    .notes-page__sidebar-rail:focus-visible {
      background: rgba(42, 36, 56, 0.95);
      color: #f0e8f8;
    }
  }
}
</style>
