const BUCKET = 'note-images'
const MAX_FILE_BYTES = 8 * 1024 * 1024

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])

const EXT_BY_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

function sanitizeFileName(name) {
  return (name || 'image')
    .trim()
    .replace(/[^\w.\-() ]+/g, '_')
    .slice(0, 120)
}

function extensionForFile(file) {
  const fromName = String(file?.name || '').split('.').pop()?.toLowerCase()
  if (fromName && ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(fromName)) {
    return fromName === 'jpeg' ? 'jpg' : fromName
  }
  return EXT_BY_MIME[file?.type] || 'png'
}

function buildStoragePath(userId, noteId, file) {
  const ext = extensionForFile(file)
  const base = sanitizeFileName(file?.name || `pasted-image.${ext}`).replace(/\.[^.]+$/, '')
  const notePart = noteId ? `${noteId}/` : ''
  return `${userId}/${notePart}${crypto.randomUUID()}-${base || 'image'}.${ext}`
}

/**
 * Image enregistrée seule dans l’arborescence (pas collée dans un texte).
 * @param {File|null|undefined} file
 */
export function isJpegOrPngFile(file) {
  const type = String(file?.type || '').toLowerCase()
  if (type === 'image/jpeg' || type === 'image/png') return true
  const name = String(file?.name || '').toLowerCase()
  return /\.(jpe?g|png)$/.test(name)
}

/**
 * Note dont le contenu est uniquement une image Markdown.
 * @param {string|null|undefined} markdown
 * @returns {{ alt: string, url: string }|null}
 */
export function parseStandaloneImageNote(markdown) {
  const text = String(markdown ?? '').trim()
  const match = text.match(/^!\[([^\]]*)]\(([^)\s]+)\)\s*$/)
  if (!match) return null
  return { alt: match[1], url: match[2] }
}

function contentTypeForFile(file) {
  if (ALLOWED_MIME.has(file.type)) return file.type
  const name = String(file?.name || '').toLowerCase()
  if (name.endsWith('.png')) return 'image/png'
  if (/\.jpe?g$/.test(name)) return 'image/jpeg'
  return file?.type || ''
}

export function assertNoteImageFile(file) {
  if (!file) throw new Error('Aucune image à coller.')
  if (!ALLOWED_MIME.has(file.type) && !isJpegOrPngFile(file)) {
    throw new Error('Format non pris en charge. Utilise JPEG, PNG, WebP ou GIF.')
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Image trop lourde (max. 8 Mo).')
  }
}

/**
 * @param {DataTransfer|null|undefined} dataTransfer
 * @returns {File[]}
 */
function imageFileDedupeKey(file) {
  const name = String(file?.name || '').trim().toLowerCase()
  const generic = !name || /^(image|img|capture|screenshot|pasted-image)(\.\w+)?$/.test(name)
  const identity = generic ? 'generic' : name
  return `${identity}|${String(file?.type || '')}|${Number(file?.size || 0)}`
}

/**
 * Une capture Windows est souvent présente à la fois dans files et dans items,
 * avec un lastModified différent : on n’en garde qu’une.
 * @param {File[]} files
 */
function dedupeImageFiles(files) {
  /** @type {File[]} */
  const unique = []
  const seen = new Set()
  for (const file of files) {
    if (!file) continue
    const key = imageFileDedupeKey(file)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(file)
  }
  return unique
}

export function extractImageFilesFromDataTransfer(dataTransfer) {
  if (!dataTransfer) return []

  /** @type {File[]} */
  const fromFiles = []
  if (dataTransfer.files?.length) {
    for (const file of dataTransfer.files) {
      if (file && ALLOWED_MIME.has(file.type)) fromFiles.push(file)
    }
  }

  // Si files contient déjà les images, items répète la même capture.
  if (fromFiles.length) return dedupeImageFiles(fromFiles)

  /** @type {File[]} */
  const fromItems = []
  const items = dataTransfer.items
  if (items) {
    for (const item of items) {
      if (item.kind !== 'file' || !String(item.type || '').startsWith('image/')) continue
      const file = item.getAsFile()
      if (file && ALLOWED_MIME.has(file.type)) fromItems.push(file)
    }
  }

  return dedupeImageFiles(fromItems)
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} storagePath
 */
export function getNoteImagePublicUrl(supabase, storagePath) {
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(storagePath)
  return data?.publicUrl ?? null
}

/**
 * Upload une image collée / déposée dans une note.
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {string|null|undefined} noteId
 * @param {File} file
 * @returns {Promise<{ storagePath: string, url: string, markdown: string }>}
 */
export async function uploadNoteImage(supabase, userId, noteId, file) {
  if (!userId) throw new Error('Utilisateur non connecté.')
  assertNoteImageFile(file)

  const storagePath = buildStoragePath(userId, noteId, file)
  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, file, {
    cacheControl: '31536000',
    upsert: false,
    contentType: contentTypeForFile(file),
  })

  if (uploadError) {
    const msg = String(uploadError.message || '')
    if (msg.includes('Bucket not found') || msg.includes('not found')) {
      throw new Error(
        'Bucket note-images absent. Exécute scripts/create-note-images-storage.sql dans Supabase.',
      )
    }
    throw uploadError
  }

  const url = getNoteImagePublicUrl(supabase, storagePath)
  if (!url) {
    await supabase.storage.from(BUCKET).remove([storagePath])
    throw new Error('Impossible d’obtenir l’URL publique de l’image.')
  }

  const alt = sanitizeFileName(file.name || 'Image').replace(/\.[^.]+$/, '') || 'Image'
  const markdown = `![${alt}](${url})`

  return { storagePath, url, markdown }
}
