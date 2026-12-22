import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { renderMindMapWikiHtml } from './mindMapWiki.js'

describe('renderMindMapWikiHtml', () => {
  it('transforme [[Titre]] en lien vers une note du coffre', () => {
    const html = renderMindMapWikiHtml('Voir [[Pokémon]]', [{ id: 'n1', title: 'Pokémon' }], true)
    assert.match(html, /href="#note\/n1"/)
    assert.match(html, />Pokémon</)
  })

  it('laisse le lien manquant si la note n’est pas dans la liste', () => {
    const html = renderMindMapWikiHtml('[[Ailleurs]]', [{ id: 'n1', title: 'Pokémon' }], true)
    assert.match(html, /note-wikilink--missing/)
  })
})
