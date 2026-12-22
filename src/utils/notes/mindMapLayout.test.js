import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { estimateMindMapNodeSize, layoutMindMapNodes } from './mindMapLayout.js'

function centerOf(node) {
  const size = estimateMindMapNodeSize(node)
  return { x: node.x + size.width / 2, y: node.y + size.height / 2 }
}

describe('layoutMindMapNodes', () => {
  it('place les nœuds reliés sans les empiler', () => {
    const placed = layoutMindMapNodes(
      [
        { id: 'a', x: 0, y: 0 },
        { id: 'b', x: 0, y: 0 },
      ],
      [{ source: 'a', target: 'b' }],
    )
    assert.equal(placed.length, 2)
    const source = placed.find((node) => node.id === 'a')
    const target = placed.find((node) => node.id === 'b')
    assert.notEqual(source.y, target.y)
    assert.ok(Math.abs(centerOf(source).x - centerOf(target).x) < 2)
  })

  it('agrandit un losange et un texte sur plusieurs lignes', () => {
    const short = estimateMindMapNodeSize({ text: 'Court', typeLabel: 'Idée', shape: 'rounded' })
    const long = estimateMindMapNodeSize({
      text: 'Première ligne\nDeuxième ligne\nTroisième ligne',
      typeLabel: 'Idée',
      shape: 'rounded',
    })
    const diamond = estimateMindMapNodeSize({ text: 'Court', typeLabel: 'Idée', shape: 'diamond' })
    assert.ok(long.height > short.height)
    assert.ok(diamond.width > short.width)
    assert.ok(diamond.height > short.height)
    const turned = estimateMindMapNodeSize({
      text: 'Court',
      typeLabel: 'Idée',
      shape: 'rect',
      rotation: 90,
    })
    assert.ok(turned.width < short.width)
    assert.ok(turned.height > short.height)
  })

  it('agrandit une bulle Sujet par rapport à une idée', () => {
    const idea = estimateMindMapNodeSize({ text: 'Court', typeLabel: 'Idée', type: 'idea', shape: 'rounded' })
    const subject = estimateMindMapNodeSize({
      text: 'Court',
      typeLabel: 'Sujet',
      type: 'subject',
      shape: 'rounded',
    })
    assert.ok(subject.width > idea.width)
    assert.ok(subject.height > idea.height)
  })

  it('centre un parent au-dessus ou en dessous de ses deux enfants', () => {
    const placed = layoutMindMapNodes(
      [
        { id: 's', type: 'subject', typeLabel: 'Sujet', text: 'Sujet', x: 0, y: 0 },
        { id: 'p', type: 'question', typeLabel: 'Question ouverte', text: 'Parent', x: 0, y: 20 },
        { id: 'a', type: 'idea', typeLabel: 'Idée', text: 'A', x: 0, y: 40 },
        { id: 'b', type: 'idea', typeLabel: 'Idée', text: 'B', x: 80, y: 40 },
      ],
      [
        { source: 's', target: 'p' },
        { source: 'p', target: 'a' },
        { source: 'p', target: 'b' },
      ],
    )
    const parent = centerOf(placed.find((node) => node.id === 'p'))
    const left = centerOf(placed.find((node) => node.id === 'a'))
    const right = centerOf(placed.find((node) => node.id === 'b'))
    assert.ok(Math.abs(left.y - right.y) < 2)
    assert.ok(Math.abs(parent.x - (left.x + right.x) / 2) < 2)
    assert.ok(Math.abs(parent.y - left.y) > 60)
  })

  it('place une bulle Sujet au centre de ce qui lui est lié', () => {
    const placed = layoutMindMapNodes(
      [
        { id: 's', type: 'subject', typeLabel: 'Sujet', text: 'Île', x: 0, y: 0 },
        { id: 'a', type: 'idea', typeLabel: 'Idée', text: 'A', x: 40, y: 0 },
        { id: 'b', type: 'idea', typeLabel: 'Idée', text: 'B', x: 80, y: 0 },
        { id: 'c', type: 'idea', typeLabel: 'Idée', text: 'C', x: 120, y: 0 },
      ],
      [
        { source: 's', target: 'a' },
        { source: 's', target: 'b' },
        { source: 's', target: 'c' },
      ],
    )
    const subject = centerOf(placed.find((node) => node.id === 's'))
    const others = placed.filter((node) => node.id !== 's').map(centerOf)
    const centroid = {
      x: others.reduce((sum, point) => sum + point.x, 0) / others.length,
      y: others.reduce((sum, point) => sum + point.y, 0) / others.length,
    }
    assert.ok(Math.abs(subject.x - centroid.x) < 40)
    for (const point of others) {
      assert.ok(Math.hypot(point.x - subject.x, point.y - subject.y) > 80)
    }
  })

  it('garde chaque Sujet au centre de son propre groupe', () => {
    const placed = layoutMindMapNodes(
      [
        { id: 's1', type: 'subject', typeLabel: 'Sujet', text: 'Un', x: 0, y: 0 },
        { id: 'a', type: 'idea', typeLabel: 'Idée', text: 'A', x: 10, y: 0 },
        { id: 's2', type: 'subject', typeLabel: 'Sujet', text: 'Deux', x: 20, y: 0 },
        { id: 'b', type: 'idea', typeLabel: 'Idée', text: 'B', x: 30, y: 0 },
      ],
      [
        { source: 's1', target: 'a' },
        { source: 's2', target: 'b' },
      ],
    )
    const center = (id) => centerOf(placed.find((item) => item.id === id))
    const s1 = center('s1')
    const a = center('a')
    const s2 = center('s2')
    const b = center('b')
    assert.ok(Math.hypot(s1.x - a.x, s1.y - a.y) < Math.hypot(s1.x - b.x, s1.y - b.y))
    assert.ok(Math.hypot(s2.x - b.x, s2.y - b.y) < Math.hypot(s2.x - a.x, s2.y - a.y))
  })

  it('garde le Sujet au centre même avec une seule liaison directe', () => {
    const placed = layoutMindMapNodes(
      [
        { id: 's', type: 'subject', typeLabel: 'Sujet', text: 'Île', x: 0, y: 0 },
        { id: 'q', type: 'question', typeLabel: 'Question ouverte', text: 'Pourquoi ?', x: 10, y: 0 },
        { id: 'a', type: 'idea', typeLabel: 'Idée', text: 'A', x: 20, y: 0 },
        { id: 'b', type: 'idea', typeLabel: 'Idée', text: 'B', x: 30, y: 0 },
      ],
      [
        { source: 's', target: 'q' },
        { source: 'q', target: 'a' },
        { source: 'q', target: 'b' },
      ],
    )
    const subject = centerOf(placed.find((node) => node.id === 's'))
    const question = centerOf(placed.find((node) => node.id === 'q'))
    const left = centerOf(placed.find((node) => node.id === 'a'))
    const right = centerOf(placed.find((node) => node.id === 'b'))
    assert.ok(Math.abs(subject.x - question.x) < 2)
    assert.ok(Math.abs(question.x - (left.x + right.x) / 2) < 2)
    assert.ok(Math.abs(left.y - right.y) < 2)
  })
})
