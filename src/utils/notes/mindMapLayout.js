import { isMindMapSubjectNode } from '../../constants/notes/mindMap.js'

const NODE_WIDTH = 220
const NODE_HEIGHT = 88
const H_GAP = 40
const V_GAP = 78
const CLUSTER_GAP = 96

export function estimateMindMapNodeSize(node) {
  const text = String(node?.text || 'Écrire…')
  const label = String(node?.typeLabel || 'Idée')
  const lines = text.split('\n')
  const longest = Math.max(label.length, ...lines.map((line) => line.length), 8)
  const turned = node?.rotation === 90 || node?.rotation === 270
  const subject = isMindMapSubjectNode(node)
  const width = turned
    ? Math.min(subject ? 180 : 148, Math.max(subject ? 132 : 108, longest * 4.2 + 28))
    : Math.min(subject ? 340 : 280, Math.max(subject ? 220 : 160, longest * 7.4 + 36))
  const wrapAt = turned ? (subject ? 16 : 14) : subject ? 34 : 28
  const wrapped = lines.reduce((count, line) => count + Math.max(1, Math.ceil(line.length / wrapAt)), 0)
  const height = Math.max(turned ? (subject ? 200 : 160) : subject ? 108 : NODE_HEIGHT, 46 + wrapped * 18)
  if (node?.shape === 'diamond') {
    return {
      width: Math.ceil(width + height + 36),
      height: Math.ceil(height + width + 36),
    }
  }
  return { width: Math.round(width), height: Math.round(height) }
}

function placeFromCenter(node, cx, cy) {
  const size = estimateMindMapNodeSize(node)
  return {
    ...node,
    x: Math.round(cx - size.width / 2),
    y: Math.round(cy - size.height / 2),
  }
}

function undirectedNeighbors(nodes, edges) {
  const neighbors = new Map((nodes || []).map((node) => [node.id, []]))
  for (const edge of edges || []) {
    if (!neighbors.has(edge.source) || !neighbors.has(edge.target) || edge.source === edge.target) continue
    neighbors.get(edge.source).push(edge.target)
    neighbors.get(edge.target).push(edge.source)
  }
  return neighbors
}

function assignNodesToRoots(nodes, edges, roots) {
  const neighbors = undirectedNeighbors(nodes, edges)
  const rootIds = new Set(roots.map((node) => node.id))
  const owner = new Map()
  const distance = new Map()

  for (const root of roots) {
    owner.set(root.id, root.id)
    distance.set(root.id, 0)
  }

  const queue = roots.map((node) => node.id)
  while (queue.length) {
    const current = queue.shift()
    const currentOwner = owner.get(current)
    const currentDistance = distance.get(current)
    for (const next of neighbors.get(current) || []) {
      if (rootIds.has(next)) continue
      const nextDistance = currentDistance + 1
      const known = distance.get(next)
      if (known != null && known <= nextDistance) continue
      owner.set(next, currentOwner)
      distance.set(next, nextDistance)
      queue.push(next)
    }
  }

  return owner
}

function nodeDistance(left, right) {
  return Math.hypot((left?.x || 0) - (right?.x || 0), (left?.y || 0) - (right?.y || 0))
}

function spanningChildren(rootId, memberIds, neighbors, nodesById) {
  const members = new Set(memberIds)
  const children = new Map(memberIds.map((id) => [id, []]))
  const depth = new Map([[rootId, 0]])
  const parent = new Map()
  const queue = [rootId]

  while (queue.length) {
    const current = queue.shift()
    for (const next of neighbors.get(current) || []) {
      if (!members.has(next) || next === rootId) continue
      const nextDepth = (depth.get(current) || 0) + 1
      if (!depth.has(next)) {
        depth.set(next, nextDepth)
        parent.set(next, current)
        queue.push(next)
        continue
      }
      if (depth.get(next) !== nextDepth) continue
      const previous = parent.get(next)
      const node = nodesById.get(next)
      if (nodeDistance(node, nodesById.get(current)) < nodeDistance(node, nodesById.get(previous))) {
        parent.set(next, current)
      }
    }
  }

  for (const [childId, parentId] of parent.entries()) {
    children.get(parentId).push(childId)
  }
  for (const [id, list] of children.entries()) {
    list.sort((leftId, rightId) => {
      const left = nodesById.get(leftId)
      const right = nodesById.get(rightId)
      return (left?.x || 0) - (right?.x || 0) || String(leftId).localeCompare(String(rightId))
    })
    children.set(id, list)
  }
  return children
}

function subtreeWidth(id, children, nodesById, memo) {
  if (memo.has(id)) return memo.get(id)
  const size = estimateMindMapNodeSize(nodesById.get(id))
  const kids = children.get(id) || []
  if (!kids.length) {
    memo.set(id, size.width)
    return size.width
  }
  const kidsWidth =
    kids.reduce((sum, childId) => sum + subtreeWidth(childId, children, nodesById, memo), 0) +
    H_GAP * (kids.length - 1)
  const width = Math.max(size.width, kidsWidth)
  memo.set(id, width)
  return width
}

function placeBranch(id, centerX, anchorY, direction, children, nodesById, centers, memo) {
  const size = estimateMindMapNodeSize(nodesById.get(id))
  const cy = direction > 0 ? anchorY + size.height / 2 : anchorY - size.height / 2
  centers.set(id, { x: centerX, y: cy })

  const kids = children.get(id) || []
  if (!kids.length) return

  const widths = kids.map((childId) => subtreeWidth(childId, children, nodesById, memo))
  const total = widths.reduce((sum, width) => sum + width, 0) + H_GAP * (kids.length - 1)
  let cursor = centerX - total / 2
  const nextAnchor = direction > 0 ? cy + size.height / 2 + V_GAP : cy - size.height / 2 - V_GAP
  kids.forEach((childId, index) => {
    const childCenter = cursor + widths[index] / 2
    placeBranch(childId, childCenter, nextAnchor, direction, children, nodesById, centers, memo)
    cursor += widths[index] + H_GAP
  })
}

function placeGroup(ids, centerX, anchorY, direction, children, nodesById, centers, memo) {
  if (!ids.length) return
  const widths = ids.map((id) => subtreeWidth(id, children, nodesById, memo))
  const total = widths.reduce((sum, width) => sum + width, 0) + H_GAP * (ids.length - 1)
  let cursor = centerX - total / 2
  ids.forEach((id, index) => {
    const childCenter = cursor + widths[index] / 2
    placeBranch(id, childCenter, anchorY, direction, children, nodesById, centers, memo)
    cursor += widths[index] + H_GAP
  })
}

function layoutCenteredCluster(root, memberIds, neighbors, nodesById) {
  const children = spanningChildren(root.id, memberIds, neighbors, nodesById)
  const memo = new Map()
  const centers = new Map()
  const kids = children.get(root.id) || []
  const splitAt = Math.ceil(kids.length / 2)
  const downward = kids.slice(0, splitAt)
  const upward = kids.slice(splitAt)
  const rootSize = estimateMindMapNodeSize(root)

  centers.set(root.id, { x: 0, y: 0 })
  placeGroup(downward, 0, rootSize.height / 2 + V_GAP, 1, children, nodesById, centers, memo)
  placeGroup(upward, 0, -rootSize.height / 2 - V_GAP, -1, children, nodesById, centers, memo)

  return memberIds.map((id) => {
    const node = nodesById.get(id)
    const center = centers.get(id) || { x: 0, y: 0 }
    return placeFromCenter(node, center.x, center.y)
  })
}

function boundsOf(nodes) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of nodes || []) {
    const size = estimateMindMapNodeSize(node)
    minX = Math.min(minX, node.x)
    minY = Math.min(minY, node.y)
    maxX = Math.max(maxX, node.x + size.width)
    maxY = Math.max(maxY, node.y + size.height)
  }
  if (!Number.isFinite(minX)) return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY }
}

function shiftNodes(nodes, dx, dy) {
  return (nodes || []).map((node) => ({
    ...node,
    x: Math.round(node.x + dx),
    y: Math.round(node.y + dy),
  }))
}

function degreeOf(nodeId, edges) {
  return (edges || []).filter((edge) => edge.source === nodeId || edge.target === nodeId).length
}

function fallbackRoots(nodes, edges) {
  const list = [...(nodes || [])]
  if (!list.length) return []
  list.sort((left, right) => degreeOf(right.id, edges) - degreeOf(left.id, edges) || String(left.id).localeCompare(String(right.id)))
  return [list[0]]
}

function layoutCenteredMindMap(nodes, edges) {
  const subjects = (nodes || []).filter(isMindMapSubjectNode)
  const roots = subjects.length ? subjects : fallbackRoots(nodes, edges)
  const nodesById = new Map((nodes || []).map((node) => [node.id, node]))
  const neighbors = undirectedNeighbors(nodes, edges)
  const owner = assignNodesToRoots(nodes, edges, roots)
  const placed = []
  let cursorX = 24

  for (const root of roots) {
    const memberIds = (nodes || []).filter((node) => owner.get(node.id) === root.id).map((node) => node.id)
    const cluster = layoutCenteredCluster(root, memberIds, neighbors, nodesById)
    const box = boundsOf(cluster)
    const normalized = shiftNodes(cluster, cursorX - box.minX, 24 - box.minY)
    placed.push(...normalized)
    cursorX += boundsOf(normalized).width + CLUSTER_GAP
  }

  const leftovers = (nodes || []).filter((node) => !owner.has(node.id))
  const leftoverGroups = []
  const seen = new Set()
  const leftoverIds = new Set(leftovers.map((node) => node.id))
  for (const node of leftovers) {
    if (seen.has(node.id)) continue
    const group = []
    const queue = [node.id]
    seen.add(node.id)
    while (queue.length) {
      const current = queue.shift()
      group.push(current)
      for (const next of neighbors.get(current) || []) {
        if (!leftoverIds.has(next) || seen.has(next)) continue
        seen.add(next)
        queue.push(next)
      }
    }
    leftoverGroups.push(group)
  }

  for (const group of leftoverGroups) {
    const members = group.map((id) => nodesById.get(id)).filter(Boolean)
    const root = fallbackRoots(members, edges)[0]
    if (!root) continue
    const cluster = layoutCenteredCluster(root, group, neighbors, nodesById)
    const box = boundsOf(cluster)
    const normalized = shiftNodes(cluster, cursorX - box.minX, 24 - box.minY)
    placed.push(...normalized)
    cursorX += boundsOf(normalized).width + CLUSTER_GAP
  }

  const byId = new Map(placed.map((node) => [node.id, node]))
  return (nodes || []).map((node) => byId.get(node.id) || { ...node })
}

/**
 * Recalcule les positions. Ne doit être appelé que sur action explicite.
 * Chaque parent est centré par rapport aux bulles qui lui sont reliées.
 * Une bulle Sujet reste au centre de son groupe.
 *
 * @param {Array<{ id: string, x: number, y: number }>} nodes
 * @param {Array<{ source: string, target: string }>} edges
 */
export function layoutMindMapNodes(nodes, edges) {
  return layoutCenteredMindMap(nodes, edges)
}

export { NODE_WIDTH, NODE_HEIGHT }
