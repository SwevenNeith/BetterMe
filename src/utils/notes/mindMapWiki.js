import {
  NOTE_WIKILINK_MISSING_PREFIX,
  expandNoteWikiLinks,
} from '../common/renderMarkdown.js'

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function escapeHtmlWithBreaks(text) {
  return escapeHtml(text).replace(/\n/g, '<br>')
}

/**
 * Affiche les [[wikilinks]] d’une bulle, sans interpréter le reste du Markdown.
 * @param {string} text
 * @param {{ id: string, title: string }[]} notes
 * @param {boolean} [enableWikiLinks]
 */
export function renderMindMapWikiHtml(text, notes = [], enableWikiLinks = true) {
  const raw = String(text ?? '')
  if (!raw) return ''
  if (!enableWikiLinks) return escapeHtmlWithBreaks(raw)

  const expanded = expandNoteWikiLinks(raw, notes)
  const pattern = /\[([^\]]+)\]\((#note\/[^)\s]+|#note-missing\/[^)\s]+)(?:\s+"([^"]*)")?\)/g
  let html = ''
  let last = 0
  for (const match of expanded.matchAll(pattern)) {
    html += escapeHtmlWithBreaks(expanded.slice(last, match.index))
    const missing = match[2].startsWith(NOTE_WIKILINK_MISSING_PREFIX)
    const cls = missing ? 'note-wikilink note-wikilink--missing' : 'note-wikilink'
    const title = match[3] ? ` title="${escapeHtml(match[3])}"` : ''
    html += `<a href="${escapeHtml(match[2])}" class="${cls}"${title}>${escapeHtml(match[1])}</a>`
    last = match.index + match[0].length
  }
  html += escapeHtmlWithBreaks(expanded.slice(last))
  return html
}
