import {
  BOOKSTAGRAM_SIGNATURE,
  BOOKSTAGRAM_STORY_BOOKS_PER_SLIDE,
  BOOKSTAGRAM_STORY_HEIGHT,
  BOOKSTAGRAM_STORY_TITLE_PREFIX,
  BOOKSTAGRAM_STORY_TITLE_SUFFIX,
  BOOKSTAGRAM_STORY_WIDTH,
} from '../../constants/creation/bookstagram.js'
import { isReadingHabit, normalizeReadingTitleKey, splitReadingDetails } from '../habit/habitReadingLink.js'
import { isPostedReviewExpired, isReadingTermine, normalizeBookstagramRating } from './bookstagramReview.js'

export const STORY_MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export const STORY_MONTHS_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
]

export function monthBounds(year, month) {
  const start = `${year}-${String(month).padStart(2, '0')}-01`
  const last = new Date(year, month, 0).getDate()
  const end = `${year}-${String(month).padStart(2, '0')}-${String(last).padStart(2, '0')}`
  return { start, end }
}

export function previousMonth(date = new Date()) {
  const year = date.getMonth() === 0 ? date.getFullYear() - 1 : date.getFullYear()
  const month = date.getMonth() === 0 ? 12 : date.getMonth()
  return { year, month }
}

export function storyMonthLabel(year, month) {
  return `${STORY_MONTHS_EN[month - 1] ?? ''} ${year}`.trim()
}

export function storyNotificationBody(month) {
  const name = STORY_MONTHS_FR[month - 1] ?? 'précédent'
  return `La story des pages lues du mois de ${name} est prête à être postée`
}

export function storyTitleLines(prefix, suffix, year, month) {
  const head = String(prefix ?? BOOKSTAGRAM_STORY_TITLE_PREFIX).trim() || BOOKSTAGRAM_STORY_TITLE_PREFIX
  const tail = String(suffix ?? BOOKSTAGRAM_STORY_TITLE_SUFFIX).trim()
  return {
    prefix: head,
    period: `${storyMonthLabel(year, month)}${tail ? ` ${tail}` : ''}`,
  }
}

export function shouldAutoGenerateStory(now = new Date()) {
  if (now.getDate() !== 1) return false
  return now.getHours() > 10 || (now.getHours() === 10 && now.getMinutes() >= 0)
}

export function isStoryMonthAllowed(year, month, now = new Date()) {
  const current = now.getFullYear() * 12 + now.getMonth() + 1
  const target = year * 12 + month
  return target <= current
}

export function bookFinishedDuringMonth(book, year, month) {
  const end = String(book?.date_end ?? '').slice(0, 10)
  if (!end) return false
  const { start, end: monthEnd } = monthBounds(year, month)
  return end >= start && end <= monthEnd
}

function storyBookFromLibrary(book, year, month, readOrder = 999) {
  const finished = bookFinishedDuringMonth(book, year, month)
  return {
    bookId: book?.id ?? null,
    title: book?.title || '',
    finished,
    rating: finished ? normalizeBookstagramRating(book?.rating) : null,
    audiobook: false,
    coverUrl: book?.coverUrl || '',
    dateEnd: finished ? String(book?.date_end ?? '').slice(0, 10) : '',
    readOrder,
  }
}

export function sortStoryBooks(books) {
  return [...(books ?? [])].sort((a, b) => {
    if (Boolean(a?.finished) !== Boolean(b?.finished)) return a?.finished ? -1 : 1
    if (a?.finished && b?.finished) {
      const byEnd = String(a?.dateEnd ?? '').localeCompare(String(b?.dateEnd ?? ''))
      if (byEnd) return byEnd
    }
    return Number(a?.readOrder ?? 999) - Number(b?.readOrder ?? 999)
  })
}

export function storyStarCenters(rating, centerX) {
  const value = normalizeBookstagramRating(rating) ?? 0
  if (value <= 0) return []
  const full = Math.floor(value)
  const half = value - full >= 0.5
  const count = full + (half ? 1 : 0)
  const radius = 18
  const gap = 7
  const total = count * radius * 2 + Math.max(0, count - 1) * gap
  const centers = []
  let x = centerX - total / 2 + radius
  for (let i = 0; i < count; i += 1) {
    centers.push(x)
    x += radius * 2 + gap
  }
  return centers
}

export function collectMonthReading({ habits, logsByHabit, books, year, month }) {
  const readingHabits = (habits ?? []).filter((habit) => isReadingHabit(habit))
  const bookById = new Map((books ?? []).map((book) => [book.id, book]))
  const bookByTitle = new Map(
    (books ?? []).map((book) => [normalizeReadingTitleKey(book.title), book]),
  )
  const seen = new Map()
  let pagesTotal = 0
  let readOrder = 0

  for (const habit of readingHabits) {
    const logs = [...(logsByHabit?.[habit.id] ?? [])].sort((a, b) =>
      String(a?.date_jour ?? '').localeCompare(String(b?.date_jour ?? '')),
    )
    for (const log of logs) {
      const { readingEntries } = splitReadingDetails(log?.details)
      const pages = Number(log?.valeur)
      const fromEntries = readingEntries.reduce(
        (sum, entry) => sum + Math.max(0, Number(entry.endPage) - Number(entry.startPage)),
        0,
      )
      if (Number.isFinite(pages) && pages > 0) pagesTotal += pages
      else pagesTotal += fromEntries
      for (const entry of readingEntries) {
        const book =
          (entry.bookId && bookById.get(entry.bookId)) ||
          bookByTitle.get(normalizeReadingTitleKey(entry.title)) ||
          null
        const key = book?.id || normalizeReadingTitleKey(entry.title)
        if (!key || seen.has(key)) continue
        readOrder += 1
        seen.set(key, book ? storyBookFromLibrary(book, year, month, readOrder) : {
          bookId: null,
          title: entry.title,
          finished: false,
          rating: null,
          audiobook: false,
          coverUrl: '',
          dateEnd: '',
          readOrder,
        })
      }
    }
  }

  for (const book of books ?? []) {
    if (!isReadingTermine(book) || !bookFinishedDuringMonth(book, year, month)) continue
    const key = book.id || normalizeReadingTitleKey(book.title)
    if (!key) continue
    const existing = seen.get(key)
    if (existing) {
      existing.finished = true
      existing.rating = normalizeBookstagramRating(book.rating)
      existing.dateEnd = String(book.date_end ?? '').slice(0, 10)
      if (!existing.coverUrl) existing.coverUrl = book.coverUrl || ''
      continue
    }
    readOrder += 1
    seen.set(key, storyBookFromLibrary(book, year, month, readOrder))
  }

  return {
    pagesTotal: Math.round(pagesTotal),
    books: sortStoryBooks([...seen.values()]),
  }
}

export function splitStorySlides(books) {
  const list = Array.isArray(books) ? books : []
  if (!list.length) return [[]]
  const slides = []
  for (let i = 0; i < list.length; i += BOOKSTAGRAM_STORY_BOOKS_PER_SLIDE) {
    slides.push(list.slice(i, i + BOOKSTAGRAM_STORY_BOOKS_PER_SLIDE))
  }
  return slides
}

export function sortBookstagramStories(stories) {
  return [...(stories ?? [])].sort((a, b) => {
    const aPosted = a?.posted_at ? 1 : 0
    const bPosted = b?.posted_at ? 1 : 0
    if (aPosted !== bPosted) return aPosted - bPosted
    const aKey = Number(a?.year) * 12 + Number(a?.month)
    const bKey = Number(b?.year) * 12 + Number(b?.month)
    return aKey - bKey
  })
}

export function storyDownloadName(year, month, slideIndex = 0, slideCount = 1) {
  const base = `Story - ${storyMonthLabel(year, month)}`
  return slideCount > 1 ? `${base} - ${slideIndex + 1}.png` : `${base}.png`
}

export function isPostedStoryExpired(postedAt, now = Date.now()) {
  return isPostedReviewExpired(postedAt, now)
}

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null)
      return
    }
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = url
  })
}

function drawCover(ctx, image, x, y, width, height) {
  const scale = Math.max(width / image.width, height / image.height)
  const drawWidth = image.width * scale
  const drawHeight = image.height * scale
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, width, height)
  ctx.clip()
  ctx.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight)
  ctx.restore()
}

function starPath(ctx, cx, cy, radius) {
  ctx.beginPath()
  for (let i = 0; i < 5; i += 1) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5
    if (i === 0) ctx.moveTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius)
    else ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius)
    const inner = angle + Math.PI / 5
    ctx.lineTo(cx + Math.cos(inner) * radius * 0.42, cy + Math.sin(inner) * radius * 0.42)
  }
  ctx.closePath()
}

function drawStars(ctx, rating, centerX, centerY) {
  const value = normalizeBookstagramRating(rating) ?? 0
  const full = Math.floor(value)
  const half = value - full >= 0.5
  const radius = 18
  const centers = storyStarCenters(rating, centerX)
  centers.forEach((x, index) => {
    ctx.save()
    if (index >= full && half) {
      ctx.beginPath()
      ctx.rect(x - radius, centerY - radius, radius, radius * 2)
      ctx.clip()
    }
    starPath(ctx, x, centerY, radius)
    ctx.fillStyle = '#f0b429'
    ctx.fill()
    ctx.restore()
  })
}

function coverSlots(count) {
  const width = count <= 1 ? 420 : count <= 3 ? 250 : 230
  const height = Math.round(width * 1.5)
  const gapX = 36
  const gapY = 92
  const rows = count <= 3 ? [count || 1] : count === 4 ? [3, 1] : count === 5 ? [3, 2] : [3, 3]
  const slots = []
  let index = 0
  const gridHeight = rows.length * height + (rows.length - 1) * gapY
  let y = 560 + Math.max(0, (620 - gridHeight) / 2)
  for (const rowCount of rows) {
    const rowWidth = rowCount * width + (rowCount - 1) * gapX
    let x = (BOOKSTAGRAM_STORY_WIDTH - rowWidth) / 2
    for (let i = 0; i < rowCount && index < count; i += 1) {
      slots.push({ x, y, width, height })
      x += width + gapX
      index += 1
    }
    y += height + gapY
  }
  return slots
}

export async function renderBookstagramStoryCanvas(canvas, spec = {}) {
  const ctx = canvas.getContext('2d')
  canvas.width = BOOKSTAGRAM_STORY_WIDTH
  canvas.height = BOOKSTAGRAM_STORY_HEIGHT
  ctx.fillStyle = '#f7f1fb'
  ctx.fillRect(0, 0, BOOKSTAGRAM_STORY_WIDTH, BOOKSTAGRAM_STORY_HEIGHT)

  const background = await loadImage(spec.backgroundUrl)
  if (background) drawCover(ctx, background, 0, 0, BOOKSTAGRAM_STORY_WIDTH, BOOKSTAGRAM_STORY_HEIGHT)

  const lines = storyTitleLines(spec.titlePrefix, spec.titleSuffix, spec.year, spec.month)
  ctx.save()
  ctx.fillStyle = '#5c4033'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '700 78px Georgia, "Times New Roman", serif'
  ctx.fillText(lines.prefix, BOOKSTAGRAM_STORY_WIDTH / 2, 168, 960)
  ctx.font = '700 84px Georgia, "Times New Roman", serif'
  ctx.fillText(lines.period, BOOKSTAGRAM_STORY_WIDTH / 2, 268, 960)
  ctx.restore()

  const books = Array.isArray(spec.books) ? spec.books : []
  const slots = coverSlots(books.length)
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]
    const book = books[i]
    const cover = await loadImage(book?.coverUrl)
    if (cover) {
      drawCover(ctx, cover, slot.x, slot.y, slot.width, slot.height)
    } else {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
      ctx.fillRect(slot.x, slot.y, slot.width, slot.height)
    }
    const centerX = slot.x + slot.width / 2
    let labelY = slot.y + slot.height + 36
    if (book?.finished && book.rating) {
      drawStars(ctx, book.rating, centerX, labelY)
      labelY += 34
    } else if (book) {
      ctx.save()
      ctx.fillStyle = '#5c4033'
      ctx.font = '600 28px Georgia, "Times New Roman", serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('Current Read', centerX, labelY)
      ctx.restore()
      labelY += 32
    }
    if (book?.audiobook) {
      ctx.save()
      ctx.fillStyle = '#5c4033'
      ctx.font = '600 26px Georgia, "Times New Roman", serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('Audiobook', centerX, labelY)
      ctx.restore()
    }
  }

  ctx.save()
  ctx.fillStyle = '#5c4033'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (!(spec.placeholder && !books.length)) {
    ctx.font = '700 72px Georgia, "Times New Roman", serif'
    ctx.fillText(`${Number(spec.pagesTotal) || 0} pages`, BOOKSTAGRAM_STORY_WIDTH / 2, 1688)
  }
  ctx.font = '500 28px Georgia, "Times New Roman", serif'
  ctx.fillText(BOOKSTAGRAM_SIGNATURE, BOOKSTAGRAM_STORY_WIDTH / 2, 1768)
  ctx.restore()
}
