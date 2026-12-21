/** Intervalles de révision, en jours, selon la maîtrise de 1 à 5. */
export const MASTERY_INTERVAL_DAYS = { 1: 1, 2: 5, 3: 10, 4: 20, 5: 30 }

function clampMastery(value) {
  const mastery = Math.floor(Number(value) || 0)
  if (mastery < 0) return 0
  if (mastery > 5) return 5
  return mastery
}

function addLocalDays(todayIso, days) {
  const [year, month, day] = String(todayIso || '')
    .slice(0, 10)
    .split('-')
    .map(Number)
  const date = new Date(year, (month || 1) - 1, day || 1, 12, 0, 0, 0)
  date.setDate(date.getDate() + days)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Prochaine révision à partir d’aujourd’hui, jamais à partir de l’ancienne date.
 * Réussite : la maîtrise monte d’un cran, sans dépasser 5.
 * Échec : la maîtrise baisse d’un cran, sans descendre sous 1.
 * Une carte en deux parties ne monte que si les deux réponses sont bonnes.
 * @param {{ mastery?: number, correct: boolean, todayIso: string }} input
 */
export function nextRevision({ mastery, correct, todayIso }) {
  const current = clampMastery(mastery)
  const next = correct ? Math.min(5, Math.max(1, current + 1)) : Math.max(1, current - 1)
  return {
    mastery: next,
    dueDate: addLocalDays(todayIso, MASTERY_INTERVAL_DAYS[next] || 1),
  }
}
