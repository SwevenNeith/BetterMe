import assert from 'node:assert/strict'
import test from 'node:test'
import {
  bookFinishedDuringMonth,
  collectMonthReading,
  isStoryMonthAllowed,
  previousMonth,
  shouldAutoGenerateStory,
  sortBookstagramStories,
  sortStoryBooks,
  splitStorySlides,
  storyStarCenters,
  storyNotificationBody,
  storyTitleLines,
} from './bookstagramStory.js'

test('uses the previous month, including January', () => {
  assert.deepEqual(previousMonth(new Date(2027, 0, 1)), { year: 2026, month: 12 })
  assert.deepEqual(previousMonth(new Date(2026, 10, 1)), { year: 2026, month: 10 })
})

test('keeps the month in the title and allows editing the rest', () => {
  assert.deepEqual(storyTitleLines('What I devoured in', '🐉', 2026, 11), {
    prefix: 'What I devoured in',
    period: 'November 2026 🐉',
  })
})

test('auto-generates only on the first day from 10:00', () => {
  assert.equal(shouldAutoGenerateStory(new Date(2026, 11, 1, 9, 59)), false)
  assert.equal(shouldAutoGenerateStory(new Date(2026, 11, 1, 10, 0)), true)
  assert.equal(shouldAutoGenerateStory(new Date(2026, 11, 26, 20, 0)), false)
})

test('refuses a future month and names the notification in French', () => {
  assert.equal(isStoryMonthAllowed(2027, 2, new Date(2026, 11, 26)), false)
  assert.equal(isStoryMonthAllowed(2026, 12, new Date(2026, 11, 26)), true)
  assert.equal(
    storyNotificationBody(11),
    'La story des pages lues du mois de novembre est prête à être postée',
  )
})

test('marks a book finished only when its end date is within the month', () => {
  assert.equal(bookFinishedDuringMonth({ date_end: '2026-11-20' }, 2026, 11), true)
  assert.equal(bookFinishedDuringMonth({ date_end: '2026-12-02' }, 2026, 11), false)
  assert.equal(bookFinishedDuringMonth({ date_end: '2026-10-30' }, 2026, 11), false)
})

test('adds finished library books even when the habit tracker has no pages', () => {
  const result = collectMonthReading({
    habits: [{ id: 'h1', nom: 'Lecture' }],
    logsByHabit: { h1: [] },
    books: [
      {
        id: 'audio-1',
        title: 'Blood Over Bright Haven',
        collection: 'Terminé',
        date_end: '2026-10-12',
        rating: 3.5,
      },
      {
        id: 'later',
        title: 'Autre livre',
        collection: 'Terminé',
        date_end: '2026-11-02',
        rating: 4,
      },
    ],
    year: 2026,
    month: 10,
  })
  assert.equal(result.pagesTotal, 0)
  assert.equal(result.books.length, 1)
  assert.equal(result.books[0].title, 'Blood Over Bright Haven')
  assert.equal(result.books[0].finished, true)
  assert.equal(result.books[0].rating, 3.5)
})

test('collects pages and books from the reading habit', () => {
  const result = collectMonthReading({
    habits: [{ id: 'h1', nom: 'Lecture' }],
    logsByHabit: {
      h1: [
        {
          valeur: 40,
          details: '<!-- betterme-reading-meta:[{"bookId":"b1","title":"Dune","startPage":1,"endPage":40}] -->',
        },
      ],
    },
    books: [{ id: 'b1', title: 'Dune', date_end: '2026-11-30', rating: 4 }],
    year: 2026,
    month: 11,
  })
  assert.equal(result.pagesTotal, 40)
  assert.equal(result.books.length, 1)
  assert.equal(result.books[0].finished, true)
  assert.equal(result.books[0].rating, 4)
})

test('centers only the earned stars under the cover', () => {
  const centers = storyStarCenters(3, 200)
  assert.equal(centers.length, 3)
  assert.equal((centers[0] + centers[2]) / 2, 200)
})

test('orders finished books by end date, then current reads', () => {
  const ordered = sortStoryBooks([
    { title: 'Eyes of Kings', finished: false, readOrder: 1 },
    { title: 'A Single Thread', finished: true, dateEnd: '2026-12-20', readOrder: 3 },
    { title: 'Hunger Games', finished: true, dateEnd: '2026-12-12', readOrder: 4 },
    { title: 'Vilest Things', finished: true, dateEnd: '2026-12-04', readOrder: 2 },
  ])
  assert.deepEqual(
    ordered.map((book) => book.title),
    ['Vilest Things', 'Hunger Games', 'A Single Thread', 'Eyes of Kings'],
  )
})

test('splits more than six books into slides and keeps posted stories last', () => {
  assert.equal(splitStorySlides([1, 2, 3, 4, 5, 6, 7]).length, 2)
  const sorted = sortBookstagramStories([
    { id: 'posted', year: 2026, month: 1, posted_at: '2026-02-01' },
    { id: 'later', year: 2026, month: 11, posted_at: null },
    { id: 'first', year: 2026, month: 9, posted_at: null },
  ])
  assert.deepEqual(
    sorted.map((story) => story.id),
    ['first', 'later', 'posted'],
  )
})
