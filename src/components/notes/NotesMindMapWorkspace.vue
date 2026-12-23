<script setup>
import { computed, markRaw, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { VueFlow, useVueFlow, ConnectionMode } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { Controls } from '@vue-flow/controls'
import { MiniMap } from '@vue-flow/minimap'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'
import '@vue-flow/controls/dist/style.css'
import '@vue-flow/minimap/dist/style.css'
import { supabase } from '../../lib/supabase.js'
import {
  MIND_MAP_EDGE_STYLES,
  MIND_MAP_NODE_SHAPES,
  MIND_MAP_NODE_TYPES,
  createMindMapNodeId,
  matchMindMapNodeType,
  mindMapEdgeStyleId,
  normalizeMindMapColor,
  resolveMindMapEdgeStroke,
} from '../../constants/notes/mindMap.js'
import { getMindMap, updateMindMap } from '../../services/notes/mindMaps.js'
import {
  assignMindMapEdgeHandles,
  cloneMindMapGraph,
  normalizeMindMapData,
  pickMindMapEdgeHandles,
  visibleMindMapEdges,
  visibleMindMapNodeIds,
} from '../../utils/notes/mindMapGraph.js'
import { mindMapContentBounds, routeMindMapEdges } from '../../utils/notes/mindMapEdgeRoute.js'
import { layoutMindMapNodes } from '../../utils/notes/mindMapLayout.js'
import { renderMindMapWikiHtml } from '../../utils/notes/mindMapWiki.js'
import { findMindMapNodesByText, findMindMapNodesWithSameText } from '../../utils/notes/mindMapSearch.js'
import NotesMindMapNode from './NotesMindMapNode.vue'
import NotesMindMapEdge from './NotesMindMapEdge.vue'

const props = defineProps({
  userId: { type: String, default: null },
  mapId: { type: String, default: null },
  notes: { type: Array, default: () => [] },
  enableWikiLinks: { type: Boolean, default: false },
})

const emit = defineEmits(['close', 'open-note', 'updated', 'update:title', 'status'])

const FLOW_ID = 'notes-mind-map'
const nodeTypes = { mind: markRaw(NotesMindMapNode) }
const edgeTypes = { mind: markRaw(NotesMindMapEdge) }

const { screenToFlowCoordinate, setViewport, getViewport, setCenter, getSelectedNodes } =
  useVueFlow(FLOW_ID)

const listError = ref('')
const currentId = ref(null)
const title = ref('')
const nodes = ref([])
const edges = ref([])
const legend = ref([])
const legendOpen = ref(false)
const legendLabel = ref('')
const legendColor = ref('#c47b8a')
const viewport = ref({ x: 0, y: 0, zoom: 1 })
const selectedNodeId = ref(null)
const selectedNodeIds = ref([])
const selectedEdgeId = ref(null)
const editingNodeId = ref(null)
const editingField = ref('')
const editingEdgeId = ref(null)
const editSeed = ref('')
const saveStatus = ref('')
const saveError = ref('')
const connectFromId = ref(null)
const linkSearchFromId = ref(null)
const linkSearchPoint = ref(null)
const linkSearchQuery = ref('')
const linkSearchIndex = ref(0)
const linkSearchEl = ref(null)
const bubbleSearchOpen = ref(false)
const bubbleSearchQuery = ref('')
const bubbleSearchIndex = ref(0)
const bubbleSearchEl = ref(null)
const duplicateNotice = ref(null)
const coarsePointer = ref(false)
const darkCanvas = ref(
  typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
)
const history = ref([])
const future = ref([])
const applyingHistory = ref(false)
const menu = ref(null)
const menuEl = ref(null)

let saveTimer = null
let mediaQuery = null
let darkQuery = null

const selectedNode = computed(() => nodes.value.find((node) => node.id === selectedNodeId.value) || null)
const canGroup = computed(() => selectedNodeIds.value.length >= 2)
const canUngroup = computed(() =>
  nodes.value.some((node) => selectedNodeIds.value.includes(node.id) && node.groupId),
)
const selectedEdge = computed(() => edges.value.find((edge) => edge.id === selectedEdgeId.value) || null)
const linkSearchMatches = computed(() =>
  findMindMapNodesByText(nodes.value, linkSearchQuery.value, { excludeId: linkSearchFromId.value }),
)
const linkSearchExact = computed(() =>
  findMindMapNodesWithSameText(nodes.value, linkSearchQuery.value, { excludeId: linkSearchFromId.value }),
)
const linkSearchCanCreate = computed(() => {
  const query = linkSearchQuery.value.trim()
  return Boolean(linkSearchFromId.value && query && !linkSearchExact.value.length)
})
const bubbleSearchMatches = computed(() => findMindMapNodesByText(nodes.value, bubbleSearchQuery.value))
const menuNode = computed(() =>
  menu.value?.kind === 'node' ? nodes.value.find((node) => node.id === menu.value.id) || null : null,
)
const menuEdge = computed(() =>
  menu.value?.kind === 'edge' ? edges.value.find((edge) => edge.id === menu.value.id) || null : null,
)

const visibleIds = computed(() => visibleMindMapNodeIds(nodes.value, edges.value))

const childIds = computed(() => {
  const set = new Set()
  for (const edge of edges.value) set.add(edge.source)
  return set
})

const flowNodes = ref([])
const flowEdges = ref([])

function syncFlow() {
  flowNodes.value = nodes.value
    .filter((node) => visibleIds.value.has(node.id))
    .map((node) => ({
      id: node.id,
      type: 'mind',
      selected: selectedNodeIds.value.includes(node.id),
      position: { x: node.x, y: node.y },
      data: {
        ...node,
        editingField: editingNodeId.value === node.id ? editingField.value : '',
        editSeed: editingNodeId.value === node.id ? editSeed.value : '',
        hasChildren: false,
        textHtml: node.text
          ? renderMindMapWikiHtml(node.text, props.notes, props.enableWikiLinks)
          : '',
        typeHtml: renderMindMapWikiHtml(
          node.typeLabel || '',
          props.notes,
          props.enableWikiLinks,
        ),
        notes: props.notes,
        enableWikiLinks: props.enableWikiLinks,
        dark: darkCanvas.value,
        onCommitText: commitNodeText,
        onCommitType: commitNodeType,
        onCancelEdit: cancelNodeEdit,
        onStartEdit: startEdit,
        onOpenWikiLink: openWikiLink,
      },
    }))
  const visibleEdges = visibleMindMapEdges(nodes.value, edges.value)
  const routes = new Map(routeMindMapEdges(nodes.value, visibleEdges).map((route) => [route.id, route]))
  const selectedIds = new Set(selectedNodeIds.value)
  if (editingNodeId.value) selectedIds.add(editingNodeId.value)
  flowEdges.value = visibleEdges.map((edge) => {
    const route = routes.get(edge.id) || {
      sourceHandle: edge.sourceHandle,
      targetHandle: edge.targetHandle,
      offset: 0,
      labelT: 0.5,
      labelShift: 0,
    }
    const emphasized =
      selectedEdgeId.value === edge.id || selectedIds.has(edge.source) || selectedIds.has(edge.target)
    return {
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: route.sourceHandle,
      targetHandle: route.targetHandle,
      type: 'mind',
      data: {
        label: edge.label,
        dashed: edge.dashed,
        color: edge.color || null,
        routeOffset: route.offset,
        labelT: route.labelT,
        labelShift: route.labelShift,
        arrow: edge.arrow !== false,
        emphasized,
        strokeWidth: emphasized ? 3.2 : 2.5,
        stroke: emphasized
          ? darkCanvas.value
            ? '#ffb15a'
            : '#e4572e'
          : resolveMindMapEdgeStroke(edge.color, {
              selected: false,
              dark: darkCanvas.value,
            }),
        editing: editingEdgeId.value === edge.id,
        editSeed: editingEdgeId.value === edge.id ? editSeed.value : '',
        onCommitLabel: commitEdgeLabel,
        onCancelLabel: cancelEdgeLabel,
        onEditLabel: startEdgeLabelEdit,
      },
      markerEnd: undefined,
    }
  })
}

const defaultEdgeStroke = computed(() =>
  resolveMindMapEdgeStroke(null, { dark: darkCanvas.value }),
)

const saveLabel = computed(() => {
  if (saveStatus.value === 'saving') return 'Enregistrement…'
  if (saveStatus.value === 'error') return 'Erreur'
  if (saveStatus.value === 'saved') return 'Enregistré'
  return ''
})

watch(saveLabel, (label) => {
  emit('status', label)
})

function snapshot() {
  return cloneMindMapGraph(nodes.value, edges.value, legend.value)
}

function pushHistory() {
  if (applyingHistory.value) return
  history.value = [...history.value.slice(-49), snapshot()]
  future.value = []
}

function restore(entry) {
  applyingHistory.value = true
  nodes.value = entry.nodes.map((node) => ({ ...node, colors: [...(node.colors || [])] }))
  edges.value = entry.edges.map((edge) => ({ ...edge }))
  legend.value = (entry.legend || []).map((item) => ({ ...item }))
  applyingHistory.value = false
  scheduleSave()
}

function undo() {
  if (!history.value.length || editingNodeId.value || editingEdgeId.value) return
  future.value = [snapshot(), ...future.value]
  const previous = history.value[history.value.length - 1]
  history.value = history.value.slice(0, -1)
  restore(previous)
}

function redo() {
  if (!future.value.length || editingNodeId.value || editingEdgeId.value) return
  history.value = [...history.value, snapshot()]
  const next = future.value[0]
  future.value = future.value.slice(1)
  restore(next)
}

function currentData() {
  const view = getViewport?.() || viewport.value
  return normalizeMindMapData({
    version: 1,
    nodes: nodes.value,
    edges: edges.value,
    legend: legend.value,
    viewport: view,
  })
}

function setMapTitle(value) {
  const next = String(value ?? '')
  if (next === title.value) return
  title.value = next
  emit('update:title', title.value)
  scheduleSave()
}

function scheduleSave() {
  if (!currentId.value || !props.userId) return
  saveStatus.value = 'saving'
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
  if (!currentId.value || !props.userId) return
  saveStatus.value = 'saving'
  try {
    await updateMindMap(supabase, props.userId, currentId.value, {
      titre: title.value,
      data: currentData(),
    })
    saveStatus.value = 'saved'
    saveError.value = ''
    emit('update:title', title.value)
    emit('updated', { id: currentId.value, titre: title.value || 'Sans titre' })
  } catch (err) {
    console.error(err)
    saveStatus.value = 'error'
    saveError.value = err.message || 'Enregistrement impossible.'
  }
}

async function openMap(id) {
  if (!props.userId) return
  listError.value = ''
  try {
    const map = await getMindMap(supabase, props.userId, id)
    if (!map) {
      listError.value = 'Carte introuvable.'
      return
    }
    currentId.value = map.id
    title.value = map.titre
    emit('update:title', title.value)
    nodes.value = map.data.nodes
    edges.value = map.data.edges
    legend.value = map.data.legend || []
    viewport.value = map.data.viewport
    selectedNodeId.value = null
    selectedNodeIds.value = []
    selectedEdgeId.value = null
    editingNodeId.value = null
    editingField.value = ''
    editingEdgeId.value = null
    history.value = []
    future.value = []
    saveStatus.value = 'saved'
    closeMenu()
    await nextTick()
    setViewport(map.data.viewport)
  } catch (err) {
    console.error(err)
    listError.value = err.message || 'Impossible d’ouvrir la carte.'
  }
}

async function centerOnNode(node) {
  if (!node) return
  await nextTick()
  const zoom = Math.max(getViewport?.()?.zoom || 1, 0.9)
  setCenter(node.x + 110, node.y + 48, { zoom, duration: 280 })
}

function addNodeAt(position, extras = {}) {
  pushHistory()
  const matched = matchMindMapNodeType(extras.typeLabel || 'Idée')
  const node = {
    id: createMindMapNodeId(),
    type: extras.type || matched.type,
    typeLabel: extras.typeLabel || matched.typeLabel,
    text: extras.text || '',
    x: position.x,
    y: position.y,
    noteId: extras.noteId || null,
    collapsed: false,
    shape: 'rounded',
    rotation: 0,
    groupId: null,
    colors: [],
  }
  nodes.value = [...nodes.value, node]
  if (extras.parentId) {
    edges.value = [
      ...edges.value,
      {
        id: createMindMapNodeId(),
        source: extras.parentId,
        target: node.id,
        label: '',
        arrow: true,
        dashed: false,
        color: null,
      },
    ]
  }
  selectedNodeId.value = node.id
  selectedNodeIds.value = [node.id]
  selectedEdgeId.value = null
  editingNodeId.value = node.id
  editingField.value = 'text'
  scheduleSave()
  void centerOnNode(node)
  return node
}

function canvasCenter() {
  const view = getViewport?.() || viewport.value
  return {
    x: (-view.x + 280) / (view.zoom || 1),
    y: (-view.y + 180) / (view.zoom || 1),
  }
}

function addRootNode(position) {
  addNodeAt(position || canvasCenter())
}

function addNodeNear(node) {
  if (!node) {
    addRootNode()
    return
  }
  addNodeAt({ x: node.x + 260, y: node.y + 24 }, { parentId: node.id })
}

function deleteSelection() {
  if (editingNodeId.value || editingEdgeId.value) return
  if (selectedEdgeId.value) {
    pushHistory()
    edges.value = edges.value.filter((edge) => edge.id !== selectedEdgeId.value)
    selectedEdgeId.value = null
    scheduleSave()
    return
  }
  const ids = selectedNodeIds.value.length
    ? selectedNodeIds.value
    : selectedNodeId.value
      ? [selectedNodeId.value]
      : []
  if (!ids.length) return
  pushHistory()
  const remove = new Set(ids)
  nodes.value = nodes.value.filter((node) => !remove.has(node.id))
  edges.value = edges.value.filter((edge) => !remove.has(edge.source) && !remove.has(edge.target))
  selectedNodeId.value = null
  selectedNodeIds.value = []
  scheduleSave()
}

function commitNodeText(id, text) {
  const node = nodes.value.find((item) => item.id === id)
  if (!node) return
  if (node.text !== text) {
    pushHistory()
    nodes.value = nodes.value.map((item) => (item.id === id ? { ...item, text } : item))
    scheduleSave()
  }
  if (editingNodeId.value === id && editingField.value === 'text') {
    editingNodeId.value = null
    editingField.value = ''
    editSeed.value = ''
  }
  const duplicates = findMindMapNodesWithSameText(nodes.value, text, { excludeId: id })
  duplicateNotice.value = duplicates.length
    ? {
        nodeId: id,
        text: String(text || '').trim(),
        ids: duplicates.map((item) => item.id),
        types: [...new Set(duplicates.map((item) => item.typeLabel || 'Type'))],
      }
    : null
}

function closeLinkSearch() {
  linkSearchFromId.value = null
  linkSearchPoint.value = null
  linkSearchQuery.value = ''
  linkSearchIndex.value = 0
}

function linkSearchAnchor(nodeId) {
  const workspace = document.querySelector('.mm__workspace')
  const node = workspace?.querySelector(`.vue-flow__node[data-id="${CSS.escape(nodeId)}"]`)
  if (!workspace || !node) return null
  const host = workspace.getBoundingClientRect()
  const rect = node.getBoundingClientRect()
  const width = 190
  const gap = 8
  let x = rect.right - host.left + gap
  let y = rect.top - host.top
  if (x + width > host.width - gap) x = rect.left - host.left - width - gap
  if (x < gap) x = gap
  if (y < gap) y = gap
  if (y > host.height - 48) y = Math.max(gap, host.height - 48)
  return { x, y }
}

async function openLinkSearch(nodeId) {
  if (!nodeId) return
  closeMenu()
  bubbleSearchOpen.value = false
  connectFromId.value = null
  linkSearchFromId.value = nodeId
  linkSearchPoint.value = linkSearchAnchor(nodeId)
  linkSearchQuery.value = ''
  linkSearchIndex.value = 0
  await nextTick()
  linkSearchPoint.value = linkSearchAnchor(nodeId) || linkSearchPoint.value
  linkSearchEl.value?.focus()
}

function linkToExistingNode(targetId) {
  const sourceId = linkSearchFromId.value
  if (!sourceId || !targetId || sourceId === targetId) return
  onConnect({ source: sourceId, target: targetId })
  const target = nodes.value.find((node) => node.id === targetId)
  closeLinkSearch()
  if (target) {
    selectedNodeId.value = target.id
    selectedNodeIds.value = [target.id]
    void centerOnNode(target)
  }
}

function createLinkedNodeFromSearch() {
  const source = nodes.value.find((node) => node.id === linkSearchFromId.value)
  const text = linkSearchQuery.value.trim()
  if (!source || !text) return
  const existing = findMindMapNodesWithSameText(nodes.value, text, { excludeId: source.id })
  if (existing.length) {
    linkToExistingNode(existing[0].id)
    return
  }
  closeLinkSearch()
  const node = addNodeAt({ x: source.x + 260, y: source.y + 24 }, { parentId: source.id, text })
  editingNodeId.value = null
  editingField.value = ''
  editSeed.value = ''
  const duplicates = findMindMapNodesWithSameText(nodes.value, text, { excludeId: node.id })
  duplicateNotice.value = duplicates.length
    ? {
        nodeId: node.id,
        text,
        ids: duplicates.map((item) => item.id),
        types: [...new Set(duplicates.map((item) => item.typeLabel || 'Type'))],
      }
    : null
}

function confirmLinkSearch() {
  if (linkSearchExact.value.length) {
    const choice = linkSearchMatches.value[linkSearchIndex.value] || linkSearchExact.value[0]
    linkToExistingNode(choice.id)
    return
  }
  if (linkSearchMatches.value.length && !linkSearchCanCreate.value) {
    linkToExistingNode(linkSearchMatches.value[linkSearchIndex.value].id)
    return
  }
  if (linkSearchCanCreate.value && linkSearchIndex.value >= linkSearchMatches.value.length) {
    createLinkedNodeFromSearch()
    return
  }
  if (linkSearchMatches.value.length) {
    linkToExistingNode(linkSearchMatches.value[linkSearchIndex.value].id)
    return
  }
  createLinkedNodeFromSearch()
}

function onLinkSearchKeydown(event) {
  const total = linkSearchMatches.value.length + (linkSearchCanCreate.value ? 1 : 0)
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (total) linkSearchIndex.value = (linkSearchIndex.value + 1) % total
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (total) linkSearchIndex.value = (linkSearchIndex.value - 1 + total) % total
  } else if (event.key === 'Enter') {
    event.preventDefault()
    confirmLinkSearch()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeLinkSearch()
  }
}

async function openBubbleSearch() {
  closeMenu()
  closeLinkSearch()
  bubbleSearchOpen.value = true
  bubbleSearchQuery.value = ''
  bubbleSearchIndex.value = 0
  await nextTick()
  bubbleSearchEl.value?.focus()
}

function closeBubbleSearch() {
  bubbleSearchOpen.value = false
  bubbleSearchQuery.value = ''
  bubbleSearchIndex.value = 0
}

function revealBubble(nodeId) {
  const node = nodes.value.find((item) => item.id === nodeId)
  if (!node) return
  selectedNodeId.value = node.id
  selectedNodeIds.value = [node.id]
  selectedEdgeId.value = null
  closeBubbleSearch()
  void centerOnNode(node)
}

function onBubbleSearchKeydown(event) {
  const total = bubbleSearchMatches.value.length
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (total) bubbleSearchIndex.value = (bubbleSearchIndex.value + 1) % total
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (total) bubbleSearchIndex.value = (bubbleSearchIndex.value - 1 + total) % total
  } else if (event.key === 'Enter') {
    event.preventDefault()
    const match = bubbleSearchMatches.value[bubbleSearchIndex.value]
    if (match) revealBubble(match.id)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    closeBubbleSearch()
  }
}

function ignoreDuplicate() {
  duplicateNotice.value = null
}

function deleteNewDuplicate() {
  const id = duplicateNotice.value?.nodeId
  duplicateNotice.value = null
  if (!id || !nodes.value.some((node) => node.id === id)) return
  pushHistory()
  nodes.value = nodes.value.filter((node) => node.id !== id)
  edges.value = edges.value.filter((edge) => edge.source !== id && edge.target !== id)
  if (selectedNodeId.value === id || selectedNodeIds.value.includes(id)) {
    selectedNodeId.value = null
    selectedNodeIds.value = selectedNodeIds.value.filter((item) => item !== id)
  }
  scheduleSave()
}

function commitNodeType(id, label) {
  const node = nodes.value.find((item) => item.id === id)
  if (!node) return
  const matched = matchMindMapNodeType(label)
  if (node.type !== matched.type || node.typeLabel !== matched.typeLabel) {
    pushHistory()
    nodes.value = nodes.value.map((item) =>
      item.id === id
        ? {
            ...item,
            type: matched.type,
            typeLabel: matched.typeLabel,
            noteId: null,
          }
        : item,
    )
    scheduleSave()
  }
  if (editingNodeId.value === id && editingField.value === 'type') {
    editingNodeId.value = null
    editingField.value = ''
    editSeed.value = ''
  }
}

function cancelNodeEdit(id) {
  if (editingNodeId.value === id) {
    editingNodeId.value = null
    editingField.value = ''
    editSeed.value = ''
  }
}

function startEdit(id, field = 'text', seed = '') {
  selectedNodeId.value = id
  selectedNodeIds.value = [id]
  selectedEdgeId.value = null
  editingEdgeId.value = null
  editingNodeId.value = id
  editingField.value = field
  editSeed.value = seed
}

function commitEdgeLabel(id, label) {
  const edge = edges.value.find((item) => item.id === id)
  if (!edge) return
  const next = String(label ?? '')
  if (edge.label !== next) {
    pushHistory()
    edges.value = edges.value.map((item) => (item.id === id ? { ...item, label: next } : item))
    scheduleSave()
  }
  if (editingEdgeId.value === id) {
    editingEdgeId.value = null
    editSeed.value = ''
  }
}

function cancelEdgeLabel(id) {
  if (editingEdgeId.value === id) {
    editingEdgeId.value = null
    editSeed.value = ''
  }
}

function openWikiLink(noteId) {
  if (!noteId) return
  emit('open-note', noteId)
}

function startEdgeLabelEdit(id, seed = '') {
  selectedEdgeId.value = id
  selectedNodeId.value = null
  editingNodeId.value = null
  editingField.value = ''
  editingEdgeId.value = id
  editSeed.value = seed
}

function applyNodeType(nodeId, label) {
  commitNodeType(nodeId, label)
  closeMenu()
}

function syncSelectedNodes(ids) {
  selectedNodeIds.value = [...new Set(ids.filter(Boolean))]
  selectedNodeId.value = selectedNodeIds.value[0] || null
  if (selectedNodeIds.value.length) selectedEdgeId.value = null
}

function groupSelection() {
  if (selectedNodeIds.value.length < 2) return
  pushHistory()
  const groupId = createMindMapNodeId()
  const ids = new Set(selectedNodeIds.value)
  nodes.value = nodes.value.map((node) => (ids.has(node.id) ? { ...node, groupId } : node))
  scheduleSave()
  closeMenu()
}

function ungroupFromMenu() {
  if (menuNode.value && !selectedNodeIds.value.includes(menuNode.value.id)) {
    syncSelectedNodes([menuNode.value.id])
  }
  ungroupSelection()
}

function ungroupSelection() {
  const groupIds = new Set(
    nodes.value
      .filter((node) => selectedNodeIds.value.includes(node.id) && node.groupId)
      .map((node) => node.groupId),
  )
  if (!groupIds.size) return
  pushHistory()
  nodes.value = nodes.value.map((node) =>
    node.groupId && groupIds.has(node.groupId) ? { ...node, groupId: null } : node,
  )
  scheduleSave()
  closeMenu()
}

function rotateNode(nodeId) {
  const node = nodes.value.find((item) => item.id === nodeId)
  if (!node) return
  pushHistory()
  const rotation = ((Number(node.rotation) || 0) + 90) % 360
  nodes.value = nodes.value.map((item) => (item.id === nodeId ? { ...item, rotation } : item))
  scheduleSave()
}

function applyNodeShape(nodeId, shape) {
  const node = nodes.value.find((item) => item.id === nodeId)
  if (!node || node.shape === shape) {
    closeMenu()
    return
  }
  pushHistory()
  nodes.value = nodes.value.map((item) => (item.id === nodeId ? { ...item, shape } : item))
  scheduleSave()
  closeMenu()
}

function ensureLegendColor(color) {
  if (legend.value.some((item) => item.color === color)) return
  legend.value = [...legend.value, { id: createMindMapNodeId(), label: color, color }]
}

function toggleNodeColor(nodeId, color) {
  const next = normalizeMindMapColor(color)
  const node = nodes.value.find((item) => item.id === nodeId)
  if (!node || !next) return
  const current = Array.isArray(node.colors) ? node.colors : []
  const colors = current.includes(next) ? current.filter((item) => item !== next) : [...current, next]
  pushHistory()
  nodes.value = nodes.value.map((item) => (item.id === nodeId ? { ...item, colors } : item))
  scheduleSave()
}

function applyCustomNodeColor(nodeId, color) {
  const next = normalizeMindMapColor(color)
  const node = nodes.value.find((item) => item.id === nodeId)
  if (!node || !next) return
  const current = Array.isArray(node.colors) ? node.colors : []
  const colors = current.includes(next) ? current : [...current, next]
  const missingLegend = !legend.value.some((item) => item.color === next)
  if (colors === current && !missingLegend) return
  pushHistory()
  if (colors !== current) {
    nodes.value = nodes.value.map((item) => (item.id === nodeId ? { ...item, colors } : item))
  }
  ensureLegendColor(next)
  scheduleSave()
}

function addLegendItem() {
  const label = legendLabel.value.trim()
  const color = normalizeMindMapColor(legendColor.value)
  if (!label || !color) return
  pushHistory()
  if (legend.value.some((item) => item.color === color)) {
    legend.value = legend.value.map((item) => (item.color === color ? { ...item, label } : item))
  } else {
    legend.value = [...legend.value, { id: createMindMapNodeId(), label, color }]
  }
  legendLabel.value = ''
  scheduleSave()
}

function renameLegendItem(id, label) {
  const next = String(label || '').trim()
  const item = legend.value.find((entry) => entry.id === id)
  if (!item || !next || item.label === next) return
  pushHistory()
  legend.value = legend.value.map((entry) => (entry.id === id ? { ...entry, label: next } : entry))
  scheduleSave()
}

function removeLegendItem(id) {
  pushHistory()
  legend.value = legend.value.filter((item) => item.id !== id)
  scheduleSave()
}

function applyEdgeStyle(edgeId, styleId) {
  const style = MIND_MAP_EDGE_STYLES.find((item) => item.id === styleId)
  if (!style) return
  pushHistory()
  edges.value = edges.value.map((edge) =>
    edge.id === edgeId ? { ...edge, arrow: style.arrow, dashed: style.dashed } : edge,
  )
  scheduleSave()
  closeMenu()
}

function applyEdgeColor(edgeId, color) {
  const edge = edges.value.find((item) => item.id === edgeId)
  if (!edge) return
  const next = color == null ? null : normalizeMindMapColor(color)
  if (color != null && !next) return
  if ((edge.color || null) === next) return
  pushHistory()
  edges.value = edges.value.map((item) => (item.id === edgeId ? { ...item, color: next } : item))
  scheduleSave()
}

function onConnect(connection) {
  if (!connection?.source || !connection?.target || connection.source === connection.target) return
  const exists = edges.value.some(
    (edge) => edge.source === connection.source && edge.target === connection.target,
  )
  if (exists) return
  const sourceNode = nodes.value.find((node) => node.id === connection.source)
  const targetNode = nodes.value.find((node) => node.id === connection.target)
  const handles = pickMindMapEdgeHandles(sourceNode, targetNode)
  pushHistory()
  edges.value = [
    ...edges.value,
    {
      id: createMindMapNodeId(),
      source: connection.source,
      target: connection.target,
      sourceHandle: handles.sourceHandle,
      targetHandle: handles.targetHandle,
      label: '',
      arrow: true,
      dashed: false,
      color: null,
    },
  ]
  scheduleSave()
}

function onNodeClick({ node }) {
  closeFloatingPanels()
  if (connectFromId.value) {
    if (connectFromId.value !== node.id) {
      onConnect({ source: connectFromId.value, target: node.id })
    }
    connectFromId.value = null
    return
  }
  selectedNodeId.value = node.id
  selectedNodeIds.value = [node.id]
  selectedEdgeId.value = null
}

function onEdgeClick({ edge }) {
  closeMenu()
  selectedEdgeId.value = edge.id
  selectedNodeId.value = null
  selectedNodeIds.value = []
}

function onEdgeDblClick({ edge, event }) {
  event?.preventDefault?.()
  event?.stopPropagation?.()
  closeMenu()
  startEdgeLabelEdit(edge.id)
}

function closeFloatingPanels() {
  closeMenu()
  closeLinkSearch()
  closeBubbleSearch()
}

function onDocumentPointerDown(event) {
  const target = event.target
  if (!(target instanceof Element)) return
  if (target.closest('.mm-search, .mm-menu, [aria-label="Rechercher une bulle"]')) return
  closeFloatingPanels()
}

function onPaneClick() {
  closeFloatingPanels()
  if (editingNodeId.value || editingEdgeId.value) return
  selectedNodeId.value = null
  selectedNodeIds.value = []
  selectedEdgeId.value = null
  connectFromId.value = null
}

function onPaneDblClick(event) {
  if (editingNodeId.value || editingEdgeId.value) return
  const target = event.target
  if (target?.closest?.('.vue-flow__edge, .vue-flow__node, .mm-edge-label')) return
  if (!target?.closest?.('.vue-flow__pane')) return
  const point = screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  addNodeAt(point)
}

async function placeMenu(x, y) {
  await nextTick()
  const el = menuEl.value
  if (!el || !menu.value) return
  const pad = 8
  const rect = el.getBoundingClientRect()
  let left = x
  let top = y
  if (left + rect.width > window.innerWidth - pad) left = window.innerWidth - rect.width - pad
  if (top + rect.height > window.innerHeight - pad) top = window.innerHeight - rect.height - pad
  if (left < pad) left = pad
  if (top < pad) top = pad
  menu.value = { ...menu.value, x: left, y: top }
}

function openMenu(kind, id, event) {
  event?.preventDefault?.()
  event?.stopPropagation?.()
  const x = event.clientX
  const y = event.clientY
  menu.value = { kind, id, x, y }
  if (kind === 'node') {
    if (!selectedNodeIds.value.includes(id)) {
      selectedNodeId.value = id
      selectedNodeIds.value = [id]
    }
    selectedEdgeId.value = null
  }
  if (kind === 'edge') {
    selectedEdgeId.value = id
    selectedNodeId.value = null
  }
  void placeMenu(x, y)
}

function closeMenu() {
  menu.value = null
}

function onNodeContextMenu({ event, node }) {
  openMenu('node', node.id, event)
}

function onEdgeContextMenu({ event, edge }) {
  openMenu('edge', edge.id, event)
}

function onPaneContextMenu(payload) {
  const event = payload?.clientX != null ? payload : payload?.event
  if (!event) return
  const point = screenToFlowCoordinate({ x: event.clientX, y: event.clientY })
  openMenu('pane', null, event)
  menu.value = { ...menu.value, point }
}

let dragState = null

function onNodeDragStart({ node, nodes: draggedNodes }) {
  pushHistory()
  const dragged = (draggedNodes?.length ? draggedNodes : [node]).filter(Boolean)
  const draggedIds = dragged.map((item) => item.id)
  const groupIds = new Set(
    nodes.value.filter((item) => draggedIds.includes(item.id) && item.groupId).map((item) => item.groupId),
  )
  const memberIds = new Set(draggedIds)
  for (const item of nodes.value) {
    if (item.groupId && groupIds.has(item.groupId)) memberIds.add(item.id)
  }
  const anchor = dragged[0] || node
  dragState = {
    anchorId: anchor.id,
    anchorX: anchor.position.x,
    anchorY: anchor.position.y,
    origins: Object.fromEntries(
      nodes.value
        .filter((item) => memberIds.has(item.id))
        .map((item) => [item.id, { x: item.x, y: item.y }]),
    ),
  }
}

function onNodeDrag({ node }) {
  if (!dragState?.origins) return
  const dx = node.position.x - dragState.anchorX
  const dy = node.position.y - dragState.anchorY
  flowNodes.value = flowNodes.value.map((item) => {
    const origin = dragState.origins[item.id]
    if (!origin || item.id === node.id) return item
    return { ...item, position: { x: origin.x + dx, y: origin.y + dy } }
  })
}

function onNodeDragStop() {
  const positions = new Map(flowNodes.value.map((item) => [item.id, item.position]))
  nodes.value = nodes.value.map((item) => {
    const position = positions.get(item.id)
    return position ? { ...item, x: position.x, y: position.y } : item
  })
  dragState = null
  edges.value = assignMindMapEdgeHandles(nodes.value, edges.value)
  scheduleSave()
}

function onSelectionEnd() {
  const selected = getSelectedNodes?.value || getSelectedNodes || []
  const ids = (Array.isArray(selected) ? selected : []).map((item) => item.id).filter(Boolean)
  if (ids.length) syncSelectedNodes(ids)
}

function onMoveEnd() {
  const view = getViewport?.()
  if (view) viewport.value = { x: view.x, y: view.y, zoom: view.zoom }
  scheduleSave()
}

function renderedMapBounds(canvas) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const include = (rect) => {
    if (!rect.width && !rect.height) return
    const start = screenToFlowCoordinate({ x: rect.left, y: rect.top })
    const end = screenToFlowCoordinate({ x: rect.right, y: rect.bottom })
    minX = Math.min(minX, start.x, end.x)
    minY = Math.min(minY, start.y, end.y)
    maxX = Math.max(maxX, start.x, end.x)
    maxY = Math.max(maxY, start.y, end.y)
  }
  for (const selector of ['.vue-flow__node', '.vue-flow__edge-path', '.mm-edge-arrow', '.mm-edge-label']) {
    for (const element of canvas.querySelectorAll(selector)) include(element.getBoundingClientRect())
  }
  if (!Number.isFinite(minX)) return null
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

function fitMapView() {
  const canvas = document.querySelector('.mm__canvas')
  if (!canvas || !nodes.value.length) return
  const measured = nodes.value.map((node) => {
    const element = canvas.querySelector(`.vue-flow__node[data-id="${node.id}"]`)
    if (!element) return node
    return { ...node, measuredWidth: element.offsetWidth, measuredHeight: element.offsetHeight }
  })
  const bounds = renderedMapBounds(canvas) || mindMapContentBounds(measured, edges.value)
  const pane = canvas.querySelector('.vue-flow') || canvas
  const rect = pane.getBoundingClientRect()
  if (!bounds.width || !bounds.height || !rect.width || !rect.height) return
  const pad = 52
  const zoom = Math.min(
    1.4,
    Math.max(0.2, Math.min((rect.width - pad * 2) / bounds.width, (rect.height - pad * 2) / bounds.height)),
  )
  setViewport({
    x: pad + (rect.width - pad * 2 - bounds.width * zoom) / 2 - bounds.x * zoom,
    y: pad + (rect.height - pad * 2 - bounds.height * zoom) / 2 - bounds.y * zoom,
    zoom,
  })
}

function scheduleFitMapView() {
  nextTick(() => {
    requestAnimationFrame(() => {
      fitMapView()
      requestAnimationFrame(() => fitMapView())
    })
  })
}

function reorganize() {
  if (!nodes.value.length) return
  pushHistory()
  nodes.value = layoutMindMapNodes(nodes.value, edges.value)
  edges.value = assignMindMapEdgeHandles(nodes.value, edges.value)
  scheduleSave()
  scheduleFitMapView()
}

function isTypingTarget(target) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
}

function onKeydown(event) {
  if (!currentId.value) return
  if (event.key === 'Escape') {
    closeMenu()
    closeLinkSearch()
    closeBubbleSearch()
    duplicateNotice.value = null
    editingNodeId.value = null
    editingField.value = ''
    editingEdgeId.value = null
    connectFromId.value = null
    return
  }
  const typing = isTypingTarget(event.target) || Boolean(editingNodeId.value) || Boolean(editingEdgeId.value)
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    if (typing) return
    event.preventDefault()
    if (event.shiftKey) redo()
    else undo()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
    if (typing) return
    event.preventDefault()
    redo()
    return
  }
  if (typing) return
  if (event.key === 'Delete' || event.key === 'Backspace') {
    event.preventDefault()
    deleteSelection()
    return
  }
  if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    if (selectedEdgeId.value) {
      event.preventDefault()
      startEdgeLabelEdit(selectedEdgeId.value, event.key)
    } else if (selectedNodeId.value) {
      event.preventDefault()
      startEdit(selectedNodeId.value, 'text', event.key)
    }
  }
}

function onMediaChange() {
  coarsePointer.value = Boolean(mediaQuery?.matches)
}

watch(
  () => props.mapId,
  (id) => {
    if (id) void openMap(id)
  },
  { immediate: true },
)

watch(
  [nodes, edges, selectedNodeIds, selectedEdgeId, darkCanvas, editingNodeId, editingField, editingEdgeId, editSeed, () => props.notes, () => props.enableWikiLinks],
  () => {
    syncFlow()
  },
  { deep: true },
)

function onDarkChange() {
  darkCanvas.value = Boolean(darkQuery?.matches)
}

onMounted(() => {
  mediaQuery = window.matchMedia('(pointer: coarse), (max-width: 900px)')
  onMediaChange()
  mediaQuery.addEventListener('change', onMediaChange)
  darkQuery = window.matchMedia('(prefers-color-scheme: dark)')
  onDarkChange()
  darkQuery.addEventListener('change', onDarkChange)
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('pointerdown', onDocumentPointerDown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('pointerdown', onDocumentPointerDown)
  mediaQuery?.removeEventListener('change', onMediaChange)
  darkQuery?.removeEventListener('change', onDarkChange)
  if (saveTimer) clearTimeout(saveTimer)
  if (currentId.value) void flushSave()
})

defineExpose({ flushSave, setMapTitle })
</script>

<template>
  <section class="mm">
    <p v-if="listError" class="mm__error">{{ listError }}</p>
    <p v-if="saveError" class="mm__error">{{ saveError }}</p>

    <div class="mm__workspace">
      <p v-if="coarsePointer" class="mm__hint">
        Touche une bulle pour la sélectionner. Clic droit ou appui long pour le menu.
      </p>
      <p v-if="connectFromId" class="mm__hint">Choisis la bulle d’arrivée.</p>
      <p v-if="duplicateNotice" class="mm__notice">
        Une bulle avec le texte « {{ duplicateNotice.text }} » existe déjà
        <template v-if="duplicateNotice.types.length"> ({{ duplicateNotice.types.join(', ') }})</template>.
        <button type="button" class="mm__notice-link" @click="deleteNewDuplicate">Supprimer la nouvelle</button>
        <button type="button" class="mm__notice-link" @click="ignoreDuplicate">Ignorer</button>
      </p>

      <div v-if="bubbleSearchOpen" class="mm-search mm-search--side">
        <input
          ref="bubbleSearchEl"
          v-model="bubbleSearchQuery"
          type="search"
          maxlength="200"
          placeholder="Texte de la bulle"
          aria-label="Rechercher une bulle"
          @keydown="onBubbleSearchKeydown"
          @input="bubbleSearchIndex = 0"
        />
        <p v-if="bubbleSearchQuery.trim() && !bubbleSearchMatches.length" class="mm-search__empty">
          Aucune bulle ne correspond.
        </p>
        <button
          v-for="(node, index) in bubbleSearchMatches"
          :key="node.id"
          type="button"
          class="mm-search__item"
          :class="{ 'mm-search__item--active': index === bubbleSearchIndex }"
          @click="revealBubble(node.id)"
        >
          <span>{{ node.text }}</span>
          <small>{{ node.typeLabel || 'Type' }}</small>
        </button>
      </div>

      <div
        v-if="linkSearchFromId"
        class="mm-search mm-search--link"
        :style="linkSearchPoint ? { left: `${linkSearchPoint.x}px`, top: `${linkSearchPoint.y}px` } : undefined"
      >
        <input
          ref="linkSearchEl"
          v-model="linkSearchQuery"
          type="search"
          maxlength="200"
          placeholder="Nom de la bulle"
          aria-label="Rechercher ou créer une bulle à relier"
          @keydown="onLinkSearchKeydown"
          @input="linkSearchIndex = 0"
        />
        <button
          v-for="(node, index) in linkSearchMatches"
          :key="node.id"
          type="button"
          class="mm-search__item"
          :class="{ 'mm-search__item--active': index === linkSearchIndex }"
          @click="linkToExistingNode(node.id)"
        >
          <span>{{ node.text }}</span>
          <small>{{ node.typeLabel || 'Type' }}</small>
        </button>
        <button
          v-if="linkSearchCanCreate"
          type="button"
          class="mm-search__item mm-search__create"
          :class="{ 'mm-search__item--active': linkSearchIndex === linkSearchMatches.length }"
          @click="createLinkedNodeFromSearch"
        >
          Créer « {{ linkSearchQuery.trim() }} »
        </button>
      </div>

      <aside class="mm-legend" :class="{ 'mm-legend--open': legendOpen }">
        <button type="button" class="mm-legend__toggle" @click="legendOpen = !legendOpen">
          {{ legendOpen ? 'Masquer la légende' : 'Légende' }}
        </button>
        <div v-if="legendOpen" class="mm-legend__body">
          <p v-if="!legend.length" class="mm-legend__empty">Ajoute une couleur et son sens.</p>
          <div v-for="item in legend" :key="item.id" class="mm-legend__row">
            <span class="mm-legend__swatch" :style="{ background: item.color }" />
            <input
              class="mm-legend__label"
              :value="item.label"
              maxlength="40"
              :aria-label="`Sens de la couleur ${item.color}`"
              @change="renameLegendItem(item.id, $event.target.value)"
            />
            <button type="button" class="mm-legend__remove" @click="removeLegendItem(item.id)">×</button>
          </div>
          <form class="mm-legend__form" @submit.prevent="addLegendItem">
            <input v-model="legendColor" type="color" aria-label="Couleur de la légende" />
            <input v-model="legendLabel" type="text" maxlength="40" placeholder="Sens de la couleur" />
            <button type="submit">Ajouter</button>
          </form>
        </div>
      </aside>

      <div class="mm__canvas" @dblclick="onPaneDblClick">
        <VueFlow
          :id="FLOW_ID"
          v-model:nodes="flowNodes"
          v-model:edges="flowEdges"
          :node-types="nodeTypes"
          :edge-types="edgeTypes"
          :default-viewport="viewport"
          :min-zoom="0.2"
          :max-zoom="2.5"
          :zoom-on-double-click="false"
          :delete-key-code="null"
          :connection-mode="ConnectionMode.Loose"
          :connection-radius="48"
          :connection-line-style="{ stroke: defaultEdgeStroke, strokeWidth: 2.5 }"
          selection-key-code="Shift"
          pan-on-drag
          pan-activation-key-code="Space"
          :fit-view-on-init="false"
          @connect="onConnect"
          @node-click="onNodeClick"
          @edge-click="onEdgeClick"
          @edge-double-click="onEdgeDblClick"
          @pane-click="onPaneClick"
          @node-context-menu="onNodeContextMenu"
          @edge-context-menu="onEdgeContextMenu"
          @pane-context-menu="onPaneContextMenu"
          @node-drag-start="onNodeDragStart"
          @node-drag="onNodeDrag"
          @node-drag-stop="onNodeDragStop"
          @selection-end="onSelectionEnd"
          @move-end="onMoveEnd"
        >
          <Background :gap="18" :color="darkCanvas ? '#4d3d60' : '#e0d4ee'" />
          <Controls>
            <template #control-fit-view>
              <button
                type="button"
                class="vue-flow__controls-button vue-flow__controls-fitview"
                title="Réorganiser"
                @click="reorganize"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 30" aria-hidden="true">
                  <path
                    d="M3.692 4.63c0-.53.4-.938.939-.938h5.215V0H4.708C2.13 0 0 2.054 0 4.63v5.216h3.692V4.631zM27.354 0h-5.2v3.692h5.17c.53 0 .984.4.984.939v5.215H32V4.631A4.624 4.624 0 0 0 27.354 0zm.954 24.83c0 .532-.4.94-.939.94h-5.215v3.768h5.215c2.577 0 4.631-2.13 4.631-4.707v-5.139h-3.692v5.139zm-23.677.94a.919.919 0 0 1-.939-.94v-5.138H0v5.139c0 2.577 2.13 4.707 4.708 4.707h5.138V25.77H4.631z"
                  />
                </svg>
              </button>
            </template>
            <button
              type="button"
              class="vue-flow__controls-button"
              title="Rechercher une bulle"
              aria-label="Rechercher une bulle"
              @click="bubbleSearchOpen ? closeBubbleSearch() : openBubbleSearch()"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2" />
                <path d="M16 16.5 20.5 21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
              </svg>
            </button>
          </Controls>
          <MiniMap
            position="top-right"
            pannable
            zoomable
            :width="132"
            :height="92"
            :mask-color="darkCanvas ? 'rgba(31, 26, 44, 0.55)' : 'rgba(250, 247, 253, 0.28)'"
          />
        </VueFlow>
      </div>
    </div>

    <div
      v-if="menu"
      ref="menuEl"
      class="mm-menu"
      :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
      @contextmenu.prevent
    >
      <template v-if="menu.kind === 'pane'">
        <button type="button" @click="addRootNode(menu.point); closeMenu()">Ajouter une bulle</button>
        <button type="button" :disabled="!selectedNode" @click="connectFromId = selectedNodeId; closeMenu()">
          Ajouter une liaison
        </button>
      </template>
      <template v-else-if="menu.kind === 'node' && menuNode">
        <p class="mm-menu__label">Suggestions</p>
        <button
          v-for="item in MIND_MAP_NODE_TYPES"
          :key="item.id"
          type="button"
          @click="applyNodeType(menuNode.id, item.label)"
        >
          {{ item.icon }} {{ item.label }}
        </button>
        <p class="mm-menu__label">Forme</p>
        <div class="mm-menu__shapes">
          <button
            v-for="item in MIND_MAP_NODE_SHAPES"
            :key="item.id"
            type="button"
            :title="item.label"
            :aria-label="item.label"
            :class="{ 'mm-menu__active': (menuNode.shape || 'rounded') === item.id }"
            @click="applyNodeShape(menuNode.id, item.id)"
          >
            <svg class="mm-menu__shape" viewBox="0 0 28 18" aria-hidden="true">
              <rect
                v-if="item.id === 'rounded'"
                x="2"
                y="2"
                width="24"
                height="14"
                rx="5"
              />
              <rect
                v-else-if="item.id === 'rect'"
                x="2"
                y="2"
                width="24"
                height="14"
                rx="1"
              />
              <rect
                v-else-if="item.id === 'pill'"
                x="2"
                y="3"
                width="24"
                height="12"
                rx="6"
              />
              <polygon
                v-else-if="item.id === 'diamond'"
                points="14,1.5 26.5,9 14,16.5 1.5,9"
              />
              <rect
                v-else
                x="2"
                y="2"
                width="24"
                height="14"
                rx="5"
                stroke-dasharray="3 2"
              />
            </svg>
          </button>
        </div>
        <button type="button" @click="rotateNode(menuNode.id)">
          Pivoter {{ ((menuNode.rotation || 0) + 90) % 360 }}°
        </button>
        <p class="mm-menu__label">Couleurs</p>
        <button
          v-for="item in legend"
          :key="item.id"
          type="button"
          :class="{ 'mm-menu__active': (menuNode.colors || []).includes(item.color) }"
          @click="toggleNodeColor(menuNode.id, item.color)"
        >
          <span class="mm-menu__swatch" :style="{ background: item.color }" />
          {{ item.label }}
        </button>
        <label class="mm-menu__color">
          Autre couleur
          <input
            type="color"
            :value="(menuNode.colors && menuNode.colors[0]) || '#ad81be'"
            @change="applyCustomNodeColor(menuNode.id, $event.target.value)"
          />
        </label>
        <button type="button" @click="addNodeNear(menuNode); closeMenu()">Ajouter une bulle</button>
        <button type="button" @click="openLinkSearch(menuNode.id)">Ajouter une liaison</button>
        <button v-if="canGroup" type="button" @click="groupSelection">Grouper</button>
        <button v-if="canUngroup || menuNode.groupId" type="button" @click="ungroupFromMenu">Dégrouper</button>
        <button type="button" class="mm-menu__danger" @click="deleteSelection(); closeMenu()">Supprimer</button>
      </template>
      <template v-else-if="menu.kind === 'edge' && menuEdge">
        <p class="mm-menu__label">Type de liaison</p>
        <button
          v-for="item in MIND_MAP_EDGE_STYLES"
          :key="item.id"
          type="button"
          :class="{ 'mm-menu__active': mindMapEdgeStyleId(menuEdge) === item.id }"
          @click="applyEdgeStyle(menuEdge.id, item.id)"
        >
          {{ item.label }}
        </button>
        <p class="mm-menu__label">Couleur</p>
        <button
          type="button"
          :class="{ 'mm-menu__active': !menuEdge.color }"
          @click="applyEdgeColor(menuEdge.id, null)"
        >
          Couleur par défaut
        </button>
        <button
          v-for="item in legend"
          :key="item.id"
          type="button"
          :class="{ 'mm-menu__active': menuEdge.color === item.color }"
          @click="applyEdgeColor(menuEdge.id, item.color)"
        >
          <span class="mm-menu__swatch" :style="{ background: item.color }" />
          {{ item.label }}
        </button>
        <label class="mm-menu__color">
          Autre couleur
          <input
            type="color"
            :value="menuEdge.color || defaultEdgeStroke"
            @change="applyEdgeColor(menuEdge.id, $event.target.value)"
          />
        </label>
        <button type="button" class="mm-menu__danger" @click="deleteSelection(); closeMenu()">Supprimer</button>
      </template>
    </div>
  </section>
</template>

<style scoped>
.mm {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  height: auto;
  background: #faf7fd;
  color: #3d3150;
}

.mm__bar,
.mm__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  padding: 0.55rem 0.75rem;
  border-bottom: 1px solid #e6ddf2;
  background: #f6f0fb;
}

.mm__heading,
.mm__title {
  margin: 0;
  flex: 1;
  min-width: 8rem;
  font-size: 1rem;
  font-weight: 700;
}

.mm__title,
.mm__rename {
  border: 1px solid #e0d4ee;
  border-radius: 8px;
  padding: 0.3rem 0.45rem;
  background: #fff;
  color: inherit;
  font: inherit;
}

.mm__save {
  font-size: 0.78rem;
  color: #6b5b7a;
}

.mm__save--error,
.mm__error {
  color: #a33;
}

.mm__error,
.mm__hint,
.mm__muted {
  margin: 0;
  padding: 0.35rem 0.75rem;
  font-size: 0.8rem;
}

.mm__btn {
  border: 1px solid #e0d4ee;
  border-radius: 999px;
  padding: 0.28rem 0.65rem;
  background: #fff;
  color: #5c4570;
  font: inherit;
  font-size: 0.8rem;
  cursor: pointer;
}

.mm__btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.mm__btn--primary {
  background: #ad81be;
  border-color: #ad81be;
  color: #fff;
}

.mm__btn--icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.85rem;
  height: 1.85rem;
  padding: 0;
}

.mm__btn--icon svg {
  width: 1rem;
  height: 1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
}

.mm__notice {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
  padding: 0.4rem 0.75rem;
  background: #fff4e8;
  color: #8a3d12;
  font-size: 0.8rem;
}

.mm__notice-link,
.mm__notice-close {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.mm__notice-link {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.mm-search {
  z-index: 8;
  width: min(210px, calc(100% - 4rem));
  max-height: 180px;
  overflow: auto;
  padding: 0.28rem;
  border: 1px solid rgba(173, 129, 190, 0.28);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.42);
  box-shadow: none;
  opacity: 0.55;
}

.mm-search:hover,
.mm-search:focus-within {
  opacity: 0.92;
}

.mm-search--side {
  position: absolute;
  left: 46px;
  bottom: 12px;
}

.mm-search--link {
  position: absolute;
  width: min(190px, calc(100% - 1rem));
}

.mm-search__empty {
  margin: 0.15rem 0.3rem 0.25rem;
  font-size: 0.72rem;
  color: #6b5b7a;
}

.mm-search input {
  width: 100%;
  box-sizing: border-box;
  margin-bottom: 0.2rem;
  border: 1px solid rgba(173, 129, 190, 0.28);
  border-radius: 8px;
  padding: 0.22rem 0.4rem;
  background: rgba(255, 255, 255, 0.55);
  color: inherit;
  font: inherit;
  font-size: 0.78rem;
}

.mm-search__item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.5rem;
  width: 100%;
  border: 0;
  border-radius: 8px;
  padding: 0.22rem 0.35rem;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.75rem;
  text-align: left;
  cursor: pointer;
}

.mm-search__item small {
  color: #8a7399;
  font-size: 0.7rem;
}

.mm-search__item:hover,
.mm-search__item--active {
  background: #f3eaf8;
}

.mm-search__create {
  font-weight: 650;
}

.mm__btn--danger {
  color: #a33;
}

.mm__workspace {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
  position: relative;
}

.mm__canvas {
  flex: 1;
  min-width: 0;
  min-height: 0;
  position: relative;
}

.mm__canvas :deep(.vue-flow) {
  width: 100%;
  height: 100%;
}

.mm__canvas :deep(.vue-flow__edge-labels) {
  z-index: 6;
}

.mm__canvas :deep(.vue-flow__minimap) {
  top: 10px;
  right: 10px;
  margin: 0;
  opacity: 0.42;
  background: rgba(255, 255, 255, 0.35);
  border: 1px solid rgba(173, 129, 190, 0.28);
  border-radius: 10px;
  overflow: hidden;
}

.mm__canvas :deep(.vue-flow__minimap:hover) {
  opacity: 0.88;
}

.mm-menu {
  position: fixed;
  z-index: 40;
  min-width: 210px;
  max-width: min(280px, calc(100vw - 16px));
  max-height: calc(100vh - 16px);
  overflow: auto;
  padding: 0.35rem;
  border: 1px solid #e0d4ee;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 10px 28px rgba(70, 40, 100, 0.16);
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.mm-menu button {
  border: 0;
  background: transparent;
  text-align: left;
  padding: 0.35rem 0.5rem;
  border-radius: 8px;
  color: inherit;
  font: inherit;
  font-size: 0.82rem;
  cursor: pointer;
}

.mm-menu button:hover,
.mm-menu__active {
  background: #f3eaf8;
}

.mm-menu button:disabled {
  opacity: 0.45;
  cursor: default;
}

.mm-menu__swatch,
.mm-legend__swatch {
  display: inline-block;
  width: 0.7rem;
  height: 0.7rem;
  border-radius: 999px;
  margin-right: 0.35rem;
  vertical-align: -0.05rem;
  border: 1px solid rgba(80, 50, 110, 0.2);
}

.mm-menu__shapes {
  display: flex;
  gap: 0.2rem;
  padding: 0.1rem 0.2rem 0.25rem;
}

.mm-menu__shapes button {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.28rem 0.15rem;
}

.mm-menu__shape {
  width: 26px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
}

.mm-menu__color {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.3rem 0.5rem;
  font-size: 0.82rem;
}

.mm-menu__color input {
  width: 2rem;
  height: 1.4rem;
  padding: 0;
  border: 0;
  background: transparent;
}

.mm-legend {
  position: absolute;
  right: 12px;
  bottom: 12px;
  z-index: 6;
  max-width: 220px;
  display: flex;
  flex-direction: column-reverse;
  align-items: flex-end;
  opacity: 0.42;
}

.mm-legend:hover,
.mm-legend:focus-within,
.mm-legend--open {
  opacity: 0.88;
}

.mm-legend__toggle,
.mm-legend__form button,
.mm-legend__remove {
  border: 1px solid rgba(173, 129, 190, 0.28);
  background: rgba(255, 255, 255, 0.35);
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.mm-legend__toggle {
  border-radius: 999px;
  padding: 0.2rem 0.55rem;
  font-size: 0.72rem;
}

.mm-legend__body {
  margin-bottom: 0.35rem;
  padding: 0.45rem 0.5rem;
  border: 1px solid rgba(173, 129, 190, 0.28);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.35);
  box-shadow: none;
  font-size: 0.75rem;
}

.mm-legend__empty {
  margin: 0 0 0.35rem;
  color: #6b5b7a;
}

.mm-legend__row {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  margin-bottom: 0.2rem;
}

.mm-legend__label {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  padding: 0;
  color: inherit;
  font: inherit;
}

.mm-legend__remove {
  border: 0;
  background: transparent;
  padding: 0 0.2rem;
}

.mm-legend__form {
  display: flex;
  gap: 0.25rem;
  margin-top: 0.35rem;
}

.mm-legend__form input[type='text'] {
  flex: 1;
  min-width: 0;
  border: 1px solid #e0d4ee;
  border-radius: 6px;
  padding: 0.15rem 0.3rem;
  font: inherit;
}

.mm-legend__form button {
  border-radius: 6px;
  padding: 0.15rem 0.35rem;
  font-size: 0.72rem;
}

.mm-menu__label {
  margin: 0.25rem 0.5rem 0.1rem;
  font-size: 0.7rem;
  font-weight: 700;
  color: #8a7399;
}

.mm-menu__danger {
  color: #a33;
}

@media (prefers-color-scheme: dark) {
  .mm {
    background: #1f1a2c;
    color: #f3eaf8;
  }

  .mm__bar,
  .mm__tools {
    background: #241c30;
    border-bottom-color: rgba(213, 181, 234, 0.18);
  }

  .mm__card,
  .mm__btn,
  .mm__title,
  .mm__rename,
  .mm-menu {
    background: #2a2238;
    border-color: rgba(213, 181, 234, 0.22);
    color: #f3eaf8;
  }

  .mm__btn--primary {
    background: #ad81be;
    color: #fff;
  }

  .mm__notice {
    background: #3a2a22;
    color: #ffd7a8;
  }

  .mm-search {
    background: rgba(42, 34, 56, 0.42);
    border-color: rgba(213, 181, 234, 0.22);
    color: #f3eaf8;
  }

  .mm-search input {
    background: rgba(34, 26, 46, 0.55);
    border-color: rgba(213, 181, 234, 0.28);
    color: #f3eaf8;
  }

  .mm-search__title,
  .mm-search__empty,
  .mm-search__item small {
    color: #c5b4d4;
  }

  .mm-search__item:hover,
  .mm-search__item--active {
    background: #3a2d4c;
  }

  .mm-menu button:hover,
  .mm-menu__active {
    background: #3a2d4c;
  }

  .mm__save,
  .mm__hint,
  .mm__muted,
  .mm-legend__empty,
  .mm-menu__label {
    color: #c5b4d4;
  }

  .mm__canvas :deep(.vue-flow__controls) {
    box-shadow: 0 0 0 1px rgba(213, 181, 234, 0.22);
  }

  .mm__canvas :deep(.vue-flow__controls-button) {
    background: #2a2238;
    border-bottom-color: rgba(213, 181, 234, 0.18);
    fill: #f3eaf8;
  }

  .mm__canvas :deep(.vue-flow__controls-button:hover) {
    background: #3a2d4c;
  }

  .mm__canvas :deep(.vue-flow__controls-button svg) {
    fill: #f3eaf8;
  }

  .mm__canvas :deep(.vue-flow__minimap) {
    background: rgba(42, 34, 56, 0.4);
  }

  .mm-legend__toggle,
  .mm-legend__body,
  .mm-legend__form button {
    background: rgba(42, 34, 56, 0.4);
    border-color: rgba(213, 181, 234, 0.22);
    color: #f3eaf8;
  }

  .mm-legend__form input[type='text'] {
    background: #221a2e;
    border-color: rgba(213, 181, 234, 0.28);
    color: #f3eaf8;
  }
}
</style>
