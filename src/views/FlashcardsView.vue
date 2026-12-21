<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FlashcardsBackToTop from '../components/flashcards/FlashcardsBackToTop.vue'
import LibraryEntryForm from '../components/flashcards/LibraryEntryForm.vue'
import RichText from '../components/flashcards/RichText.vue'
import { APP_PAGE_IDS } from '../constants/common/appPages.js'
import { usePageDisplayLabel } from '../composables/usePageDisplayLabel.js'
import {
  deleteCard,
  deleteCategory,
  deleteDomain,
  saveCard,
  saveCategory,
  saveDomain,
} from '../services/flashcards/flashcardsAdmin.js'
import { listFlashcardLibrary } from '../services/flashcards/flashcardsLibrary.js'
import { countDueRevisions, listActiveQuizzes } from '../services/flashcards/flashcardsQuiz.js'
import { dailyQuizDoneToday } from '../utils/flashcards/dailyQuiz.js'

const { pageTitle } = usePageDisplayLabel(APP_PAGE_IDS.FLASHCARDS, undefined, {
  setDocumentTitle: true,
})

const route = useRoute()
const router = useRouter()

const isLoading = ref(true)
const loadError = ref('')
const actionError = ref('')
const domains = ref([])
const categories = ref([])
const cards = ref([])
const dueByDomain = ref({})
const dailyDone = ref(false)
const activeQuizzes = ref([])
const flippedId = ref(null)
const formKind = ref('')
const editing = ref(null)
const saving = ref(false)
const pendingDelete = ref(null)

const domainId = computed(() => String(route.query.domaine || ''))
const categoryId = computed(() => String(route.query.categorie || ''))
const focusCardId = computed(() => String(route.query.carte || ''))
const returnQuizId = computed(() => String(route.query.retour || ''))
const returnStats = computed(() => String(route.query.stats || '') === '1')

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

const dueTotal = computed(() => Object.values(dueByDomain.value).reduce((sum, count) => sum + count, 0))

const subtitle = computed(() => {
  if (level.value === 'cards' && currentCategory.value) {
    const total = visibleCards.value.length
    return `${currentDomain.value?.name || ''} · ${currentCategory.value.name} · ${total} carte${total > 1 ? 's' : ''}`
  }
  if (level.value === 'categories' && currentDomain.value) {
    const total = visibleCategories.value.length
    return `${currentDomain.value.name} · ${total} catégorie${total > 1 ? 's' : ''}`
  }
  return 'Domaines, catégories, puis cartes'
})

const backLabel = computed(() => {
  if (returnStats.value && level.value === 'cards') return '← Statistiques'
  if (returnQuizId.value && level.value === 'cards') return '← Résultat du quizz'
  if (level.value === 'cards') return `← ${currentDomain.value?.name || 'Domaine'}`
  if (level.value === 'categories') return '← Flashcards'
  return ''
})

const addLabel = computed(() => {
  if (level.value === 'cards') return 'Nouvelle carte'
  if (level.value === 'categories') return 'Nouvelle catégorie'
  return 'Nouveau domaine'
})

const formTitle = computed(() => {
  const editingLabel = Boolean(editing.value)
  if (formKind.value === 'card') return editingLabel ? 'Modifier la carte' : 'Nouvelle carte'
  if (formKind.value === 'category') return editingLabel ? 'Modifier la catégorie' : 'Nouvelle catégorie'
  return editingLabel ? 'Modifier le domaine' : 'Nouveau domaine'
})

const deleteTitle = computed(() => {
  const item = pendingDelete.value
  if (!item) return ''
  if (item.kind === 'domain') return 'Supprimer ce domaine ?'
  if (item.kind === 'category') return 'Supprimer cette catégorie ?'
  return 'Supprimer cette carte ?'
})

const deleteMessage = computed(() => {
  const item = pendingDelete.value
  if (!item) return ''
  const name = item.record.name
  if (item.kind === 'domain') {
    return `« ${name} » sera retiré, avec ses catégories, ses cartes, ses révisions et ses quizz.`
  }
  if (item.kind === 'category') {
    return `« ${name} » sera retirée, avec ses cartes et ses révisions.`
  }
  return `« ${name} » sera retirée.`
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

function quizRouteName() {
  return String(route.name || '').startsWith('embed-') ? 'embed-flashcards-quiz' : 'flashcards-quiz'
}

function statsRouteName() {
  return String(route.name || '').startsWith('embed-') ? 'embed-flashcards-stats' : 'flashcards-stats'
}

function quizLabel(quiz) {
  const domain = quiz.questions100 ? 'Quizz du jour' : quiz.Domaines?.name || 'Domaine'
  const category = quiz.questions100 ? '' : quiz.Categories?.name
  return `${domain}${category ? ` · ${category}` : ''} · ${quiz.position || ''}`
}

function openDailyQuiz() {
  router.push({ name: quizRouteName(), query: { jour: '1' } })
}

function openStats() {
  const query = {}
  if (domainId.value) query.domaine = domainId.value
  if (categoryId.value) query.categorie = categoryId.value
  router.push({ name: statsRouteName(), query })
}

async function loadLibrary() {
  isLoading.value = true
  loadError.value = ''
  try {
    const library = await listFlashcardLibrary()
    domains.value = library.domains
    categories.value = library.categories
    cards.value = library.cards
    const [due, quizzes] = await Promise.all([
      countDueRevisions(library.domains.map((domain) => domain.id)),
      listActiveQuizzes(returnQuizId.value),
    ])
    dueByDomain.value = due
    dailyDone.value = dailyQuizDoneToday()
    activeQuizzes.value = quizzes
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
  formKind.value = ''
  editing.value = null
  pendingDelete.value = null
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

function goBack() {
  if (returnStats.value && level.value === 'cards') {
    const query = {}
    if (route.query.statsDomaine) query.domaine = String(route.query.statsDomaine)
    if (route.query.statsCategorie) query.categorie = String(route.query.statsCategorie)
    if (route.query.du) query.du = String(route.query.du)
    if (route.query.au) query.au = String(route.query.au)
    if (route.query.jour) query.jour = String(route.query.jour)
    if (route.query.vue) query.vue = String(route.query.vue)
    router.push({ name: statsRouteName(), query })
    return
  }
  if (returnQuizId.value && level.value === 'cards') {
    router.push({ name: quizRouteName(), query: { id: returnQuizId.value } })
    return
  }
  if (level.value === 'cards') goCategories()
  else goDomains()
}

function toggleCard(card) {
  const next = flippedId.value === card.id ? null : card.id
  flippedId.value = next
  if (focusCardId.value === card.id && !next) {
    const query = { ...route.query }
    delete query.carte
    router.replace({ name: route.name, query })
  }
}

function openQuiz() {
  const query = {}
  if (currentDomain.value) query.domaine = currentDomain.value.id
  if (level.value === 'cards' && currentCategory.value) query.categorie = currentCategory.value.id
  router.push({ name: quizRouteName(), query })
}

function resumeQuiz(id) {
  router.push({ name: quizRouteName(), query: { id } })
}

function openCreate() {
  pendingDelete.value = null
  editing.value = null
  formKind.value = level.value === 'cards' ? 'card' : level.value === 'categories' ? 'category' : 'domain'
}

function openEdit(kind, record) {
  pendingDelete.value = null
  editing.value = record
  formKind.value = kind
}

function closeForm() {
  formKind.value = ''
  editing.value = null
}

async function submitForm(payload) {
  if (saving.value) return
  saving.value = true
  actionError.value = ''
  try {
    if (formKind.value === 'domain') await saveDomain(payload, editing.value)
    else if (formKind.value === 'category') await saveCategory(payload, editing.value, currentDomain.value.id)
    else await saveCard(payload, editing.value, { domainId: currentDomain.value.id, categoryId: currentCategory.value.id })
    closeForm()
    await loadLibrary()
  } catch (err) {
    actionError.value = err.message || 'Enregistrement impossible.'
  } finally {
    saving.value = false
  }
}

function askDelete(kind, record) {
  closeForm()
  pendingDelete.value = { kind, record }
}

async function confirmDelete() {
  const pending = pendingDelete.value
  if (!pending || saving.value) return
  saving.value = true
  actionError.value = ''
  try {
    if (pending.kind === 'domain') {
      await deleteDomain(pending.record)
      if (currentDomain.value?.id === pending.record.id) goDomains()
    } else if (pending.kind === 'category') {
      await deleteCategory(pending.record)
      if (currentCategory.value?.id === pending.record.id) goCategories()
    } else {
      await deleteCard(pending.record)
    }
    pendingDelete.value = null
    await loadLibrary()
  } catch (err) {
    actionError.value = err.message || 'Suppression impossible.'
  } finally {
    saving.value = false
  }
}

watch([focusCardId, isLoading], async ([id, loading]) => {
  if (!id || loading) return
  flippedId.value = id
  await nextTick()
  document.getElementById(`fc-card-${id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
})

function onDeleteKey(event) {
  if (event.key === 'Escape' && pendingDelete.value && !saving.value) pendingDelete.value = null
}

watch(pendingDelete, (value) => {
  if (value) window.addEventListener('keydown', onDeleteKey)
  else window.removeEventListener('keydown', onDeleteKey)
})

onMounted(() => {
  void loadLibrary()
})

onUnmounted(() => {
  window.removeEventListener('keydown', onDeleteKey)
})
</script>

<template>
  <div class="fc-page">
    <header class="fc-header">
      <button v-if="backLabel" type="button" class="fc-back" @click="goBack">{{ backLabel }}</button>
      <h1 class="fc-title">{{ pageTitle }}</h1>
      <p class="fc-subtitle">{{ subtitle }}</p>
      <div v-if="!isLoading && !loadError" class="fc-toolbar">
        <button type="button" class="fc-primary" @click="openQuiz">Quizz</button>
        <button v-if="level === 'domains'" type="button" class="fc-primary" @click="openDailyQuiz">
          Quizz du jour
        </button>
        <button type="button" class="fc-primary" @click="openStats">Statistiques</button>
        <button v-if="level !== 'domains'" type="button" class="fc-primary" @click="openCreate">
          {{ addLabel }}
        </button>
      </div>
    </header>

    <p v-if="isLoading" class="fc-state">Chargement…</p>
    <p v-else-if="loadError" class="fc-error" role="alert">{{ loadError }}</p>

    <template v-else>
      <section v-if="level === 'domains'" class="fc-home">
        <div class="fc-home__block">
          <h2>Quizz en cours</h2>
          <p v-if="!activeQuizzes.length" class="fc-state">Aucun quizz en cours.</p>
          <article v-for="quiz in activeQuizzes" :key="quiz.id" class="fc-quiz-row">
            <p>{{ quizLabel(quiz) }}</p>
            <button type="button" class="fc-primary" @click="resumeQuiz(quiz.id)">Reprendre</button>
          </article>
        </div>
        <div class="fc-home__block">
          <h2>À réviser</h2>
          <p class="fc-home__total">{{ countLabel(dueTotal, 'carte', 'cartes') }} au total</p>
          <p v-if="dailyDone" class="fc-home__done">Quizz du jour fait</p>
          <ul>
            <li v-for="domain in domains" :key="`due-${domain.id}`">
              <button type="button" @click="openDomain(domain)">{{ domain.name }}</button>
              <strong>{{ dueByDomain[domain.id] || 0 }}</strong>
            </li>
          </ul>
        </div>
      </section>
      <div v-if="level === 'domains'" class="fc-home-create">
        <button type="button" class="fc-primary" @click="openCreate">Nouveau domaine</button>
      </div>

      <p v-if="actionError" class="fc-error" role="alert">{{ actionError }}</p>

      <LibraryEntryForm
        v-if="formKind"
        :key="`${formKind}-${editing?.id || 'new'}`"
        :title="formTitle"
        :rich="formKind === 'card'"
        :initial="editing"
        :saving="saving"
        @submit="submitForm"
        @cancel="closeForm"
      />

      <div
        v-if="pendingDelete"
        class="fc-dialog-overlay"
        @click.self="pendingDelete = null"
        @keydown.escape="pendingDelete = null"
      >
        <div
          class="fc-dialog"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="fc-delete-title"
          aria-describedby="fc-delete-message"
        >
          <h2 id="fc-delete-title">{{ deleteTitle }}</h2>
          <p id="fc-delete-message">{{ deleteMessage }}</p>
          <div class="fc-dialog__actions">
            <button type="button" class="fc-dialog__cancel" :disabled="saving" @click="pendingDelete = null">
              Annuler
            </button>
            <button type="button" class="fc-dialog__confirm" :disabled="saving" @click="confirmDelete">
              {{ saving ? 'Suppression…' : 'Supprimer' }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="level === 'domains'" class="fc-grid">
        <p v-if="!domains.length" class="fc-state">Aucun domaine pour le moment.</p>
        <article v-for="domain in domains" :key="domain.id" class="fc-tile">
          <button type="button" class="fc-tile__open" @click="openDomain(domain)">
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
          <div class="fc-tile__actions">
            <button type="button" aria-label="Modifier" @click="openEdit('domain', domain)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
            </button>
            <button type="button" class="is-delete" aria-label="Supprimer" @click="askDelete('domain', domain)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        </article>
      </div>

      <div v-else-if="level === 'categories'" class="fc-grid">
        <p v-if="!visibleCategories.length" class="fc-state">Aucune catégorie dans ce domaine.</p>
        <article v-for="category in visibleCategories" :key="category.id" class="fc-tile">
          <button type="button" class="fc-tile__open" @click="openCategory(category)">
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
          <div class="fc-tile__actions">
            <button type="button" aria-label="Modifier" @click="openEdit('category', category)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
            </button>
            <button type="button" class="is-delete" aria-label="Supprimer" @click="askDelete('category', category)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        </article>
      </div>

      <div v-else class="fc-grid fc-grid--cards">
        <p v-if="!visibleCards.length" class="fc-state">Aucune carte dans cette catégorie.</p>
        <article
          v-for="card in visibleCards"
          :id="`fc-card-${card.id}`"
          :key="card.id"
          class="fc-card"
          :class="{ 'is-focused': focusCardId === card.id }"
        >
          <button
            type="button"
            class="fc-flip"
            :class="{ 'is-flipped': flippedId === card.id }"
            :aria-pressed="flippedId === card.id"
            :aria-label="flippedId === card.id ? `Masquer le verso de « ${card.name} »` : `Retourner « ${card.name} »`"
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
                <RichText class="fc-flip__answer" :html="hasText(card.description) ? card.description : 'Pas de description.'" />
              </span>
            </span>
          </button>
          <div class="fc-tile__actions">
            <button type="button" aria-label="Modifier" @click="openEdit('card', card)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" /></svg>
            </button>
            <button type="button" class="is-delete" aria-label="Supprimer" @click="askDelete('card', card)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        </article>
      </div>
    </template>
    <FlashcardsBackToTop />
  </div>
</template>

<style scoped>
.fc-page {
  flex: 1;
  width: 100%;
  max-width: none;
  padding: 1.5rem 1.25rem 2rem;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.fc-header {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  margin-bottom: 1.1rem;
  text-align: center;
}

.fc-back {
  display: inline-block;
  align-self: flex-start;
  margin: 0 0 0.65rem;
  padding: 0.25rem 0;
  border: none;
  background: transparent;
  color: #6b4f7c;
  font: inherit;
  font-weight: 700;
  font-size: 0.9rem;
  cursor: pointer;
}

.fc-title {
  margin: 0;
  font-size: 2rem;
  font-weight: 800;
  color: #2c3e50;
  letter-spacing: -0.5px;
}

.fc-subtitle {
  margin: 0.5rem auto 0;
  max-width: 40rem;
  color: #6c757d;
  font-size: 1rem;
  line-height: 1.45;
}

.fc-home {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.75rem;
  width: 100%;
  margin-bottom: 0.75rem;
}

.fc-home-create {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 1rem;
}

.fc-home__block {
  border: 1px solid rgba(213, 181, 234, 0.4);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
  padding: 0.9rem 1rem;
}

.fc-home__block h2,
.fc-home__total {
  margin: 0;
  color: #2c3e50;
}

.fc-home__done {
  margin: 0;
  color: #2e8b57;
  font-weight: 800;
}

.fc-home__block h2 {
  font-size: 1rem;
}

.fc-home__total,
.fc-state {
  color: #6c757d;
  font-weight: 700;
}

.fc-home ul {
  list-style: none;
  margin: 0.7rem 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.fc-home li,
.fc-quiz-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.fc-home li button {
  border: none;
  background: transparent;
  color: #6b4f7c;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
  padding: 0.15rem 0;
}

.fc-toolbar {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-top: 0.85rem;
}

.fc-primary {
  border: none;
  border-radius: 999px;
  padding: 0.45rem 0.9rem;
  font: inherit;
  font-weight: 800;
  color: #fff;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  cursor: pointer;
}

.fc-dialog-overlay {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(44, 62, 80, 0.35);
  backdrop-filter: blur(4px);
}

.fc-dialog {
  width: 100%;
  max-width: 30rem;
  padding: 1.25rem;
  box-sizing: border-box;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.95);
  box-shadow: 0 12px 40px rgba(173, 129, 190, 0.2);
}

.fc-dialog h2 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  color: #ad81be;
}

.fc-dialog p {
  margin: 0.65rem 0 1.1rem;
  color: #6c757d;
  font-size: 0.92rem;
  line-height: 1.45;
}

.fc-dialog__actions {
  display: flex;
  gap: 0.45rem;
}

.fc-dialog__cancel,
.fc-dialog__confirm {
  flex: 1;
  padding: 0.65rem 0.5rem;
  border-radius: 12px;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.fc-dialog__cancel {
  border: 1px solid rgba(213, 181, 234, 0.45);
  background: transparent;
  color: #ad81be;
}

.fc-dialog__confirm {
  border: none;
  background: #c0392b;
  color: #fff;
}

.fc-dialog__cancel:disabled,
.fc-dialog__confirm:disabled {
  opacity: 0.65;
  cursor: default;
}

.fc-error {
  color: #c0392b;
  font-weight: 700;
}

.fc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(16.5rem, 1fr));
  gap: 0.75rem;
  width: 100%;
}

.fc-tile,
.fc-card {
  position: relative;
  min-width: 0;
}

.fc-tile__open {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  width: 100%;
  padding: 0.85rem 4.4rem 0.85rem 0.9rem;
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

.fc-tile__open:hover {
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

.fc-tile__actions {
  position: absolute;
  top: 0.45rem;
  right: 0.45rem;
  z-index: 2;
  display: flex;
  gap: 0.25rem;
}

.fc-tile__actions button {
  width: 1.7rem;
  height: 1.7rem;
  padding: 0;
  border: 1px solid rgba(213, 181, 234, 0.6);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  color: #6b4f7c;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.fc-tile__actions button.is-delete {
  color: #c0392b;
}

.fc-tile__actions svg {
  width: 0.85rem;
  height: 0.85rem;
}

.fc-grid--cards {
  grid-template-columns: repeat(auto-fill, minmax(14.5rem, 1fr));
}

.fc-card.is-focused .fc-flip__face {
  box-shadow: 0 0 0 3px rgba(173, 129, 190, 0.55);
}

.fc-flip {
  display: block;
  width: 100%;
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
  padding: 1.7rem 0.9rem 0.9rem;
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

@media (max-width: 800px) {
  .fc-home {
    grid-template-columns: 1fr;
  }
}

@media (prefers-color-scheme: dark) {
  .fc-title,
  .fc-home__block h2,
  .fc-tile__title,
  .fc-flip__name,
  .fc-flip__answer {
    color: #f0e8f8;
  }

  .fc-dialog {
    background: rgba(35, 30, 48, 0.96);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .fc-dialog p {
    color: #adb5bd;
  }

  .fc-home__block,
  .fc-tile__open,
  .fc-flip__face--front,
  .fc-tile__actions button {
    background: rgba(30, 25, 40, 0.88);
  }

  .fc-flip__face--back {
    background: linear-gradient(160deg, rgba(173, 129, 190, 0.35), rgba(30, 25, 40, 0.92));
  }

  .fc-tile__actions button {
    color: #d5b5ea;
  }

  .fc-tile__actions button.is-delete {
    color: #e07a72;
  }
}
</style>
