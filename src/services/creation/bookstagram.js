import { BOOKSTAGRAM_SQL_HINT } from '../../constants/creation/bookstagram.js'
import { fetchRemoteImageBlob } from './fetchRemoteImage.js'
import { getReadingBookWithCover } from '../lecture/readingBooks.js'
import {
  bookstagramDownloadName,
  canvasToPngBlob,
  isPostedReviewExpired,
  normalizeBookstagramRating,
  normalizeBookstagramWords,
  renderBookstagramCanvas,
  sortBookstagramReviews,
  validateBookstagramWords,
} from '../../utils/creation/bookstagramReview.js'

const BUCKET = 'bookstagram'
const TEMPLATE_TABLE = 'bookstagram_templates'
const REVIEW_TABLE = 'bookstagram_reviews'
const SIGNED_URL_TTL_SEC = 3600
const MAX_FILE_BYTES = 8 * 1024 * 1024
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])

const REVIEW_SELECT =
  'id, user_id, book_id, word_1, word_2, word_3, rating, date_end, background_storage_path, cover_storage_path, image_storage_path, posted_at, created_at, updated_at'

function isMissingBookstagramError(error) {
  const message = String(error?.message ?? '')
  return (
    error?.code === 'PGRST205' ||
    error?.code === '42P01' ||
    message.includes('bookstagram_') ||
    message.includes('bookstagram')
  )
}

function explain(error, action) {
  if (isMissingBookstagramError(error)) return new Error(BOOKSTAGRAM_SQL_HINT)
  return new Error(error?.message || `Impossible de ${action}.`)
}

function assertImageFile(file) {
  if (!file) throw new Error('Aucun fichier sélectionné.')
  if (!ALLOWED_MIME.has(file.type)) {
    throw new Error('Format non pris en charge. Utilise JPEG, PNG, WebP ou GIF.')
  }
  if (file.size > MAX_FILE_BYTES) throw new Error('Image trop lourde (max. 8 Mo).')
}

async function signedUrl(supabase, path) {
  if (!path) return null
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SEC)
  if (error) throw explain(error, 'lire l’image')
  return data?.signedUrl ?? null
}

async function removePaths(supabase, paths) {
  const unique = [...new Set((paths ?? []).filter(Boolean))]
  if (!unique.length) return
  await supabase.storage.from(BUCKET).remove(unique)
}

async function uploadBlob(supabase, path, blob, contentType) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    upsert: true,
    contentType: contentType || blob.type || 'image/png',
  })
  if (error) throw explain(error, 'enregistrer l’image')
  return path
}

async function downloadBlob(supabase, path) {
  if (!path) return null
  const { data, error } = await supabase.storage.from(BUCKET).download(path)
  if (error) throw explain(error, 'lire l’image')
  return data
}

function blobToObjectUrl(blob) {
  return blob ? URL.createObjectURL(blob) : null
}

async function urlToObjectUrl(url) {
  if (!url) return null
  if (url.startsWith('blob:') || url.startsWith('data:')) return url
  const { blob } = await fetchRemoteImageBlob(url)
  return URL.createObjectURL(blob)
}

function revokeUrls(urls) {
  for (const url of urls) {
    if (url && url.startsWith('blob:')) URL.revokeObjectURL(url)
  }
}

function mapReview(row, imageUrl = null) {
  return {
    ...row,
    words: [row.word_1, row.word_2, row.word_3],
    imageUrl,
  }
}

export async function getBookstagramTemplate(supabase, userId) {
  const { data, error } = await supabase
    .from(TEMPLATE_TABLE)
    .select('user_id, background_storage_path, updated_at')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw explain(error, 'charger le template')
  const backgroundUrl = await signedUrl(supabase, data?.background_storage_path)
  return {
    backgroundStoragePath: data?.background_storage_path ?? null,
    backgroundUrl,
  }
}

async function persistBackground(supabase, userId, blob, contentType) {
  const type = String(contentType || blob.type || 'image/jpeg')
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/gif' ? 'gif' : 'jpg'
  const path = `${userId}/template/${crypto.randomUUID()}.${ext}`
  await uploadBlob(supabase, path, blob, type)

  const current = await getBookstagramTemplate(supabase, userId)
  const { error } = await supabase.from(TEMPLATE_TABLE).upsert({
    user_id: userId,
    background_storage_path: path,
    updated_at: new Date().toISOString(),
  })
  if (error) {
    await removePaths(supabase, [path])
    throw explain(error, 'enregistrer le template')
  }

  if (current.backgroundStoragePath && current.backgroundStoragePath !== path) {
    const { data: used } = await supabase
      .from(REVIEW_TABLE)
      .select('id')
      .eq('user_id', userId)
      .eq('background_storage_path', current.backgroundStoragePath)
      .limit(1)
    if (!used?.length) await removePaths(supabase, [current.backgroundStoragePath])
  }

  return getBookstagramTemplate(supabase, userId)
}

export async function saveBookstagramBackground(supabase, userId, file) {
  assertImageFile(file)
  return persistBackground(supabase, userId, file, file.type)
}

export async function saveBookstagramBackgroundFromUrl(supabase, userId, url) {
  const trimmed = String(url ?? '').trim()
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error('Le lien de l’image doit commencer par http:// ou https://')
  }
  const { blob, contentType } = await fetchRemoteImageBlob(trimmed)
  if (!blob?.size) throw new Error('Image vide.')
  if (blob.size > MAX_FILE_BYTES) throw new Error('Image trop lourde (max. 8 Mo).')
  const type = ALLOWED_MIME.has(contentType) ? contentType : 'image/jpeg'
  return persistBackground(supabase, userId, blob, type)
}

async function renderReviewBlob({ backgroundUrl, coverUrl, words, rating, dateEnd }) {
  const canvas = document.createElement('canvas')
  const owned = []
  try {
    const backgroundObjectUrl = backgroundUrl ? await urlToObjectUrl(backgroundUrl) : null
    const coverObjectUrl = coverUrl ? await urlToObjectUrl(coverUrl) : null
    if (backgroundObjectUrl?.startsWith('blob:') && backgroundObjectUrl !== backgroundUrl) {
      owned.push(backgroundObjectUrl)
    }
    if (coverObjectUrl?.startsWith('blob:') && coverObjectUrl !== coverUrl) owned.push(coverObjectUrl)
    await renderBookstagramCanvas(canvas, {
      backgroundUrl: backgroundObjectUrl,
      coverUrl: coverObjectUrl,
      words,
      rating,
      dateEnd,
    })
    return canvasToPngBlob(canvas)
  } finally {
    revokeUrls(owned)
  }
}

async function resolveCoverBlob(supabase, userId, bookId, fallbackPath) {
  if (bookId) {
    const book = await getReadingBookWithCover(supabase, userId, bookId)
    const coverUrl = book?.coverUrl || book?.coverCandidates?.[0] || null
    if (coverUrl) {
      try {
        const { blob, contentType } = await fetchRemoteImageBlob(coverUrl)
        return { blob, contentType, book }
      } catch {
        /* couverture de secours ci-dessous */
      }
    }
    if (fallbackPath) {
      const blob = await downloadBlob(supabase, fallbackPath)
      return { blob, contentType: blob?.type || 'image/jpeg', book }
    }
    return { blob: null, contentType: null, book }
  }
  if (fallbackPath) {
    const blob = await downloadBlob(supabase, fallbackPath)
    return { blob, contentType: blob?.type || 'image/jpeg', book: null }
  }
  return { blob: null, contentType: null, book: null }
}

/**
 * @param {import('@supabase/supabase-js').SupabaseClient} supabase
 * @param {string} userId
 * @param {{
 *   bookId?: string|null,
 *   reviewId?: string|null,
 *   words: string[],
 *   rating: number,
 *   dateEnd: string,
 *   backgroundStoragePath?: string|null,
 * }} input
 */
export async function saveBookstagramReview(supabase, userId, input) {
  const words = normalizeBookstagramWords(input.words)
  const wordError = validateBookstagramWords(words)
  if (wordError) throw new Error(wordError)
  const rating = normalizeBookstagramRating(input.rating)
  if (rating == null) throw new Error('Indique une note entre 0,5 et 5.')
  const dateEnd = String(input.dateEnd ?? '').trim().slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateEnd)) throw new Error('Indique la date de fin de lecture.')

  let existing = null
  if (input.reviewId) {
    const { data, error } = await supabase
      .from(REVIEW_TABLE)
      .select(REVIEW_SELECT)
      .eq('id', input.reviewId)
      .eq('user_id', userId)
      .maybeSingle()
    if (error) throw explain(error, 'charger la revue')
    existing = data
  } else if (input.bookId) {
    const { data, error } = await supabase
      .from(REVIEW_TABLE)
      .select(REVIEW_SELECT)
      .eq('user_id', userId)
      .eq('book_id', input.bookId)
      .maybeSingle()
    if (error) throw explain(error, 'charger la revue')
    existing = data
  }

  const reviewId = existing?.id ?? crypto.randomUUID()
  const bookId = input.bookId ?? existing?.book_id ?? null
  const template = await getBookstagramTemplate(supabase, userId)
  const backgroundPath =
    input.backgroundStoragePath ?? existing?.background_storage_path ?? template.backgroundStoragePath

  const cover = await resolveCoverBlob(supabase, userId, bookId, existing?.cover_storage_path)
  let coverPath = existing?.cover_storage_path ?? null
  if (cover.blob) {
    coverPath = `${userId}/reviews/${reviewId}-cover`
    await uploadBlob(supabase, coverPath, cover.blob, cover.contentType)
  }

  const backgroundBlob = backgroundPath ? await downloadBlob(supabase, backgroundPath) : null
  const backgroundUrl = blobToObjectUrl(backgroundBlob)
  const coverUrl = blobToObjectUrl(cover.blob)
  let png
  try {
    png = await renderReviewBlob({
      backgroundUrl,
      coverUrl,
      words,
      rating,
      dateEnd,
    })
  } finally {
    revokeUrls([backgroundUrl, coverUrl])
  }

  const imagePath = `${userId}/reviews/${reviewId}.png`
  await uploadBlob(supabase, imagePath, png, 'image/png')

  const row = {
    id: reviewId,
    user_id: userId,
    book_id: bookId,
    word_1: words[0],
    word_2: words[1],
    word_3: words[2],
    rating,
    date_end: dateEnd,
    background_storage_path: backgroundPath,
    cover_storage_path: coverPath,
    image_storage_path: imagePath,
    posted_at: existing?.posted_at ?? null,
    updated_at: new Date().toISOString(),
  }

  const { data, error } = await supabase.from(REVIEW_TABLE).upsert(row).select(REVIEW_SELECT).single()
  if (error) throw explain(error, 'enregistrer la revue')
  return mapReview(data, await signedUrl(supabase, data.image_storage_path))
}

export async function listBookstagramReviews(supabase, userId) {
  await purgeExpiredPostedReviews(supabase, userId)
  const { data, error } = await supabase
    .from(REVIEW_TABLE)
    .select(REVIEW_SELECT)
    .eq('user_id', userId)
    .order('date_end', { ascending: true })
  if (error) throw explain(error, 'charger les revues')
  const reviews = await Promise.all(
    (data ?? []).map(async (row) => mapReview(row, await signedUrl(supabase, row.image_storage_path))),
  )
  return sortBookstagramReviews(reviews)
}

export async function markBookstagramReviewPosted(supabase, userId, reviewId) {
  const { data, error } = await supabase
    .from(REVIEW_TABLE)
    .update({ posted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', reviewId)
    .eq('user_id', userId)
    .select(REVIEW_SELECT)
    .single()
  if (error) throw explain(error, 'marquer la revue comme postée')
  return mapReview(data, await signedUrl(supabase, data.image_storage_path))
}

export async function purgeExpiredPostedReviews(supabase, userId) {
  const { data, error } = await supabase
    .from(REVIEW_TABLE)
    .select('id, image_storage_path, background_storage_path, cover_storage_path, posted_at')
    .eq('user_id', userId)
    .not('posted_at', 'is', null)
  if (error) throw explain(error, 'nettoyer les revues postées')

  const expired = (data ?? []).filter((row) => isPostedReviewExpired(row.posted_at))
  if (!expired.length) return

  const ids = expired.map((row) => row.id)
  const { error: deleteError } = await supabase.from(REVIEW_TABLE).delete().in('id', ids).eq('user_id', userId)
  if (deleteError) throw explain(deleteError, 'supprimer les revues postées')
  await removeReviewFiles(supabase, userId, expired)
}

async function removeReviewFiles(supabase, userId, rows) {
  const template = await getBookstagramTemplate(supabase, userId).catch(() => ({
    backgroundStoragePath: null,
  }))
  const { data: remaining } = await supabase
    .from(REVIEW_TABLE)
    .select('id, background_storage_path')
    .eq('user_id', userId)

  const ids = new Set(rows.map((row) => row.id))
  const stillUsed = new Set(
    (remaining ?? [])
      .filter((row) => !ids.has(row.id))
      .map((row) => row.background_storage_path)
      .filter(Boolean),
  )
  if (template.backgroundStoragePath) stillUsed.add(template.backgroundStoragePath)

  const paths = []
  for (const row of rows) {
    paths.push(row.image_storage_path, row.cover_storage_path)
    if (row.background_storage_path && !stillUsed.has(row.background_storage_path)) {
      paths.push(row.background_storage_path)
    }
  }
  await removePaths(supabase, paths)
}

export async function deleteBookstagramReview(supabase, userId, reviewId) {
  const { data, error } = await supabase
    .from(REVIEW_TABLE)
    .select('id, image_storage_path, background_storage_path, cover_storage_path')
    .eq('id', reviewId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw explain(error, 'charger la revue')
  if (!data) throw new Error('Revue introuvable.')

  const { error: deleteError } = await supabase
    .from(REVIEW_TABLE)
    .delete()
    .eq('id', reviewId)
    .eq('user_id', userId)
  if (deleteError) throw explain(deleteError, 'supprimer la revue')
  await removeReviewFiles(supabase, userId, [data])
}

export async function downloadBookstagramReview(review, title) {
  if (!review?.imageUrl) throw new Error('Image de la revue introuvable.')
  const response = await fetch(review.imageUrl)
  if (!response.ok) throw new Error('Téléchargement impossible.')
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = bookstagramDownloadName(title)
  link.click()
  URL.revokeObjectURL(url)
}
