import { dictionaryLetter } from './dictionary.js'
import { getDictionaryLanguage } from '../../constants/dictionnaire/dictionaryLanguages.js'

/**
 * Remplace la sélection (indices UTF-16, comme selectionStart) par un texte.
 * @param {string} value
 * @param {number} start
 * @param {number} end
 * @param {string} replacement
 * @returns {{ value: string, caret: number }}
 */
export function editText(value, start, end, replacement) {
  const text = String(value ?? '')
  const from = clampUnit(text, start)
  const to = clampUnit(text, Math.max(from, end))
  const insert = String(replacement ?? '')
  return {
    value: text.slice(0, from) + insert + text.slice(to),
    caret: from + insert.length,
  }
}

/**
 * Efface la sélection, ou le caractère juste avant le curseur.
 * @param {string} value
 * @param {number} start
 * @param {number} end
 */
export function backspaceText(value, start, end) {
  const text = String(value ?? '')
  const from = clampUnit(text, start)
  const to = clampUnit(text, Math.max(from, end))
  if (from !== to) return editText(text, from, to, '')
  if (from <= 0) return { value: text, caret: 0 }
  const chars = [...text]
  let unit = 0
  for (const char of chars) {
    const next = unit + char.length
    if (next >= from) return editText(text, unit, from, '')
    unit = next
  }
  return { value: text, caret: from }
}

function clampUnit(text, index) {
  const n = Number(index)
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(text.length, Math.trunc(n))
}

const DAKUTEN = {
  か: 'が', き: 'ぎ', く: 'ぐ', け: 'げ', こ: 'ご',
  さ: 'ざ', し: 'じ', す: 'ず', せ: 'ぜ', そ: 'ぞ',
  た: 'だ', ち: 'ぢ', つ: 'づ', て: 'で', と: 'ど',
  は: 'ば', ひ: 'び', ふ: 'ぶ', へ: 'べ', ほ: 'ぼ',
  う: 'ゔ',
  カ: 'ガ', キ: 'ギ', ク: 'グ', ケ: 'ゲ', コ: 'ゴ',
  サ: 'ザ', シ: 'ジ', ス: 'ズ', セ: 'ゼ', ソ: 'ゾ',
  タ: 'ダ', チ: 'ヂ', ツ: 'ヅ', テ: 'デ', ト: 'ド',
  ハ: 'バ', ヒ: 'ビ', フ: 'ブ', ヘ: 'ベ', ホ: 'ボ',
  ウ: 'ヴ',
}

const HANDAKUTEN = {
  は: 'ぱ', ひ: 'ぴ', ふ: 'ぷ', へ: 'ぺ', ほ: 'ぽ',
  ば: 'ぱ', び: 'ぴ', ぶ: 'ぷ', べ: 'ぺ', ぼ: 'ぽ',
  ハ: 'パ', ヒ: 'ピ', フ: 'プ', ヘ: 'ペ', ホ: 'ポ',
  バ: 'パ', ビ: 'ピ', ブ: 'プ', ベ: 'ペ', ボ: 'ポ',
}

const DAKUTEN_BACK = Object.fromEntries(Object.entries(DAKUTEN).map(([plain, voiced]) => [voiced, plain]))

/**
 * @param {string} value
 * @param {number} caret
 * @param {'dakuten'|'handakuten'} kind
 */
export function applyKanaVoice(value, caret, kind) {
  const text = String(value ?? '')
  const at = clampUnit(text, caret)
  const chars = [...text]
  let unit = 0
  for (let index = 0; index < chars.length; index += 1) {
    const next = unit + chars[index].length
    if (next === at) {
      const map = kind === 'handakuten' ? HANDAKUTEN : { ...DAKUTEN, ...DAKUTEN_BACK }
      const replacement = map[chars[index]]
      if (!replacement) return { value: text, caret: at }
      chars[index] = replacement
      return { value: chars.join(''), caret: unit + replacement.length }
    }
    unit = next
  }
  return { value: text, caret: at }
}

export function hiraganaToKatakana(char) {
  const code = char.codePointAt(0)
  if (code >= 0x3041 && code <= 0x3096) return String.fromCodePoint(code + 0x60)
  return char
}

export function katakanaToHiragana(char) {
  const code = char.codePointAt(0)
  if (code >= 0x30a1 && code <= 0x30f6) return String.fromCodePoint(code - 0x60)
  return char
}

const RU = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
}

const UK = {
  ...RU,
  г: 'h', ґ: 'g', є: 'ye', и: 'y', і: 'i', ї: 'yi',
}

const EL = {
  α: 'a', ά: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', έ: 'e', ζ: 'z', η: 'i', ή: 'i', θ: 'th',
  ι: 'i', ί: 'i', ϊ: 'i', ΐ: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', ό: 'o',
  π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'i', ύ: 'i', ϋ: 'i', ΰ: 'i', φ: 'f', χ: 'ch',
  ψ: 'ps', ω: 'o', ώ: 'o',
}

const EL_VOICELESS = new Set(['θ', 'κ', 'ξ', 'π', 'σ', 'ς', 'τ', 'φ', 'χ', 'ψ'])

const GOJUON = {
  あ: 'a', い: 'i', う: 'u', え: 'e', お: 'o',
  か: 'ka', き: 'ki', く: 'ku', け: 'ke', こ: 'ko',
  さ: 'sa', し: 'shi', す: 'su', せ: 'se', そ: 'so',
  た: 'ta', ち: 'chi', つ: 'tsu', て: 'te', と: 'to',
  な: 'na', に: 'ni', ぬ: 'nu', ね: 'ne', の: 'no',
  は: 'ha', ひ: 'hi', ふ: 'fu', へ: 'he', ほ: 'ho',
  ま: 'ma', み: 'mi', む: 'mu', め: 'me', も: 'mo',
  や: 'ya', ゆ: 'yu', よ: 'yo',
  ら: 'ra', り: 'ri', る: 'ru', れ: 're', ろ: 'ro',
  わ: 'wa', を: 'o', ん: 'n',
  が: 'ga', ぎ: 'gi', ぐ: 'gu', げ: 'ge', ご: 'go',
  ざ: 'za', じ: 'ji', ず: 'zu', ぜ: 'ze', ぞ: 'zo',
  だ: 'da', ぢ: 'ji', づ: 'zu', で: 'de', ど: 'do',
  ば: 'ba', び: 'bi', ぶ: 'bu', べ: 'be', ぼ: 'bo',
  ぱ: 'pa', ぴ: 'pi', ぷ: 'pu', ぺ: 'pe', ぽ: 'po',
  ゔ: 'vu',
}

const YOUON_VOWEL = { ゃ: 'a', ゅ: 'u', ょ: 'o' }

function mapLetters(text, table) {
  return [...String(text ?? '').toLocaleLowerCase()]
    .map((char) => (char in table ? table[char] : char))
    .join('')
}

function romanizeGreek(text) {
  let rest = String(text ?? '').toLocaleLowerCase('el')
  let out = ''
  while (rest) {
    const pair = rest.slice(0, 2)
    const next = [...rest][2]
    const voiceless = next && EL_VOICELESS.has(next)
    if (pair === 'ου' || pair === 'ού') {
      out += 'ou'
      rest = rest.slice(2)
      continue
    }
    if (pair === 'αι' || pair === 'αί') {
      out += 'e'
      rest = rest.slice(2)
      continue
    }
    if (pair === 'ει' || pair === 'εί' || pair === 'οι' || pair === 'οί') {
      out += 'i'
      rest = rest.slice(2)
      continue
    }
    if (pair === 'αυ' || pair === 'αύ' || pair === 'ευ' || pair === 'εύ') {
      out += `${pair.startsWith('α') ? 'a' : 'e'}${voiceless ? 'f' : 'v'}`
      rest = rest.slice(2)
      continue
    }
    const char = [...rest][0]
    out += char in EL ? EL[char] : char
    rest = rest.slice(char.length)
  }
  return out
}

function youonRomaji(base, small) {
  const vowel = YOUON_VOWEL[small]
  if (!vowel || !base.endsWith('i')) return null
  const stem = base.slice(0, -1)
  if (stem === 'sh' || stem === 'ch' || stem === 'j') return stem + vowel
  return `${stem}y${vowel}`
}

function sokuonConsonant(romaji) {
  if (romaji.startsWith('ch')) return 't'
  const match = romaji.match(/^[^aeiou]/)
  return match ? match[0] : ''
}

function romanizeKana(text) {
  const chars = [...String(text ?? '')].map(katakanaToHiragana)
  let out = ''
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index]
    if (char === 'っ' && GOJUON[chars[index + 1]]) {
      const small = chars[index + 2]
      const base = GOJUON[chars[index + 1]]
      const combined = youonRomaji(base, small) || base
      out += sokuonConsonant(combined) + combined
      index += youonRomaji(base, small) ? 2 : 1
      continue
    }
    if (char === 'ー') {
      const vowel = out.match(/[aeiou]$/)
      if (vowel) out += vowel[0]
      continue
    }
    const base = GOJUON[char]
    if (base) {
      const combined = youonRomaji(base, chars[index + 1])
      if (combined) {
        out += combined
        index += 1
      } else {
        out += base
      }
      continue
    }
    out += char
  }
  return out
}

/**
 * Proposition de translittération. Chaîne vide si la langue n’a pas de règle.
 * @param {string} code
 * @param {string} word
 */
export function suggestTransliteration(code, word) {
  const text = String(word ?? '').trim()
  if (!text) return ''
  if (code === 'ru') return mapLetters(text.toLocaleLowerCase('ru'), RU)
  if (code === 'uk') return mapLetters(text.toLocaleLowerCase('uk'), UK)
  if (code === 'el') return romanizeGreek(text)
  if (code === 'ja') return romanizeKana(text)
  return ''
}

/**
 * Lettre d’index : A–Z pour le latin, sinon la première lettre de l’écriture.
 * @param {string} word
 * @param {string} code
 */
export function languageEntryLetter(word, code) {
  const lang = getDictionaryLanguage(code)
  if (!lang || lang.script === 'latin') return dictionaryLetter(word)
  const first = [...String(word ?? '').trim()][0]
  if (!first || !/\p{L}/u.test(first)) return '#'
  return first.toLocaleUpperCase(lang.locale)
}
