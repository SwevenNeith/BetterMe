import {
  BOOKSTAGRAM_STORY_SQL_HINT,
  BOOKSTAGRAM_STORY_TITLE_PREFIX,
  BOOKSTAGRAM_STORY_TITLE_SUFFIX,
} from '../../constants/creation/bookstagram.js'
import { canvasToPngBlob } from '../../utils/creation/bookstagramReview.js'
import {
  collectMonthReading,
  isPostedStoryExpired,
  isStoryMonthAllowed,
  monthBounds,
  previousMonth,
  renderBookstagramStoryCanvas,
  shouldAutoGenerateStory,
  sortBookstagramStories,
  splitStorySlides,
  storyDownloadName,
  storyNotificationBody,
} from '../../utils/creation/bookstagramStory.js'
import { listHabits } from '../habit/habits.js'
import { listHabitLogsForRange } from '../habit/habitLogs.js'
import { listReadingBooksWithCovers } from '../lecture/readingBooks.js'
import { insertPendingNotifications, SCHEDULED_KIND } from '../common/scheduledReminders.js'
import { fetchRemoteImageBlob } from './fetchRemoteImage.js'

const BUCKET = 'bookstagram'
const TEMPLATE_TABLE = 'bookstagram_templates'
const STORY_TABLE = 'bookstagram_stories'
const SIGNED_URL_TTL_SEC = 3600
const MAX_FILE_BYTES = 8 * 1024 * 1024
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const STORY_SELECT =
  'id, user_id, year, month, pages_total, books, image_storage_paths, posted_at, created_at, updated_at'

function isMissingStoryError(error) {
  const message = String(error?.message ?? '')
  return (
    error?.code === 'PGRST205' ||
    error?.code === '42P01' ||
    error?.code === '42703' ||
    message.includes('bookstagram_stories') ||
    message.includes('story_background') ||
    message.includes('story_title')
  )
}

function explain(error, action) {
  if (isMissingStoryError(error)) return new Error(BOOKSTAGRAM_STORY_SQL_HINT)
  return new Error(error?.message || `Impossible de ${action}.`)
}

async function signedUrl(supabase, path) {
  if (!path) return null
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_TTL_SEC)
  if (error) throw explain(error, 'lire l’image')
  return data?.signedUrl ?? null
}

async function uploadBlob(supabase, path, blob, contentType) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    upsert: true,
    contentType: contentType || blob.type || 'image/png',
  })
  if (error) throw explain(error, 'enregistrer l’image')
}

async function downloadBlob(supabase, path) {
  if (!path) return null
  const { data, error } = await supabase.storage.from(BUCKET).download(path)
  if (error) throw explain(error, 'lire l’image')
  return data
}

async function removePaths(supabase, paths) {
  const unique = [...new Set((paths ?? []).filter(Boolean))]
  if (!unique.length) return
  await supabase.storage.from(BUCKET).remove(unique)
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

export async function getBookstagramStoryTemplate(supabase, userId) {
  const { data, error } = await supabase
    .from(TEMPLATE_TABLE)
    .select('story_background_storage_path, story_title_prefix, story_title_suffix')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw explain(error, 'charger le template story')
  return {
    storyBackgroundStoragePath: data?.story_background_storage_path ?? null,
    storyBackgroundUrl: await signedUrl(supabase, data?.story_background_storage_path),
    titlePrefix: data?.story_title_prefix || BOOKSTAGRAM_STORY_TITLE_PREFIX,
    titleSuffix: data?.story_title_suffix ?? BOOKSTAGRAM_STORY_TITLE_SUFFIX,
  }
}

async function persistStoryBackground(supabase, userId, blob, contentType) {
  const type = String(contentType || blob.type || 'image/jpeg')
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : type === 'image/gif' ? 'gif' : 'jpg'
  const path = `${userId}/story-template/${crypto.randomUUID()}.${ext}`
  await uploadBlob(supabase, path, blob, type)
  const current = await getBookstagramStoryTemplate(supabase, userId)
  const { error } = await supabase.from(TEMPLATE_TABLE).upsert({
    user_id: userId,
    story_background_storage_path: path,
    updated_at: new Date().toISOString(),
  })
  if (error) {
    await removePaths(supabase, [path])
    throw explain(error, 'enregistrer le fond story')
  }
  if (current.storyBackgroundStoragePath && current.storyBackgroundStoragePath !== path) {
    await removePaths(supabase, [current.storyBackgroundStoragePath])
  }
  return getBookstagramStoryTemplate(supabase, userId)
}

export async function saveBookstagramStoryBackground(supabase, userId, file) {
  if (!file) throw new Error('Aucun fichier sélectionné.')
  if (!ALLOWED_MIME.has(file.type)) throw new Error('Format non pris en charge. Utilise JPEG, PNG, WebP ou GIF.')
  if (file.size > MAX_FILE_BYTES) throw new Error('Image trop lourde (max. 8 Mo).')
  return persistStoryBackground(supabase, userId, file, file.type)
}

export async function saveBookstagramStoryBackgroundFromUrl(supabase, userId, url) {
  const trimmed = String(url ?? '').trim()
  if (!/^https?:\/\//i.test(trimmed)) throw new Error('Le lien de l’image doit commencer par http:// ou https://')
  const { blob, contentType } = await fetchRemoteImageBlob(trimmed)
  if (!blob?.size) throw new Error('Image vide.')
  if (blob.size > MAX_FILE_BYTES) throw new Error('Image trop lourde (max. 8 Mo).')
  const type = ALLOWED_MIME.has(contentType) ? contentType : 'image/jpeg'
  return persistStoryBackground(supabase, userId, blob, type)
}

export async function saveBookstagramStoryTitle(supabase, userId, { titlePrefix, titleSuffix }) {
  const { error } = await supabase.from(TEMPLATE_TABLE).upsert({
    user_id: userId,
    story_title_prefix: String(titlePrefix ?? '').trim() || BOOKSTAGRAM_STORY_TITLE_PREFIX,
    story_title_suffix: String(titleSuffix ?? '').trim(),
    updated_at: new Date().toISOString(),
  })
  if (error) throw explain(error, 'enregistrer le titre de la story')
  return getBookstagramStoryTemplate(supabase, userId)
}

export async function loadStoryMonthData(supabase, userId, year, month) {
  const { start, end } = monthBounds(year, month)
  const [habits, books] = await Promise.all([
    listHabits(supabase, userId, { includeAll: true }),
    listReadingBooksWithCovers(supabase, userId),
  ])
  const logsByHabit = {}
  for (const habit of habits) {
    logsByHabit[habit.id] = await listHabitLogsForRange(supabase, userId, habit.id, start, end)
  }
  return collectMonthReading({ habits, logsByHabit, books, year, month })
}

export async function listEligibleStoryMonths(supabase, userId, now = new Date()) {
  const oldest = new Date(now.getFullYear(), now.getMonth() - 35, 1)
  const start = monthBounds(oldest.getFullYear(), oldest.getMonth() + 1).start
  const end = monthBounds(now.getFullYear(), now.getMonth() + 1).end
  const [habits, books] = await Promise.all([
    listHabits(supabase, userId, { includeAll: true }),
    listReadingBooksWithCovers(supabase, userId),
  ])
  const logsByHabit = {}
  for (const habit of habits) {
    logsByHabit[habit.id] = await listHabitLogsForRange(supabase, userId, habit.id, start, end)
  }

  const months = []
  for (let offset = 0; offset < 36; offset += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1)
    const year = date.getFullYear()
    const month = date.getMonth() + 1
    if (!isStoryMonthAllowed(year, month, now)) continue
    const bounds = monthBounds(year, month)
    const monthLogs = {}
    for (const habit of habits) {
      monthLogs[habit.id] = (logsByHabit[habit.id] ?? []).filter(
        (log) => log.date_jour >= bounds.start && log.date_jour <= bounds.end,
      )
    }
    const data = collectMonthReading({ habits, logsByHabit: monthLogs, books, year, month })
    if (data.pagesTotal > 0 || data.books.length) months.push({ year, month, ...data })
  }
  return months
}

async function renderStorySlides({ backgroundUrl, titlePrefix, titleSuffix, year, month, pagesTotal, books }) {
  const owned = []
  try {
    const backgroundObjectUrl = backgroundUrl ? await urlToObjectUrl(backgroundUrl) : null
    if (backgroundObjectUrl?.startsWith('blob:') && backgroundObjectUrl !== backgroundUrl) owned.push(backgroundObjectUrl)
    const renderedBooks = []
    for (const book of books) {
      const coverUrl = book.coverUrl ? await urlToObjectUrl(book.coverUrl).catch(() => null) : null
      if (coverUrl?.startsWith('blob:') && coverUrl !== book.coverUrl) owned.push(coverUrl)
      renderedBooks.push({ ...book, coverUrl })
    }
    const blobs = []
    for (const slide of splitStorySlides(renderedBooks)) {
      const canvas = document.createElement('canvas')
      await renderBookstagramStoryCanvas(canvas, {
        backgroundUrl: backgroundObjectUrl,
        titlePrefix,
        titleSuffix,
        year,
        month,
        pagesTotal,
        books: slide,
      })
      blobs.push(await canvasToPngBlob(canvas))
    }
    return blobs
  } finally {
    for (const url of owned) URL.revokeObjectURL(url)
  }
}

async function mapStory(supabase, row) {
  const paths = Array.isArray(row.image_storage_paths) ? row.image_storage_paths : []
  const imageUrls = await Promise.all(paths.map((path) => signedUrl(supabase, path)))
  return {
    ...row,
    books: Array.isArray(row.books) ? row.books : [],
    imageUrls: imageUrls.filter(Boolean),
    imageUrl: imageUrls.find(Boolean) || null,
  }
}

export async function saveBookstagramStory(supabase, userId, { year, month, books }) {
  if (!isStoryMonthAllowed(year, month)) throw new Error('Ce mois ne peut pas encore être généré.')
  const data = await loadStoryMonthData(supabase, userId, year, month)
  if (!data.pagesTotal && !data.books.length) {
    throw new Error('Aucune page ni aucun livre lu pour ce mois.')
  }
  const audiobookByKey = new Map(
    (books ?? []).map((book) => [book.bookId || book.title, Boolean(book.audiobook)]),
  )
  const storyBooks = data.books.map((book) => ({
    ...book,
    audiobook: audiobookByKey.get(book.bookId || book.title) ?? Boolean(book.audiobook),
  }))

  const { data: existing, error: existingError } = await supabase
    .from(STORY_TABLE)
    .select(STORY_SELECT)
    .eq('user_id', userId)
    .eq('year', year)
    .eq('month', month)
    .maybeSingle()
  if (existingError) throw explain(existingError, 'charger la story')

  const template = await getBookstagramStoryTemplate(supabase, userId)
  const backgroundBlob = template.storyBackgroundStoragePath
    ? await downloadBlob(supabase, template.storyBackgroundStoragePath)
    : null
  const backgroundUrl = blobToObjectUrl(backgroundBlob)
  let blobs
  try {
    blobs = await renderStorySlides({
      backgroundUrl,
      titlePrefix: template.titlePrefix,
      titleSuffix: template.titleSuffix,
      year,
      month,
      pagesTotal: data.pagesTotal,
      books: storyBooks,
    })
  } finally {
    if (backgroundUrl) URL.revokeObjectURL(backgroundUrl)
  }

  const storyId = existing?.id ?? crypto.randomUUID()
  const imagePaths = []
  for (let index = 0; index < blobs.length; index += 1) {
    const path = `${userId}/stories/${storyId}-${index + 1}.png`
    await uploadBlob(supabase, path, blobs[index], 'image/png')
    imagePaths.push(path)
  }

  const row = {
    id: storyId,
    user_id: userId,
    year,
    month,
    pages_total: data.pagesTotal,
    books: storyBooks,
    image_storage_paths: imagePaths,
    posted_at: existing?.posted_at ?? null,
    updated_at: new Date().toISOString(),
  }
  const { data: saved, error } = await supabase.from(STORY_TABLE).upsert(row).select(STORY_SELECT).single()
  if (error) throw explain(error, 'enregistrer la story')

  const previous = existing?.image_storage_paths ?? []
  await removePaths(
    supabase,
    previous.filter((path) => !imagePaths.includes(path)),
  )
  return mapStory(supabase, saved)
}

export async function listBookstagramStories(supabase, userId) {
  await purgeExpiredPostedStories(supabase, userId)
  const { data, error } = await supabase.from(STORY_TABLE).select(STORY_SELECT).eq('user_id', userId)
  if (error) throw explain(error, 'charger les stories')
  const stories = await Promise.all((data ?? []).map((row) => mapStory(supabase, row)))
  for (const story of stories) markStoryMonthHandled(userId, story.year, story.month)
  return sortBookstagramStories(stories)
}

export async function markBookstagramStoryPosted(supabase, userId, storyId) {
  const { data, error } = await supabase
    .from(STORY_TABLE)
    .update({ posted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', storyId)
    .eq('user_id', userId)
    .select(STORY_SELECT)
    .single()
  if (error) throw explain(error, 'marquer la story comme postée')
  return mapStory(supabase, data)
}

export async function deleteBookstagramStory(supabase, userId, storyId) {
  const { data, error } = await supabase
    .from(STORY_TABLE)
    .select(STORY_SELECT)
    .eq('id', storyId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw explain(error, 'charger la story')
  if (!data) throw new Error('Story introuvable.')
  const { error: deleteError } = await supabase.from(STORY_TABLE).delete().eq('id', storyId).eq('user_id', userId)
  if (deleteError) throw explain(deleteError, 'supprimer la story')
  markStoryMonthHandled(userId, data.year, data.month)
  await removePaths(supabase, data.image_storage_paths)
}

export async function purgeExpiredPostedStories(supabase, userId) {
  const { data, error } = await supabase
    .from(STORY_TABLE)
    .select(STORY_SELECT)
    .eq('user_id', userId)
    .not('posted_at', 'is', null)
  if (error) throw explain(error, 'nettoyer les stories postées')
  const expired = (data ?? []).filter((row) => isPostedStoryExpired(row.posted_at))
  if (!expired.length) return
  const ids = expired.map((row) => row.id)
  const { error: deleteError } = await supabase.from(STORY_TABLE).delete().in('id', ids).eq('user_id', userId)
  if (deleteError) throw explain(deleteError, 'supprimer les stories postées')
  await removePaths(
    supabase,
    expired.flatMap((row) => row.image_storage_paths ?? []),
  )
  for (const row of expired) markStoryMonthHandled(userId, row.year, row.month)
}

export async function downloadBookstagramStory(story) {
  const urls = story?.imageUrls?.length ? story.imageUrls : story?.imageUrl ? [story.imageUrl] : []
  if (!urls.length) throw new Error('Image de la story introuvable.')
  for (let index = 0; index < urls.length; index += 1) {
    const response = await fetch(urls[index])
    if (!response.ok) throw new Error('Téléchargement impossible.')
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = storyDownloadName(story.year, story.month, index, urls.length)
    link.click()
    URL.revokeObjectURL(url)
  }
}

function nextStoryReminderDate(now = new Date()) {
  const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1, 10, 0, 0, 0)
  if (now.getTime() < thisMonth.getTime()) return thisMonth
  return new Date(now.getFullYear(), now.getMonth() + 1, 1, 10, 0, 0, 0)
}

export async function scheduleBookstagramStoryReminder(supabase, userId, now = new Date()) {
  const when = nextStoryReminderDate(now)
  const previous = previousMonth(when)
  await insertPendingNotifications(supabase, userId, [
    {
      user_id: userId,
      title: 'BetterMe',
      body: storyNotificationBody(previous.month),
      scheduled_at: when.toISOString(),
      event_id: null,
      kind: SCHEDULED_KIND.PONCTUEL,
    },
  ])
}

function storyHandledKey(userId, year, month) {
  return `betterme-bookstagram-story-handled:${userId}:${year}-${month}`
}

export function markStoryMonthHandled(userId, year, month) {
  try {
    localStorage.setItem(storyHandledKey(userId, year, month), '1')
  } catch {
    /* stockage local indisponible */
  }
}

function isStoryMonthHandled(userId, year, month) {
  try {
    return localStorage.getItem(storyHandledKey(userId, year, month)) === '1'
  } catch {
    return false
  }
}

export async function maybeGenerateMonthlyStory(supabase, userId, now = new Date()) {
  const reminderKey = `betterme-bookstagram-story-reminder:${userId}`
  const reminderStamp = nextStoryReminderDate(now).toISOString()
  if (typeof localStorage === 'undefined' || localStorage.getItem(reminderKey) !== reminderStamp) {
    await scheduleBookstagramStoryReminder(supabase, userId, now).catch(() => {})
    try {
      localStorage.setItem(reminderKey, reminderStamp)
    } catch {
      /* stockage local indisponible */
    }
  }
  if (!shouldAutoGenerateStory(now)) return null

  const { year, month } = previousMonth(now)
  if (isStoryMonthHandled(userId, year, month)) return null
  const { data: existing, error } = await supabase
    .from(STORY_TABLE)
    .select('id')
    .eq('user_id', userId)
    .eq('year', year)
    .eq('month', month)
    .maybeSingle()
  if (error) {
    if (isMissingStoryError(error)) return null
    throw explain(error, 'vérifier la story du mois')
  }
  if (existing) {
    markStoryMonthHandled(userId, year, month)
    return null
  }

  const monthData = await loadStoryMonthData(supabase, userId, year, month)
  if (!monthData.pagesTotal && !monthData.books.length) return null

  const story = await saveBookstagramStory(supabase, userId, {
    year,
    month,
    books: monthData.books,
  })
  markStoryMonthHandled(userId, year, month)

  const body = storyNotificationBody(month)
  try {
    const { testerNotificationPush, notificationsActives } = await import('../common/notifications.js')
    if (notificationsActives()) await testerNotificationPush(userId, 'BetterMe', body)
    else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification('BetterMe', { body })
    }
  } catch {
    /* la story reste disponible même si la notification échoue */
  }
  return story
}
