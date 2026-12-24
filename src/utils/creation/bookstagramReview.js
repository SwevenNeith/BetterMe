import {
  BOOKSTAGRAM_HEIGHT,
  BOOKSTAGRAM_POSTED_TTL_MS,
  BOOKSTAGRAM_SIGNATURE,
  BOOKSTAGRAM_WIDTH,
} from '../../constants/creation/bookstagram.js'
import {
  READING_COLLECTION_EN_COURS,
  READING_COLLECTION_TERMINE,
} from '../../services/lecture/readingCollections.js'

function collectionKey(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
}

export function isReadingTermine(book) {
  return collectionKey(book?.collection) === READING_COLLECTION_TERMINE.toLowerCase()
}

export function isReadingEnCours(book) {
  return collectionKey(book?.collection) === READING_COLLECTION_EN_COURS.toLowerCase()
}

/**
 * Une lecture en cours vient d’être terminée : collection Terminé, ou date de fin posée.
 * @param {object|null|undefined} before
 * @param {object|null|undefined} after
 */
export function didFinishCurrentReading(before, after) {
  if (!after) return false
  const wasTermine = isReadingTermine(before)
  if (!wasTermine && isReadingTermine(after)) return true

  const beforeEnd = String(before?.date_end ?? before?.dateEnd ?? '').trim()
  const afterEnd = String(after?.date_end ?? after?.dateEnd ?? '').trim()
  if (beforeEnd || !afterEnd) return false
  return isReadingEnCours(before) || Boolean(String(before?.date_start ?? before?.dateStart ?? '').trim())
}

export function formatBookstagramDate(value) {
  const raw = String(value ?? '').trim().slice(0, 10)
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return ''
  return `${match[3]}/${match[2]}/${match[1]}`
}

export function normalizeBookstagramWords(words) {
  const list = Array.isArray(words) ? words : []
  return [0, 1, 2].map((index) => String(list[index] ?? '').trim())
}

export function bookstagramWordsLine(words) {
  return normalizeBookstagramWords(words).filter(Boolean).join(' · ')
}

export function validateBookstagramWords(words) {
  const normalized = normalizeBookstagramWords(words)
  if (normalized.some((word) => !word)) {
    return 'Indique les 3 mots en anglais.'
  }
  return ''
}

export function normalizeBookstagramRating(value) {
  const num = Number(value)
  if (!Number.isFinite(num)) return null
  const rounded = Math.round(num * 2) / 2
  if (rounded < 0.5 || rounded > 5) return null
  return rounded
}

export function sortBookstagramReviews(reviews) {
  return [...(reviews ?? [])].sort((a, b) => {
    const aPosted = a?.posted_at ? 1 : 0
    const bPosted = b?.posted_at ? 1 : 0
    if (aPosted !== bPosted) return aPosted - bPosted
    const byDate = String(a?.date_end ?? '').localeCompare(String(b?.date_end ?? ''))
    if (byDate) return byDate
    return String(a?.created_at ?? '').localeCompare(String(b?.created_at ?? ''))
  })
}

export function bookstagramDownloadName(title) {
  const safe = String(title ?? '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return `Review - ${safe || 'Livre'}.png`
}

export function isPostedReviewExpired(postedAt, now = Date.now()) {
  if (!postedAt) return false
  const time = Date.parse(postedAt)
  if (!Number.isFinite(time)) return false
  return now - time >= BOOKSTAGRAM_POSTED_TTL_MS
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    if (!url) {
      resolve(null)
      return
    }
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Image illisible.'))
    image.src = url
  })
}

function drawCoverImage(ctx, image, x, y, width, height) {
  const scale = Math.max(width / image.width, height / image.height)
  const drawWidth = image.width * scale
  const drawHeight = image.height * scale
  const dx = x + (width - drawWidth) / 2
  const dy = y + (height - drawHeight) / 2
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, width, height)
  ctx.clip()
  ctx.drawImage(image, dx, dy, drawWidth, drawHeight)
  ctx.restore()
}

function drawContainedImage(ctx, image, x, y, width, height) {
  const scale = Math.min(width / image.width, height / image.height)
  const drawWidth = image.width * scale
  const drawHeight = image.height * scale
  const dx = x + (width - drawWidth) / 2
  const dy = y + (height - drawHeight) / 2
  ctx.drawImage(image, dx, dy, drawWidth, drawHeight)
  return { x: dx, y: dy, width: drawWidth, height: drawHeight }
}

function starPath(ctx, cx, cy, radius) {
  ctx.beginPath()
  for (let i = 0; i < 5; i += 1) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5
    const x = cx + Math.cos(angle) * radius
    const y = cy + Math.sin(angle) * radius
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
    const inner = angle + Math.PI / 5
    ctx.lineTo(cx + Math.cos(inner) * radius * 0.42, cy + Math.sin(inner) * radius * 0.42)
  }
  ctx.closePath()
}

function drawStars(ctx, rating, centerY) {
  const value = normalizeBookstagramRating(rating) ?? 0
  if (value <= 0) return

  const full = Math.floor(value)
  const half = value - full >= 0.5
  const count = full + (half ? 1 : 0)
  const radius = 34
  const gap = 22
  const total = count * radius * 2 + Math.max(0, count - 1) * gap
  let x = (BOOKSTAGRAM_WIDTH - total) / 2 + radius

  for (let i = 0; i < count; i += 1) {
    const fill = i < full ? 1 : 0.5
    ctx.save()
    if (fill === 0.5) {
      ctx.beginPath()
      ctx.rect(x - radius, centerY - radius, radius, radius * 2)
      ctx.clip()
    }
    starPath(ctx, x, centerY, radius)
    ctx.fillStyle = '#f0b429'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'
    ctx.shadowBlur = 8
    ctx.fill()
    ctx.restore()
    x += radius * 2 + gap
  }
}

function drawCenteredText(ctx, text, y, font, color) {
  ctx.save()
  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
  ctx.shadowBlur = 10
  ctx.fillText(text, BOOKSTAGRAM_WIDTH / 2, y)
  ctx.restore()
}

/**
 * Dessine une revue au format post Instagram (1080×1350).
 * @param {HTMLCanvasElement} canvas
 * @param {{
 *   backgroundUrl?: string|null,
 *   coverUrl?: string|null,
 *   words?: string[],
 *   rating?: number|null,
 *   dateEnd?: string|null,
 *   placeholder?: boolean,
 * }} spec
 */
export async function renderBookstagramCanvas(canvas, spec = {}) {
  const ctx = canvas.getContext('2d')
  canvas.width = BOOKSTAGRAM_WIDTH
  canvas.height = BOOKSTAGRAM_HEIGHT

  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, BOOKSTAGRAM_WIDTH, BOOKSTAGRAM_HEIGHT)

  const background = await loadImage(spec.backgroundUrl).catch(() => null)
  if (background) drawCoverImage(ctx, background, 0, 0, BOOKSTAGRAM_WIDTH, BOOKSTAGRAM_HEIGHT)
  const ink = background ? '#ffffff' : '#2c2438'

  const dateLabel = formatBookstagramDate(spec.dateEnd) || (spec.placeholder ? 'JJ/MM/AAAA' : '')
  if (dateLabel) {
    ctx.save()
    ctx.font = '600 34px Georgia, "Times New Roman", serif'
    ctx.fillStyle = ink
    ctx.textAlign = 'right'
    ctx.textBaseline = 'top'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
    ctx.shadowBlur = 8
    ctx.fillText(dateLabel, BOOKSTAGRAM_WIDTH - 48, 42)
    ctx.restore()
  }

  const words = bookstagramWordsLine(spec.words) || (spec.placeholder ? 'Word · Word · Word' : '')
  if (words) {
    drawCenteredText(ctx, words, 250, '500 54px Georgia, "Times New Roman", serif', ink)
  }

  const frame = { x: 300, y: 330, width: 480, height: 700 }
  const cover = await loadImage(spec.coverUrl).catch(() => null)
  if (cover) {
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'
    ctx.shadowBlur = 28
    ctx.shadowOffsetY = 10
    const drawn = drawContainedImage(ctx, cover, frame.x, frame.y, frame.width, frame.height)
    ctx.restore()
    ctx.save()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)'
    ctx.lineWidth = 2
    ctx.strokeRect(drawn.x, drawn.y, drawn.width, drawn.height)
    ctx.restore()
  } else {
    ctx.save()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)'
    ctx.fillRect(frame.x, frame.y, frame.width, frame.height)
    ctx.strokeStyle = 'rgba(90, 70, 110, 0.35)'
    ctx.lineWidth = 3
    ctx.strokeRect(frame.x, frame.y, frame.width, frame.height)
    ctx.fillStyle = '#5c4a6a'
    ctx.font = '500 32px Georgia, "Times New Roman", serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('Couverture', BOOKSTAGRAM_WIDTH / 2, frame.y + frame.height / 2)
    ctx.restore()
  }

  drawStars(ctx, spec.placeholder && spec.rating == null ? 5 : spec.rating, 1125)
  drawCenteredText(ctx, BOOKSTAGRAM_SIGNATURE, 1268, '500 36px Georgia, "Times New Roman", serif', ink)
}

export function canvasToPngBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Export PNG impossible.'))
      else resolve(blob)
    }, 'image/png')
  })
}
