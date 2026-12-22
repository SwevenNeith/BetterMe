import { AUTEUR_EXTENSION_ID, AUTEUR_MODULES } from './auteurModules.js'

/**
 * Catalogue des extensions de la page Notes (style plugins Obsidian).
 * @typedef {{
 *   id: string,
 *   name: string,
 *   description: string,
 *   details: string,
 *   defaultEnabled: boolean,
 *   hasSettings?: boolean,
 *   global?: boolean,
 *   parentId?: string,
 * }} NotesExtension
 */

/** @type {NotesExtension[]} */
export const NOTES_EXTENSIONS = [
  {
    id: 'wikilinks',
    name: 'Wikilinks',
    description: 'Lie tes notes entre elles avec la syntaxe [[Titre]].',
    details:
      'Active les hyperliens internes type Obsidian.\n\n• Écris [[Nom de la note]] pour créer un lien\n• Ou [[Nom de la note|Libellé]] pour un texte différent\n• Clique le lien dans l’aperçu pour ouvrir la note\n• Les liens vers une note absente apparaissent en rouge et proposent de la créer (si l’extension associée est active)',
    defaultEnabled: true,
  },
  {
    id: 'create-from-missing-link',
    name: 'Créer depuis un lien manquant',
    description: 'Propose de créer une note quand un wikilink pointe vers un titre inexistant.',
    details:
      'Quand tu cliques un lien [[…]] vers une note qui n’existe pas encore, une confirmation s’affiche pour la créer immédiatement dans le dossier courant.\n\nNécessite l’extension Wikilinks.',
    defaultEnabled: true,
  },
  {
    id: 'auto-save',
    name: 'Sauvegarde automatique',
    description: 'Enregistre la note en cours après une courte pause de frappe.',
    details:
      'Dès que tu modifies le titre ou le contenu, la note est sauvegardée automatiquement après environ 0,7 s d’inactivité.\n\nTu peux toujours forcer l’enregistrement avec le bouton Enregistrer.',
    defaultEnabled: true,
  },
  {
    id: 'tree-search',
    name: 'Recherche dans l’arborescence',
    description: 'Filtre dossiers et notes via le champ Rechercher de la barre latérale.',
    details:
      'Tape quelques lettres pour n’afficher que les dossiers et notes dont le nom contient la requête.\n\nLes dossiers parents restent visibles s’ils contiennent un résultat.',
    defaultEnabled: true,
  },
  {
    id: 'dictionary-hints',
    name: 'Dictionnaire dans les notes',
    description: 'Surligne les mots du dictionnaire et affiche leur définition au survol.',
    details:
      'Les mots présents dans ton dictionnaire personnel (ou liés via une forme alternative) sont soulignés dans l’aperçu.\n\n• Survole un mot pour voir sa définition\n• Clic droit sur une sélection dans l’éditeur : Ajouter au dictionnaire ou Lier à une définition existante',
    defaultEnabled: true,
  },
  {
    id: 'line-breaks',
    name: 'Retours à la ligne souples',
    description: 'Un simple retour à la ligne dans le Markdown devient un saut de ligne à l’écran.',
    details:
      'Avec cette option (style GFM « breaks »), chaque Enter dans l’éditeur produit un retour visuel dans l’aperçu, sans devoir ajouter deux espaces ou une ligne vide.',
    defaultEnabled: true,
  },
  {
    id: 'html-widgets',
    name: 'HTML & widgets',
    description: 'Affiche du HTML/CSS (pages complètes ou blocs) et des widgets interactifs.',
    details:
      'Rend correctement le HTML et le CSS dans l’aperçu (iframe isolée) :\n\n• Colle un document HTML complet (`<!DOCTYPE html>…`) comme contenu de la note : l’aperçu affiche la page telle quelle\n• Ou utilise un bloc de code :\n```html\n<!-- ton HTML + CSS -->\n```\n• Pour du JS interactif : langages `widget`, `interactive`, `html-run` ou `html`\n• Sans accès à ton compte BetterMe (sandbox)\n\nLes blocs ```js / ```css seuls restent du code non exécuté.',
    defaultEnabled: true,
  },
  {
    id: 'note-status-todos',
    name: 'Statuts de notes',
    description:
      'Ajoute un statut aux notes et synchronise « À traiter » avec les TODO de la semaine.',
    details:
      'Quand cette extension est active :\n\n• Chaque note peut avoir un statut : Aucun, À traiter, Fait\n• Les Daily Notes reçoivent automatiquement le statut « À traiter » à la création\n• Une note « À traiter » apparaît dans les TODO « Cette semaine » (semaine de la mise du statut)\n• Si elle n’est pas faite en fin de semaine, elle est reportée à la semaine suivante\n• Passer une note à « Fait » coche le TODO correspondant',
    defaultEnabled: false,
  },
  {
    id: 'templates',
    name: 'Templates',
    description: 'Pré-remplit automatiquement les nouvelles notes selon des modèles et des règles.',
    details:
      'Crée un dossier Templates (ou choisis un dossier existant) dans lequel tu rédiges tes modèles.\n\n• Définis des règles : par dossier, par titre exact, par mot dans le titre, ou par défaut\n• À la création d’une note, le contenu du modèle correspondant est injecté\n• Toutes les variables ({{titre}}, {{titre-h1}}, {{date}}, etc.) sont listées dans la section **14. Templates** du Tutoriel Markdown\n\nOuvre les paramètres (⚙) après activation pour configurer le dossier et les règles.',
    defaultEnabled: false,
    hasSettings: true,
  },
  {
    id: 'rabbit-hole',
    name: 'Rabbit Hole',
    description:
      'Capture une sélection de note comme pensée, dans une note dédiée du coffre général.',
    details:
      'Sélectionne un passage dans l’éditeur ou l’aperçu, puis clic droit → Ajouter au Rabbit Hole.\n\n• Un formulaire te demande de formuler la pensée\n• La pensée est ajoutée en puce dans la note « Rabbit Hole » (toujours hors coffre / coffre général)\n• Cette note est créée au premier ajout\n• Les pensées s’empilent chronologiquement (la plus ancienne en premier)\n• L’extension est globale : active dans tous les coffres',
    defaultEnabled: false,
    global: true,
  },
  {
    id: 'tier-lists',
    name: 'Tier Lists',
    description: 'Crée des tier lists interactives (style Tiermaker) dans tes notes.',
    details:
      'Clic droit dans l’éditeur → Faire une TierList.\n\n• 4 tiers par défaut (S / A / B / C) aux couleurs classiques\n• En aperçu : ajoute des éléments, glisse-les dans les rangs, renomme / recolore / supprime un tier (clic droit ou ⚙)\n• Le fond du plateau s’adapte à la couleur du coffre (ou au thème général hors coffre)\n• En édition : bloc Markdown ```tierlist (JSON) — lisible et sauvegardé dans la note\n• Une sélection de lignes devient la réserve d’éléments au moment de la création',
    defaultEnabled: true,
  },
  {
    id: 'charts',
    name: 'Graphiques',
    description: 'Insère des graphiques style tableur (barres, courbes, camembert) dans tes notes.',
    details:
      'Clic droit dans l’éditeur → Insérer un graphique.\n\n• Types : barres, courbes, camembert\n• En aperçu : édite le titre, les catégories et les valeurs dans une grille (comme Excel)\n• En édition : bloc Markdown ```chart (JSON) — sauvegardé dans la note\n• Export PDF : le rendu suit l’aperçu Markdown (widgets inclus)',
    defaultEnabled: true,
  },
  {
    id: 'mind-map',
    name: 'Mind Map',
    description: 'Cartes mentales indépendantes pour brainstormer tes idées d’écriture.',
    details:
      'Chaque carte est un document à part, comme une note.\n\n• Crée autant de cartes que tu veux, sans reprendre la précédente\n• Ouvre une carte existante pour la modifier ou la continuer\n• Clic droit pour le type, le texte, la liaison, ou pour ajouter une bulle\n• Le type d’une bulle se suggère, et peut aussi s’écrire librement\n• Une bulle Sujet est plus grande, avec sa propre couleur, et Réorganiser la place au centre de ce qui lui est lié\n• Les hyperliens [[Titre]] fonctionnent dans le texte et le type d’une bulle, vers les notes du même coffre\n• Clic droit : forme et couleurs, sans changer le type\n• Plusieurs couleurs sur une bulle s’affichent en dégradé\n• Glisse le fond de la carte pour te déplacer. Maj + glisser sélectionne plusieurs bulles\n• Double-clic sur une liaison pour modifier son libellé\n• Clic droit sur une liaison pour changer sa couleur\n• Une légende repliable indique à quoi correspond chaque couleur\n\nL’extension est globale et désactivée par défaut. Elle est séparée d’Auteur.',
    defaultEnabled: false,
    global: true,
  },
  {
    id: AUTEUR_EXTENSION_ID,
    name: 'Auteur',
    description:
      'Suite d’écriture : concordance des temps sur une note.',
    details:
      'Extension parent désactivée par défaut. Active-la puis choisis les modules (⚙).\n\nSur une note : concordance des temps.\n\nLe nombre de mots, de phrases et le temps de lecture s’affichent sous le titre de la note.',
    defaultEnabled: false,
    hasSettings: true,
  },
  ...AUTEUR_MODULES.map((mod) => ({
    id: `auteur-${mod.id}`,
    name: mod.name,
    description: mod.description,
    details: mod.details,
    defaultEnabled: false,
    parentId: AUTEUR_EXTENSION_ID,
  })),
]

export const NOTES_EXTENSION_IDS = NOTES_EXTENSIONS.map((ext) => ext.id)

/** Extensions partagées entre tous les coffres (prefs lues/écrites sur la racine). */
export const GLOBAL_NOTES_EXTENSION_IDS = NOTES_EXTENSIONS.filter((ext) => ext.global).map(
  (ext) => ext.id,
)

/**
 * @returns {Record<string, boolean>}
 */
export function createDefaultNotesExtensionPrefs() {
  return Object.fromEntries(NOTES_EXTENSIONS.map((ext) => [ext.id, ext.defaultEnabled]))
}
