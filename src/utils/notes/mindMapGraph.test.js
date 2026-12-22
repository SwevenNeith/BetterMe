import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeMindMapData,
  pickMindMapEdgeHandles,
  visibleMindMapNodeIds,
  visibleMindMapEdges,
} from './mindMapGraph.js'
import { mindMapNodeAccent, mindMapNodeBackground } from '../../constants/notes/mindMap.js'

describe('normalizeMindMapData', () => {
  it('garde une version 1 et ignore les liens orphelins', () => {
    const data = normalizeMindMapData({
      version: 9,
      nodes: [{ id: 'a', type: 'idea', text: 'A', x: 10, y: 20 }],
      edges: [
        { id: 'e1', source: 'a', target: 'missing', label: 'x' },
        { id: 'e2', source: 'a', target: 'a' },
      ],
      viewport: { x: 4, y: 5, zoom: 8 },
    })
    assert.equal(data.version, 1)
    assert.equal(data.nodes.length, 1)
    assert.equal(data.nodes[0].typeLabel, 'Idée')
    assert.equal(data.edges.length, 0)
    assert.equal(data.viewport.zoom, 2.5)
  })

  it('reconnaît le type Sujet', () => {
    const data = normalizeMindMapData({
      nodes: [{ id: 'a', type: 'custom', typeLabel: 'Sujet', text: 'Île' }],
    })
    assert.equal(data.nodes[0].type, 'subject')
    assert.equal(data.nodes[0].typeLabel, 'Sujet')
  })

  it('conserve un type de bulle personnalisé', () => {
    const data = normalizeMindMapData({
      nodes: [{ id: 'a', type: 'custom', typeLabel: 'Antagoniste', text: 'A' }],
    })
    assert.equal(data.nodes[0].type, 'custom')
    assert.equal(data.nodes[0].typeLabel, 'Antagoniste')
  })

  it('convertit un ancien bloc Note en type libre', () => {
    const data = normalizeMindMapData({
      nodes: [{ id: 'a', type: 'note', typeLabel: 'Note', text: 'A', noteId: 'n1' }],
    })
    assert.equal(data.nodes[0].type, 'custom')
    assert.equal(data.nodes[0].typeLabel, 'Note')
  })

  it('conserve forme, couleurs et légende', () => {
    const data = normalizeMindMapData({
      nodes: [
        {
          id: 'a',
          type: 'character',
          typeLabel: 'Personnage',
          shape: 'diamond',
          colors: ['#C47B8A', 'nope', '#5b8f7a'],
        },
      ],
      legend: [
        { id: 'fam', label: 'Famille', color: '#C47B8A' },
        { id: 'bad', label: '', color: '#000000' },
      ],
    })
    assert.equal(data.nodes[0].shape, 'diamond')
    assert.deepEqual(data.nodes[0].colors, ['#c47b8a', '#5b8f7a'])
    assert.equal(data.legend.length, 1)
    assert.equal(data.legend[0].label, 'Famille')
    assert.equal(data.legend[0].color, '#c47b8a')
  })

  it('garde une forme arrondie par défaut', () => {
    const data = normalizeMindMapData({
      nodes: [{ id: 'a', type: 'idea', text: 'A' }],
    })
    assert.equal(data.nodes[0].shape, 'rounded')
    assert.equal(data.nodes[0].rotation, 0)
    assert.equal(data.nodes[0].groupId, null)
    assert.deepEqual(data.nodes[0].colors, [])
    assert.deepEqual(data.legend, [])
  })

  it('conserve une rotation par pas de 90 degrés', () => {
    const data = normalizeMindMapData({
      nodes: [{ id: 'a', type: 'idea', text: 'A', rotation: 90 }],
    })
    assert.equal(data.nodes[0].rotation, 90)
  })

  it('conserve la couleur d’une liaison et ignore une couleur invalide', () => {
    const data = normalizeMindMapData({
      nodes: [
        { id: 'a', type: 'idea', text: 'A' },
        { id: 'b', type: 'idea', text: 'B' },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b', color: '#C47B8A' },
        { id: 'e2', source: 'b', target: 'a', color: 'violet' },
      ],
    })
    assert.equal(data.edges[0].color, '#c47b8a')
    assert.equal(data.edges[1].color, null)
  })
})

describe('pickMindMapEdgeHandles', () => {
  it('fait partir la flèche à droite vers la gauche quand la cible est à droite', () => {
    const handles = pickMindMapEdgeHandles({ x: 0, y: 40 }, { x: 280, y: 0 })
    assert.equal(handles.sourceHandle, 'right-source')
    assert.equal(handles.targetHandle, 'left-target')
  })
})

describe('visibleMindMapNodeIds', () => {
  it('garde toutes les bulles visibles', () => {
    const nodes = [
      { id: 'a', collapsed: true },
      { id: 'b' },
      { id: 'c' },
    ]
    const edges = [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
    ]
    const visible = visibleMindMapNodeIds(nodes, edges)
    assert.deepEqual([...visible].sort(), ['a', 'b', 'c'])
  })

  it('garde un nœud qui a encore un parent visible non replié', () => {
    const nodes = [
      { id: 'a', collapsed: true },
      { id: 'b' },
      { id: 'c' },
    ]
    const edges = [
      { source: 'a', target: 'c' },
      { source: 'b', target: 'c' },
    ]
    const visible = visibleMindMapNodeIds(nodes, edges)
    assert.equal(visible.has('a'), true)
    assert.equal(visible.has('b'), true)
    assert.equal(visible.has('c'), true)
  })

  it('ne masque pas le nœud replié dans une boucle', () => {
    const nodes = [
      { id: 'a', collapsed: true },
      { id: 'b' },
    ]
    const edges = [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'a' },
    ]
    const visible = visibleMindMapNodeIds(nodes, edges)
    assert.equal(visible.has('a'), true)
    assert.equal(visible.has('b'), true)
    assert.equal(visibleMindMapEdges(nodes, edges).length, 2)
  })
})

describe('mindMapNodeBackground', () => {
  it('garde un fond clair en mode clair et un fond sombre lisible en mode sombre', () => {
    assert.match(mindMapNodeBackground(['#2bb5ae']), /white/)
    assert.match(mindMapNodeBackground(['#2bb5ae'], { dark: true }), /#241c30/)
    assert.equal(mindMapNodeBackground(['#2bb5ae'], { dark: true }).includes('white'), false)
    assert.match(mindMapNodeAccent('#5a3480', { dark: true }), /white/)
    assert.equal(mindMapNodeAccent('#5a3480'), '#5a3480')
  })
})
