import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bookstagramWordsLine,
  didFinishCurrentReading,
  formatBookstagramDate,
  bookstagramDownloadName,
  isPostedReviewExpired,
  normalizeBookstagramRating,
  sortBookstagramReviews,
  validateBookstagramWords,
} from './bookstagramReview.js'

test('formats an end date as JJ/MM/AAAA', () => {
  assert.equal(formatBookstagramDate('2026-08-29'), '29/08/2026')
  assert.equal(formatBookstagramDate(''), '')
})

test('joins the three words with a middle dot', () => {
  assert.equal(bookstagramWordsLine(['Survival', 'Identity', 'Throne']), 'Survival · Identity · Throne')
  assert.equal(validateBookstagramWords(['Survival', '', 'Throne']), 'Indique les 3 mots en anglais.')
  assert.equal(validateBookstagramWords(['Survival', 'Identity', 'Throne']), '')
})

test('accepts half-star ratings', () => {
  assert.equal(normalizeBookstagramRating(4.5), 4.5)
  assert.equal(normalizeBookstagramRating(0), null)
  assert.equal(normalizeBookstagramRating(5.5), null)
})

test('detects a finished current reading', () => {
  assert.equal(
    didFinishCurrentReading(
      { collection: 'En cours', date_start: '2026-08-01', date_end: null },
      { collection: 'Terminé', date_start: '2026-08-01', date_end: '2026-08-29' },
    ),
    true,
  )
  assert.equal(
    didFinishCurrentReading(
      { collection: 'En cours', date_start: '2026-08-01', date_end: null },
      { collection: 'En cours', date_start: '2026-08-01', date_end: '2026-08-29' },
    ),
    true,
  )
  assert.equal(
    didFinishCurrentReading(
      { collection: 'Terminé', date_end: '2026-08-29' },
      { collection: 'Terminé', date_end: '2026-08-30' },
    ),
    false,
  )
})

test('sorts unposted reviews by end date, with posted reviews last', () => {
  const sorted = sortBookstagramReviews([
    { id: 'posted', date_end: '2026-01-01', posted_at: '2026-02-01T00:00:00.000Z' },
    { id: 'later', date_end: '2026-08-29', posted_at: null },
    { id: 'first', date_end: '2026-03-02', posted_at: null },
  ])
  assert.deepEqual(
    sorted.map((review) => review.id),
    ['first', 'later', 'posted'],
  )
})

test('names the download after the book title', () => {
  assert.equal(bookstagramDownloadName('Immortal Longings'), 'Review - Immortal Longings.png')
  assert.equal(bookstagramDownloadName('A/B'), 'Review - A B.png')
})

test('expires a posted review after 7 days', () => {
  const posted = '2026-12-01T10:00:00.000Z'
  assert.equal(isPostedReviewExpired(posted, Date.parse('2026-12-08T10:00:00.000Z')), true)
  assert.equal(isPostedReviewExpired(posted, Date.parse('2026-12-07T10:00:00.000Z')), false)
  assert.equal(isPostedReviewExpired(null, Date.now()), false)
})
