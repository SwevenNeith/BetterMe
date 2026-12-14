/**
 * Langues du dictionnaire de vocabulaire et claviers associés.
 * Les écritures non latines ont un clavier complet. Les langues latines
 * n’ajoutent que les lettres qui manquent à un clavier français.
 */

/** @typedef {{ code: string, label: string, locale: string, dir: 'ltr'|'rtl', script: 'latin'|'cyrillic'|'greek'|'arabic'|'hebrew'|'kana', extras?: string[], keyboard?: string }} DictionaryLanguage */

/** @type {DictionaryLanguage[]} */
export const DICTIONARY_LANGUAGES = [
  { code: 'de', label: 'Allemand', locale: 'de', dir: 'ltr', script: 'latin', extras: ['ä', 'ö', 'ü', 'ß'] },
  { code: 'en', label: 'Anglais', locale: 'en', dir: 'ltr', script: 'latin' },
  { code: 'ar', label: 'Arabe', locale: 'ar', dir: 'rtl', script: 'arabic', keyboard: 'ar' },
  { code: 'es', label: 'Espagnol', locale: 'es', dir: 'ltr', script: 'latin', extras: ['á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ', '¿', '¡'] },
  { code: 'el', label: 'Grec', locale: 'el', dir: 'ltr', script: 'greek', keyboard: 'el' },
  { code: 'he', label: 'Hébreu', locale: 'he', dir: 'rtl', script: 'hebrew', keyboard: 'he' },
  { code: 'it', label: 'Italien', locale: 'it', dir: 'ltr', script: 'latin', extras: ['à', 'è', 'é', 'ì', 'ò', 'ù'] },
  { code: 'ja', label: 'Japonais', locale: 'ja', dir: 'ltr', script: 'kana', keyboard: 'ja' },
  { code: 'nl', label: 'Néerlandais', locale: 'nl', dir: 'ltr', script: 'latin', extras: ['é', 'ë', 'ï', 'ó', 'ö', 'ü'] },
  { code: 'pl', label: 'Polonais', locale: 'pl', dir: 'ltr', script: 'latin', extras: ['ą', 'ć', 'ę', 'ł', 'ń', 'ó', 'ś', 'ź', 'ż'] },
  { code: 'pt', label: 'Portugais', locale: 'pt', dir: 'ltr', script: 'latin', extras: ['á', 'â', 'ã', 'à', 'ç', 'é', 'ê', 'í', 'ó', 'ô', 'õ', 'ú'] },
  { code: 'ro', label: 'Roumain', locale: 'ro', dir: 'ltr', script: 'latin', extras: ['ă', 'â', 'î', 'ș', 'ț'] },
  { code: 'ru', label: 'Russe', locale: 'ru', dir: 'ltr', script: 'cyrillic', keyboard: 'ru' },
  { code: 'sv', label: 'Suédois', locale: 'sv', dir: 'ltr', script: 'latin', extras: ['å', 'ä', 'ö'] },
  { code: 'tr', label: 'Turc', locale: 'tr', dir: 'ltr', script: 'latin', extras: ['ç', 'ğ', 'ı', 'ö', 'ş', 'ü'] },
  { code: 'uk', label: 'Ukrainien', locale: 'uk', dir: 'ltr', script: 'cyrillic', keyboard: 'uk' },
]

const BY_CODE = Object.fromEntries(DICTIONARY_LANGUAGES.map((lang) => [lang.code, lang]))

export function getDictionaryLanguage(code) {
  return BY_CODE[String(code || '').trim()] ?? null
}

export function isDictionaryLanguage(code) {
  return Boolean(getDictionaryLanguage(code))
}

/**
 * @param {string} key
 * @param {boolean} shifted
 * @param {string} locale
 */
export function keyboardKeyLabel(key, shifted, locale) {
  if (!shifted) return key
  if (key === 'ß' || key === '¿' || key === '¡') return key
  return key.toLocaleUpperCase(locale || 'fr')
}

const RU_ROWS = [
  ['й', 'ц', 'у', 'к', 'е', 'н', 'г', 'ш', 'щ', 'з', 'х', 'ъ'],
  ['ф', 'ы', 'в', 'а', 'п', 'р', 'о', 'л', 'д', 'ж', 'э'],
  ['я', 'ч', 'с', 'м', 'и', 'т', 'ь', 'б', 'ю', 'ё'],
]

const UK_ROWS = [
  ['й', 'ц', 'у', 'к', 'е', 'н', 'г', 'ш', 'щ', 'з', 'х', 'ї'],
  ['ф', 'і', 'в', 'а', 'п', 'р', 'о', 'л', 'д', 'ж', 'є'],
  ['я', 'ч', 'с', 'м', 'и', 'т', 'ь', 'б', 'ю', 'ґ'],
]

const EL_ROWS = [
  ['ς', 'ε', 'ρ', 'τ', 'υ', 'θ', 'ι', 'ο', 'π'],
  ['α', 'σ', 'δ', 'φ', 'γ', 'η', 'ξ', 'κ', 'λ'],
  ['ζ', 'χ', 'ψ', 'ω', 'β', 'ν', 'μ'],
  ['ά', 'έ', 'ή', 'ί', 'ό', 'ύ', 'ώ', 'ϊ', 'ϋ'],
]

const AR_ROWS = [
  ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ذ', 'د', 'ر', 'و', 'ز', 'ة', 'ى', 'ء', 'ئ', 'ؤ', 'لا'],
  ['َ', 'ً', 'ُ', 'ٌ', 'ِ', 'ٍ', 'ْ', 'ّ'],
]

const HE_ROWS = [
  ['ק', 'ר', 'א', 'ט', 'ו', 'ן', 'ם', 'פ'],
  ['ש', 'ד', 'ג', 'כ', 'ע', 'י', 'ח', 'ל', 'ך', 'ף'],
  ['ז', 'ס', 'ב', 'ה', 'נ', 'מ', 'צ', 'ת', 'ץ'],
]

const JA_ROWS = [
  ['あ', 'い', 'う', 'え', 'お'],
  ['か', 'き', 'く', 'け', 'こ'],
  ['さ', 'し', 'す', 'せ', 'そ'],
  ['た', 'ち', 'つ', 'て', 'と'],
  ['な', 'に', 'ぬ', 'ね', 'の'],
  ['は', 'ひ', 'ふ', 'へ', 'ほ'],
  ['ま', 'み', 'む', 'め', 'も'],
  ['や', 'ゆ', 'よ', 'ら', 'り', 'る', 'れ', 'ろ'],
  ['わ', 'を', 'ん'],
]

/** @type {Record<string, { id: string, title: string, locale: string, shift: boolean, rows: string[][], kana?: boolean }>} */
export const DICTIONARY_KEYBOARDS = {
  ru: { id: 'ru', title: 'Clavier russe', locale: 'ru', shift: true, rows: RU_ROWS },
  uk: { id: 'uk', title: 'Clavier ukrainien', locale: 'uk', shift: true, rows: UK_ROWS },
  el: { id: 'el', title: 'Clavier grec', locale: 'el', shift: true, rows: EL_ROWS },
  ar: { id: 'ar', title: 'Clavier arabe', locale: 'ar', shift: false, rows: AR_ROWS },
  he: { id: 'he', title: 'Clavier hébreu', locale: 'he', shift: false, rows: HE_ROWS },
  ja: { id: 'ja', title: 'Clavier japonais', locale: 'ja', shift: false, kana: true, rows: JA_ROWS },
}

export function keyboardForLanguage(code) {
  const lang = getDictionaryLanguage(code)
  if (!lang) return null
  if (lang.keyboard) return DICTIONARY_KEYBOARDS[lang.keyboard] ?? null
  if (lang.extras?.length) {
    return {
      id: `${lang.code}-extras`,
      title: `Lettres ${lang.label.toLocaleLowerCase('fr')}`,
      locale: lang.locale,
      shift: true,
      rows: [lang.extras],
    }
  }
  return null
}
