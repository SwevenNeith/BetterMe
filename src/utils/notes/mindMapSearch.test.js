import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { findMindMapNodesByText, findMindMapNodesWithSameText } from './mindMapSearch.js'

const nodes = [
  { id: 'a', typeLabel: 'Idée', text: 'Scientifique' },
  { id: 'b', typeLabel: 'Personnage', text: 'scientifique' },
  { id: 'c', typeLabel: 'Idée', text: 'Éviter la guerre' },
  { id: 'd', typeLabel: 'Idée', text: '' },
]

describe('mindMapSearch', () => {
  it('retrouve une bulle pendant la frappe, sans casse ni accent', () => {
    const found = findMindMapNodesByText(nodes, 'eviter')
    assert.deepEqual(
      found.map((node) => node.id),
      ['c'],
    )
  })

  it('signale un texte déjà présent, quel que soit le type', () => {
    const same = findMindMapNodesWithSameText(nodes, 'Scientifique', { excludeId: 'a' })
    assert.deepEqual(
      same.map((node) => node.id),
      ['b'],
    )
  })

  it('ignore une recherche vide et la bulle exclue', () => {
    assert.equal(findMindMapNodesByText(nodes, '  ').length, 0)
    assert.equal(findMindMapNodesByText(nodes, 'scient', { excludeId: 'a' }).length, 1)
  })
})
