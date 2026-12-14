/**
 * Semaine de planification Batterie (lundi → dimanche).
 */

import { addDaysISO } from '../habit/habitCalendar.js'
import { minutesFromHhMm, shiftHhMm } from './batteryTime.js'

const WEEK_PLAN_MINUTES = 8 * 60 + 30

/** Première heure affichée dans la grille (07:00). */
export const WEEK_PLAN_HOUR_START = 7
/** Dernière heure affichée : la ligne 23:00 couvre jusqu’à minuit, donc un dépôt à 23:30. */
export const WEEK_PLAN_HOUR_END = 23
export const WEEK_PLAN_SNAP_MINUTES = 30
const WEEK_PLAN_LAST_START_MINUTES = 23 * 60 + 30

function isoFromLocalDate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Lundi de la semaine affichée par défaut.
 * Dimanche → lundi suivant. Les autres jours → lundi de la semaine en cours.
 * @param {Date} [now]
 */
export function defaultPlanWeekMonday(now = new Date()) {
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const day = date.getDay()
  if (day === 0) date.setDate(date.getDate() + 1)
  else date.setDate(date.getDate() - (day - 1))
  return isoFromLocalDate(date)
}

/**
 * Lundi 8h30 à venir : celui d’aujourd’hui s’il n’est pas encore passé, sinon le suivant.
 * @param {Date} [now]
 */
export function upcomingWeekPlanMonday(now = new Date()) {
  const today = isoFromLocalDate(now)
  const day = now.getDay()
  const minutes = now.getHours() * 60 + now.getMinutes()
  if (day === 1 && minutes < WEEK_PLAN_MINUTES) return today
  const delta = day === 0 ? 1 : (8 - day) % 7 || 7
  return addDaysISO(today, delta)
}

/**
 * @param {string} mondayIso
 * @returns {string[]}
 */
export function weekDayIsos(mondayIso) {
  return Array.from({ length: 7 }, (_, index) => addDaysISO(mondayIso, index))
}

/**
 * Fin de créneau à partir d’un début et d’une durée catalogue (60 min par défaut).
 * @param {string} startHhmm
 * @param {number | null | undefined} durationMinutes
 */
export function slotEndFromStart(startHhmm, durationMinutes) {
  const mins = Number(durationMinutes)
  const span = Number.isFinite(mins) && mins > 0 ? mins : 60
  const start = minutesFromHhMm(startHhmm)
  if (start == null) return shiftHhMm(startHhmm, span)
  const total = start + span
  if (total < 24 * 60) return shiftHhMm(startHhmm, span)
  const wrapped = total % (24 * 60)
  const hours = Math.floor(wrapped / 60)
  const minutes = wrapped % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/**
 * Début de créneau sous le pointeur, calé sur la demi-heure.
 * La première moitié d’une heure donne :00, la seconde :30. Plafond 23:30.
 * @param {number} offsetPx
 * @param {number} hourPx
 * @returns {string} HH:MM
 */
export function snapPlanStartFromOffset(offsetPx, hourPx) {
  const px = Number(hourPx)
  const safePx = Number.isFinite(px) && px > 0 ? px : 1
  const origin = WEEK_PLAN_HOUR_START * 60
  const raw = origin + (Math.max(0, Number(offsetPx) || 0) / safePx) * 60
  let snapped = Math.floor(raw / WEEK_PLAN_SNAP_MINUTES) * WEEK_PLAN_SNAP_MINUTES
  if (snapped < origin) snapped = origin
  if (snapped > WEEK_PLAN_LAST_START_MINUTES) snapped = WEEK_PLAN_LAST_START_MINUTES
  const hours = Math.floor(snapped / 60)
  const minutes = snapped % 60
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}
