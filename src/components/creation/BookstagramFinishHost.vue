<script setup>
import { onMounted, onUnmounted, reactive, ref } from 'vue'
import BookstagramStars from './BookstagramStars.vue'
import { BOOKSTAGRAM_FINISH_EVENT } from '../../constants/creation/bookstagram.js'
import { supabase } from '../../lib/supabase.js'
import { saveBookstagramReview } from '../../services/creation/bookstagram.js'
import { getReadingBookWithCover, updateReadingBook } from '../../services/lecture/readingBooks.js'
import { bookToEditForm } from '../../utils/lecture/readingBookForm.js'
import { resolveSessionUser } from '../../utils/auth/sessionUser.js'
import { getLocalTodayISO } from '../../services/common/scheduledReminders.js'
import {
  normalizeBookstagramRating,
  validateBookstagramWords,
} from '../../utils/creation/bookstagramReview.js'

const open = ref(false)
const modalInset = ref(0)

function syncModalInset() {
  const content = document.querySelector('.app-content')
  modalInset.value = content ? Math.max(0, Math.round(content.getBoundingClientRect().left)) : 0
}
const saving = ref(false)
const error = ref('')
const book = ref(null)
const form = reactive({
  words: ['', '', ''],
  rating: null,
})

function resetForm(nextBook) {
  form.words = ['', '', '']
  form.rating = normalizeBookstagramRating(nextBook?.rating)
  error.value = ''
}

async function onFinish(event) {
  const incoming = event?.detail?.book
  if (!incoming?.id) return
  const user = await resolveSessionUser()
  if (!user?.id) return
  try {
    book.value = (await getReadingBookWithCover(supabase, user.id, incoming.id)) || incoming
  } catch {
    book.value = incoming
  }
  resetForm(book.value)
  syncModalInset()
  open.value = true
}

function close() {
  if (saving.value) return
  open.value = false
}

async function submit() {
  const wordError = validateBookstagramWords(form.words)
  if (wordError) {
    error.value = wordError
    return
  }
  const rating = normalizeBookstagramRating(form.rating)
  if (rating == null) {
    error.value = 'Indique une note.'
    return
  }
  const user = await resolveSessionUser()
  if (!user?.id || !book.value?.id) return

  saving.value = true
  error.value = ''
  try {
    const dateEnd = String(book.value.date_end ?? '').trim().slice(0, 10) || getLocalTodayISO()
    const payload = bookToEditForm(book.value)
    payload.rating = rating
    if (!String(payload.dateEnd ?? '').trim()) payload.dateEnd = dateEnd
    const updated = await updateReadingBook(supabase, user.id, book.value.id, payload)
    await saveBookstagramReview(supabase, user.id, {
      bookId: updated.id,
      words: form.words,
      rating,
      dateEnd: String(updated.date_end ?? dateEnd).slice(0, 10),
    })
    open.value = false
  } catch (err) {
    error.value = err?.message || 'Impossible de créer la revue.'
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  window.addEventListener(BOOKSTAGRAM_FINISH_EVENT, onFinish)
})

onUnmounted(() => {
  window.removeEventListener(BOOKSTAGRAM_FINISH_EVENT, onFinish)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="bs-finish"
      :style="{ left: `${modalInset}px` }"
      role="dialog"
      aria-modal="true"
      aria-label="Revue Bookstagram"
    >
      <div class="bs-finish__overlay" @click="close" />
      <form class="bs-finish__card" @submit.prevent="submit">
        <h2>Revue Bookstagram</h2>
        <p class="bs-finish__book">{{ book?.title }}</p>
        <p class="bs-finish__hint">3 mots en anglais, puis la note. La revue sera ajoutée à la galerie.</p>
        <div class="bs-finish__words">
          <input v-model="form.words[0]" maxlength="40" placeholder="Mot 1" aria-label="Premier mot" />
          <input v-model="form.words[1]" maxlength="40" placeholder="Mot 2" aria-label="Deuxième mot" />
          <input v-model="form.words[2]" maxlength="40" placeholder="Mot 3" aria-label="Troisième mot" />
        </div>
        <BookstagramStars v-model="form.rating" />
        <p v-if="error" class="bs-finish__error" role="alert">{{ error }}</p>
        <div class="bs-finish__actions">
          <button type="button" class="bs-finish__ghost" :disabled="saving" @click="close">Plus tard</button>
          <button type="submit" class="bs-finish__primary" :disabled="saving">
            {{ saving ? 'Création…' : 'Créer la revue' }}
          </button>
        </div>
      </form>
    </div>
  </Teleport>
</template>

<style scoped>
.bs-finish {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 80;
  display: grid;
  place-items: center;
  padding: 1rem;
}
.bs-finish__overlay {
  position: absolute;
  inset: 0;
  background: rgba(28, 22, 40, 0.45);
}
.bs-finish__card {
  position: relative;
  width: min(100%, 26rem);
  padding: 1.15rem 1.15rem 1rem;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 18px 40px rgba(28, 22, 40, 0.22);
}
.bs-finish__card h2 {
  margin: 0;
  font-size: 1.15rem;
  color: #2c3e50;
}
.bs-finish__book {
  margin: 0.35rem 0 0;
  font-weight: 700;
  color: #5a3480;
}
.bs-finish__hint {
  margin: 0.35rem 0 0.8rem;
  color: #6c757d;
  font-size: 0.88rem;
}
.bs-finish__words {
  display: grid;
  gap: 0.45rem;
  margin-bottom: 0.75rem;
}
.bs-finish__words input {
  width: 100%;
  box-sizing: border-box;
  padding: 0.5rem 0.65rem;
  border: 1px solid rgba(173, 129, 190, 0.45);
  border-radius: 10px;
  font: inherit;
}
.bs-finish__error {
  margin: 0.6rem 0 0;
  color: #9b2c2c;
  font-size: 0.85rem;
}
.bs-finish__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.9rem;
}
.bs-finish__ghost,
.bs-finish__primary {
  border: 0;
  border-radius: 999px;
  padding: 0.45rem 0.85rem;
  font: inherit;
  cursor: pointer;
}
.bs-finish__ghost {
  background: transparent;
  color: #5c4a6a;
}
.bs-finish__primary {
  background: #ad81be;
  color: #fff;
}
@media (prefers-color-scheme: dark) {
  .bs-finish__card {
    background: #241c30;
  }
  .bs-finish__card h2,
  .bs-finish__book {
    color: #f0e8f8;
  }
  .bs-finish__hint,
  .bs-finish__ghost {
    color: #c5b8d2;
  }
  .bs-finish__words input {
    background: #1a1724;
    color: #f0e8f8;
  }
}
</style>
