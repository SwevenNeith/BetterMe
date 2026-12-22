import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { estimateMindMapNodeSize, layoutMindMapNodes } from './mindMapLayout.js'
import { mindMapEdgeGeometry, routeMindMapEdges } from './mindMapEdgeRoute.js'

function routeOf(routes, id) {
  return routes.find((route) => route.id === id)
}

describe('routeMindMapEdges', () => {
  it('écarte deux liaisons entre les mêmes bulles', () => {
    const nodes = [
      { id: 'a', text: 'Alpha', typeLabel: 'Idée', x: 0, y: 0 },
      { id: 'b', text: 'Beta', typeLabel: 'Idée', x: 0, y: 220 },
    ]
    const edges = [
      { id: 'e1', source: 'a', target: 'b', label: 'veulent' },
      { id: 'e2', source: 'a', target: 'b', label: '' },
    ]
    const routes = routeMindMapEdges(nodes, edges)
    const first = routeOf(routes, 'e1')
    const second = routeOf(routes, 'e2')
    assert.notEqual(
      `${first.sourceHandle}:${first.targetHandle}:${first.offset}`,
      `${second.sourceHandle}:${second.targetHandle}:${second.offset}`,
    )
    assert.ok(Math.abs(first.offset - second.offset) >= 40 || first.sourceHandle !== second.sourceHandle)
  })

  it('pose chaque libellé plus près de sa liaison que de l’autre', () => {
    const nodes = [
      { id: 'a', text: 'Scientifique', typeLabel: 'Idée', x: 0, y: 160 },
      { id: 'b', text: 'Gouvernement', typeLabel: 'Idée', x: 260, y: 160 },
      { id: 'c', text: 'Cas', typeLabel: 'Idée', x: 0, y: 0 },
      { id: 'd', text: 'Guerre', typeLabel: 'Idée', x: 260, y: 0 },
    ]
    const edges = [
      { id: 'cross', source: 'a', target: 'b', label: 'veulent' },
      { id: 'up-left', source: 'a', target: 'c', label: '' },
      { id: 'up-right', source: 'b', target: 'd', label: 'veulent' },
      { id: 'side', source: 'b', target: 'd', label: '' },
    ]
    const routes = routeMindMapEdges(nodes, edges)
    const labeled = routes.filter((route) => edges.find((edge) => edge.id === route.id)?.label)
    assert.equal(labeled.length, 2)
    for (const route of labeled) {
      assert.ok(Math.abs(route.labelShift) >= 12)
    }
    const right = routeOf(routes, 'up-right')
    const side = routeOf(routes, 'side')
    assert.notEqual(
      `${right.sourceHandle}:${right.targetHandle}:${right.offset}`,
      `${side.sourceHandle}:${side.targetHandle}:${side.offset}`,
    )
  })

  it('garde visible la liaison entre Scientifique et Éviter la guerre', () => {
    const nodes = layoutMindMapNodes(
      [
        { id: 's', type: 'subject', typeLabel: 'Sujet', text: 'Île interdite', x: 400, y: 280 },
        { id: 'q2', type: 'question', typeLabel: 'Question ouverte', text: 'Qui a une vérité erronée ?', x: 200, y: 140 },
        { id: 'ile', type: 'idea', typeLabel: 'Idée', text: 'Habitants de l île', x: 180, y: 20 },
        { id: 'cont', type: 'idea', typeLabel: 'Idée', text: 'Habitants du continent', x: 260, y: 220 },
        { id: 'cas', type: 'idea', typeLabel: 'Idée', text: 'Cas de suicides / disparitions', x: 40, y: 180 },
        { id: 'sci', type: 'idea', typeLabel: 'Idée', text: 'Scientifique', x: 500, y: 200 },
        { id: 'q1', type: 'question', typeLabel: 'Question ouverte', text: 'Qui connaît la vérité ?', x: 520, y: 300 },
        { id: 'gov', type: 'idea', typeLabel: 'Idée', text: 'Gouvernement', x: 640, y: 400 },
        { id: 'guerre', type: 'idea', typeLabel: 'Idée', text: 'Éviter la guerre', x: 650, y: 520 },
      ],
      [
        { id: 'e1', source: 'sci', target: 'cas' },
        { id: 'e2', source: 'sci', target: 'guerre', label: 'veulent' },
        { id: 'e3', source: 'q1', target: 'sci' },
        { id: 'e4', source: 'q1', target: 'gov' },
        { id: 'e5', source: 'gov', target: 'guerre', label: 'veulent' },
        { id: 'e6', source: 's', target: 'q1' },
        { id: 'e7', source: 's', target: 'q2' },
        { id: 'e9', source: 'q2', target: 'ile' },
        { id: 'e10', source: 'q2', target: 'cont' },
        { id: 'e11', source: 'cas', target: 'guerre' },
      ],
    )
    const edges = [
      { id: 'e1', source: 'sci', target: 'cas' },
      { id: 'e2', source: 'sci', target: 'guerre', label: 'veulent' },
      { id: 'e3', source: 'q1', target: 'sci' },
      { id: 'e4', source: 'q1', target: 'gov' },
      { id: 'e5', source: 'gov', target: 'guerre', label: 'veulent' },
      { id: 'e6', source: 's', target: 'q1' },
      { id: 'e7', source: 's', target: 'q2' },
      { id: 'e9', source: 'q2', target: 'ile' },
      { id: 'e10', source: 'q2', target: 'cont' },
      { id: 'e11', source: 'cas', target: 'guerre' },
    ]
    const route = routeOf(routeMindMapEdges(nodes, edges), 'e2')
    const byId = new Map(nodes.map((node) => [node.id, node]))
    const point = (node, handle) => {
      const size = estimateMindMapNodeSize(node)
      const side = handle.split('-')[0]
      if (side === 'left') return { x: node.x, y: node.y + size.height / 2, position: 'left' }
      if (side === 'right') return { x: node.x + size.width, y: node.y + size.height / 2, position: 'right' }
      if (side === 'top') return { x: node.x + size.width / 2, y: node.y, position: 'top' }
      return { x: node.x + size.width / 2, y: node.y + size.height, position: 'bottom' }
    }
    const source = point(byId.get('sci'), route.sourceHandle)
    const target = point(byId.get('guerre'), route.targetHandle)
    const cas = byId.get('cas')
    const casSize = estimateMindMapNodeSize(cas)
    let hidden = 0
    for (let step = 2; step <= 16; step += 1) {
      const geometry = mindMapEdgeGeometry({
        sourceX: source.x,
        sourceY: source.y,
        targetX: target.x,
        targetY: target.y,
        sourcePosition: source.position,
        targetPosition: target.position,
        offset: route.offset,
        labelT: step / 18,
        labelShift: 0,
      })
      if (
        geometry.pointX >= cas.x &&
        geometry.pointX <= cas.x + casSize.width &&
        geometry.pointY >= cas.y &&
        geometry.pointY <= cas.y + casSize.height
      ) {
        hidden += 1
      }
    }
    const label = mindMapEdgeGeometry({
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
    const labelOnCas =
      label.labelX >= cas.x &&
      label.labelX <= cas.x + casSize.width &&
      label.labelY >= cas.y &&
      label.labelY <= cas.y + casSize.height
    assert.equal(hidden, 0)
    assert.equal(labelOnCas, false)
  })

  it('arrive sur le côté tourné vers la bulle de départ sans traverser la cible', () => {
    const nodes = layoutMindMapNodes(
      [
        { id: 's', type: 'subject', typeLabel: 'Sujet', text: 'Île interdite', x: 400, y: 280 },
        { id: 'cas', type: 'idea', typeLabel: 'Idée', text: 'Cas de suicides / disparitions', x: 40, y: 180 },
        { id: 'sci', type: 'idea', typeLabel: 'Idée', text: 'Scientifique', x: 500, y: 200 },
        { id: 'q1', type: 'question', typeLabel: 'Question ouverte', text: 'Qui connaît la vérité ?', x: 520, y: 300 },
        { id: 'gov', type: 'idea', typeLabel: 'Idée', text: 'Gouvernement', x: 640, y: 400 },
        { id: 'guerre', type: 'idea', typeLabel: 'Idée', text: 'Éviter la guerre', x: 650, y: 520 },
      ],
      [
        { id: 'e1', source: 'sci', target: 'cas' },
        { id: 'e2', source: 'sci', target: 'guerre' },
        { id: 'e3', source: 'q1', target: 'sci' },
        { id: 'e4', source: 'q1', target: 'gov' },
        { id: 'e5', source: 'gov', target: 'guerre', label: 'veulent' },
        { id: 'e6', source: 'gov', target: 'cas' },
        { id: 'e7', source: 's', target: 'q1' },
      ],
    )
    const edges = [
      { id: 'e1', source: 'sci', target: 'cas' },
      { id: 'e2', source: 'sci', target: 'guerre' },
      { id: 'e3', source: 'q1', target: 'sci' },
      { id: 'e4', source: 'q1', target: 'gov' },
      { id: 'e5', source: 'gov', target: 'guerre', label: 'veulent' },
      { id: 'e6', source: 'gov', target: 'cas' },
      { id: 'e7', source: 's', target: 'q1' },
    ]
    const routes = routeMindMapEdges(nodes, edges)
    const towardWar = routeOf(routes, 'e2')
    const towardCase = routeOf(routes, 'e6')
    assert.equal(towardWar.targetHandle, 'left-target')
    const byId = new Map(nodes.map((node) => [node.id, node]))
    const cas = byId.get('cas')
    const casSize = estimateMindMapNodeSize(cas)
    const sourceNode = byId.get('gov')
    const targetNode = cas
    const sidePoint = (node, handle) => {
      const size = estimateMindMapNodeSize(node)
      const side = handle.split('-')[0]
      if (side === 'left') return { x: node.x, y: node.y + size.height / 2, position: 'left' }
      if (side === 'right') return { x: node.x + size.width, y: node.y + size.height / 2, position: 'right' }
      if (side === 'top') return { x: node.x + size.width / 2, y: node.y, position: 'top' }
      return { x: node.x + size.width / 2, y: node.y + size.height, position: 'bottom' }
    }
    const source = sidePoint(sourceNode, towardCase.sourceHandle)
    const target = sidePoint(targetNode, towardCase.targetHandle)
    let inside = 0
    for (let step = 2; step <= 14; step += 1) {
      const geometry = mindMapEdgeGeometry({
        sourceX: source.x,
        sourceY: source.y,
        targetX: target.x,
        targetY: target.y,
        sourcePosition: source.position,
        targetPosition: target.position,
        offset: towardCase.offset,
        labelT: step / 18,
        labelShift: 0,
      })
      if (
        geometry.pointX > cas.x + 2 &&
        geometry.pointX < cas.x + casSize.width - 2 &&
        geometry.pointY > cas.y + 2 &&
        geometry.pointY < cas.y + casSize.height - 2
      ) {
        inside += 1
      }
    }
    assert.equal(inside, 0)
  })

  it('fait arriver le trait contre la pointe de la flèche', () => {
    const geometry = mindMapEdgeGeometry({
      sourceX: 0,
      sourceY: 0,
      targetX: 0,
      targetY: 120,
      sourcePosition: 'bottom',
      targetPosition: 'top',
      arrowLength: 13,
    })
    assert.match(geometry.arrowPoints, /^0,120 /)
    assert.ok(geometry.endY < 120)
    assert.ok(geometry.endY > 100)
    assert.match(geometry.path, new RegExp(`${geometry.endX},${geometry.endY}$`))
  })

  it('garde le milieu de courbe quand l’écart est nul', () => {
    const geometry = mindMapEdgeGeometry({
      sourceX: 0,
      sourceY: 0,
      targetX: 0,
      targetY: 120,
      sourcePosition: 'bottom',
      targetPosition: 'top',
      offset: 0,
      labelT: 0.5,
      labelShift: 0,
    })
    assert.ok(Math.abs(geometry.pointX) < 1)
    assert.ok(Math.abs(geometry.pointY - 60) < 1)
    assert.match(geometry.path, /^M0,0 C/)
  })
})
