/**
 * Concordance des temps (présent / passé) pour l’extension Auteur.
 * Heuristique : formes fréquentes + verbes réguliers en -er / -ir.
 * Le temps dominant du texte sert de référence ; l’autre est signalé.
 */

import { tokenizeWords } from './auteurText.js'

/** @typedef {'present'|'past'} TenseId */

const AMBIGUOUS = new Set([
  'porte',
  'portes',
  'passe',
  'passes',
  'reste',
  'restes',
  'pense',
  'penses',
  'donne',
  'donnes',
  'tombe',
  'tombes',
  'montre',
  'montres',
  'laisse',
  'laisses',
  'cherche',
  'cherches',
  'ferme',
  'fermes',
  'joue',
  'joues',
  'entre',
  'entres',
  'pose',
  'poses',
  'tourne',
  'tournes',
  'classe',
  'course',
  'force',
  'forme',
  'chose',
  'rose',
  'phrase',
  'page',
  'place',
  'face',
  'espace',
  'trace',
  'glace',
  'chance',
  'danse',
  'base',
  'table',
  'livre',
  'monde',
  'heure',
  'ville',
  'guerre',
  'terre',
  'fleur',
  'couleur',
  'valeur',
  'peur',
  'erreur',
  'demeure',
])

/** @type {Map<string, { tense: TenseId, suggestion: string|null }>} */
const LEXICON = new Map()

/**
 * @param {string} form
 * @param {TenseId} tense
 * @param {string|null} suggestion
 */
function addForm(form, tense, suggestion, ambiguous = false) {
  const key = form.toLocaleLowerCase('fr')
  if (!key || AMBIGUOUS.has(key)) return
  LEXICON.set(key, { tense, suggestion, ambiguous: Boolean(ambiguous) })
}

/**
 * @param {string} inf
 */
function addRegularEr(inf) {
  const stem = inf.slice(0, -2)
  let flex = stem
  if (inf.endsWith('ger')) flex = `${stem.slice(0, -1)}ge`
  else if (inf.endsWith('cer')) flex = `${stem.slice(0, -1)}ç`

  addForm(`${stem}e`, 'present', `${flex}ait`)
  addForm(`${stem}es`, 'present', `${flex}ais`)
  addForm(`${flex}ons`, 'present', `${flex}ions`)
  addForm(`${stem}ez`, 'present', `${flex}iez`)
  addForm(`${stem}ent`, 'present', `${flex}aient`)

  addForm(`${flex}ais`, 'past', `${stem}e`)
  addForm(`${flex}ait`, 'past', `${stem}e`)
  addForm(`${flex}ions`, 'past', `${flex}ons`)
  addForm(`${flex}iez`, 'past', `${stem}ez`)
  addForm(`${flex}aient`, 'past', `${stem}ent`)
  const simpleStem = inf.endsWith('ger') || inf.endsWith('cer') ? flex : stem
  addForm(`${simpleStem}a`, 'past', `${stem}e`)
  addForm(`${simpleStem}èrent`, 'past', `${stem}ent`)
}

/**
 * @param {string} inf
 */
function addRegularIr(inf) {
  const stem = inf.slice(0, -2)
  addForm(`${stem}is`, 'present', `${stem}issait`, true)
  addForm(`${stem}it`, 'present', `${stem}issait`, true)
  addForm(`${stem}issons`, 'present', `${stem}issions`)
  addForm(`${stem}issez`, 'present', `${stem}issiez`)
  addForm(`${stem}issent`, 'present', `${stem}issaient`)
  addForm(`${stem}issais`, 'past', `${stem}is`)
  addForm(`${stem}issait`, 'past', `${stem}it`)
  addForm(`${stem}issions`, 'past', `${stem}issons`)
  addForm(`${stem}issiez`, 'past', `${stem}issez`)
  addForm(`${stem}issaient`, 'past', `${stem}issent`)
}

const ER_VERBS = [
  'marcher',
  'parler',
  'regarder',
  'aimer',
  'trouver',
  'sembler',
  'arriver',
  'quitter',
  'pleurer',
  'crier',
  'chanter',
  'travailler',
  'oublier',
  'expliquer',
  'raconter',
  'décider',
  'continuer',
  'arrêter',
  'pousser',
  'tirer',
  'habiter',
  'écouter',
  'traverser',
  'avancer',
  'retourner',
  'observer',
  'préparer',
  'proposer',
  'accepter',
  'refuser',
  'essayer',
  'manger',
  'nager',
  'voyager',
  'changer',
  'ranger',
  'partager',
  'juger',
  'corriger',
  'diriger',
  'protéger',
  'interroger',
  'placer',
  'lancer',
  'annoncer',
  'commencer',
  'balancer',
  'glisser',
  'rentrer',
  'utiliser',
]

const IR_VERBS = [
  'finir',
  'choisir',
  'réussir',
  'réfléchir',
  'grandir',
  'rougir',
  'obéir',
  'remplir',
  'agir',
  'réagir',
  'nourrir',
  'punir',
  'saisir',
  'établir',
  'bâtir',
  'garantir',
  'avertir',
  'ralentir',
]

for (const verb of ER_VERBS) addRegularEr(verb)
for (const verb of IR_VERBS) addRegularIr(verb)

/** Irréguliers fréquents : forme → [temps, suggestion vers l’autre temps]. */
const IRREGULAR = [
  ['suis', 'present', 'étais'],
  ['es', 'present', 'étais'],
  ['est', 'present', 'était'],
  ['sommes', 'present', 'étions'],
  ['êtes', 'present', 'étiez'],
  ['sont', 'present', 'étaient'],
  ['étais', 'past', 'suis'],
  ['était', 'past', 'est'],
  ['étions', 'past', 'sommes'],
  ['étiez', 'past', 'êtes'],
  ['étaient', 'past', 'sont'],
  ['fut', 'past', 'est'],
  ['furent', 'past', 'sont'],
  ['ai', 'present', 'avais'],
  ['as', 'present', 'avais'],
  ['a', 'present', 'avait'],
  ['avons', 'present', 'avions'],
  ['avez', 'present', 'aviez'],
  ['ont', 'present', 'avaient'],
  ['avais', 'past', 'ai'],
  ['avait', 'past', 'a'],
  ['avions', 'past', 'avons'],
  ['aviez', 'past', 'avez'],
  ['avaient', 'past', 'ont'],
  ['eut', 'past', 'a'],
  ['eurent', 'past', 'ont'],
  ['vais', 'present', 'allais'],
  ['vas', 'present', 'allais'],
  ['va', 'present', 'allait'],
  ['allons', 'present', 'allions'],
  ['allez', 'present', 'alliez'],
  ['vont', 'present', 'allaient'],
  ['allais', 'past', 'vais'],
  ['allait', 'past', 'va'],
  ['allions', 'past', 'allons'],
  ['alliez', 'past', 'allez'],
  ['allaient', 'past', 'vont'],
  ['alla', 'past', 'va'],
  ['allèrent', 'past', 'vont'],
  ['fais', 'present', 'faisais'],
  ['fait', 'present', 'faisait'],
  ['faisons', 'present', 'faisions'],
  ['faites', 'present', 'faisiez'],
  ['font', 'present', 'faisaient'],
  ['faisais', 'past', 'fais'],
  ['faisait', 'past', 'fait'],
  ['faisions', 'past', 'faisons'],
  ['faisiez', 'past', 'faites'],
  ['faisaient', 'past', 'font'],
  ['fit', 'past', 'fait'],
  ['firent', 'past', 'font'],
  ['dis', 'present', 'disais', true],
  ['dit', 'present', 'disait', true],
  ['disons', 'present', 'disions'],
  ['dites', 'present', 'disiez'],
  ['disent', 'present', 'disaient'],
  ['disais', 'past', 'dis'],
  ['disait', 'past', 'dit'],
  ['disaient', 'past', 'disent'],
  ['vois', 'present', 'voyais'],
  ['voit', 'present', 'voyait'],
  ['voyons', 'present', 'voyions'],
  ['voyez', 'present', 'voyiez'],
  ['voient', 'present', 'voyaient'],
  ['voyais', 'past', 'vois'],
  ['voyait', 'past', 'voit'],
  ['voyaient', 'past', 'voient'],
  ['vit', 'past', 'voit'],
  ['virent', 'past', 'voient'],
  ['peux', 'present', 'pouvais'],
  ['peut', 'present', 'pouvait'],
  ['peuvent', 'present', 'pouvaient'],
  ['pouvais', 'past', 'peux'],
  ['pouvait', 'past', 'peut'],
  ['pouvaient', 'past', 'peuvent'],
  ['veux', 'present', 'voulais'],
  ['veut', 'present', 'voulait'],
  ['veulent', 'present', 'voulaient'],
  ['voulais', 'past', 'veux'],
  ['voulait', 'past', 'veut'],
  ['voulaient', 'past', 'veulent'],
  ['sais', 'present', 'savais'],
  ['sait', 'present', 'savait'],
  ['savent', 'present', 'savaient'],
  ['savais', 'past', 'sais'],
  ['savait', 'past', 'sait'],
  ['savaient', 'past', 'savent'],
  ['dois', 'present', 'devais'],
  ['doit', 'present', 'devait'],
  ['doivent', 'present', 'devaient'],
  ['devais', 'past', 'dois'],
  ['devait', 'past', 'doit'],
  ['devaient', 'past', 'doivent'],
  ['viens', 'present', 'venais'],
  ['vient', 'present', 'venait'],
  ['viennent', 'present', 'venaient'],
  ['venais', 'past', 'viens'],
  ['venait', 'past', 'vient'],
  ['venaient', 'past', 'viennent'],
  ['vint', 'past', 'vient'],
  ['vinrent', 'past', 'viennent'],
  ['tiens', 'present', 'tenais'],
  ['tient', 'present', 'tenait'],
  ['tiennent', 'present', 'tenaient'],
  ['tenait', 'past', 'tient'],
  ['tenaient', 'past', 'tiennent'],
  ['prends', 'present', 'prenais'],
  ['prend', 'present', 'prenait'],
  ['prennent', 'present', 'prenaient'],
  ['prenais', 'past', 'prends'],
  ['prenait', 'past', 'prend'],
  ['prenaient', 'past', 'prennent'],
  ['prit', 'past', 'prend'],
  ['prirent', 'past', 'prennent'],
  ['mit', 'past', 'met'],
  ['mets', 'present', 'mettais'],
  ['met', 'present', 'mettait'],
  ['mettent', 'present', 'mettaient'],
  ['mettait', 'past', 'met'],
  ['mettaient', 'past', 'mettent'],
  ['pars', 'present', 'partais'],
  ['part', 'present', 'partait'],
  ['partent', 'present', 'partaient'],
  ['partait', 'past', 'part'],
  ['partaient', 'past', 'partent'],
  ['sors', 'present', 'sortais'],
  ['sort', 'present', 'sortait'],
  ['sortent', 'present', 'sortaient'],
  ['sortait', 'past', 'sort'],
  ['ouvre', 'present', 'ouvrait'],
  ['ouvrent', 'present', 'ouvraient'],
  ['ouvrait', 'past', 'ouvre'],
  ['ouvraient', 'past', 'ouvrent'],
  ['écris', 'present', 'écrivais'],
  ['écrit', 'present', 'écrivait'],
  ['écrivait', 'past', 'écrit'],
  ['écrivent', 'present', 'écrivaient'],
  ['lis', 'present', 'lisais'],
  ['lit', 'present', 'lisait'],
  ['lisait', 'past', 'lit'],
  ['comprends', 'present', 'comprenais'],
  ['comprend', 'present', 'comprenait'],
  ['comprennent', 'present', 'comprenaient'],
  ['comprenait', 'past', 'comprend'],
  ['attends', 'present', 'attendais'],
  ['attend', 'present', 'attendait'],
  ['attendait', 'past', 'attend'],
  ['entends', 'present', 'entendais'],
  ['entend', 'present', 'entendait'],
  ['entendait', 'past', 'entend'],
  ['réponds', 'present', 'répondais'],
  ['répond', 'present', 'répondait'],
  ['répondait', 'past', 'répond'],
  ['sens', 'present', 'sentais'],
  ['sent', 'present', 'sentait'],
  ['sentait', 'past', 'sent'],
  ['suit', 'present', 'suivait'],
  ['suivait', 'past', 'suit'],
  ['crois', 'present', 'croyais'],
  ['croit', 'present', 'croyait'],
  ['croyait', 'past', 'croit'],
  ['vis', 'present', 'vivais'],
  ['vivait', 'past', 'vit'],
  ['meurs', 'present', 'mourais'],
  ['meurt', 'present', 'mourait'],
  ['mourait', 'past', 'meurt'],
  ['naît', 'present', 'naissait'],
  ['naissait', 'past', 'naît'],
]

for (const [form, tense, suggestion, ambiguous] of IRREGULAR) {
  addForm(form, /** @type {TenseId} */ (tense), suggestion, Boolean(ambiguous))
}

const AUXILIARIES = new Set([
  'ai',
  'as',
  'a',
  'avons',
  'avez',
  'ont',
  'avais',
  'avait',
  'avions',
  'aviez',
  'avaient',
  'suis',
  'es',
  'est',
  'sommes',
  'êtes',
  'sont',
  'étais',
  'était',
  'étions',
  'étiez',
  'étaient',
])

const PARTICIPLES = new Set([
  'été',
  'eu',
  'fait',
  'dit',
  'vu',
  'pris',
  'mise',
  'mis',
  'pu',
  'dû',
  'voulu',
  'su',
  'allé',
  'allée',
  'allés',
  'allées',
  'venu',
  'venue',
  'tenu',
  'écrit',
  'écrite',
  'ouvert',
  'ouverte',
  'mort',
  'morte',
  'né',
  'née',
  'vécu',
  'connu',
  'comprise',
  'compris',
  'attendu',
  'entendu',
  'senti',
  'suivi',
  'parti',
  'partie',
  'sorti',
  'sortie',
  'rendu',
  'perdu',
  'vendu',
  'descendu',
  'monté',
  'montée',
  'tombé',
  'tombée',
  'resté',
  'restée',
  'passé',
  'passée',
  'arrivé',
  'arrivée',
  'entré',
  'entrée',
  'quitté',
  'quittée',
  'cherché',
  'trouvé',
  'trouvée',
  'demandé',
  'pensé',
  'semblé',
  'parlé',
  'parlée',
  'regardé',
  'regardée',
  'marché',
  'aimé',
  'aimée',
  'donné',
  'donnée',
  'laissé',
  'laissée',
  'porté',
  'portée',
  'montré',
  'montrée',
  'fermé',
  'fermée',
  'joué',
  'chanté',
  'travaillé',
  'oublié',
  'expliqué',
  'raconté',
  'décidé',
  'continué',
  'arrêté',
  'posé',
  'poussé',
  'tiré',
  'habité',
  'écouté',
  'traversé',
  'avancé',
  'retourné',
  'commencé',
  'finie',
  'fini',
  'choisi',
  'réussi',
  'mangé',
  'mangée',
  'pris',
  'répondue',
  'répondu',
])

const NOUNS_E = new Set([
  'vérité',
  'société',
  'beauté',
  'qualité',
  'amitié',
  'difficulté',
  'liberté',
  'égalité',
  'pitié',
  'santé',
  'bonté',
  'fierté',
  'volonté',
  'réalité',
  'possibilité',
  'nécessité',
  'personnalité',
  'identité',
  'activité',
  'communauté',
  'sécurité',
  'propriété',
  'majorité',
  'minorité',
  'quantité',
  'variété',
  'spécialité',
  'responsabilité',
  'côté',
  'côté',
  'été',
])

/**
 * @param {string} norm
 */
function isParticiple(norm) {
  if (PARTICIPLES.has(norm)) return true
  if (norm.length < 5 || NOUNS_E.has(norm)) return false
  return /ée?s?$/u.test(norm)
}

const ENDING_BLOCK = new Set([
  'souhait',
  'portrait',
  'extrait',
  'abstrait',
  'distrait',
  'parfait',
  'imparfait',
  'forfait',
  'retrait',
  'attrait',
  'méfait',
  'bienfait',
  'jamais',
  'français',
  'anglais',
  'mauvais',
  'épais',
  'palais',
  'biais',
  'relais',
  'marais',
  'opinions',
  'unions',
  'lions',
  'millions',
  'religions',
  'régions',
  'champions',
  'parent',
  'moment',
  'argent',
  'comment',
  'pendant',
  'devant',
  'enfant',
  'cependant',
  'content',
  'différent',
  'excellent',
  'apparent',
  'accident',
  'instrument',
  'document',
  'appartement',
  'mouvement',
  'événement',
  'gouvernement',
  'serment',
  'tourment',
  'fragment',
  'élément',
  'ornement',
  'fondement',
  'jugement',
  'changement',
  'sentiment',
  'vêtement',
  'bâtiment',
  'médicament',
  'client',
  'président',
  'continent',
  'torrent',
  'récent',
  'innocent',
  'violent',
  'souvent',
  'vraiment',
  'longtemps',
  'maintenant',
  'seulement',
  'également',
  'récemment',
  'exactement',
  'notamment',
  'autrement',
  'tellement',
  'garçons',
  'leçons',
  'horizons',
  'glaçons',
  'chez',
  'assez',
])

const NOT_PASSE_A = new Set([
  'cela',
  'papa',
  'yoga',
  'pizza',
  'samba',
  'koala',
  'agenda',
  'extra',
  'alpha',
  'sofa',
  'villa',
  'coma',
  'soda',
  'aura',
  'coca',
  'saga',
  'puma',
  'panda',
  'delta',
  'gamma',
  'sigma',
  'omega',
  'plasma',
  'trauma',
  'dogma',
  'canada',
  'panama',
  'camera',
  'opera',
  'cinema',
  'media',
  'voila',
  'deja',
  'hola',
])

const NOT_PASSE_UT = new Set([
  'début',
  'salut',
  'institut',
  'statut',
  'substitut',
  'scorbut',
  'brut',
  'chut',
])

const NOUNS_IT = new Set([
  'nuit',
  'toit',
  'petit',
  'habit',
  'circuit',
  'dépit',
  'esprit',
  'interdit',
  'bruit',
  'fruit',
  'crédit',
  'déficit',
  'biscuit',
  'gratuit',
  'produit',
  'réduit',
  'acquit',
  'transit',
  'granit',
  'débit',
  'récit',
  'profit',
  'maudit',
])

/** Présent des verbes en -irer, homographe du passé simple en -irent. */
const PRESENT_IRENT = new Set([
  'attirent',
  'admirent',
  'désirent',
  'inspirent',
  'retirent',
  'soupirent',
  'conspirent',
  'empirent',
  'tirent',
])

/**
 * Passé simple hors liste : il hurla, elle ouvrit, il connut.
 * Le futur (parlera, finira) n’est pas pris pour un passé.
 * @param {string} norm
 * @returns {{ tense: TenseId, suggestion: string|null }|null}
 */
function classifyPasseSimple(norm) {
  if (NOT_PASSE_A.has(norm) || NOT_PASSE_UT.has(norm) || NOUNS_IT.has(norm) || norm === 'pâtes') {
    return null
  }
  if (/âmes$|âtes$|îmes$|îtes$|ûmes$|ûtes$/.test(norm) && norm.length >= 5) {
    return { tense: 'past', suggestion: null }
  }
  if (norm.endsWith('inrent') && norm.length >= 6) {
    return { tense: 'past', suggestion: null }
  }
  if (norm.endsWith('irent') && norm.length >= 6 && !PRESENT_IRENT.has(norm)) {
    return { tense: 'past', suggestion: null }
  }
  if (norm.length >= 5 && norm.endsWith('ut')) {
    return { tense: 'past', suggestion: null }
  }
  if (norm.endsWith('gea') && norm.length >= 5) {
    return { tense: 'past', suggestion: norm.slice(0, -1) }
  }
  if (norm.endsWith('ça') && norm.length >= 4) {
    return { tense: 'past', suggestion: `${norm.slice(0, -2)}ce` }
  }
  const future = norm.endsWith('era') || norm.endsWith('ira')
  const vowelBeforeA = /[aeiouyàâäéèêëïîôùûü]a$/u.test(norm)
  if (!future && norm.length >= 4 && norm.endsWith('a') && !vowelBeforeA) {
    return { tense: 'past', suggestion: `${norm.slice(0, -1)}e` }
  }
  if (!future && norm.length >= 4 && /[iu]a$/u.test(norm)) {
    return { tense: 'past', suggestion: `${norm.slice(0, -1)}e` }
  }
  if (
    norm.length >= 4 &&
    norm.endsWith('it') &&
    !norm.endsWith('ait') &&
    !norm.endsWith('oit')
  ) {
    return { tense: 'past', suggestion: null }
  }
  return null
}

/**
 * Conjugaisons régulières hors dictionnaire : imparfait, passé simple, présent.
 * @param {string} norm
 * @returns {{ tense: TenseId, suggestion: string|null, ambiguous?: boolean }|null}
 */
function classifyEnding(norm) {
  if (!norm || norm.length < 4 || ENDING_BLOCK.has(norm) || AMBIGUOUS.has(norm)) return null
  if (norm.endsWith('ment')) return null
  if (norm.length < 5) return classifyPasseSimple(norm)

  if (norm.endsWith('issaient')) {
    return { tense: 'past', suggestion: `${norm.slice(0, -7)}issent` }
  }
  if (norm.endsWith('issait')) {
    return { tense: 'past', suggestion: `${norm.slice(0, -6)}it` }
  }
  if (norm.endsWith('issions')) {
    return { tense: 'past', suggestion: `${norm.slice(0, -7)}issons` }
  }
  if (norm.endsWith('issiez')) {
    return { tense: 'past', suggestion: `${norm.slice(0, -6)}issez` }
  }
  if (norm.endsWith('issais')) {
    return { tense: 'past', suggestion: `${norm.slice(0, -6)}is` }
  }
  if (norm.endsWith('raient') || norm.endsWith('rait')) {
    return { tense: 'past', suggestion: null }
  }
  if (norm.endsWith('aient')) {
    return { tense: 'past', suggestion: `${norm.slice(0, -5)}ent` }
  }
  if (norm.endsWith('ait')) {
    return { tense: 'past', suggestion: `${norm.slice(0, -3)}e` }
  }
  if (norm.endsWith('èrent')) {
    return { tense: 'past', suggestion: `${norm.slice(0, -5)}ent` }
  }
  const simple = classifyPasseSimple(norm)
  if (simple) return simple
  if (norm.endsWith('ions') && norm.length >= 6) {
    return { tense: 'past', suggestion: `${norm.slice(0, -4)}ons` }
  }
  if (norm.endsWith('iez') && norm.length >= 5) {
    return { tense: 'past', suggestion: `${norm.slice(0, -3)}ez` }
  }
  if (norm.endsWith('ais') && norm.length >= 6) {
    return { tense: 'past', suggestion: `${norm.slice(0, -3)}e` }
  }
  if (norm.endsWith('issent') && norm.length >= 7) {
    return { tense: 'present', suggestion: `${norm.slice(0, -6)}issaient` }
  }
  if (norm.endsWith('ent') && norm.length >= 6) {
    return { tense: 'present', suggestion: `${norm.slice(0, -3)}aient` }
  }
  if (norm.endsWith('ons') && norm.length >= 6) {
    return { tense: 'present', suggestion: `${norm.slice(0, -3)}ions` }
  }
  if (norm.endsWith('ez') && norm.length >= 5) {
    return { tense: 'present', suggestion: `${norm.slice(0, -2)}iez` }
  }
  return null
}

const MAX_MISMATCHES = 80

/**
 * Répliques : guillemets, ou ligne qui commence par un tiret de dialogue.
 * Le tiret court compte aussi, comme pour le reste d’Auteur.
 * Sur une ligne à tiret, seule la partie avant la virgule (l’incise) est une réplique.
 * @param {string} text
 * @returns {{ start: number, end: number }[]}
 */
export function findDialogueRanges(text) {
  const src = String(text ?? '')
  /** @type {{ start: number, end: number }[]} */
  const ranges = []
  const patterns = [/«[^»]{0,800}»/g, /“[^”]{0,800}”/g, /"[^"\n]{0,400}"/g]
  for (const re of patterns) {
    let match = re.exec(src)
    while (match) {
      ranges.push({ start: match.index, end: match.index + match[0].length })
      match = re.exec(src)
    }
  }
  const dash = /^[ \t]*[-–—][ \t]+\S.*$/gm
  let line = dash.exec(src)
  while (line) {
    const comma = line[0].indexOf(',')
    const end = comma >= 0 ? line.index + comma : line.index + line[0].length
    ranges.push({ start: line.index, end })
    line = dash.exec(src)
  }
  return ranges
}

/**
 * @param {{ start: number, end: number }[]} ranges
 * @param {number} index
 */
function indexInRanges(ranges, index) {
  for (const range of ranges) {
    if (index >= range.start && index < range.end) return true
  }
  return false
}

/**
 * Empreinte locale d’un verbe, pour ignorer ce passage même si le texte bouge un peu plus loin.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @param {string} norm
 */
export function tenseIgnoreKey(text, start, end, norm) {
  const raw = String(text ?? '')
  const before = raw.slice(Math.max(0, start - 18), start).replace(/\s+/g, ' ').trim()
  const after = raw.slice(end, Math.min(raw.length, end + 18)).replace(/\s+/g, ' ').trim()
  return `${norm}|${before}|${after}`
}

/**
 * @param {string} text
 */
export function analyzeTenseConcordance(text) {
  const source = String(text ?? '')
  const tokens = tokenizeWords(source)
  const dialogues = findDialogueRanges(source)
  /** @type {({ tense: TenseId, suggestion: string|null }|null)[]} */
  const roles = tokens.map(() => null)

  for (let i = 0; i < tokens.length; i += 1) {
    if (indexInRanges(dialogues, tokens[i].start)) {
      roles[i] = { tense: 'past', suggestion: null, count: false }
    }
  }

  for (let i = 0; i < tokens.length; i += 1) {
    if (roles[i] || !AUXILIARIES.has(tokens[i].norm)) continue
    const end = Math.min(tokens.length, i + 4)
    for (let j = i + 1; j < end; j += 1) {
      if (!isParticiple(tokens[j].norm)) continue
      roles[i] = { tense: 'past', suggestion: null, count: false }
      roles[j] = { tense: 'past', suggestion: null }
      break
    }
  }

  for (let i = 0; i < tokens.length; i += 1) {
    if (roles[i]) continue
    const hit = LEXICON.get(tokens[i].norm) || classifyEnding(tokens[i].norm)
    if (hit) roles[i] = { ...hit }
  }

  let presentCount = 0
  let pastCount = 0
  let ambiguousCount = 0
  for (const role of roles) {
    if (!role || role.count === false) continue
    if (role.ambiguous) {
      ambiguousCount += 1
      continue
    }
    if (role.tense === 'present') presentCount += 1
    else if (role.tense === 'past') pastCount += 1
  }

  const definite = presentCount + pastCount
  /** @type {TenseId|null} */
  let dominant = null
  if (definite >= 3 && pastCount !== presentCount) {
    dominant = pastCount > presentCount ? 'past' : 'present'
  } else if (pastCount > presentCount && pastCount + ambiguousCount >= 3) {
    dominant = 'past'
  } else if (presentCount > pastCount && presentCount + ambiguousCount >= 3) {
    dominant = 'present'
  } else if (definite === 0 && ambiguousCount >= 3) {
    dominant = 'past'
  }

  if (dominant) {
    for (const role of roles) {
      if (!role?.ambiguous || role.count === false) continue
      role.tense = dominant
      role.ambiguous = false
      role.suggestion = null
      if (dominant === 'past') pastCount += 1
      else presentCount += 1
    }
  }

  const mismatches = []
  if (dominant) {
    const other = dominant === 'past' ? 'present' : 'past'
    for (let i = 0; i < tokens.length; i += 1) {
      const role = roles[i]
      if (!role || role.tense !== other || role.count === false) continue
      mismatches.push({
        word: tokens[i].word,
        norm: tokens[i].norm,
        start: tokens[i].start,
        end: tokens[i].end,
        tense: role.tense,
        suggestion: role.suggestion,
        key: tenseIgnoreKey(source, tokens[i].start, tokens[i].end, tokens[i].norm),
      })
      if (mismatches.length >= MAX_MISMATCHES) break
    }
  }

  return {
    dominant,
    presentCount,
    pastCount,
    mismatches,
  }
}

/**
 * @param {string} original
 * @param {string} replacement
 */
export function preserveTenseCase(original, replacement) {
  if (!original || !replacement) return replacement
  if (original === original.toLocaleUpperCase('fr') && original.length > 1) {
    return replacement.toLocaleUpperCase('fr')
  }
  const first = original[0]
  if (first === first.toLocaleUpperCase('fr') && first !== first.toLocaleLowerCase('fr')) {
    return replacement[0].toLocaleUpperCase('fr') + replacement.slice(1)
  }
  return replacement
}
