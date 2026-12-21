import { plainText } from './sanitizeRichText.js'
import { shuffle } from './quizSelection.js'

const SKIP_AFTER_QUEL = new Set([
  'est', 'sont', 'etait', 'etaient', 'fut', 'furent', 'sera', 'seront', 'soit',
  'a', 'ont', 'avait', 'avaient', 'ete', 'fait', 'faite', 'etre',
  'la', 'le', 'les', 'un', 'une', 'des', 'du', 'de', 'au', 'aux', 'l', 'd',
  'ce', 'cet', 'cette', 'ces', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes', 'son',
  'sa', 'ses', 'leur', 'leurs', 'qui', 'que', 'quoi', 'dont', 'ou',
  'plus', 'moins', 'tres', 'trop', 'si', 'ne', 'pas', 'n',
  'meme', 'memes',
])

function normalize(value) {
  if (typeof value !== 'string') return value
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/<[^>]*>/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Réponse Cash : accents, majuscules et ponctuation ne comptent pas.
 * @param {unknown} given
 * @param {unknown} expected
 */
export function answersMatch(given, expected) {
  const left = normalize(plainText(String(given ?? '')))
  const right = normalize(plainText(String(expected ?? '')))
  return Boolean(left && right && left === right)
}

/**
 * @param {unknown} name
 */
export function isCultureGeneraleDomain(name) {
  return normalize(String(name || '')) === 'culture generale'
}

export const CASH_DESCRIPTION_MAX = 50

/**
 * Cash seulement si la réponse peut se retenir : pas une image, pas un paragraphe.
 * @param {object | null | undefined} card
 * @param {'name' | 'icon' | 'description' | null | undefined} field
 */
export function cashAnswerAllowed(card, field) {
  if (!card || !field || field === 'icon') return false
  if (field !== 'description') return true
  return plainText(String(card.description ?? '')).length <= CASH_DESCRIPTION_MAX
}

function stemFrenchThemeHeadMorph(word) {
  if (!word || word.length < 2) return word
  if (word.length >= 6 && word.endsWith('aux')) return `${word.slice(0, -3)}al`
  if (word.length >= 4 && word.endsWith('eux')) return `${word.slice(0, -3)}eu`
  if (word.length >= 4 && word.endsWith('s') && !word.endsWith('ss')) {
    const singular = word.slice(0, -1)
    if (singular.length >= 3) return singular
  }
  return word
}

function canonQuelHead(head) {
  return stemFrenchThemeHeadMorph(String(head || '').trim().toLowerCase())
}

function quelHeadsCompatible(a, b) {
  if (!a || !b) return null
  return canonQuelHead(a) === canonQuelHead(b)
}

function extractInterrogativeThemeHead(normalizedQuestion) {
  if (!normalizedQuestion || typeof normalizedQuestion !== 'string') return null
  const quelFirst = /\b(quelles|quelle|quels|quel)\b/
  const quelMatch = quelFirst.exec(normalizedQuestion)
  const interrogative =
    /\b(combien|pourquoi|comment|quelles|quelle|quels|quel|quand|qui|quoi|ou)\b/g
  let match = quelMatch
  if (!match) {
    let last = null
    let current
    while ((current = interrogative.exec(normalizedQuestion)) !== null) last = current
    match = last
  }
  if (!match) return null
  let after = normalizedQuestion.slice(match.index + match[0].length).trim().replace(/^[,;:]+/, '').trim()
  const words = after.split(/\s+/).filter(Boolean)
  let index = 0
  while (index < words.length && SKIP_AFTER_QUEL.has(words[index])) index += 1
  return index >= words.length ? null : words[index]
}

function parseDashPair(raw) {
  if (typeof raw !== 'string') return null
  const match = raw.trim().match(/^(.+?)\s*-\s*(.+)$/)
  if (!match) return null
  const left = match[1].trim()
  const right = match[2].trim()
  if (!left || !right || right.length > 12) return null
  return { entityNorm: normalize(left), variantNorm: normalize(right) }
}

function categoryName(card) {
  return typeof card?.Categories?.name === 'string' ? card.Categories.name : ''
}

/**
 * Quatre propositions dont la bonne, tirées de cartes proches
 * (même champion, même thème de question, même catégorie).
 * @param {object[]} pool
 * @param {object} card
 * @param {'name' | 'icon' | 'description'} field
 * @param {number} [total]
 */
export function buildChoices(pool, card, field, total = 4) {
  const correctValue = card?.[field]
  const normCorrect = normalize(correctValue)
  const normName = normalize(card?.name)
  const normDesc = normalize(card?.description)
  const questionText = typeof card?.name === 'string' ? card.name : ''
  const currentThemeHead = extractInterrogativeThemeHead(normalize(questionText))
  const currentCatNorm = normalize(categoryName(card))
  const currentCatEchoesThemeHead =
    !!currentThemeHead &&
    currentCatNorm
      .split(/\s+/)
      .filter((word) => word.length > 2)
      .some((word) => quelHeadsCompatible(currentThemeHead, word) === true)

  const dashPairCorrect =
    field === 'name' || field === 'description'
      ? parseDashPair(typeof correctValue === 'string' ? correctValue : String(correctValue ?? ''))
      : null
  const titleDashPair = parseDashPair(typeof card?.name === 'string' ? card.name : '')
  const entityAnchorNorm = dashPairCorrect?.entityNorm ?? titleDashPair?.entityNorm ?? null

  const candidateEntityNormFromCard = (candidate) => {
    const fromName = typeof candidate.name === 'string' ? parseDashPair(candidate.name)?.entityNorm : null
    if (fromName) return fromName
    if (typeof candidate.description === 'string') {
      const plain = plainText(candidate.description).slice(0, 120)
      return parseDashPair(plain)?.entityNorm ?? null
    }
    return null
  }

  const isGoodDistractor = (candidate) => {
    if (!candidate?.[field] || candidate.id === card.id) return false
    const fieldNorm = normalize(candidate[field])
    const nameNorm = normalize(candidate.name)
    const descNorm = normalize(candidate.description)
    if (fieldNorm === normCorrect) return false
    if (nameNorm === normName) return false
    if ((field === 'name' || field === 'description') && normDesc && descNorm === normDesc) return false
    return true
  }

  const stopWords = new Set([
    'quel', 'quelle', 'quels', 'quelles', 'est', 'sont', 'dans', 'le', 'la', 'les', 'de', 'du', 'des',
    'un', 'une', 'ce', 'cet', 'cette', 'ces', 'et', 'ou', 'pour', 'par', 'sur', 'avec', 'qui', 'que',
    'quoi', 'où', 'quand', 'comment', 'pourquoi', 'avez', 'vous', 'votre', 'vos', 'notre', 'nos',
    'leur', 'leurs', 'aux', 'au', 'il', 'elle', 'on', 'ils', 'elles', 'se', 'sa', 'son', 'ses', 'en', 'y', 'a',
  ])
  const significantWords = (text) =>
    new Set(
      String(normalize(text) || '')
        .split(/\s+/)
        .filter((word) => word.length > 2 && !stopWords.has(word)),
    )
  const correctWords = significantWords(questionText)

  const similarityScore = (candidate) => {
    const candidateVal = normalize(candidate[field])
    if (typeof candidateVal !== 'string' || typeof normCorrect !== 'string') return 0
    let score = 0
    const candKeyText = typeof candidate.name === 'string' ? candidate.name : ''
    const candThemeHead = extractInterrogativeThemeHead(normalize(candKeyText))
    let themeCompat = null
    if (currentThemeHead && candThemeHead) {
      themeCompat = quelHeadsCompatible(currentThemeHead, candThemeHead)
      score += themeCompat ? 130 : -220
    } else if (currentThemeHead && !candThemeHead) {
      score -= 78
    }

    if (dashPairCorrect && (field === 'name' || field === 'description')) {
      const dashCand =
        (typeof candidate.name === 'string' ? parseDashPair(candidate.name) : null) ||
        (typeof candidate[field] === 'string' ? parseDashPair(candidate[field]) : null)
      if (dashCand) {
        const sameEntity = dashPairCorrect.entityNorm === dashCand.entityNorm
        const sameVariant = dashPairCorrect.variantNorm === dashCand.variantNorm
        if (sameEntity && !sameVariant) score += 168
        else if (!sameEntity && sameVariant) score -= 235
        else if (!sameEntity && !sameVariant) score -= 42
      } else {
        score -= 38
      }
    } else if (!dashPairCorrect && entityAnchorNorm && (field === 'name' || field === 'description')) {
      const entity = candidateEntityNormFromCard(candidate)
      if (entity === entityAnchorNorm) score += 172
      else if (entity) score -= 130
      else score -= 35
    }

    let intersectionCount = 0
    for (const word of significantWords(candKeyText)) {
      if (correctWords.has(word)) intersectionCount += 1
    }
    const intersectMul = themeCompat === false ? 0.12 : 1
    score += intersectionCount * 34 * intersectMul

    const currentWords = String(normalize(card.name) || '').split(/\s+/)
    const otherWords = String(normalize(candidate.name) || '').split(/\s+/)
    if (themeCompat !== false) {
      if (currentWords[0] && currentWords[0] === otherWords[0]) score += 15
      if (currentWords[1] && currentWords[1] === otherWords[1]) score += 8
    }

    const correctClean = String(normCorrect || '').trim()
    const candidateClean = String(candidateVal || '').trim()
    const correctParts = correctClean.split(/\s+/).filter(Boolean)
    const candidateParts = candidateClean.split(/\s+/).filter(Boolean)
    const valueMul = themeCompat === false ? 0.2 : 1
    if (correctParts.length === candidateParts.length) score += 5 * valueMul
    if (correctParts.length === 1 && candidateParts.length === 1) score += 8 * valueMul
    if (/\d/.test(correctClean) === /\d/.test(candidateClean)) score += 12 * valueMul
    if (/<[a-z][\s\S]*>/i.test(correctClean) === /<[a-z][\s\S]*>/i.test(candidateClean)) score += 10 * valueMul

    const sameCategory = !!candidate.category && candidate.category === card.category
    const wordOverlap = intersectionCount >= 1
    if (themeCompat === true && sameCategory && wordOverlap) score += 215
    else if (themeCompat === true && sameCategory) score += 105
    else if (themeCompat === true && wordOverlap) score += 92
    else if (sameCategory && wordOverlap) score += 78
    else if (sameCategory) score += 22
    if (candidate.domain === card.domain) score += 6
    return score
  }

  const scoredPool = (pool || [])
    .filter(isGoodDistractor)
    .map((candidate) => ({ card: candidate, simScore: similarityScore(candidate) }))
    .sort((a, b) => b.simScore - a.simScore)

  const distractorTarget = Math.max(0, total - 1)
  const finalDistractors = []
  const seenValues = new Set([normCorrect])

  const tryPush = (item) => {
    const value = normalize(item.card[field])
    if (seenValues.has(value)) return false
    finalDistractors.push(item.card)
    seenValues.add(value)
    return true
  }

  const pickFrom = (items) => {
    if (!items.length || finalDistractors.length >= distractorTarget) return
    const flat = items[0].simScore === items[items.length - 1].simScore
    const topSlice = Math.min(items.length, Math.max(distractorTarget * 12, 36))
    const order = flat ? shuffle(items) : shuffle(items.slice(0, topSlice))
    for (const item of order) {
      tryPush(item)
      if (finalDistractors.length >= distractorTarget) return
    }
    if (!flat && items.length > topSlice) {
      for (const item of shuffle(items.slice(topSlice))) {
        tryPush(item)
        if (finalDistractors.length >= distractorTarget) return
      }
    }
  }

  const matchesEntity = (item) => entityAnchorNorm && candidateEntityNormFromCard(item.card) === entityAnchorNorm
  const matchesTheme = (item) => {
    if (currentThemeHead) {
      const head = extractInterrogativeThemeHead(normalize(typeof item.card.name === 'string' ? item.card.name : ''))
      return !!(head && quelHeadsCompatible(currentThemeHead, head))
    }
    return currentCatEchoesThemeHead && item.card.category && item.card.category === card.category
  }

  if (entityAnchorNorm) {
    pickFrom(scoredPool.filter(matchesEntity))
    if (finalDistractors.length < distractorTarget) pickFrom(scoredPool.filter((item) => !matchesEntity(item)))
  } else if (currentThemeHead && (field === 'name' || field === 'description')) {
    pickFrom(scoredPool.filter(matchesTheme))
    if (finalDistractors.length < distractorTarget) pickFrom(scoredPool.filter((item) => !matchesTheme(item)))
  } else {
    pickFrom(scoredPool)
  }

  return shuffle([
    ...finalDistractors.map((candidate) => ({ value: candidate[field], isCorrect: false })),
    { value: correctValue, isCorrect: true },
  ])
}
