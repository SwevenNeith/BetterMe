import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { buildNotesTree } from './notesTree.js'

describe('buildNotesTree', () => {
  it('place une Mind Map épinglée avant les autres notes du dossier', () => {
    const tree = buildNotesTree(
      [],
      [{ id: 'n1', folder_id: null, title: 'Alpha', is_pinned: false }],
      null,
      [{ id: 'm1', folderId: null, titre: 'Carte', isPinned: true }],
    )
    assert.equal(tree[0].type, 'mindmap')
    assert.equal(tree[0].id, 'm1')
    assert.equal(tree[0].is_pinned, true)
    assert.equal(tree[1].id, 'n1')
  })
})
