import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  defaultPlanWeekMonday,
  snapPlanStartFromOffset,
  slotEndFromStart,
  upcomingWeekPlanMonday,
  weekDayIsos,
} from './weekPlan.js'

describe('weekPlan', () => {
  it('ouvre la semaine en cours, ou la suivante le dimanche', () => {
    assert.equal(defaultPlanWeekMonday(new Date(2026, 10, 27, 15, 0)), '2026-11-23')
    assert.equal(defaultPlanWeekMonday(new Date(2026, 10, 23, 8, 0)), '2026-11-23')
    assert.equal(defaultPlanWeekMonday(new Date(2026, 10, 29, 11, 0)), '2026-11-30')
  })

  it('cible le lundi 8h30 qui n’est pas encore passé', () => {
    assert.equal(upcomingWeekPlanMonday(new Date(2026, 10, 30, 8, 0)), '2026-11-30')
    assert.equal(upcomingWeekPlanMonday(new Date(2026, 10, 30, 8, 30)), '2026-12-07')
    assert.equal(upcomingWeekPlanMonday(new Date(2026, 10, 27, 12, 0)), '2026-11-30')
    assert.equal(upcomingWeekPlanMonday(new Date(2026, 10, 29, 18, 0)), '2026-11-30')
  })

  it('découpe sept jours et une fin de créneau', () => {
    assert.deepEqual(weekDayIsos('2026-11-23').slice(0, 2), ['2026-11-23', '2026-11-24'])
    assert.equal(weekDayIsos('2026-11-23')[6], '2026-11-29')
    assert.equal(slotEndFromStart('14:00', 90), '15:30')
    assert.equal(slotEndFromStart('14:00', null), '15:00')
    assert.equal(slotEndFromStart('23:00', 60), '00:00')
    assert.equal(slotEndFromStart('23:30', 60), '00:30')
  })

  it('cale le dépôt sur la demi-heure, jusqu’à 23:30', () => {
    const hourPx = 40
    assert.equal(snapPlanStartFromOffset(0, hourPx), '07:00')
    assert.equal(snapPlanStartFromOffset(hourPx / 2 - 1, hourPx), '07:00')
    assert.equal(snapPlanStartFromOffset(hourPx / 2, hourPx), '07:30')
    assert.equal(snapPlanStartFromOffset(hourPx, hourPx), '08:00')
    assert.equal(snapPlanStartFromOffset(16 * hourPx, hourPx), '23:00')
    assert.equal(snapPlanStartFromOffset(16 * hourPx + hourPx / 2, hourPx), '23:30')
    assert.equal(snapPlanStartFromOffset(17 * hourPx, hourPx), '23:30')
  })
})
