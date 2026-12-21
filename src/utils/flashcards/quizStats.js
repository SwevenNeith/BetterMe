/**
 * Date locale AAAA-MM-JJ d’un horodatage de statistique.
 * Un horodatage sans fuseau est lu comme une heure locale.
 * @param {unknown} value
 */
export function statsLocalDate(value) {
  const raw = String(value || '').trim()
  if (!raw) return ''
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return raw.slice(0, 10)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Heure locale HH:MM, ou chaîne vide si l’horodatage est illisible.
 * @param {unknown} value
 */
export function statsLocalTime(value) {
  const date = new Date(String(value || ''))
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

/**
 * @param {Date} [now]
 * @returns {{ start: string, end: string }}
 */
export function currentMonthRange(now = new Date()) {
  const year = now.getFullYear()
  const month = now.getMonth()
  const start = `${year}-${String(month + 1).padStart(2, '0')}-01`
  const lastDay = new Date(year, month + 1, 0).getDate()
  const end = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
  return { start, end }
}

/**
 * Score enregistré sous la forme « 46.5/50 ».
 * @param {unknown} score
 * @returns {{ earned: number, max: number, percent: number } | null}
 */
export function parseQuizScore(score) {
  const match = String(score || '')
    .trim()
    .match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/)
  if (!match) return null
  const earned = Number(match[1].replace(',', '.'))
  const max = Number(match[2].replace(',', '.'))
  if (!Number.isFinite(earned) || !Number.isFinite(max) || max <= 0) return null
  return { earned, max, percent: (earned / max) * 100 }
}

/**
 * Moyenne des pourcentages de chaque quizz. Null s’il n’y a aucun score lisible.
 * @param {Array<{ score?: unknown }>} rows
 */
export function averageScorePercent(rows) {
  const percents = rows
    .map((row) => parseQuizScore(row?.score)?.percent)
    .filter((value) => value != null)
  if (!percents.length) return null
  return percents.reduce((sum, value) => sum + value, 0) / percents.length
}

/**
 * Un quizz sans catégorie couvre tout le domaine : il compte aussi pour une catégorie de ce domaine.
 * @param {{ domain?: string | null, category?: string | null }} row
 * @param {{ domainId?: string, categoryId?: string }} scope
 */
export function statsMatchScope(row, { domainId = '', categoryId = '' } = {}) {
  if (domainId && row?.domain !== domainId) return false
  if (!categoryId) return true
  if (row?.category === categoryId) return true
  return !row?.category
}

/**
 * @param {{ date?: unknown }} row
 * @param {string} start
 * @param {string} end
 */
export function statsInPeriod(row, start, end) {
  const day = statsLocalDate(row?.date)
  if (!day) return false
  if (start && day < start) return false
  if (end && day > end) return false
  return true
}

/**
 * @param {unknown} toReview
 * @returns {string[]}
 */
export function reviewCardNames(toReview) {
  return String(toReview || '')
    .split(', ')
    .map((name) => name.trim())
    .filter(Boolean)
}

/**
 * Retrouve la carte à partir du nom enregistré dans les statistiques.
 * En cas d’homonyme, le domaine puis la catégorie du quizz départagent.
 * @param {unknown} name
 * @param {Array<{ id?: string, name?: string, domain?: string, category?: string }>} cards
 * @param {{ domainId?: string | null, categoryId?: string | null }} [scope]
 */
export function matchReviewCard(name, cards, { domainId = '', categoryId = '' } = {}) {
  const wanted = String(name || '').trim()
  if (!wanted) return null
  const matches = (cards || []).filter((card) => String(card?.name || '').trim() === wanted)
  if (!matches.length) return null
  const inDomain = domainId ? matches.filter((card) => card.domain === domainId) : matches
  const pool = inDomain.length ? inDomain : matches
  if (categoryId) {
    const inCategory = pool.filter((card) => card.category === categoryId)
    if (inCategory.length) return inCategory[0]
  }
  return pool[0]
}

/**
 * Un point par jour : moyenne des scores du jour, dans l’ordre chronologique.
 * @param {Array<{ date?: unknown, score?: unknown }>} rows
 * @returns {Array<{ day: string, percent: number, count: number }>}
 */
export function dailyScorePoints(rows) {
  const groups = new Map()
  for (const row of rows || []) {
    const day = statsLocalDate(row?.date)
    const percent = parseQuizScore(row?.score)?.percent
    if (!day || percent == null) continue
    if (!groups.has(day)) groups.set(day, [])
    groups.get(day).push(percent)
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([day, values]) => ({
      day,
      count: values.length,
      percent: values.reduce((sum, value) => sum + value, 0) / values.length,
    }))
}

/**
 * Droite de tendance des moyennes quotidiennes, en pourcentage.
 * @param {Array<{ percent: number }>} points
 * @returns {{ start: number, end: number, slope: number } | null}
 */
export function scoreTrend(points) {
  const values = points || []
  const count = values.length
  if (count < 2) return null
  const meanX = (count - 1) / 2
  const meanY = values.reduce((sum, point) => sum + point.percent, 0) / count
  let numerator = 0
  let denominator = 0
  for (let index = 0; index < count; index += 1) {
    const dx = index - meanX
    numerator += dx * (values[index].percent - meanY)
    denominator += dx * dx
  }
  const slope = denominator ? numerator / denominator : 0
  const start = meanY - slope * meanX
  return { start, end: start + slope * (count - 1), slope }
}

/**
 * Cases d’un mois, semaine commençant le lundi.
 * @param {number} year
 * @param {number} monthIndex
 * @returns {Array<{ iso: string, day: number, inMonth: boolean }>}
 */
export function monthCells(year, monthIndex) {
  const first = new Date(year, monthIndex, 1)
  const mondayOffset = (first.getDay() + 6) % 7
  const start = new Date(year, monthIndex, 1 - mondayOffset)
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index)
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return {
      iso,
      day: date.getDate(),
      inMonth: date.getMonth() === monthIndex,
    }
  })
}
