<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { APP_PAGE_IDS } from '../constants/common/appPages.js'
import { usePageDisplayLabel } from '../composables/usePageDisplayLabel.js'
import { listFlashcardLibrary } from '../services/flashcards/flashcardsLibrary.js'
import RichText from '../components/flashcards/RichText.vue'

const { pageTitle } = usePageDisplayLabel(APP_PAGE_IDS.FLASHCARDS, undefined, {
  setDocumentTitle: true,
})

const route = useRoute()
const router = useRouter()

const isLoading = ref(true)
const loadError = ref('')
const domains = ref([])
const categories = ref([])
const cards = ref([])
const flippedId = ref(null)

const domainId = computed(() => String(route.query.domaine || ''))
const categoryId = computed(() => String(route.query.categorie || ''))

const currentDomain = computed(() => domains.value.find((item) => item.id === domainId.value) || null)
const currentCategory = computed(
  () => categories.value.find((item) => item.id === categoryId.value) || null,
)

const level = computed(() => {
  if (currentDomain.value && currentCategory.value && currentCategory.value.domain === currentDomain.value.id) {
    return 'cards'
  }
  if (currentDomain.value) return 'categories'
  return 'domains'
})

const categoryCountByDomain = computed(() => {
  const counts = new Map()
  for (const category of categories.value) {
    counts.set(category.domain, (counts.get(category.domain) || 0) + 1)
  }
  return counts
})

const cardCountByCategory = computed(() => {
  const counts = new Map()
  for (const card of cards.value) {
    counts.set(card.category, (counts.get(card.category) || 0) + 1)
  }
  return counts
})

const cardCountByDomain = computed(() => {
  const counts = new Map()
  for (const card of cards.value) {
    counts.set(card.domain, (counts.get(card.domain) || 0) + 1)
  }
  return counts
})

const visibleCategories = computed(() =>
  categories.value.filter((category) => category.domain === currentDomain.value?.id),
)

const visibleCards = computed(() =>
  cards.value.filter((card) => card.category === currentCategory.value?.id),
)

const subtitle = computed(() => {
  if (level.value === 'cards' && currentCategory.value) {
    const total = visibleCards.value.length
    return `${total} carte${total > 1 ? 's' : ''} · clique une carte pour la retourner`
  }
  if (level.value === 'categories' && currentDomain.value) {
    const total = visibleCategories.value.length
    return `${total} catégorie${total > 1 ? 's' : ''}`
  }
  const total = domains.value.length
  return total ? `${total} domaine${total > 1 ? 's' : ''}` : 'Domaines, catégories, puis cartes'
})

function hasText(value) {
  return String(value || '').trim().length > 0
}

function initial(name) {
  const letter = String(name || '').trim().charAt(0)
  return letter ? letter.toLocaleUpperCase('fr') : '·'
}

function countLabel(count, singular, plural) {
  const n = Number(count) || 0
  return `${n} ${n > 1 ? plural : singular}`
}

async function loadLibrary() {
  isLoading.value = true
  loadError.value = ''
  try {
    const library = await listFlashcardLibrary()
    domains.value = library.domains
    categories.value = library.categories
    cards.value = library.cards
  } catch (err) {
    console.error(err)
    domains.value = []
    categories.value = []
    cards.value = []
    loadError.value = err.message || 'Impossible de charger les flashcards.'
  } finally {
    isLoading.value = false
  }
}

function goTo(query) {
  flippedId.value = null
  if (route.name) {
    router.push({ name: route.name, query })
    return
  }
  router.push({ path: '/flashcards', query })
}

function openDomain(domain) {
  goTo({ domaine: domain.id })
}

function openCategory(category) {
  goTo({ domaine: category.domain, categorie: category.id })
}

function goDomains() {
  goTo({})
}

function goCategories() {
  if (!currentDomain.value) {
    goDomains()
    return
  }
  goTo({ domaine: currentDomain.value.id })
}

function toggleCard(card) {
  flippedId.value = flippedId.value === card.id ? null : card.id
}

function openQuiz() {
  const quizName = String(route.name || '').startsWith('embed-') ? 'embed-flashcards-quiz' : 'flashcards-quiz'
  const query = {}
  if (currentDomain.value) query.domaine = currentDomain.value.id
  if (level.value === 'cards' && currentCategory.value) query.categorie = currentCategory.value.id
  router.push({ name: quizName, query })
}

watch([domainId, categoryId], () => {
  flippedId.value = null
})

onMounted(() => {
  void loadLibrary()
})
</script>

<template>
  <div class="fc-page">
    <header class="fc-header">
      <div class="fc-title-row">
        <h1 class="fc-title">{{ pageTitle }}</h1>
        <button type="button" class="fc-quiz-btn" @click="openQuiz">Quizz</button>
      </div>
      <p class="fc-subtitle">{{ subtitle }}</p>
      <nav class="fc-crumb" aria-label="Fil d’Ariane">
        <button type="button" class="fc-crumb__btn" :class="{ 'is-current': level === 'domains' }" @click="goDomains">
          Domaines
        </button>
        <template v-if="currentDomain">
          <span class="fc-crumb__sep" aria-hidden="true">/</span>
          <button
            type="button"
            class="fc-crumb__btn"
            :class="{ 'is-current': level === 'categories' }"
            @click="goCategories"
          >
            {{ currentDomain.name }}
          </button>
        </template>
        <template v-if="level === 'cards' && currentCategory">
          <span class="fc-crumb__sep" aria-hidden="true">/</span>
          <span class="fc-crumb__current">{{ currentCategory.name }}</span>
        </template>
      </nav>
    </header>

    <p v-if="isLoading" class="fc-state">Chargement…</p>
    <p v-else-if="loadError" class="fc-error" role="alert">{{ loadError }}</p>

    <template v-else>
      <div v-if="level === 'domains'" class="fc-grid">
        <p v-if="!domains.length" class="fc-state">Aucun domaine pour le moment.</p>
        <button
          v-for="domain in domains"
          :key="domain.id"
          type="button"
          class="fc-tile"
          @click="openDomain(domain)"
        >
          <span class="fc-tile__icon" aria-hidden="true">
            <img v-if="domain.icon" :src="domain.icon" alt="" />
            <span v-else>{{ initial(domain.name) }}</span>
          </span>
          <span class="fc-tile__body">
            <span class="fc-tile__title">{{ domain.name }}</span>
            <RichText v-if="hasText(domain.description)" class="fc-tile__desc" :html="domain.description" />
            <span class="fc-tile__meta">
              {{ countLabel(categoryCountByDomain.get(domain.id), 'catégorie', 'catégories') }}
              ·
              {{ countLabel(cardCountByDomain.get(domain.id), 'carte', 'cartes') }}
            </span>
          </span>
        </button>
      </div>

      <div v-else-if="level === 'categories'" class="fc-grid">
        <p v-if="!visibleCategories.length" class="fc-state">Aucune catégorie dans ce domaine.</p>
        <button
          v-for="category in visibleCategories"
          :key="category.id"
          type="button"
          class="fc-tile"
          @click="openCategory(category)"
        >
          <span class="fc-tile__icon" aria-hidden="true">
            <img v-if="category.icon" :src="category.icon" alt="" />
            <span v-else>{{ initial(category.name) }}</span>
          </span>
          <span class="fc-tile__body">
            <span class="fc-tile__title">{{ category.name }}</span>
            <RichText v-if="hasText(category.description)" class="fc-tile__desc" :html="category.description" />
            <span class="fc-tile__meta">
              {{ countLabel(cardCountByCategory.get(category.id), 'carte', 'cartes') }}
            </span>
          </span>
        </button>
      </div>

      <div v-else class="fc-grid fc-grid--cards">
        <p v-if="!visibleCards.length" class="fc-state">Aucune carte dans cette catégorie.</p>
        <button
          v-for="card in visibleCards"
          :key="card.id"
          type="button"
          class="fc-flip"
          :class="{ 'is-flipped': flippedId === card.id }"
          :aria-pressed="flippedId === card.id"
          :aria-label="
            flippedId === card.id
              ? `Masquer le verso de « ${card.name} »`
              : `Retourner « ${card.name} »`
          "
          @click="toggleCard(card)"
        >
          <span class="fc-flip__inner">
            <span class="fc-flip__face fc-flip__face--front">
              <span v-if="card.icon" class="fc-flip__icon">
                <img :src="card.icon" alt="" />
              </span>
              <span class="fc-flip__name">{{ card.name }}</span>
              <span class="fc-flip__hint">Recto</span>
            </span>
            <span class="fc-flip__face fc-flip__face--back">
              <span class="fc-flip__back-label">Verso</span>
              <RichText
                class="fc-flip__answer"
                :html="hasText(card.description) ? card.description : 'Pas de description.'"
              />
            </span>
          </span>
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.fc-page {
  flex: 1;
  width: 100%;
  padding: 1.5rem 1.25rem 2rem;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.fc-header {
  margin-bottom: 1.1rem;
}

.fc-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.fc-quiz-btn {
  border: none;
  border-radius: 999px;
  padding: 0.45rem 0.95rem;
  font: inherit;
  font-weight: 800;
  color: #fff;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  cursor: pointer;
}

.fc-title {
  margin: 0;
  font-size: 1.55rem;
  font-weight: 800;
  color: #ad81be;
}

.fc-subtitle {
  margin: 0.3rem 0 0;
  color: #6c757d;
  font-weight: 700;
}

.fc-crumb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  margin-top: 0.75rem;
}

.fc-crumb__btn,
.fc-crumb__current {
  border: none;
  background: rgba(213, 181, 234, 0.18);
  color: #6b4f7c;
  font: inherit;
  font-size: 0.82rem;
  font-weight: 800;
  border-radius: 999px;
  padding: 0.28rem 0.7rem;
}

.fc-crumb__btn {
  cursor: pointer;
}

.fc-crumb__btn.is-current,
.fc-crumb__current {
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: #fff;
}

.fc-crumb__sep {
  color: #b9a4c4;
  font-weight: 700;
}

.fc-state,
.fc-error {
  margin: 0.4rem 0 0;
  font-weight: 700;
}

.fc-state {
  color: #6c757d;
}

.fc-error {
  color: #c0392b;
}

.fc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16.5rem, 1fr));
  gap: 0.75rem;
}

.fc-tile {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  width: 100%;
  padding: 0.85rem 0.9rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  border-left-width: 4px;
  border-left-color: #ad81be;
  background: rgba(255, 255, 255, 0.72);
  text-align: left;
  cursor: pointer;
  font: inherit;
  color: inherit;
}

.fc-tile:hover {
  background: rgba(255, 255, 255, 0.92);
}

.fc-tile__icon {
  flex-shrink: 0;
  width: 2.6rem;
  height: 2.6rem;
  border-radius: 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: rgba(213, 181, 234, 0.28);
  color: #6b4f7c;
  font-weight: 800;
}

.fc-tile__icon img,
.fc-flip__icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.fc-tile__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.fc-tile__title,
.fc-flip__name {
  font-weight: 800;
  color: #2c3e50;
  line-height: 1.3;
  word-break: break-word;
}

.fc-tile__desc,
.fc-tile__meta {
  color: #6c757d;
  font-size: 0.86rem;
  line-height: 1.4;
}

.fc-tile__desc {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.fc-tile__meta {
  font-weight: 700;
  font-size: 0.78rem;
}

.fc-grid--cards {
  grid-template-columns: repeat(auto-fill, minmax(14.5rem, 1fr));
}

.fc-flip {
  height: 11.5rem;
  padding: 0;
  border: none;
  background: transparent;
  cursor: pointer;
  perspective: 900px;
}

.fc-flip__inner {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transition: transform 0.45s ease;
}

.fc-flip.is-flipped .fc-flip__inner {
  transform: rotateY(180deg);
}

.fc-flip__face {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  padding: 0.9rem;
  box-sizing: border-box;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.45);
  backface-visibility: hidden;
  overflow: auto;
}

.fc-flip__face--front {
  background: rgba(255, 255, 255, 0.78);
}

.fc-flip__face--back {
  background: linear-gradient(160deg, rgba(213, 181, 234, 0.45), rgba(255, 255, 255, 0.92));
  transform: rotateY(180deg);
  align-items: stretch;
  justify-content: flex-start;
}

.fc-flip__icon {
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 10px;
  overflow: hidden;
  background: rgba(213, 181, 234, 0.28);
}

.fc-flip__name {
  text-align: center;
}

.fc-flip__hint,
.fc-flip__back-label {
  font-size: 0.68rem;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #ad81be;
}

.fc-flip__answer {
  color: #2c3e50;
  font-weight: 700;
  line-height: 1.45;
  word-break: break-word;
}

@media (prefers-color-scheme: dark) {
  .fc-tile,
  .fc-flip__face--front {
    background: rgba(30, 25, 40, 0.72);
  }

  .fc-tile__title,
  .fc-flip__name,
  .fc-flip__answer {
    color: #f0e8f8;
  }

  .fc-flip__face--back {
    background: linear-gradient(160deg, rgba(173, 129, 190, 0.35), rgba(30, 25, 40, 0.92));
  }
}
</style>
