import {
  MIND_MAP_DATA_VERSION,
  createEmptyMindMapData,
  createMindMapNodeId,
  MIND_MAP_NODE_SHAPE_IDS,
  matchMindMapNodeType,
  mindMapNodeType,
  normalizeMindMapColor,
} from '../../constants/notes/mindMap.js'
import { pickMindMapEdgeHandles, routeMindMapEdges } from './mindMapEdgeRoute.js'

export { pickMindMapEdgeHandles }

function asNumber(value, fallback) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function normalizeNode(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = String(raw.id || '').trim()
  if (!id) return null
  const rawLabel = String(raw.typeLabel ?? '').trim()
  const preset = mindMapNodeType(raw.type)
  const legacyNote = raw.type === 'note' || rawLabel.toLowerCase() === 'note'
  const matched = legacyNote
    ? { type: 'custom', typeLabel: rawLabel || 'Note' }
    : rawLabel
      ? matchMindMapNodeType(rawLabel)
      : preset
        ? { type: preset.id, typeLabel: preset.label }
        : matchMindMapNodeType(raw.type && raw.type !== 'custom' ? raw.type : 'Idée')
  return {
    id,
    type: matched.type,
    typeLabel: matched.typeLabel,
    text: String(raw.text ?? ''),
    x: asNumber(raw.x, 0),
    y: asNumber(raw.y, 0),
    noteId: raw.noteId ? String(raw.noteId) : null,
    collapsed: Boolean(raw.collapsed),
    shape: MIND_MAP_NODE_SHAPE_IDS.includes(raw.shape) ? raw.shape : 'rounded',
    rotation: [0, 90, 180, 270].includes(Number(raw.rotation)) ? Number(raw.rotation) : 0,
    groupId: raw.groupId ? String(raw.groupId) : null,
    colors: [...new Set((Array.isArray(raw.colors) ? raw.colors : []).map(normalizeMindMapColor).filter(Boolean))],
  }
}

function normalizeLegend(raw) {
  const items = []
  const seen = new Set()
  for (const item of Array.isArray(raw) ? raw : []) {
    const color = normalizeMindMapColor(item?.color)
    const label = String(item?.label || '').trim()
    if (!color || !label) continue
    const id = String(item?.id || '').trim() || createMindMapNodeId()
    if (seen.has(id)) continue
    seen.add(id)
    items.push({ id, label, color })
  }
  return items
}

const HANDLE_IDS = new Set([
  'left-source',
  'right-source',
  'top-source',
  'bottom-source',
  'left-target',
  'right-target',
  'top-target',
  'bottom-target',
])

function normalizeHandle(value, kind) {
  const id = String(value || '').trim()
  if (!HANDLE_IDS.has(id)) return null
  return id.endsWith(`-${kind}`) ? id : null
}

function normalizeEdge(raw, nodeIds) {
  if (!raw || typeof raw !== 'object') return null
  const id = String(raw.id || '').trim() || createMindMapNodeId()
  const source = String(raw.source || '').trim()
  const target = String(raw.target || '').trim()
  if (!source || !target || source === target) return null
  if (!nodeIds.has(source) || !nodeIds.has(target)) return null
  return {
    id,
    source,
    target,
    sourceHandle: normalizeHandle(raw.sourceHandle, 'source'),
    targetHandle: normalizeHandle(raw.targetHandle, 'target'),
    label: String(raw.label ?? ''),
    arrow: raw.arrow !== false,
    dashed: Boolean(raw.dashed),
    color: normalizeMindMapColor(raw.color),
  }
}

/**
 * @param {Array<{ id: string, x?: number, y?: number }>} nodes
 * @param {Array<{ source: string, target: string }>} edges
 */
export function assignMindMapEdgeHandles(nodes, edges) {
  const routes = new Map(routeMindMapEdges(nodes, edges).map((route) => [route.id, route]))
  return (edges || []).map((edge) => {
    const route = routes.get(edge.id)
    if (!route) return { ...edge }
    return { ...edge, sourceHandle: route.sourceHandle, targetHandle: route.targetHandle }
  })
}

/**
 * @param {unknown} raw
 */
export function normalizeMindMapData(raw) {
  const empty = createEmptyMindMapData()
  if (!raw || typeof raw !== 'object') return empty
  const nodes = []
  const seen = new Set()
  for (const item of Array.isArray(raw.nodes) ? raw.nodes : []) {
    const node = normalizeNode(item)
    if (!node || seen.has(node.id)) continue
    seen.add(node.id)
    nodes.push(node)
  }
  const edges = []
  const edgeIds = new Set()
  for (const item of Array.isArray(raw.edges) ? raw.edges : []) {
    const edge = normalizeEdge(item, seen)
    if (!edge || edgeIds.has(edge.id)) continue
    edgeIds.add(edge.id)
    edges.push(edge)
  }
  const viewport = raw.viewport && typeof raw.viewport === 'object' ? raw.viewport : {}
  return {
    version: MIND_MAP_DATA_VERSION,
    nodes,
    edges,
    legend: normalizeLegend(raw.legend),
    viewport: {
      x: asNumber(viewport.x, 0),
      y: asNumber(viewport.y, 0),
      zoom: Math.min(2.5, Math.max(0.2, asNumber(viewport.zoom, 1))),
    },
  }
}

/**
 * Toutes les bulles restent visibles.
 *
 * @param {Array<{ id: string }>} nodes
 * @returns {Set<string>}
 */
export function visibleMindMapNodeIds(nodes) {
  const list = Array.isArray(nodes) ? nodes : []
  return new Set(list.map((node) => node.id).filter(Boolean))
}

export function visibleMindMapEdges(nodes, edges) {
  const visible = visibleMindMapNodeIds(nodes, edges)
  return (edges || []).filter((edge) => visible.has(edge.source) && visible.has(edge.target))
}

export function cloneMindMapGraph(nodes, edges, legend = []) {
  return {
    nodes: (nodes || []).map((node) => ({ ...node, colors: [...(node.colors || [])] })),
    edges: (edges || []).map((edge) => ({ ...edge })),
    legend: (legend || []).map((item) => ({ ...item })),
  }
}
