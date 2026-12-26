<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { APP_PAGE_IDS } from '../constants/common/appPages.js'
import { usePageDisplayLabel } from '../composables/usePageDisplayLabel.js'
import AppConfirmDialog from '../components/common/AppConfirmDialog.vue'
import BookstagramPreview from '../components/creation/BookstagramPreview.vue'
import BookstagramStars from '../components/creation/BookstagramStars.vue'
import { supabase } from '../lib/supabase.js'
import {
  deleteBookstagramReview,
  downloadBookstagramReview,
  getBookstagramTemplate,
  listBookstagramReviews,
  markBookstagramReviewPosted,
  saveBookstagramReview,
} from '../services/creation/bookstagram.js'
import {
  deleteBookstagramStory,
  downloadBookstagramStory,
  listBookstagramStories,
  listEligibleStoryMonths,
  markBookstagramStoryPosted,
  saveBookstagramStory,
} from '../services/creation/bookstagramStories.js'
import { getReadingBookWithCover, listReadingBooksWithCovers, updateReadingBook } from '../services/lecture/readingBooks.js'
import { bookToEditForm } from '../utils/lecture/readingBookForm.js'
import { resolveSessionUser } from '../utils/auth/sessionUser.js'
import {
  normalizeBookstagramRating,
  sortBookstagramReviews,
  validateBookstagramWords,
} from '../utils/creation/bookstagramReview.js'
import { sortBookstagramStories, STORY_MONTHS_EN, STORY_MONTHS_FR } from '../utils/creation/bookstagramStory.js'

const router = useRouter()
usePageDisplayLabel(APP_PAGE_IDS.CREATION, 'Bookstagram', { setDocumentTitle: true })

const userId = ref(null)
const loading = ref(true)
const error = ref('')
const template = ref({ backgroundStoragePath: null, backgroundUrl: null })
const reviews = ref([])
const stories = ref([])
const books = ref([])
const storyOpen = ref(false)
const storySaving = ref(false)
const storyError = ref('')
const storyMonths = ref([])
const storyMonthKey = ref('')
const storyCalendarYear = ref(new Date().getFullYear())
const storyBooks = ref([])
const storyViewer = ref(null)
const storySlide = ref(0)
const storyEditor = ref(null)
const pendingDeleteStory = ref(null)

const generateOpen = ref(false)
const generateSaving = ref(false)
const generateError = ref('')
const generateStep = ref('book')
const selectedBook = ref(null)
const bookQuery = ref('')
const generateForm = reactive({
  bookId: '',
  words: ['', '', ''],
  rating: null,
  dateEnd: '',
})
const generateCoverUrl = ref('')

const viewer = ref(null)
const editor = ref(null)
const editorSaving = ref(false)
const editorError = ref('')
const editorForm = reactive({
  words: ['', '', ''],
  rating: null,
  dateEnd: '',
})
const editorCoverUrl = ref('')
const editorBackgroundUrl = ref('')
const pendingDelete = ref(null)
const deleting = ref(false)

function normalizeBookSearch(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
}

const bookSearchQuery = computed(() => normalizeBookSearch(bookQuery.value))

const filteredBooks = computed(() => {
  const query = bookSearchQuery.value
  if (!query) return []
  const parts = query.split(/\s+/).filter(Boolean)
  return books.value
    .filter((book) => {
      const haystack = normalizeBookSearch(`${book.title ?? ''} ${book.author ?? ''}`)
      return parts.every((part) => haystack.includes(part))
    })
    .slice(0, 12)
})

const modalInset = ref(0)

function syncModalInset() {
  const content = document.querySelector('.app-content')
  modalInset.value = content ? Math.max(0, Math.round(content.getBoundingClientRect().left)) : 0
}

const missingRating = computed(() => normalizeBookstagramRating(selectedBook.value?.rating) == null)
const missingDate = computed(() => !String(selectedBook.value?.date_end ?? '').trim())
const needsDetails = computed(() => missingRating.value || missingDate.value)

async function refresh() {
  if (!userId.value) return
  loading.value = true
  error.value = ''
  storyError.value = ''
  try {
    const [nextTemplate, nextReviews, nextBooks, nextStories] = await Promise.all([
      getBookstagramTemplate(supabase, userId.value),
      listBookstagramReviews(supabase, userId.value),
      listReadingBooksWithCovers(supabase, userId.value),
      listBookstagramStories(supabase, userId.value).catch((err) => {
        storyError.value = err?.message || 'Impossible de charger les stories.'
        return []
      }),
    ])
    template.value = nextTemplate
    reviews.value = nextReviews
    books.value = nextBooks
    stories.value = nextStories
  } catch (err) {
    error.value = err?.message || 'Impossible de charger Bookstagram.'
  } finally {
    loading.value = false
  }
}

function openGenerate() {
  syncModalInset()
  generateForm.bookId = ''
  generateForm.words = ['', '', '']
  generateForm.rating = null
  generateForm.dateEnd = ''
  generateCoverUrl.value = ''
  generateError.value = ''
  generateStep.value = 'book'
  selectedBook.value = null
  bookQuery.value = ''
  generateOpen.value = true
}

async function chooseBook(book) {
  selectedBook.value = book
  generateForm.bookId = book.id
  generateForm.rating = normalizeBookstagramRating(book.rating)
  generateForm.dateEnd = String(book.date_end ?? '').slice(0, 10)
  generateCoverUrl.value = book.coverUrl || ''
  generateError.value = ''
  const existing = reviews.value.find((review) => review.book_id === book.id)
  generateForm.words = existing ? [...existing.words] : ['', '', '']
  generateStep.value = 'words'
  try {
    const fresh = await getReadingBookWithCover(supabase, userId.value, book.id)
    if (fresh) {
      selectedBook.value = fresh
      generateForm.rating = normalizeBookstagramRating(fresh.rating)
      generateForm.dateEnd = String(fresh.date_end ?? '').slice(0, 10)
      if (fresh.coverUrl) generateCoverUrl.value = fresh.coverUrl
    }
  } catch {
    /* l’aperçu garde la couverture déjà chargée */
  }
}

function continueFromWords() {
  const wordError = validateBookstagramWords(generateForm.words)
  if (wordError) {
    generateError.value = wordError
    return
  }
  generateError.value = ''
  if (needsDetails.value) {
    generateStep.value = 'details'
    return
  }
  void submitGenerate()
}

async function submitGenerate() {
  const wordError = validateBookstagramWords(generateForm.words)
  if (!generateForm.bookId) {
    generateError.value = 'Choisis un livre.'
    generateStep.value = 'book'
    return
  }
  if (wordError) {
    generateError.value = wordError
    generateStep.value = 'words'
    return
  }
  const rating = normalizeBookstagramRating(generateForm.rating)
  if (rating == null) {
    generateError.value = 'Indique une note.'
    generateStep.value = 'details'
    return
  }
  const dateEnd = String(generateForm.dateEnd || '').slice(0, 10)
  if (!dateEnd) {
    generateError.value = 'Indique la date de fin.'
    generateStep.value = 'details'
    return
  }
  generateSaving.value = true
  generateError.value = ''
  try {
    const book = selectedBook.value || books.value.find((item) => item.id === generateForm.bookId)
    if (book) {
      const payload = bookToEditForm(book)
      payload.rating = rating
      payload.dateEnd = dateEnd
      await updateReadingBook(supabase, userId.value, book.id, payload)
    }
    await saveBookstagramReview(supabase, userId.value, {
      bookId: generateForm.bookId,
      words: generateForm.words,
      rating,
      dateEnd,
    })
    generateOpen.value = false
    await refresh()
  } catch (err) {
    generateError.value = err?.message || 'Impossible de générer la revue.'
  } finally {
    generateSaving.value = false
  }
}

function openViewer(review) {
  syncModalInset()
  viewer.value = review
}

async function openEditor(review) {
  syncModalInset()
  editor.value = review
  editorForm.words = [...review.words]
  editorForm.rating = Number(review.rating)
  editorForm.dateEnd = String(review.date_end ?? '').slice(0, 10)
  editorError.value = ''
  editorCoverUrl.value = ''
  editorBackgroundUrl.value = template.value.backgroundUrl || ''
  if (review.book_id) {
    try {
      const book = await getReadingBookWithCover(supabase, userId.value, review.book_id)
      editorCoverUrl.value = book?.coverUrl || ''
    } catch {
      editorCoverUrl.value = ''
    }
  }
  if (review.background_storage_path) {
    const { data } = await supabase.storage
      .from('bookstagram')
      .createSignedUrl(review.background_storage_path, 3600)
    if (data?.signedUrl) editorBackgroundUrl.value = data.signedUrl
  } else {
    editorBackgroundUrl.value = ''
  }
}

async function submitEditor() {
  if (!editor.value) return
  const wordError = validateBookstagramWords(editorForm.words)
  if (wordError) {
    editorError.value = wordError
    return
  }
  const rating = normalizeBookstagramRating(editorForm.rating)
  if (rating == null) {
    editorError.value = 'Indique une note.'
    return
  }
  editorSaving.value = true
  editorError.value = ''
  try {
    if (editor.value.book_id) {
      const book = books.value.find((item) => item.id === editor.value.book_id)
      if (book) {
        const payload = bookToEditForm(book)
        payload.rating = rating
        payload.dateEnd = editorForm.dateEnd
        await updateReadingBook(supabase, userId.value, book.id, payload)
      }
    }
    await saveBookstagramReview(supabase, userId.value, {
      reviewId: editor.value.id,
      bookId: editor.value.book_id,
      words: editorForm.words,
      rating,
      dateEnd: editorForm.dateEnd,
      backgroundStoragePath: editor.value.background_storage_path,
    })
    editor.value = null
    await refresh()
  } catch (err) {
    editorError.value = err?.message || 'Impossible de modifier la revue.'
  } finally {
    editorSaving.value = false
  }
}

function reviewTitle(review) {
  return books.value.find((book) => book.id === review?.book_id)?.title || 'Livre'
}

async function downloadReview(review) {
  try {
    await downloadBookstagramReview(review, reviewTitle(review))
  } catch (err) {
    error.value = err?.message || 'Téléchargement impossible.'
  }
}

async function markPosted(review) {
  try {
    const updated = await markBookstagramReviewPosted(supabase, userId.value, review.id)
    reviews.value = sortBookstagramReviews(
      reviews.value.map((item) => (item.id === updated.id ? updated : item)),
    )
    if (viewer.value?.id === updated.id) viewer.value = updated
  } catch (err) {
    error.value = err?.message || 'Impossible de marquer la revue comme postée.'
  }
}

function storyMonthLabel(year, month) {
  const name = STORY_MONTHS_EN[month - 1] || ''
  return `${name} ${year}`.trim()
}

async function openStoryGenerate() {
  if (!userId.value) {
    error.value = 'Connecte-toi pour générer la story du mois.'
    return
  }
  syncModalInset()
  storyOpen.value = true
  storyError.value = ''
  storyMonthKey.value = ''
  storyCalendarYear.value = new Date().getFullYear()
  storyBooks.value = []
  try {
    storyMonths.value = await listEligibleStoryMonths(supabase, userId.value)
    const latest = storyMonths.value[0]
    if (latest) storyCalendarYear.value = latest.year
    if (!storyMonths.value.length) storyError.value = 'Aucun mois avec des pages, des livres lus ou des livres terminés.'
  } catch (err) {
    storyError.value = err?.message || 'Impossible de lire l’historique de lecture.'
  }
}

const storyMonthCells = computed(() =>
  STORY_MONTHS_FR.map((name, index) => {
    const month = index + 1
    const key = `${storyCalendarYear.value}-${month}`
    const eligible = storyMonths.value.find((item) => item.year === storyCalendarYear.value && item.month === month)
    return {
      month,
      key,
      label: `${name.charAt(0).toUpperCase()}${name.slice(1)}`,
      eligible: Boolean(eligible),
      pagesTotal: eligible?.pagesTotal ?? 0,
      selected: storyMonthKey.value === key,
    }
  }),
)

function shiftStoryYear(delta) {
  storyCalendarYear.value += delta
}

function chooseStoryMonth(cell) {
  if (!cell?.eligible) return
  storyMonthKey.value = cell.key
  const selected = storyMonths.value.find((item) => `${item.year}-${item.month}` === cell.key)
  storyBooks.value = (selected?.books ?? []).map((book) => ({ ...book, audiobook: false }))
  storyError.value = ''
}

async function submitStory() {
  const selected = storyMonths.value.find((item) => `${item.year}-${item.month}` === storyMonthKey.value)
  if (!selected) {
    storyError.value = 'Choisis un mois.'
    return
  }
  storySaving.value = true
  storyError.value = ''
  try {
    await saveBookstagramStory(supabase, userId.value, {
      year: selected.year,
      month: selected.month,
      books: storyBooks.value,
    })
    storyOpen.value = false
    await refresh()
  } catch (err) {
    storyError.value = err?.message || 'Impossible de générer la story.'
  } finally {
    storySaving.value = false
  }
}

function openStoryViewer(story) {
  syncModalInset()
  storyViewer.value = story
  storySlide.value = 0
}

function openStoryEditor(story) {
  syncModalInset()
  storyEditor.value = {
    ...story,
    books: (story.books ?? []).map((book) => ({ ...book })),
  }
}

async function submitStoryEditor() {
  if (!storyEditor.value) return
  storySaving.value = true
  storyError.value = ''
  try {
    await saveBookstagramStory(supabase, userId.value, {
      year: storyEditor.value.year,
      month: storyEditor.value.month,
      books: storyEditor.value.books,
    })
    storyEditor.value = null
    await refresh()
  } catch (err) {
    storyError.value = err?.message || 'Impossible de modifier la story.'
  } finally {
    storySaving.value = false
  }
}

async function downloadStory(story) {
  try {
    await downloadBookstagramStory(story)
  } catch (err) {
    error.value = err?.message || 'Téléchargement impossible.'
  }
}

async function markStoryPosted(story) {
  try {
    const updated = await markBookstagramStoryPosted(supabase, userId.value, story.id)
    stories.value = sortBookstagramStories(
      stories.value.map((item) => (item.id === updated.id ? updated : item)),
    )
  } catch (err) {
    error.value = err?.message || 'Impossible de marquer la story comme postée.'
  }
}

async function confirmDeleteStory() {
  const story = pendingDeleteStory.value
  if (!story || deleting.value) return
  deleting.value = true
  try {
    await deleteBookstagramStory(supabase, userId.value, story.id)
    stories.value = stories.value.filter((item) => item.id !== story.id)
    if (storyViewer.value?.id === story.id) storyViewer.value = null
    if (storyEditor.value?.id === story.id) storyEditor.value = null
    pendingDeleteStory.value = null
  } catch (err) {
    error.value = err?.message || 'Impossible de supprimer la story.'
  } finally {
    deleting.value = false
  }
}

function askDelete(review) {
  pendingDelete.value = review
}

async function confirmDelete() {
  const review = pendingDelete.value
  if (!review || deleting.value) return
  deleting.value = true
  error.value = ''
  try {
    await deleteBookstagramReview(supabase, userId.value, review.id)
    reviews.value = reviews.value.filter((item) => item.id !== review.id)
    if (viewer.value?.id === review.id) viewer.value = null
    if (editor.value?.id === review.id) editor.value = null
    pendingDelete.value = null
  } catch (err) {
    error.value = err?.message || 'Impossible de supprimer la revue.'
  } finally {
    deleting.value = false
  }
}

onMounted(async () => {
  const user = await resolveSessionUser()
  userId.value = user?.id || null
  if (!userId.value) {
    loading.value = false
    return
  }
  await refresh()
})
</script>

<template>
  <div class="bs-page">
    <header class="bs-header">
      <button type="button" class="bs-back" @click="router.push({ name: 'creation' })">← Création</button>
      <h1>Bookstagram</h1>
      <p>Revues et stories Instagram, à partir de ta bibliothèque et du tracker Lecture.</p>
      <div class="bs-actions">
        <button type="button" class="bs-btn" @click="router.push({ name: 'bookstagram-template' })">
          Modifier la template
        </button>
        <button type="button" class="bs-btn bs-btn--primary" @click="openGenerate">Générer une revue</button>
        <button type="button" class="bs-btn bs-btn--primary" @click="openStoryGenerate">Générer la story du mois</button>
      </div>
    </header>

    <p v-if="!userId" class="bs-hint">Connecte-toi pour retrouver tes revues.</p>
    <p v-else-if="loading" class="bs-hint">Chargement…</p>
    <p v-else-if="error" class="bs-error" role="alert">{{ error }}</p>
    <p v-else-if="storyError" class="bs-error" role="alert">{{ storyError }}</p>
    <section v-if="userId && !loading && stories.length" class="bs-mosaic" aria-label="Stories enregistrées">
      <article v-for="story in stories" :key="story.id" class="bs-tile bs-tile--story">
        <button type="button" class="bs-tile__image" @click="openStoryViewer(story)">
          <img :src="story.imageUrl" :alt="storyMonthLabel(story.year, story.month)" />
        </button>
        <div class="bs-tile__bar">
          <span class="bs-tile__posted">{{ storyMonthLabel(story.year, story.month) }}</span>
          <span v-if="story.posted_at" class="bs-tile__posted">Postée</span>
          <div class="bs-tile__icons">
            <button type="button" class="bs-icon" title="Modifier" aria-label="Modifier la story" @click="openStoryEditor(story)">✎</button>
            <button type="button" class="bs-icon" title="Télécharger" aria-label="Télécharger la story" @click="downloadStory(story)">↓</button>
            <button type="button" class="bs-icon" title="Supprimer" aria-label="Supprimer la story" @click="pendingDeleteStory = story">×</button>
            <button
              v-if="!story.posted_at"
              type="button"
              class="bs-icon"
              title="Marquer comme postée"
              aria-label="Marquer la story comme postée"
              @click="markStoryPosted(story)"
            >
              ✓
            </button>
          </div>
        </div>
      </article>
    </section>

    <p v-if="userId && !loading && !error && !reviews.length && !stories.length" class="bs-hint">
      Aucune revue ni story pour l’instant.
    </p>
    <p v-else-if="userId && !loading && !error && !reviews.length" class="bs-hint">Aucune revue pour l’instant.</p>

    <section v-if="userId && !loading && !error && reviews.length" class="bs-mosaic" aria-label="Revues enregistrées">
      <article v-for="review in reviews" :key="review.id" class="bs-tile">
        <button type="button" class="bs-tile__image" @click="openViewer(review)">
          <img :src="review.imageUrl" :alt="review.words.join(' · ')" />
        </button>
        <div class="bs-tile__bar">
          <span v-if="review.posted_at" class="bs-tile__posted">Postée</span>
          <div class="bs-tile__icons">
            <button type="button" class="bs-icon" title="Modifier" aria-label="Modifier la revue" @click="openEditor(review)">
              ✎
            </button>
            <button type="button" class="bs-icon" title="Télécharger" aria-label="Télécharger la revue" @click="downloadReview(review)">
              ↓
            </button>
            <button type="button" class="bs-icon" title="Supprimer" aria-label="Supprimer la revue" @click="askDelete(review)">
              ×
            </button>
            <button
              v-if="!review.posted_at"
              type="button"
              class="bs-icon"
              title="Marquer comme postée"
              aria-label="Marquer comme postée"
              @click="markPosted(review)"
            >
              ✓
            </button>
          </div>
        </div>
      </article>
    </section>

    <Teleport to="body">
    <div
      v-if="generateOpen"
      class="bs-modal"
      :style="{ left: `${modalInset}px` }"
      role="dialog"
      aria-modal="true"
      aria-label="Générer une revue"
    >
      <div class="bs-modal__overlay" @click="generateOpen = false" />
      <form class="bs-modal__card" @submit.prevent="generateStep === 'words' ? continueFromWords() : generateStep === 'details' ? submitGenerate() : null">
        <h2>Générer une revue</h2>

        <template v-if="generateStep === 'book'">
          <input v-model="bookQuery" type="search" placeholder="Chercher un livre" aria-label="Chercher un livre" />
          <ul v-if="bookSearchQuery && filteredBooks.length" class="bs-books">
            <li v-for="book in filteredBooks" :key="book.id">
              <button type="button" @click="chooseBook(book)">
                {{ book.title }}
                <span v-if="book.author"> — {{ book.author }}</span>
              </button>
            </li>
          </ul>
          <p v-else-if="bookSearchQuery" class="bs-modal__empty">Aucun livre ne correspond.</p>
        </template>

        <template v-else-if="generateStep === 'words'">
          <p class="bs-modal__book">{{ selectedBook?.title }}</p>
          <div class="bs-words">
            <input v-model="generateForm.words[0]" maxlength="40" placeholder="Mot 1" />
            <input v-model="generateForm.words[1]" maxlength="40" placeholder="Mot 2" />
            <input v-model="generateForm.words[2]" maxlength="40" placeholder="Mot 3" />
          </div>
        </template>

        <template v-else>
          <p class="bs-modal__book">{{ selectedBook?.title }}</p>
          <label v-if="missingDate">
            Date de fin
            <input v-model="generateForm.dateEnd" type="date" />
          </label>
          <BookstagramStars v-if="missingRating" v-model="generateForm.rating" />
        </template>

        <p v-if="generateError" class="bs-error" role="alert">{{ generateError }}</p>
        <div class="bs-modal__actions">
          <button
            v-if="generateStep !== 'book'"
            type="button"
            class="bs-btn"
            @click="generateStep = generateStep === 'details' ? 'words' : 'book'"
          >
            Retour
          </button>
          <button type="button" class="bs-btn" @click="generateOpen = false">Annuler</button>
          <button
            v-if="generateStep === 'words'"
            type="submit"
            class="bs-btn bs-btn--primary"
            :disabled="generateSaving"
          >
            {{ needsDetails ? 'Continuer' : generateSaving ? 'Génération…' : 'Générer' }}
          </button>
          <button
            v-else-if="generateStep === 'details'"
            type="submit"
            class="bs-btn bs-btn--primary"
            :disabled="generateSaving"
          >
            {{ generateSaving ? 'Génération…' : 'Générer' }}
          </button>
        </div>
      </form>
    </div>
    </Teleport>

    <Teleport to="body">
    <div
      v-if="viewer"
      class="bs-modal"
      :style="{ left: `${modalInset}px` }"
      role="dialog"
      aria-modal="true"
      aria-label="Revue en grand"
    >
      <div class="bs-modal__overlay" @click="viewer = null" />
      <div class="bs-modal__card bs-modal__card--viewer">
        <img :src="viewer.imageUrl" :alt="viewer.words.join(' · ')" />
        <div class="bs-modal__actions">
          <button type="button" class="bs-btn" @click="downloadReview(viewer)">Télécharger le PNG</button>
          <button v-if="!viewer.posted_at" type="button" class="bs-btn" @click="markPosted(viewer)">
            Marquer comme postée
          </button>
          <button type="button" class="bs-btn" @click="viewer = null">Fermer</button>
        </div>
      </div>
    </div>
    </Teleport>

    <Teleport to="body">
    <div
      v-if="editor"
      class="bs-modal"
      :style="{ left: `${modalInset}px` }"
      role="dialog"
      aria-modal="true"
      aria-label="Modifier la revue"
    >
      <div class="bs-modal__overlay" @click="editor = null" />
      <form class="bs-modal__card" @submit.prevent="submitEditor">
        <h2>Modifier la revue</h2>
        <div class="bs-words">
          <input v-model="editorForm.words[0]" maxlength="40" />
          <input v-model="editorForm.words[1]" maxlength="40" />
          <input v-model="editorForm.words[2]" maxlength="40" />
        </div>
        <label>
          Date de fin
          <input v-model="editorForm.dateEnd" type="date" />
        </label>
        <BookstagramStars v-model="editorForm.rating" />
        <BookstagramPreview
          :background-url="editorBackgroundUrl"
          :cover-url="editorCoverUrl"
          :words="editorForm.words"
          :rating="editorForm.rating"
          :date-end="editorForm.dateEnd"
        />
        <p v-if="editorError" class="bs-error" role="alert">{{ editorError }}</p>
        <div class="bs-modal__actions">
          <button type="button" class="bs-btn" @click="editor = null">Annuler</button>
          <button type="submit" class="bs-btn bs-btn--primary" :disabled="editorSaving">
            {{ editorSaving ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
        </div>
      </form>
    </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="storyOpen"
        class="bs-modal"
        :style="{ left: `${modalInset}px` }"
        role="dialog"
        aria-modal="true"
        aria-label="Générer la story du mois"
      >
        <div class="bs-modal__overlay" @click="storyOpen = false" />
        <form class="bs-modal__card" @submit.prevent="submitStory">
          <h2>Générer la story du mois</h2>
          <div class="bs-story-calendar">
            <div class="bs-story-calendar__nav">
              <button type="button" class="bs-btn" @click="shiftStoryYear(-1)">←</button>
              <strong>{{ storyCalendarYear }}</strong>
              <button type="button" class="bs-btn" @click="shiftStoryYear(1)">→</button>
            </div>
            <div class="bs-story-calendar__grid">
              <button
                v-for="cell in storyMonthCells"
                :key="cell.key"
                type="button"
                class="bs-story-calendar__month"
                :class="{ 'is-selected': cell.selected, 'is-disabled': !cell.eligible }"
                :disabled="!cell.eligible"
                @click="chooseStoryMonth(cell)"
              >
                <span>{{ cell.label }}</span>
                <small v-if="cell.eligible">{{ cell.pagesTotal }} pages</small>
              </button>
            </div>
          </div>
          <ul v-if="storyBooks.length" class="bs-story-books">
            <li v-for="book in storyBooks" :key="book.bookId || book.title">
              <span>{{ book.title }}</span>
              <label>
                <input v-model="book.audiobook" type="checkbox" />
                Audiobook
              </label>
            </li>
          </ul>
          <p v-if="storyError" class="bs-error" role="alert">{{ storyError }}</p>
          <div class="bs-modal__actions">
            <button type="button" class="bs-btn" @click="storyOpen = false">Annuler</button>
            <button type="submit" class="bs-btn bs-btn--primary" :disabled="storySaving || !storyMonthKey">
              {{ storySaving ? 'Génération…' : 'Générer' }}
            </button>
          </div>
        </form>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="storyViewer"
        class="bs-modal"
        :style="{ left: `${modalInset}px` }"
        role="dialog"
        aria-modal="true"
        aria-label="Story"
      >
        <div class="bs-modal__overlay" @click="storyViewer = null" />
        <div class="bs-modal__card bs-modal__card--viewer">
          <img :src="storyViewer.imageUrls[storySlide] || storyViewer.imageUrl" :alt="storyMonthLabel(storyViewer.year, storyViewer.month)" />
          <div v-if="storyViewer.imageUrls.length > 1" class="bs-modal__actions">
            <button type="button" class="bs-btn" :disabled="storySlide === 0" @click="storySlide -= 1">Précédente</button>
            <button
              type="button"
              class="bs-btn"
              :disabled="storySlide >= storyViewer.imageUrls.length - 1"
              @click="storySlide += 1"
            >
              Suivante
            </button>
          </div>
          <button type="button" class="bs-btn" @click="storyViewer = null">Fermer</button>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div
        v-if="storyEditor"
        class="bs-modal"
        :style="{ left: `${modalInset}px` }"
        role="dialog"
        aria-modal="true"
        aria-label="Modifier la story"
      >
        <div class="bs-modal__overlay" @click="storyEditor = null" />
        <form class="bs-modal__card" @submit.prevent="submitStoryEditor">
          <h2>Modifier la story</h2>
          <ul class="bs-story-books">
            <li v-for="book in storyEditor.books" :key="book.bookId || book.title">
              <span>{{ book.title }}</span>
              <label>
                <input v-model="book.audiobook" type="checkbox" />
                Audiobook
              </label>
            </li>
          </ul>
          <p v-if="storyError" class="bs-error" role="alert">{{ storyError }}</p>
          <div class="bs-modal__actions">
            <button type="button" class="bs-btn" @click="storyEditor = null">Annuler</button>
            <button type="submit" class="bs-btn bs-btn--primary" :disabled="storySaving">
              {{ storySaving ? 'Enregistrement…' : 'Enregistrer' }}
            </button>
          </div>
        </form>
      </div>
    </Teleport>

    <AppConfirmDialog
      :open="Boolean(pendingDelete)"
      title="Supprimer la revue"
      message="Cette revue sera supprimée de la galerie."
      confirm-label="Supprimer"
      danger
      @confirm="confirmDelete"
      @cancel="pendingDelete = null"
    />
    <AppConfirmDialog
      :open="Boolean(pendingDeleteStory)"
      title="Supprimer la story"
      message="Cette story sera supprimée de la galerie."
      confirm-label="Supprimer"
      danger
      @confirm="confirmDeleteStory"
      @cancel="pendingDeleteStory = null"
    />
  </div>
</template>

<style scoped>
.bs-page {
  flex: 1;
  width: 100%;
  padding: 1.5rem 1.25rem 3rem;
  box-sizing: border-box;
}
.bs-header {
  text-align: center;
  margin-bottom: 1.25rem;
}
.bs-back {
  border: 0;
  background: transparent;
  color: #6c757d;
  cursor: pointer;
  font: inherit;
}
.bs-header h1 {
  margin: 0.35rem 0 0;
  color: #2c3e50;
}
.bs-header p,
.bs-hint {
  color: #6c757d;
}
.bs-actions,
.bs-modal__actions {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.55rem;
  margin-top: 0.9rem;
}
.bs-btn {
  border: 1px solid rgba(173, 129, 190, 0.5);
  background: #fff;
  color: #5a3480;
  border-radius: 999px;
  padding: 0.5rem 0.95rem;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}
.bs-btn--primary {
  background: #ad81be;
  border-color: #ad81be;
  color: #fff;
}
.bs-modal__book {
  margin: 0 0 0.7rem;
  font-weight: 700;
  color: #5a3480;
}
.bs-modal__empty {
  margin: 0.65rem 0 0;
  color: #6c757d;
  font-size: 0.9rem;
}
.bs-error {
  color: #9b2c2c;
}
.bs-mosaic {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 11.5rem), 1fr));
  gap: 0.85rem;
}
.bs-tile {
  background: rgba(255, 255, 255, 0.7);
  border-radius: 14px;
  overflow: hidden;
  border: 1px solid rgba(213, 181, 234, 0.35);
}
.bs-tile__image {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: #fff;
  cursor: pointer;
}
.bs-tile__image img {
  display: block;
  width: 100%;
  height: auto;
}
.bs-tile__bar {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.25rem;
  padding: 0.4rem 0.45rem 0.5rem;
}
.bs-tile__icons {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.3rem;
}
.bs-tile__posted {
  font-size: 0.75rem;
  color: #5a3480;
  font-weight: 700;
}
.bs-icon {
  width: 1.8rem;
  height: 1.8rem;
  border: 0;
  border-radius: 999px;
  background: rgba(173, 129, 190, 0.16);
  cursor: pointer;
}
.bs-modal {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 90;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  box-sizing: border-box;
}
.bs-modal__overlay {
  position: absolute;
  inset: 0;
  background: rgba(28, 22, 40, 0.45);
}
.bs-modal__card {
  position: relative;
  width: min(100%, 28rem);
  max-height: calc(100vh - 2rem);
  overflow: auto;
  padding: 1rem;
  border-radius: 16px;
  background: #fff;
}
.bs-modal__card--wide,
.bs-modal__card--viewer {
  width: min(100%, 34rem);
}
.bs-modal__card--viewer img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 12px;
}
.bs-modal__card h2 {
  margin: 0 0 0.5rem;
}
.bs-modal__card input[type='search'],
.bs-modal__card input[type='date'],
.bs-words input {
  width: 100%;
  box-sizing: border-box;
  margin-top: 0.35rem;
  padding: 0.45rem 0.6rem;
  border: 1px solid rgba(173, 129, 190, 0.4);
  border-radius: 10px;
  font: inherit;
}
.bs-words {
  display: grid;
  gap: 0.4rem;
  margin: 0.7rem 0;
}
.bs-books {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
  max-height: 10rem;
  overflow: auto;
}
.bs-books button {
  width: 100%;
  text-align: left;
  border: 0;
  border-radius: 8px;
  background: transparent;
  padding: 0.4rem 0.5rem;
  cursor: pointer;
  font: inherit;
}
.bs-books button:hover,
.bs-books button:focus-visible {
  background: rgba(173, 129, 190, 0.18);
  color: #5a3480;
}
.bs-books button.is-selected {
  color: #5a3480;
  font-weight: 700;
}
.bs-file {
  display: grid;
  gap: 0.35rem;
  margin-top: 0.8rem;
}
.bs-story-books {
  list-style: none;
  margin: 0.7rem 0;
  padding: 0;
  display: grid;
  gap: 0.4rem;
}
.bs-story-books li {
  display: flex;
  justify-content: space-between;
  gap: 0.6rem;
  align-items: center;
}
.bs-story-calendar {
  margin: 0.4rem 0 0.7rem;
}
.bs-story-calendar__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-bottom: 0.55rem;
}
.bs-story-calendar__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
}
.bs-story-calendar__month {
  display: grid;
  gap: 0.1rem;
  justify-items: center;
  border: 1px solid rgba(173, 129, 190, 0.35);
  border-radius: 12px;
  background: #fff;
  color: #5a3480;
  padding: 0.45rem 0.3rem;
  font: inherit;
  cursor: pointer;
}
.bs-story-calendar__month small {
  color: #6c757d;
  font-size: 0.72rem;
}
.bs-story-calendar__month.is-selected {
  background: #ad81be;
  border-color: #ad81be;
  color: #fff;
}
.bs-story-calendar__month.is-selected small {
  color: #fff;
}
.bs-story-calendar__month.is-disabled {
  opacity: 0.38;
  cursor: default;
}
@media (prefers-color-scheme: dark) {
  .bs-header h1 {
    color: #f0e8f8;
  }
  .bs-btn {
    color: #f0e8f8;
  }
  .bs-btn--primary {
    color: #fff;
  }
  .bs-header p,
  .bs-hint,
  .bs-back {
    color: #adb5bd;
  }
  .bs-btn,
  .bs-tile,
  .bs-modal__card,
  .bs-story-calendar__month {
    background: #241c30;
    color: #f0e8f8;
  }
  .bs-story-calendar__month.is-selected {
    background: #ad81be;
    color: #fff;
  }
  .bs-modal__card input {
    background: #1a1724;
    color: #f0e8f8;
  }
  .bs-books button:hover,
  .bs-books button:focus-visible {
    background: rgba(173, 129, 190, 0.28);
    color: #f0e8f8;
  }
}
</style>
