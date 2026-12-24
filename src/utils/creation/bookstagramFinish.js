import { BOOKSTAGRAM_FINISH_EVENT } from '../../constants/creation/bookstagram.js'
import { didFinishCurrentReading } from './bookstagramReview.js'

export function offerBookstagramReview(book) {
  if (!book?.id || typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(BOOKSTAGRAM_FINISH_EVENT, { detail: { book } }))
}

export function offerBookstagramReviewIfFinished(before, after) {
  if (didFinishCurrentReading(before, after)) offerBookstagramReview(after)
}
