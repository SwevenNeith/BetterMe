import assert from 'node:assert/strict'
import test from 'node:test'
import {
  averageScorePercent,
  currentMonthRange,
  dailyScorePoints,
  monthCells,
  parseQuizScore,
  matchReviewCard,
  reviewCardNames,
  scoreTrend,
  statsInPeriod,
  statsLocalDate,
  statsMatchScope,
} from './quizStats.js'

test('le mois en cours va du premier au dernier jour', () => {
  assert.deepEqual(currentMonthRange(new Date(2026, 11, 21)), {
    start: '2026-12-01',
    end: '2026-12-31',
  })
})

test('un score de quizz se lit en pourcentage', () => {
  assert.deepEqual(parseQuizScore('46.5/50'), { earned: 46.5, max: 50, percent: 93 })
  assert.equal(parseQuizScore('7/10')?.percent, 70)
  assert.equal(parseQuizScore('incomplet'), null)
})

test('la moyenne ignore les scores illisibles', () => {
  assert.equal(averageScorePercent([{ score: '10/10' }, { score: '5/10' }, { score: '' }]), 75)
  assert.equal(averageScorePercent([]), null)
})

test('une catégorie retient aussi les quizz de tout le domaine', () => {
  const row = { domain: 'lol', category: null, date: '2026-09-08T08:36:50' }
  assert.equal(statsMatchScope(row, { domainId: 'lol' }), true)
  assert.equal(statsMatchScope(row, { domainId: 'geo' }), false)
  assert.equal(statsMatchScope(row, { domainId: 'lol', categoryId: 'top' }), true)
  assert.equal(
    statsMatchScope({ domain: 'lol', category: 'jungle' }, { domainId: 'lol', categoryId: 'top' }),
    false,
  )
  assert.equal(statsInPeriod(row, '2026-09-01', '2026-09-30'), true)
  assert.equal(statsInPeriod(row, '2026-12-01', '2026-12-31'), false)
})

test('les cartes à revoir sont séparées comme à l’enregistrement', () => {
  assert.deepEqual(reviewCardNames('Viego - Z, Nunu & Willump - Z'), ['Viego - Z', 'Nunu & Willump - Z'])
  assert.deepEqual(reviewCardNames(''), [])
})

test('une carte à revoir se retrouve par son nom, puis par le domaine du quizz', () => {
  const cards = [
    { id: 'a', name: 'Warwick - P', domain: 'lol', category: 'top' },
    { id: 'b', name: 'Warwick - P', domain: 'culture', category: 'jeux' },
    { id: 'c', name: 'Niue', domain: 'geo', category: 'drapeaux' },
  ]
  assert.equal(matchReviewCard('Warwick - P', cards, { domainId: 'lol' })?.id, 'a')
  assert.equal(matchReviewCard('Niue', cards, { domainId: 'geo', categoryId: 'drapeaux' })?.id, 'c')
  assert.equal(matchReviewCard('Absente', cards, { domainId: 'lol' }), null)
})

test('la courbe moyenne les quizz d’un même jour et trace une tendance', () => {
  const points = dailyScorePoints([
    { date: '2026-09-08T15:02:00', score: '10/10' },
    { date: '2026-09-08T08:36:00', score: '0/10' },
    { date: '2026-09-07T12:00:00', score: '5/10' },
    { date: '2026-09-16T09:00:00', score: 'incomplet' },
  ])
  assert.deepEqual(
    points.map((point) => point.day),
    ['2026-09-07', '2026-09-08'],
  )
  assert.equal(points[1].percent, 50)
  assert.equal(points[1].count, 2)
  const trend = scoreTrend([
    { percent: 40 },
    { percent: 60 },
    { percent: 80 },
  ])
  assert.equal(trend.start, 40)
  assert.equal(trend.end, 80)
  assert.equal(scoreTrend([{ percent: 50 }]), null)
})

test('le calendrier commence un lundi et un horodatage sans fuseau reste au même jour', () => {
  const cells = monthCells(2026, 8)
  assert.equal(cells[0].iso, '2026-08-31')
  assert.equal(cells[1].iso, '2026-09-01')
  assert.equal(cells[1].inMonth, true)
  assert.equal(statsLocalDate('2026-09-23T09:46:01.809'), '2026-09-23')
})
