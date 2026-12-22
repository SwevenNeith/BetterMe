import { estimateMindMapNodeSize } from './mindMapLayout.js'

/**
 * Choisit les côtés les plus lisibles : droite → gauche si la cible est à droite.
 * @param {{ x?: number, y?: number }} source
 * @param {{ x?: number, y?: number }} target
 */
export function pickMindMapEdgeHandles(source, target) {
  const sourceSize = estimateMindMapNodeSize(source)
  const targetSize = estimateMindMapNodeSize(target)
  const sx = Number(source?.x || 0) + sourceSize.width / 2
  const sy = Number(source?.y || 0) + sourceSize.height / 2
  const tx = Number(target?.x || 0) + targetSize.width / 2
  const ty = Number(target?.y || 0) + targetSize.height / 2
  const dx = tx - sx
  const dy = ty - sy
  if (Math.abs(dx) >= Math.abs(dy)) {
    if (dx >= 0) return { sourceHandle: 'right-source', targetHandle: 'left-target' }
    return { sourceHandle: 'left-source', targetHandle: 'right-target' }
  }
  if (dy >= 0) return { sourceHandle: 'bottom-source', targetHandle: 'top-target' }
  return { sourceHandle: 'top-source', targetHandle: 'bottom-target' }
}

const LABEL_SHIFT = 16
const OVERLAP_DISTANCE = 26
const LABEL_CANDIDATES = [0.34, 0.42, 0.5, 0.58, 0.66]

function handleSide(handle) {
  return String(handle || '').split('-')[0] || 'bottom'
}

function nodeSize(node) {
  const estimated = estimateMindMapNodeSize(node)
  return {
    width: Number(node?.measuredWidth) > 0 ? Number(node.measuredWidth) : estimated.width,
    height: Number(node?.measuredHeight) > 0 ? Number(node.measuredHeight) : estimated.height,
  }
}

function handlePoint(node, handle) {
  const size = nodeSize(node)
  const side = handleSide(handle)
  if (side === 'left') return { x: node.x, y: node.y + size.height / 2, position: 'left' }
  if (side === 'right') return { x: node.x + size.width, y: node.y + size.height / 2, position: 'right' }
  if (side === 'top') return { x: node.x + size.width / 2, y: node.y, position: 'top' }
  return { x: node.x + size.width / 2, y: node.y + size.height, position: 'bottom' }
}

function controlOffset(distance, curvature) {
  if (distance >= 0) return 0.5 * distance
  return curvature * 25 * Math.sqrt(-distance)
}

function controlPoint(position, x1, y1, x2, y2, curvature) {
  if (position === 'left') return { x: x1 - controlOffset(x1 - x2, curvature), y: y1 }
  if (position === 'right') return { x: x1 + controlOffset(x2 - x1, curvature), y: y1 }
  if (position === 'top') return { x: x1, y: y1 - controlOffset(y1 - y2, curvature) }
  return { x: x1, y: y1 + controlOffset(y2 - y1, curvature) }
}

function cubicPoint(start, controlA, controlB, end, t) {
  const u = 1 - t
  return (
    u * u * u * start +
    3 * u * u * t * controlA +
    3 * u * t * t * controlB +
    t * t * t * end
  )
}

function pairKey(edge) {
  return [edge.source, edge.target].sort().join('\0')
}

function alternatePairHandles(source, target, index) {
  const primary = pickMindMapEdgeHandles(source, target)
  const vertical = primary.sourceHandle.startsWith('top') || primary.sourceHandle.startsWith('bottom')
  const side = vertical ? (index % 2 === 1 ? 'right' : 'left') : index % 2 === 1 ? 'bottom' : 'top'
  return {
    sourceHandle: `${side}-source`,
    targetHandle: `${side}-target`,
  }
}

/**
 * Courbe d’une liaison, avec un écart latéral et un libellé posé à côté du trait.
 */
export function mindMapEdgeGeometry({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition = 'bottom',
  targetPosition = 'top',
  offset = 0,
  labelT = 0.5,
  labelShift = 0,
  arrowLength = 0,
}) {
  const source = controlPoint(sourcePosition, sourceX, sourceY, targetX, targetY, 0.25)
  const target = controlPoint(targetPosition, targetX, targetY, sourceX, sourceY, 0.25)
  const dx = targetX - sourceX
  const dy = targetY - sourceY
  const length = Math.hypot(dx, dy) || 1
  const nx = -dy / length
  const ny = dx / length
  const controlA = { x: source.x + nx * offset, y: source.y + ny * offset }
  const controlB = { x: target.x + nx * offset, y: target.y + ny * offset }
  const rawT = Number(labelT)
  const t = Math.min(0.78, Math.max(0.22, Number.isFinite(rawT) ? rawT : 0.5))
  const x = cubicPoint(sourceX, controlA.x, controlB.x, targetX, t)
  const y = cubicPoint(sourceY, controlA.y, controlB.y, targetY, t)
  const ahead = Math.min(1, t + 0.04)
  const tx = cubicPoint(sourceX, controlA.x, controlB.x, targetX, ahead) - x
  const ty = cubicPoint(sourceY, controlA.y, controlB.y, targetY, ahead) - y
  const tangent = Math.hypot(tx, ty) || 1
  const inset = Math.max(0, Number(arrowLength) || 0)
  let endX = targetX
  let endY = targetY
  let arrowPoints = ''
  if (inset > 0) {
    const prevX = cubicPoint(sourceX, controlA.x, controlB.x, targetX, 0.92)
    const prevY = cubicPoint(sourceY, controlA.y, controlB.y, targetY, 0.92)
    const dirX = targetX - prevX
    const dirY = targetY - prevY
    const dirLen = Math.hypot(dirX, dirY) || 1
    const ux = dirX / dirLen
    const uy = dirY / dirLen
    endX = targetX - ux * inset
    endY = targetY - uy * inset
    const half = inset * 0.46
    arrowPoints = `${targetX},${targetY} ${endX - uy * half},${endY + ux * half} ${endX + uy * half},${endY - ux * half}`
  }
  const endControl = controlPoint(targetPosition, endX, endY, sourceX, sourceY, 0.25)
  return {
    path: `M${sourceX},${sourceY} C${controlA.x},${controlA.y} ${endControl.x + nx * offset},${endControl.y + ny * offset} ${endX},${endY}`,
    labelX: x + (-ty / tangent) * labelShift,
    labelY: y + (tx / tangent) * labelShift,
    pointX: x,
    pointY: y,
    arrowPoints,
    endX,
    endY,
  }
}

function curvePoint(source, target, offset, t) {
  const start = controlPoint(source.position, source.x, source.y, target.x, target.y, 0.25)
  const end = controlPoint(target.position, target.x, target.y, source.x, source.y, 0.25)
  const dx = target.x - source.x
  const dy = target.y - source.y
  const length = Math.hypot(dx, dy) || 1
  const nx = -dy / length
  const ny = dx / length
  return {
    x: cubicPoint(source.x, start.x + nx * offset, end.x + nx * offset, target.x, t),
    y: cubicPoint(source.y, start.y + ny * offset, end.y + ny * offset, target.y, t),
  }
}

function sampleRoute(nodesById, edge, route, steps = 18) {
  const sourceNode = nodesById.get(edge.source)
  const targetNode = nodesById.get(edge.target)
  if (!sourceNode || !targetNode) return []
  const source = handlePoint(sourceNode, route.sourceHandle)
  const target = handlePoint(targetNode, route.targetHandle)
  const points = []
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps
    const point = curvePoint(source, target, route.offset, t)
    points.push({ x: point.x, y: point.y, t })
  }
  return points
}

function nodeBoxes(nodes) {
  return (nodes || []).map((node) => {
    const size = nodeSize(node)
    return {
      id: node.id,
      x: node.x - 8,
      y: node.y - 8,
      right: node.x + size.width + 8,
      bottom: node.y + size.height + 8,
    }
  })
}

function pointInBox(point, box) {
  return point.x >= box.x && point.x <= box.right && point.y >= box.y && point.y <= box.bottom
}

function bodyBoxes(nodes) {
  return (nodes || []).map((node) => {
    const size = nodeSize(node)
    return {
      id: node.id,
      x: node.x + 2,
      y: node.y + 2,
      right: node.x + size.width - 2,
      bottom: node.y + size.height - 2,
    }
  })
}

function nodeHits(points, boxes, edge, bodies) {
  let hits = 0
  for (const point of points) {
    if (point.t < 0.08 || point.t > 0.92) continue
    for (const box of boxes) {
      if (box.id === edge.source || box.id === edge.target) continue
      if (pointInBox(point, box)) hits += 1
    }
  }
  for (const point of points) {
    for (const box of bodies || []) {
      if (box.id === edge.source && point.t > 0.14 && pointInBox(point, box)) hits += 1
      if (box.id === edge.target && point.t < 0.86 && pointInBox(point, box)) hits += 1
    }
  }
  return hits
}

function labelHitsNode(point, boxes) {
  return boxes.some((box) => point.x >= box.x - 18 && point.x <= box.right + 18 && point.y >= box.y - 12 && point.y <= box.bottom + 12)
}

function handleCandidates(source, target) {
  const primary = pickMindMapEdgeHandles(source, target)
  const candidates = [primary]
  const seen = new Set([`${primary.sourceHandle}|${primary.targetHandle}`])
  const extras = [
    { sourceHandle: 'left-source', targetHandle: 'left-target' },
    { sourceHandle: 'right-source', targetHandle: 'right-target' },
    { sourceHandle: 'top-source', targetHandle: 'top-target' },
    { sourceHandle: 'bottom-source', targetHandle: 'bottom-target' },
    pickMindMapEdgeHandles(
      { ...source, x: Number(source?.x || 0), y: Number(source?.y || 0) + 1 },
      { ...target, x: Number(target?.x || 0) + 1, y: Number(target?.y || 0) },
    ),
  ]
  for (const handles of extras) {
    const key = `${handles.sourceHandle}|${handles.targetHandle}`
    if (seen.has(key)) continue
    seen.add(key)
    candidates.push(handles)
  }
  return candidates
}

const ROUTE_OFFSETS = [0, 36, -36, 72, -72]

function graphFrame(nodes) {
  const boxes = nodeBoxes(nodes)
  if (!boxes.length) return { x: 0, y: 0, right: 0, bottom: 0 }
  return {
    x: Math.min(...boxes.map((box) => box.x)) - 56,
    y: Math.min(...boxes.map((box) => box.y)) - 56,
    right: Math.max(...boxes.map((box) => box.right)) + 56,
    bottom: Math.max(...boxes.map((box) => box.bottom)) + 56,
  }
}

function boundsPenalty(points, frame) {
  let penalty = 0
  for (const point of points) {
    const dx = point.x < frame.x ? frame.x - point.x : point.x > frame.right ? point.x - frame.right : 0
    const dy = point.y < frame.y ? frame.y - point.y : point.y > frame.bottom ? point.y - frame.bottom : 0
    penalty += dx + dy
  }
  return penalty
}

function middleDistance(leftPoints, rightPoints) {
  let best = Infinity
  for (const left of leftPoints) {
    if (left.t < 0.22 || left.t > 0.78) continue
    for (const right of rightPoints) {
      if (right.t < 0.22 || right.t > 0.78) continue
      best = Math.min(best, Math.hypot(left.x - right.x, left.y - right.y))
    }
  }
  return best
}

function nearestOtherDistance(point, samples, edgeId) {
  let best = Infinity
  for (const sample of samples) {
    if (sample.id === edgeId) continue
    for (const other of sample.points) {
      if (other.t < 0.12 || other.t > 0.88) continue
      best = Math.min(best, Math.hypot(point.x - other.x, point.y - other.y))
    }
  }
  return best
}

function baseRoutes(nodes, edges) {
  const nodesById = new Map((nodes || []).map((node) => [node.id, node]))
  const groups = new Map()
  for (const edge of edges || []) {
    const key = pairKey(edge)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(edge)
  }
  const routes = new Map()
  for (const group of groups.values()) {
    group.sort((left, right) => String(left.id).localeCompare(String(right.id)))
    group.forEach((edge, index) => {
      const source = nodesById.get(edge.source)
      const target = nodesById.get(edge.target)
      if (!source || !target) {
        routes.set(edge.id, {
          sourceHandle: edge.sourceHandle || 'right-source',
          targetHandle: edge.targetHandle || 'left-target',
          offset: 0,
          labelT: 0.5,
          labelShift: 0,
        })
        return
      }
      const handles = index === 0 ? pickMindMapEdgeHandles(source, target) : alternatePairHandles(source, target, index)
      routes.set(edge.id, { ...handles, offset: 0, labelT: 0.5, labelShift: 0 })
    })
  }
  return routes
}

function overlapPenalty(points, samples, edgeId) {
  let penalty = 0
  for (const sample of samples) {
    if (sample.id === edgeId) continue
    const distance = middleDistance(points, sample.points)
    if (distance < OVERLAP_DISTANCE) penalty += (OVERLAP_DISTANCE - distance) * 18
  }
  return penalty
}

function chooseRoutes(nodes, edges, routes) {
  const nodesById = new Map((nodes || []).map((node) => [node.id, node]))
  const boxes = nodeBoxes(nodes)
  const bodies = bodyBoxes(nodes)
  const frame = graphFrame(nodes)
  const ordered = [...(edges || [])].sort((left, right) => String(left.id).localeCompare(String(right.id)))
  for (let pass = 0; pass < 3; pass += 1) {
    for (const edge of ordered) {
      const source = nodesById.get(edge.source)
      const target = nodesById.get(edge.target)
      const current = routes.get(edge.id)
      if (!source || !target || !current) continue
      const others = ordered
        .filter((item) => item.id !== edge.id)
        .map((item) => ({ id: item.id, points: sampleRoute(nodesById, item, routes.get(item.id)) }))
      const primary = pickMindMapEdgeHandles(source, target)
      let best = null
      for (const handles of handleCandidates(source, target)) {
        for (const offset of ROUTE_OFFSETS) {
          const candidate = { ...handles, offset, labelT: 0.5, labelShift: 0 }
          const points = sampleRoute(nodesById, edge, candidate)
          const hits = nodeHits(points, boxes, edge, bodies)
          const primaryHandles =
            handles.sourceHandle === primary.sourceHandle && handles.targetHandle === primary.targetHandle
          const facingTarget = handles.targetHandle === primary.targetHandle
          const score =
            hits * 8000 +
            boundsPenalty(points, frame) * 30 +
            overlapPenalty(points, others, edge.id) +
            Math.abs(offset) * 0.35 +
            (primaryHandles ? 0 : 160) +
            (facingTarget ? 0 : 420)
          if (!best || score < best.score) best = { ...candidate, score }
        }
      }
      if (best) routes.set(edge.id, best)
    }
  }
}

function placeLabels(nodes, edges, routes) {
  const nodesById = new Map((nodes || []).map((node) => [node.id, node]))
  const boxes = nodeBoxes(nodes)
  const samples = (edges || []).map((edge) => ({
    id: edge.id,
    points: sampleRoute(nodesById, edge, routes.get(edge.id)),
  }))
  for (const edge of edges || []) {
    const route = routes.get(edge.id)
    const sourceNode = nodesById.get(edge.source)
    const targetNode = nodesById.get(edge.target)
    if (!route || !sourceNode || !targetNode) continue
    const source = handlePoint(sourceNode, route.sourceHandle)
    const target = handlePoint(targetNode, route.targetHandle)
    let best = { labelT: 0.5, labelShift: LABEL_SHIFT, score: -Infinity }
    for (const labelT of LABEL_CANDIDATES) {
      for (const labelShift of [LABEL_SHIFT, -LABEL_SHIFT, 28, -28]) {
        const geometry = mindMapEdgeGeometry({
          sourceX: source.x,
          sourceY: source.y,
          targetX: target.x,
          targetY: target.y,
          sourcePosition: source.position,
          targetPosition: target.position,
          offset: route.offset,
          labelT,
          labelShift,
        })
        const point = { x: geometry.labelX, y: geometry.labelY }
        const covered = labelHitsNode(point, boxes)
        const distance = nearestOtherDistance(point, samples, edge.id)
        const centered = 1 - Math.abs(labelT - 0.5)
        const ranked = (covered ? -400 : 0) + distance + centered * 4 - Math.abs(labelShift) * 0.15
        if (ranked > best.score) best = { labelT, labelShift, score: ranked }
      }
    }
    route.labelT = best.labelT
    route.labelShift = best.labelShift
  }
}

/**
 * Écarte les liaisons qui se chevauchent et place chaque libellé sur sa propre courbe.
 *
 * @param {Array<{ id: string, x?: number, y?: number }>} nodes
 * @param {Array<{ id: string, source: string, target: string }>} edges
 */
export function routeMindMapEdges(nodes, edges) {
  const list = edges || []
  const routes = baseRoutes(nodes, list)
  chooseRoutes(nodes, list, routes)
  placeLabels(nodes, list, routes)
  return list.map((edge) => {
    const route = routes.get(edge.id) || {
      sourceHandle: edge.sourceHandle || 'right-source',
      targetHandle: edge.targetHandle || 'left-target',
      offset: 0,
      labelT: 0.5,
      labelShift: 0,
    }
    return {
      id: edge.id,
      sourceHandle: route.sourceHandle,
      targetHandle: route.targetHandle,
      offset: route.offset,
      labelT: route.labelT,
      labelShift: route.labelShift,
    }
  })
}

/**
 * Cadre qui contient les bulles, les courbes et les libellés.
 */
export function mindMapContentBounds(nodes, edges) {
  const list = nodes || []
  const routes = new Map(routeMindMapEdges(list, edges).map((route) => [route.id, route]))
  const nodesById = new Map(list.map((node) => [node.id, node]))
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const include = (x, y) => {
    minX = Math.min(minX, x)
    minY = Math.min(minY, y)
    maxX = Math.max(maxX, x)
    maxY = Math.max(maxY, y)
  }
  for (const node of list) {
    const size = nodeSize(node)
    include(node.x, node.y)
    include(node.x + size.width, node.y + size.height)
  }
  for (const edge of edges || []) {
    const route = routes.get(edge.id)
    if (!route) continue
    for (const point of sampleRoute(nodesById, edge, route)) include(point.x, point.y)
    const sourceNode = nodesById.get(edge.source)
    const targetNode = nodesById.get(edge.target)
    if (!sourceNode || !targetNode || !edge.label) continue
    const source = handlePoint(sourceNode, route.sourceHandle)
    const target = handlePoint(targetNode, route.targetHandle)
    const geometry = mindMapEdgeGeometry({
      sourceX: source.x,
      sourceY: source.y,
      targetX: target.x,
      targetY: target.y,
      sourcePosition: source.position,
      targetPosition: target.position,
      offset: route.offset,
      labelT: route.labelT,
      labelShift: route.labelShift,
    })
    include(geometry.labelX - 36, geometry.labelY - 16)
    include(geometry.labelX + 36, geometry.labelY + 16)
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 0, height: 0 }
  const pad = 28
  return {
    x: minX - pad,
    y: minY - pad,
    width: maxX - minX + pad * 2,
    height: maxY - minY + pad * 2,
  }
}
