<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { supabase } from '../../lib/supabase.js'
import { flashcardsConfigured } from '../../lib/supabaseFlashcards.js'
import { APP_PAGE_IDS } from '../../constants/common/appPages.js'
import { usePageDisplayLabel } from '../../composables/usePageDisplayLabel.js'
import {
  isPageVisible,
  loadPageVisibility,
  mergePageVisibility,
  PAGE_VISIBILITY_UPDATED_EVENT,
} from '../../services/settings/pageVisibility.js'
import { countDueRevisionsTotal } from '../../services/flashcards/flashcardsQuiz.js'
import { dailyQuizDoneToday } from '../../utils/flashcards/dailyQuiz.js'

const props = defineProps({
  userId: {
    type: String,
    default: null,
  },
})

const route = useRoute()
const router = useRouter()
const { pageTitle } = usePageDisplayLabel(APP_PAGE_IDS.FLASHCARDS)

const loading = ref(true)
const errorMessage = ref('')
const dueTotal = ref(0)
const dailyDone = ref(false)
const pageVisibility = ref(mergePageVisibility(null))

const isFlashcardsPageVisible = computed(() =>
  isPageVisible(APP_PAGE_IDS.FLASHCARDS, pageVisibility.value),
)

const isEmbed = computed(() => String(route.name || '').startsWith('embed-'))

function flashcardsRouteName() {
  return isEmbed.value ? 'embed-flashcards' : 'flashcards'
}

function quizRouteName() {
  return isEmbed.value ? 'embed-flashcards-quiz' : 'flashcards-quiz'
}

async function loadPageVisibilityState() {
  if (!props.userId) {
    pageVisibility.value = mergePageVisibility(null)
    return
  }
  try {
    pageVisibility.value = await loadPageVisibility(supabase, props.userId)
  } catch (err) {
    console.error('dashboard flashcards visibility:', err)
    pageVisibility.value = mergePageVisibility(null)
  }
}

async function load() {
  loading.value = true
  errorMessage.value = ''
  dailyDone.value = dailyQuizDoneToday()
  if (!isFlashcardsPageVisible.value) {
    loading.value = false
    return
  }
  if (!flashcardsConfigured) {
    errorMessage.value = 'Le projet Flashcards n’est pas relié.'
    loading.value = false
    return
  }
  try {
    dueTotal.value = await countDueRevisionsTotal()
  } catch (err) {
    errorMessage.value = err?.message || 'Impossible de compter les cartes à réviser.'
  } finally {
    loading.value = false
  }
}

async function reload() {
  await loadPageVisibilityState()
  await load()
}

function startDailyQuiz() {
  router.push({ name: quizRouteName(), query: { jour: '1' } })
}

watch(
  () => props.userId,
  () => {
    void reload()
  },
)

onMounted(() => {
  void reload()
  window.addEventListener(PAGE_VISIBILITY_UPDATED_EVENT, reload)
})

onUnmounted(() => {
  window.removeEventListener(PAGE_VISIBILITY_UPDATED_EVENT, reload)
})
</script>

<template>
  <section
    v-if="isFlashcardsPageVisible"
    class="dash-flashcards"
    aria-labelledby="dash-flashcards-title"
  >
    <div class="dash-flashcards__head">
      <h2 id="dash-flashcards-title" class="dash-flashcards__title">
        <RouterLink :to="{ name: flashcardsRouteName() }" class="dash-flashcards__link">
          {{ pageTitle }}
        </RouterLink>
      </h2>
    </div>

    <p v-if="loading" class="dash-flashcards__state">Chargement…</p>
    <p v-else-if="errorMessage" class="dash-flashcards__error" role="alert">{{ errorMessage }}</p>
    <div v-else class="dash-flashcards__row">
      <p class="dash-flashcards__count">
        <strong>{{ dueTotal }}</strong>
        {{ dueTotal > 1 ? 'cartes à réviser' : 'carte à réviser' }}
      </p>
      <div class="dash-flashcards__actions">
        <span v-if="dailyDone" class="dash-flashcards__done">Fait</span>
        <button
          type="button"
          class="dash-flashcards__btn"
          :disabled="dueTotal < 1"
          @click="startDailyQuiz"
        >
          Quizz du jour
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.dash-flashcards {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 0.9rem 1rem 1rem;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.65);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border: 1px solid rgba(213, 181, 234, 0.35);
  box-shadow: 0 8px 24px rgba(173, 129, 190, 0.08);
}

.dash-flashcards__head {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.dash-flashcards__title {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 800;
  color: #2c3e50;
}

.dash-flashcards__link {
  color: inherit;
  text-decoration: none;
}

.dash-flashcards__link:hover {
  text-decoration: underline;
}

.dash-flashcards__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.45rem 0.75rem;
  width: 100%;
  min-width: 0;
}

.dash-flashcards__count {
  margin: 0;
  color: #2c3e50;
  font-size: 0.82rem;
  font-weight: 700;
}

.dash-flashcards__count strong {
  color: #6b4f7c;
  font-size: 0.95rem;
  margin-right: 0.2rem;
}

.dash-flashcards__actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin-left: auto;
}

.dash-flashcards__done {
  color: #2e8b57;
  font-size: 0.75rem;
  font-weight: 800;
  white-space: nowrap;
}

.dash-flashcards__state,
.dash-flashcards__error {
  margin: 0;
  font-size: 0.9rem;
  color: #6c757d;
}

.dash-flashcards__error {
  color: #c0392b;
}

.dash-flashcards__btn {
  flex-shrink: 0;
  border: 0;
  border-radius: 999px;
  background: #ad81be;
  color: white;
  font: inherit;
  font-size: 0.75rem;
  font-weight: 800;
  padding: 0.28rem 0.65rem;
  cursor: pointer;
}

.dash-flashcards__btn:disabled {
  opacity: 0.55;
  cursor: default;
}

@media (prefers-color-scheme: dark) {
  .dash-flashcards {
    background: rgba(25, 20, 35, 0.65);
    border-color: rgba(213, 181, 234, 0.18);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
  }

  .dash-flashcards__title,
  .dash-flashcards__count {
    color: #f0e8f8;
  }

  .dash-flashcards__count strong {
    color: #d7b8e6;
  }

  .dash-flashcards__state {
    color: #adb5bd;
  }
}
</style>
