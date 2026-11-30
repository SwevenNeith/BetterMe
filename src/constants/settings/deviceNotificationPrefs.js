import { APP_PAGE_IDS } from '../common/appPages.js'

/** Catégories de notifications gérables par appareil (prefs push). */
export const DEVICE_NOTIFICATION_CATEGORY_IDS = {
  DAILY: 'daily',
  PONCTUEL: 'ponctuel',
  ACTIVITE: 'activite',
  TIMER: 'timer',
  TODO_ITEM: 'todo_item',
  TODO_PROMESSE: 'todo_promesse',
  RECONFORT: 'reconfort',
  MENSTRUATION: 'menstruation',
  TELEVISION: 'television',
  LOL_MATCH: 'lol_match',
}

/** Liste affichée sous chaque appareil (ordre UI). */
export const DEVICE_NOTIFICATION_CATEGORIES = [
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.DAILY,
    label: 'Rappels quotidiens',
    description: 'Les rappels du matin / de la journée configurés dans Réglages.',
  },
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.PONCTUEL,
    label: 'Rappels ponctuels',
    description: 'Notifications uniques planifiées à une date et une heure.',
  },
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.ACTIVITE,
    label: 'Emploi du temps',
    description:
      'Rappels avant une activité, anniversaires (9h le jour J) et marqueur couple mensuel.',
  },
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.TIMER,
    label: 'Timers',
    description: 'Début et fin de timers (EDT ou autonomes).',
  },
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.TODO_ITEM,
    label: 'Rappels TODO',
    description: 'Rappels liés à une tâche TODO.',
  },
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.TODO_PROMESSE,
    label: 'Planification Batterie',
    description:
      'Rappel quotidien si la journée de demain n’a pas encore d’activités prévues sur Batterie.',
  },
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.RECONFORT,
    label: 'Réconfort',
    description: 'Messages de réconfort automatiques ou manuels.',
  },
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.MENSTRUATION,
    label: 'Menstruation',
    description: 'Phases, règles estimées, SPM et patterns de symptômes.',
  },
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.TELEVISION,
    label: 'Télévision',
    description:
      'Sortie d’un film, nouvel épisode, ou retour d’une série terminée (nouvelle saison).',
  },
  {
    id: DEVICE_NOTIFICATION_CATEGORY_IDS.LOL_MATCH,
    label: 'League of Legends (partie)',
    description:
      'Fin de cooldown adverse (Flash, R, etc.) pendant le suivi de partie.',
    requiresPageId: APP_PAGE_IDS.JEUX,
  },
]

export function createDefaultDeviceNotificationPrefs() {
  const prefs = {}
  for (const category of DEVICE_NOTIFICATION_CATEGORIES) {
    prefs[category.id] = true
  }
  return prefs
}

export function mergeDeviceNotificationPrefs(raw) {
  const defaults = createDefaultDeviceNotificationPrefs()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults
  }
  const merged = { ...defaults }
  for (const category of DEVICE_NOTIFICATION_CATEGORIES) {
    if (Object.prototype.hasOwnProperty.call(raw, category.id)) {
      merged[category.id] = raw[category.id] !== false
    }
  }
  return merged
}

/**
 * Associe un kind scheduled_notifications / type d’envoi à une catégorie appareil.
 * Retourne null pour les envois qui ignorent les prefs (ex. tests manuels).
 */
export function mapNotificationKindToDeviceCategory(kind) {
  const raw = String(kind ?? '').trim()
  if (!raw) return null

  if (raw === 'daily_reminder' || raw.startsWith('daily_reminder:')) {
    return DEVICE_NOTIFICATION_CATEGORY_IDS.DAILY
  }
  if (raw === 'ponctuel') return DEVICE_NOTIFICATION_CATEGORY_IDS.PONCTUEL
  if (
    raw === 'activite' ||
    raw.startsWith('birthday_reminder:') ||
    raw.startsWith('couple_anniversary_reminder:')
  ) {
    return DEVICE_NOTIFICATION_CATEGORY_IDS.ACTIVITE
  }
  if (raw === 'timer' || raw === 'timer_start') {
    return DEVICE_NOTIFICATION_CATEGORY_IDS.TIMER
  }
  if (raw === 'todo_item_reminder') return DEVICE_NOTIFICATION_CATEGORY_IDS.TODO_ITEM
  if (
    raw === 'todo_promesse_reminder' ||
    raw === 'battery_planning_reminder' ||
    raw === 'battery_week_plan_reminder'
  ) {
    return DEVICE_NOTIFICATION_CATEGORY_IDS.TODO_PROMESSE
  }
  if (raw === 'reconfort') return DEVICE_NOTIFICATION_CATEGORY_IDS.RECONFORT
  if (raw.startsWith('menstruation_')) {
    return DEVICE_NOTIFICATION_CATEGORY_IDS.MENSTRUATION
  }
  if (
    raw.startsWith('television_movie_release:') ||
    raw.startsWith('television_episode_air:')
  ) {
    return DEVICE_NOTIFICATION_CATEGORY_IDS.TELEVISION
  }
  if (raw === 'lol_match' || raw.startsWith('lol_match_cooldown:')) {
    return DEVICE_NOTIFICATION_CATEGORY_IDS.LOL_MATCH
  }
  return null
}

/**
 * Catégories affichables selon la visibilité des pages (Réglages → Appareils).
 * @param {Record<string, { visible?: boolean }> | null | undefined} pageVisibility
 */
export function deviceNotificationCategoriesForVisibility(pageVisibility) {
  return DEVICE_NOTIFICATION_CATEGORIES.filter((category) => {
    if (!category.requiresPageId) return true
    const entry = pageVisibility?.[category.requiresPageId]
    return entry?.visible !== false
  })
}

export function isDeviceCategoryEnabled(prefs, categoryId) {
  if (!categoryId) return true
  const merged = mergeDeviceNotificationPrefs(prefs)
  return merged[categoryId] !== false
}

export function areAllDeviceCategoriesEnabled(prefs) {
  const merged = mergeDeviceNotificationPrefs(prefs)
  return DEVICE_NOTIFICATION_CATEGORIES.every((category) => merged[category.id] !== false)
}

export function setAllDeviceCategories(enabled) {
  const prefs = createDefaultDeviceNotificationPrefs()
  for (const category of DEVICE_NOTIFICATION_CATEGORIES) {
    prefs[category.id] = Boolean(enabled)
  }
  return prefs
}
