export const MIND_MAP_DATA_VERSION = 1

export const MIND_MAP_NODE_TYPES = [
  { id: 'subject', label: 'Sujet', icon: '◉', color: '#2bb5ae' },
  { id: 'idea', label: 'Idée', icon: '💡', color: '#ad81be' },
  { id: 'character', label: 'Personnage', icon: '🧑', color: '#c47b8a' },
  { id: 'place', label: 'Lieu', icon: '📍', color: '#5b8f7a' },
  { id: 'event', label: 'Événement', icon: '📅', color: '#c4924a' },
  { id: 'question', label: 'Question ouverte', icon: '❓', color: '#5b7fa6' },
]

export const MIND_MAP_NODE_TYPE_IDS = MIND_MAP_NODE_TYPES.map((item) => item.id)

export const MIND_MAP_NODE_SHAPES = [
  { id: 'rounded', label: 'Arrondie' },
  { id: 'rect', label: 'Rectangle' },
  { id: 'pill', label: 'Pilule' },
  { id: 'diamond', label: 'Losange' },
  { id: 'dashed', label: 'Pointillée' },
]

export const MIND_MAP_NODE_SHAPE_IDS = MIND_MAP_NODE_SHAPES.map((item) => item.id)

export const MIND_MAP_EDGE_STYLES = [
  { id: 'arrow', label: 'Flèche pleine', arrow: true, dashed: false },
  { id: 'arrow-dashed', label: 'Flèche pointillée', arrow: true, dashed: true },
  { id: 'line', label: 'Trait plein', arrow: false, dashed: false },
  { id: 'line-dashed', label: 'Trait pointillé', arrow: false, dashed: true },
]

export function mindMapNodeType(typeId) {
  return MIND_MAP_NODE_TYPES.find((item) => item.id === typeId) || null
}

export function isMindMapSubjectNode(node) {
  if (!node) return false
  if (node.type === 'subject') return true
  return String(node.typeLabel || '').trim().toLowerCase() === 'sujet'
}

export function matchMindMapNodeType(label) {
  const text = String(label || '').trim()
  const preset = MIND_MAP_NODE_TYPES.find(
    (item) => item.label.toLowerCase() === text.toLowerCase() || item.id === text,
  )
  if (preset) return { type: preset.id, typeLabel: preset.label }
  return { type: 'custom', typeLabel: text || 'Idée' }
}

export function normalizeMindMapColor(value) {
  const color = String(value || '').trim()
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : null
}

export function mindMapNodeColors(node, fallback) {
  const colors = (Array.isArray(node?.colors) ? node.colors : [])
    .map(normalizeMindMapColor)
    .filter(Boolean)
  if (colors.length) return [...new Set(colors)]
  const base = normalizeMindMapColor(fallback) || '#ad81be'
  return [base]
}

export function mindMapNodeBackground(colors, { dark = false } = {}) {
  const list = Array.isArray(colors) && colors.length ? colors : ['#ad81be']
  const base = dark ? '#241c30' : 'white'
  const mix = dark ? (list.length === 1 ? 46 : 58) : list.length === 1 ? 18 : 32
  if (list.length === 1) {
    return `color-mix(in srgb, ${list[0]} ${mix}%, ${base})`
  }
  return `linear-gradient(135deg, ${list
    .map((color) => `color-mix(in srgb, ${color} ${mix}%, ${base})`)
    .join(', ')})`
}

export function mindMapNodeAccent(color, { dark = false } = {}) {
  const base = normalizeMindMapColor(color) || '#ad81be'
  if (!dark) return base
  return `color-mix(in srgb, ${base} 62%, white)`
}

export function resolveMindMapNodeAppearance(node) {
  const label = String(node?.typeLabel || '').trim()
  const preset =
    mindMapNodeType(node?.type) ||
    MIND_MAP_NODE_TYPES.find((item) => item.label.toLowerCase() === label.toLowerCase())
  if (preset) return { ...preset, label: label || preset.label }
  return {
    id: 'custom',
    label: label || 'Type',
    icon: '✦',
    color: '#8a7399',
  }
}

export const MIND_MAP_EDGE_COLORS = {
  light: '#5a3480',
  lightSelected: '#3a2158',
  dark: '#e6d4f2',
  darkSelected: '#f7eefc',
}

export function resolveMindMapEdgeStroke(color, { selected = false, dark = false } = {}) {
  const custom = normalizeMindMapColor(color)
  if (custom) return custom
  if (dark) return selected ? MIND_MAP_EDGE_COLORS.darkSelected : MIND_MAP_EDGE_COLORS.dark
  return selected ? MIND_MAP_EDGE_COLORS.lightSelected : MIND_MAP_EDGE_COLORS.light
}

export function mindMapEdgeStyleId(edge) {
  if (edge?.arrow === false && edge?.dashed) return 'line-dashed'
  if (edge?.arrow === false) return 'line'
  if (edge?.dashed) return 'arrow-dashed'
  return 'arrow'
}

export function createEmptyMindMapData() {
  return {
    version: MIND_MAP_DATA_VERSION,
    nodes: [],
    edges: [],
    legend: [],
    viewport: { x: 0, y: 0, zoom: 1 },
  }
}

export function createMindMapNodeId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return `mm-${Date.now()}-${Math.random().toString(16).slice(2)}`
}
