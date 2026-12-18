<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import RichText from '../components/flashcards/RichText.vue'
import {
  countQuizScope,
  finishQuiz,
  listActiveQuizzes,
  listQuizCatalog,
  loadQuiz,
  saveQuizProgress,
  startQuiz,
} from '../services/flashcards/flashcardsQuiz.js'
import { buildChoices } from '../utils/flashcards/quizChoices.js'
import {
  QUIZ_QUESTION_LIMIT,
  cardFields,
  parseCardProgress,
  pointsPerPrompt,
  promptForField,
  shuffle,
} from '../utils/flashcards/quizSelection.js'

const route = useRoute()
const router = useRouter()

const catalogLoading = ref(true)
const catalogError = ref('')
const domains = ref([])
const categories = ref([])
const activeQuizzes = ref([])

const selectedDomainId = ref('')
const selectedCategoryIds = ref([])
const questionCount = ref(10)
const revisionsOnly = ref(false)
const scope = ref(null)
const scopeError = ref('')
const startError = ref('')
const starting = ref(false)

const phase = ref('setup')
const playError = ref('')
const quizzId = ref('')
const quizMeta = ref(null)
const cards = ref([])
const pool = ref([])
const cardIndex = ref(0)
const score = ref(0)
const missedIds = ref([])
const fieldsQueue = ref([])
const revealedFields = ref([])
const targetField = ref(null)
const choices = ref([])
const showFeedback = ref(false)
const selectedChoice = ref(null)
const busy = ref(false)
const cardDone = ref(false)
const finishing = ref(false)
const finishError = ref('')

const quizzQueryId = computed(() => String(route.query.id || ''))

const domainCategories = computed(() =>
  categories.value.filter((category) => category.domain === selectedDomainId.value),
)

const currentCard = computed(() => cards.value[cardIndex.value] || null)
const promptPoints = computed(() => pointsPerPrompt(fieldsQueue.value.length))
const maxScore = computed(() => cards.value.length)

const scopeHint = computed(() => {
  if (!scope.value) return ''
  const due = scope.value.due
  const total = scope.value.cards
  return `${due} révision${due > 1 ? 's' : ''} due${due > 1 ? 's' : ''} · ${total} carte${total > 1 ? 's' : ''}`
})

function formatPoints(value) {
  return Number(value || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })
}

function libraryRouteName() {
  return String(route.name || '').startsWith('embed-') ? 'embed-flashcards' : 'flashcards'
}

function quizLabel(quiz) {
  const domain = quiz.Domaines?.name || 'Domaine'
  const category = quiz.Categories?.name
  return `${domain}${category ? ` · ${category}` : ''} · ${quiz.position || ''}`
}

function goLibrary() {
  router.push({ name: libraryRouteName() })
}

function resumeQuiz(id) {
  router.push({ name: route.name, query: { id } })
}

function toggleCategory(id) {
  const next = new Set(selectedCategoryIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedCategoryIds.value = [...next]
}

async function refreshCatalog() {
  catalogLoading.value = true
  catalogError.value = ''
  try {
    const [catalog, quizzes] = await Promise.all([listQuizCatalog(), listActiveQuizzes()])
    domains.value = catalog.domains
    categories.value = catalog.categories
    activeQuizzes.value = quizzes.filter((quiz) => quiz.id !== quizzQueryId.value)
    if (!selectedDomainId.value && route.query.domaine) {
      selectedDomainId.value = String(route.query.domaine)
    }
    if (route.query.categorie && selectedCategoryIds.value.length === 0) {
      selectedCategoryIds.value = [String(route.query.categorie)]
    }
  } catch (err) {
    catalogError.value = err.message || 'Impossible de préparer le quizz.'
  } finally {
    catalogLoading.value = false
  }
}

async function refreshScope() {
  scopeError.value = ''
  if (!selectedDomainId.value) {
    scope.value = null
    return
  }
  try {
    scope.value = await countQuizScope({
      domainId: selectedDomainId.value,
      categoryIds: selectedCategoryIds.value,
    })
  } catch (err) {
    scope.value = null
    scopeError.value = err.message || 'Impossible de compter les cartes.'
  }
}

function askNext() {
  const card = currentCard.value
  if (!card) return
  const field = fieldsQueue.value[revealedFields.value.length] || null
  targetField.value = field
  choices.value = field ? buildChoices(pool.value, card, field, 4) : []
}

function beginCard(progress) {
  const card = currentCard.value
  if (!card) return
  cardDone.value = false
  showFeedback.value = false
  selectedChoice.value = null
  const fields = cardFields(card)
  const savedQueue = (progress?.queue || []).filter((field) => fields.includes(field))
  if (savedQueue.length >= 2) {
    fieldsQueue.value = savedQueue
    const answered = Math.min(progress.answered || 0, savedQueue.length - 1)
    revealedFields.value = savedQueue.slice(0, answered + 1)
  } else {
    fieldsQueue.value = shuffle(fields)
    revealedFields.value = [fieldsQueue.value[0]]
  }
  if (revealedFields.value.length >= fieldsQueue.value.length) {
    cardDone.value = true
    targetField.value = null
    choices.value = []
    return
  }
  askNext()
}

async function openPlay(id) {
  phase.value = 'loading'
  playError.value = ''
  finishError.value = ''
  try {
    const loaded = await loadQuiz(id)
    quizzId.value = loaded.quiz.id
    quizMeta.value = loaded.quiz
    cards.value = loaded.cards
    pool.value = loaded.pool
    cardIndex.value = loaded.index
    score.value = loaded.score
    missedIds.value = loaded.missedIds
    const progress = parseCardProgress(loaded.quiz.answer)
    if (progress?.done) {
      phase.value = 'results'
      return
    }
    phase.value = 'play'
    beginCard(progress && cardIndex.value === loaded.index ? progress : null)
  } catch (err) {
    phase.value = 'setup'
    playError.value = err.message || 'Impossible de reprendre le quizz.'
  }
}

async function launch() {
  if (!selectedDomainId.value || starting.value) return
  starting.value = true
  startError.value = ''
  try {
    const started = await startQuiz({
      domainId: selectedDomainId.value,
      categoryIds: selectedCategoryIds.value,
      count: questionCount.value,
      revisionsOnly: revisionsOnly.value,
    })
    await router.replace({ name: route.name, query: { id: started.id } })
  } catch (err) {
    startError.value = err.message || 'Impossible de lancer le quizz.'
  } finally {
    starting.value = false
  }
}

async function choose(choice, index) {
  if (busy.value || cardDone.value || !currentCard.value || !quizzId.value) return
  busy.value = true
  selectedChoice.value = index
  showFeedback.value = true
  if (choice.isCorrect) score.value += promptPoints.value
  else if (!missedIds.value.includes(currentCard.value.id)) {
    missedIds.value = [...missedIds.value, currentCard.value.id]
  }
  revealedFields.value = [...revealedFields.value, targetField.value]
  const finishedCard = revealedFields.value.length >= fieldsQueue.value.length
  const lastCard = cardIndex.value >= cards.value.length - 1
  const position = finishedCard
    ? `${Math.min(cardIndex.value + 2, cards.value.length)}/${cards.value.length}`
    : `${cardIndex.value + 1}/${cards.value.length}`
  const answer = finishedCard
    ? lastCard
      ? JSON.stringify({ done: true })
      : ''
    : JSON.stringify({
        queue: fieldsQueue.value,
        answered: revealedFields.value.length - 1,
      })
  try {
    await saveQuizProgress(quizzId.value, {
      score: score.value,
      missedIds: missedIds.value,
      position,
      answer,
    })
    playError.value = ''
  } catch (err) {
    playError.value = err.message || 'La progression n’a pas pu être enregistrée.'
  }
  window.setTimeout(() => {
    showFeedback.value = false
    selectedChoice.value = null
    busy.value = false
    if (!finishedCard) {
      askNext()
      return
    }
    cardDone.value = true
    targetField.value = null
    choices.value = []
    if (lastCard) phase.value = 'results'
  }, 650)
}

function goNextCard() {
  if (cardIndex.value >= cards.value.length - 1) {
    phase.value = 'results'
    return
  }
  cardIndex.value += 1
  beginCard(null)
}

const missedCards = computed(() => cards.value.filter((card) => missedIds.value.includes(card.id)))

async function completeQuiz() {
  if (finishing.value || !quizzId.value) return
  finishing.value = true
  finishError.value = ''
  try {
    await finishQuiz({
      quizzId: quizzId.value,
      domainId: quizMeta.value?.domain || selectedDomainId.value,
      categoryId: quizMeta.value?.category || null,
      score: score.value,
      maxScore: maxScore.value,
      cards: cards.value,
      missedIds: missedIds.value,
    })
    quizzId.value = ''
    phase.value = 'setup'
    await router.replace({ name: route.name, query: {} })
    await refreshCatalog()
  } catch (err) {
    finishError.value = err.message || 'Impossible de clôturer le quizz.'
  } finally {
    finishing.value = false
  }
}

function leaveQuiz() {
  router.push({ name: route.name, query: {} })
}

watch(selectedDomainId, () => {
  const allowed = new Set(domainCategories.value.map((category) => category.id))
  selectedCategoryIds.value = selectedCategoryIds.value.filter((id) => allowed.has(id))
})

watch([selectedDomainId, selectedCategoryIds], () => {
  void refreshScope()
}, { deep: true })

watch(quizzQueryId, (id) => {
  if (id) void openPlay(id)
  else if (phase.value !== 'setup') phase.value = 'setup'
}, { immediate: true })

onMounted(() => {
  void refreshCatalog()
})
</script>

<template>
  <div class="qz-page">
    <header class="qz-header">
      <div class="qz-title-row">
        <h1 class="qz-title">Quizz</h1>
        <button type="button" class="qz-text-btn" @click="goLibrary">Bibliothèque</button>
      </div>
      <p class="qz-subtitle">
        Une carte vaut 1 point. Avec un nom, une image et une description, elle devient deux questions à 0,5 point.
      </p>
    </header>

    <p v-if="phase === 'loading' || (phase === 'setup' && catalogLoading)" class="qz-state">Chargement…</p>
    <p v-if="catalogError || playError || startError" class="qz-error" role="alert">
      {{ playError || startError || catalogError }}
    </p>

    <section v-if="phase === 'setup' && !catalogLoading" class="qz-setup">
      <div v-if="activeQuizzes.length" class="qz-resume">
        <h2>Quizz en cours</h2>
        <article v-for="quiz in activeQuizzes" :key="quiz.id" class="qz-resume__item">
          <p>{{ quizLabel(quiz) }}</p>
          <button type="button" class="qz-primary" @click="resumeQuiz(quiz.id)">Reprendre</button>
        </article>
      </div>

      <form class="qz-form" @submit.prevent="launch">
        <label class="qz-field">
          <span>Domaine</span>
          <select v-model="selectedDomainId" required>
            <option value="" disabled>Choisir un domaine…</option>
            <option v-for="domain in domains" :key="domain.id" :value="domain.id">{{ domain.name }}</option>
          </select>
        </label>

        <fieldset v-if="selectedDomainId" class="qz-field">
          <legend>Catégories</legend>
          <p class="qz-hint">Aucune case cochée : tout le domaine.</p>
          <div class="qz-checks">
            <label v-for="category in domainCategories" :key="category.id" class="qz-check">
              <input
                type="checkbox"
                :checked="selectedCategoryIds.includes(category.id)"
                @change="toggleCategory(category.id)"
              />
              <span>{{ category.name }}</span>
            </label>
          </div>
        </fieldset>

        <label class="qz-field">
          <span>Nombre de cartes : {{ questionCount }} <small>(maximum {{ QUIZ_QUESTION_LIMIT }})</small></span>
          <input v-model.number="questionCount" type="range" min="1" :max="QUIZ_QUESTION_LIMIT" step="1" />
        </label>

        <label class="qz-check qz-check--solo">
          <input v-model="revisionsOnly" type="checkbox" />
          <span>Révisions uniquement</span>
        </label>
        <p v-if="scopeHint" class="qz-hint">{{ scopeHint }}</p>
        <p v-if="scopeError" class="qz-error">{{ scopeError }}</p>
        <p v-if="revisionsOnly" class="qz-hint">
          Seulement les cartes de la table Révision dont la date est atteinte, en commençant par les moins maîtrisées.
        </p>

        <button type="submit" class="qz-primary" :disabled="!selectedDomainId || starting">
          {{ starting ? 'Préparation…' : 'Lancer le quizz' }}
        </button>
      </form>
    </section>

    <section v-else-if="phase === 'play' && currentCard" class="qz-play">
      <div class="qz-progress">
        <span>Carte {{ cardIndex + 1 }} / {{ cards.length }}</span>
        <strong>{{ formatPoints(score) }} / {{ maxScore }}</strong>
      </div>
      <div class="qz-progress__track" aria-hidden="true">
        <div class="qz-progress__fill" :style="{ width: `${((cardIndex + 1) / cards.length) * 100}%` }"></div>
      </div>

      <article class="qz-card">
        <img v-if="revealedFields.includes('icon') && currentCard.icon" class="qz-card__icon" :src="currentCard.icon" alt="" />
        <h2 v-if="revealedFields.includes('name')">{{ currentCard.name }}</h2>
        <RichText v-if="revealedFields.includes('description')" :html="currentCard.description" />
      </article>

      <div v-if="targetField && !cardDone" class="qz-ask">
        <p class="qz-ask__label">
          {{ promptForField(targetField) }}
          <span>{{ formatPoints(promptPoints) }} pt</span>
        </p>
        <div class="qz-choices" :class="{ 'qz-choices--icons': targetField === 'icon' }">
          <button
            v-for="(choice, index) in choices"
            :key="`${targetField}-${index}`"
            type="button"
            class="qz-choice"
            :class="{
              'is-correct': showFeedback && choice.isCorrect,
              'is-wrong': showFeedback && selectedChoice === index && !choice.isCorrect,
            }"
            :disabled="busy && selectedChoice !== index"
            @click="choose(choice, index)"
          >
            <img v-if="targetField === 'icon'" :src="choice.value" alt="" />
            <RichText v-else-if="targetField === 'description'" :html="String(choice.value || '')" />
            <span v-else>{{ choice.value }}</span>
          </button>
        </div>
      </div>

      <button v-if="cardDone" type="button" class="qz-primary" @click="goNextCard">
        {{ cardIndex >= cards.length - 1 ? 'Voir le résultat' : 'Carte suivante' }}
      </button>
      <button type="button" class="qz-text-btn" @click="leaveQuiz">Quitter et reprendre plus tard</button>
    </section>

    <section v-else-if="phase === 'results'" class="qz-results">
      <p class="qz-score">{{ formatPoints(score) }} <span>/ {{ maxScore }}</span></p>
      <h2>{{ missedCards.length ? 'Cartes à revoir' : 'Tout est juste' }}</h2>
      <ul v-if="missedCards.length" class="qz-missed">
        <li v-for="card in missedCards" :key="card.id">
          <strong>{{ card.name }}</strong>
          <RichText v-if="card.description" :html="card.description" />
        </li>
      </ul>
      <p v-if="finishError" class="qz-error" role="alert">{{ finishError }}</p>
      <button type="button" class="qz-primary" :disabled="finishing" @click="completeQuiz">
        {{ finishing ? 'Enregistrement…' : 'Terminer et enregistrer' }}
      </button>
      <button type="button" class="qz-text-btn" @click="leaveQuiz">Reprendre plus tard</button>
    </section>
  </div>
</template>

<style scoped>
.qz-page {
  flex: 1;
  width: 100%;
  padding: 1.5rem 1.25rem 2.5rem;
  box-sizing: border-box;
}

.qz-title-row,
.qz-progress,
.qz-resume__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.qz-title {
  margin: 0;
  font-size: 1.55rem;
  font-weight: 800;
  color: #ad81be;
}

.qz-subtitle,
.qz-hint,
.qz-state {
  color: #6c757d;
  font-weight: 700;
}

.qz-subtitle {
  margin: 0.35rem 0 0;
}

.qz-error {
  color: #c0392b;
  font-weight: 700;
}

.qz-setup,
.qz-play,
.qz-results {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  max-width: 46rem;
}

.qz-form,
.qz-resume,
.qz-card,
.qz-results {
  border: 1px solid rgba(213, 181, 234, 0.4);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
  padding: 1rem;
}

.qz-form,
.qz-resume {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.qz-field,
.qz-check {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  color: #2c3e50;
  font-weight: 800;
}

.qz-field select,
.qz-checks {
  border: 1px solid rgba(213, 181, 234, 0.55);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.9);
  color: #2c3e50;
  font: inherit;
  font-weight: 700;
}

.qz-field select {
  padding: 0.55rem 0.7rem;
}

.qz-checks {
  max-height: 12rem;
  overflow: auto;
  padding: 0.45rem 0.7rem;
}

.qz-check {
  flex-direction: row;
  align-items: center;
  font-weight: 700;
}

.qz-check--solo {
  margin-top: 0.2rem;
}

.qz-field small,
.qz-hint {
  font-weight: 700;
  color: #6c757d;
}

.qz-primary,
.qz-text-btn {
  border: none;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.qz-primary {
  align-self: flex-start;
  border-radius: 999px;
  padding: 0.55rem 1rem;
  color: #fff;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
}

.qz-primary:disabled {
  opacity: 0.55;
  cursor: default;
}

.qz-text-btn {
  background: transparent;
  color: #6b4f7c;
  padding: 0.2rem 0;
}

.qz-resume h2,
.qz-results h2,
.qz-card h2 {
  margin: 0;
  color: #2c3e50;
  font-size: 1.05rem;
}

.qz-progress {
  color: #6b4f7c;
  font-weight: 800;
}

.qz-progress__track {
  height: 4px;
  border-radius: 999px;
  background: rgba(213, 181, 234, 0.35);
  overflow: hidden;
}

.qz-progress__fill {
  height: 100%;
  background: #ad81be;
}

.qz-card {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  min-height: 7rem;
}

.qz-card__icon,
.qz-choice img {
  width: 4.5rem;
  height: 4.5rem;
  object-fit: contain;
  border-radius: 12px;
  background: rgba(213, 181, 234, 0.25);
}

.qz-ask__label {
  display: flex;
  justify-content: space-between;
  gap: 0.5rem;
  margin: 0;
  font-weight: 800;
  color: #6b4f7c;
}

.qz-choices {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.6rem;
}

.qz-choice {
  text-align: left;
  border-radius: 14px;
  border: 1px solid rgba(213, 181, 234, 0.55);
  background: rgba(255, 255, 255, 0.88);
  color: #2c3e50;
  font: inherit;
  font-weight: 700;
  padding: 0.75rem;
  cursor: pointer;
  min-height: 3.2rem;
}

.qz-choice.is-correct {
  border-color: #2e8b57;
  background: rgba(46, 139, 87, 0.16);
}

.qz-choice.is-wrong {
  border-color: #c0392b;
  background: rgba(192, 57, 43, 0.12);
}

.qz-score {
  margin: 0;
  font-size: 2.4rem;
  font-weight: 800;
  color: #ad81be;
}

.qz-score span {
  font-size: 1.1rem;
  color: #6c757d;
}

.qz-missed {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.qz-missed li {
  border-top: 1px solid rgba(213, 181, 234, 0.35);
  padding-top: 0.7rem;
}

@media (max-width: 720px) {
  .qz-choices {
    grid-template-columns: 1fr;
  }
}

@media (prefers-color-scheme: dark) {
  .qz-form,
  .qz-resume,
  .qz-card,
  .qz-results,
  .qz-field select,
  .qz-checks,
  .qz-choice {
    background: rgba(30, 25, 40, 0.72);
    color: #f0e8f8;
  }

  .qz-field,
  .qz-card h2,
  .qz-results h2,
  .qz-resume h2,
  .qz-choice {
    color: #f0e8f8;
  }
}
</style>
