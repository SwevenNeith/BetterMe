const ALLOWED_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'strike',
  'br',
  'p',
  'div',
  'span',
  'ul',
  'ol',
  'li',
  'sup',
  'sub',
])

const DROPPED_TAGS = new Set(['script', 'style', 'iframe', 'object', 'embed', 'link', 'meta'])

/**
 * Garde le gras, l’italique, le souligné et les sauts de ligne.
 * Retire scripts, gestionnaires d’événements et attributs.
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeRichText(value) {
  const source = String(value ?? '')
  if (!source.trim()) return ''
  if (typeof document === 'undefined') return escapeText(source)

  const template = document.createElement('template')
  template.innerHTML = source
  sanitizeChildren(template.content)
  return template.innerHTML
}

/**
 * Texte lisible, sans balises, pour comparer deux réponses.
 * @param {unknown} value
 * @returns {string}
 */
export function plainText(value) {
  return String(value ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

function sanitizeChildren(node) {
  const pending = [...node.childNodes]
  while (pending.length) {
    const child = pending.shift()
    if (child.nodeType !== 1 || !child.parentNode) continue
    const tag = child.tagName.toLowerCase()
    if (DROPPED_TAGS.has(tag)) {
      child.remove()
      continue
    }
    if (!ALLOWED_TAGS.has(tag)) {
      const inserted = [...child.childNodes]
      const parent = child.parentNode
      for (const inner of inserted) parent.insertBefore(inner, child)
      child.remove()
      pending.unshift(...inserted)
      continue
    }
    ;[...child.attributes].forEach((attribute) => child.removeAttribute(attribute.name))
    pending.unshift(...child.childNodes)
  }
}

function escapeText(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
