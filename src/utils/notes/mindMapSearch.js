/**
 * Recherche de bulles par texte, sans tenir compte de la casse ni des accents.
 */

export function normalizeMindMapSearch(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
}

export function findMindMapNodesByText(nodes, query, { excludeId = null } = {}) {
  const needle = normalizeMindMapSearch(query)
  if (!needle) return []
  return (nodes || []).filter((node) => {
    if (excludeId && node.id === excludeId) return false
    const text = normalizeMindMapSearch(node?.text)
    return Boolean(text) && text.includes(needle)
  })
}

export function findMindMapNodesWithSameText(nodes, text, { excludeId = null } = {}) {
  const needle = normalizeMindMapSearch(text)
  if (!needle) return []
  return (nodes || []).filter(
    (node) => node.id !== excludeId && normalizeMindMapSearch(node?.text) === needle,
  )
}
