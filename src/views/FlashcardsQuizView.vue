<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FlashcardsBackToTop from '../components/flashcards/FlashcardsBackToTop.vue'
import RichText from '../components/flashcards/RichText.vue'
import {
  countQuizScope,
  finishQuiz,
  listActiveQuizzes,
  listQuizCatalog,
  loadQuiz,
  saveQuizProgress,
  startDailyQuiz,
  startQuiz,
} from '../services/flashcards/flashcardsQuiz.js'
import { answersMatch, buildChoices, cashAnswerAllowed, isCultureGeneraleDomain } from '../utils/flashcards/quizChoices.js'
import { markDailyQuizDone } from '../utils/flashcards/dailyQuiz.js'
import { plainText } from '../utils/flashcards/sanitizeRichText.js'
import {
  QUIZ_QUESTION_LIMIT,
  cardFields,
  parseCardProgress,
  pointsPerPrompt,
  promptForField,
  quizFieldQueue,
} from '../utils/flashcards/quizSelection.js'

const route = useRoute()
const router = useRouter()

const catalogLoading = ref(true)
const catalogError = ref('')
const domains = ref([])
const categories = ref([])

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
const answerMode = ref(null)
const cashAnswer = ref('')
const cashStatus = ref('idle')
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
const quizDomainName = computed(() => {
  const card = currentCard.value
  if (card?.Domaines?.name) return card.Domaines.name
  const domainId = card?.domain || quizMeta.value?.domain || selectedDomainId.value
  return domains.value.find((domain) => domain.id === domainId)?.name || quizMeta.value?.Domaines?.name || ''
})
const cultureQuiz = computed(() => isCultureGeneraleDomain(quizDomainName.value))
const cashAllowed = computed(() => cashAnswerAllowed(currentCard.value, targetField.value))
const cashExpected = computed(() => {
  const card = currentCard.value
  const field = targetField.value
  if (!card || !field || field === 'icon') return ''
  return plainText(String(card[field] ?? ''))
})

const scopeHint = computed(() => {
  if (!scope.value) return ''
  const due = scope.value.due
  const total = scope.value.cards
  return `${due} révision${due > 1 ? 's' : ''} due${due > 1 ? 's' : ''} · ${total} carte${total > 1 ? 's' : ''}`
})

function formatPoints(value) {
  return Number(value || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })
}

function choiceLetter(index) {
  return String.fromCharCode(65 + index)
}

function libraryRouteName() {
  return String(route.name || '').startsWith('embed-') ? 'embed-flashcards' : 'flashcards'
}

function goLibrary() {
  router.push({ name: libraryRouteName() })
}

async function goBack() {
  if (phase.value === 'setup') {
    goLibrary()
    return
  }
  const leavingResults = phase.value === 'results'
  leaveQuiz()
  if (leavingResults) await refreshCatalog('')
}

function openMissedCard(card) {
  router.push({
    name: libraryRouteName(),
    query: {
      domaine: card.domain,
      categorie: card.category,
      carte: card.id,
      retour: quizzId.value,
    },
  })
}

function toggleCategory(id) {
  const next = new Set(selectedCategoryIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedCategoryIds.value = [...next]
}

async function refreshCatalog(keepId = quizzQueryId.value) {
  catalogLoading.value = true
  catalogError.value = ''
  try {
    const [catalog] = await Promise.all([listQuizCatalog(), listActiveQuizzes(keepId)])
    domains.value = catalog.domains
    categories.value = catalog.categories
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
  answerMode.value = null
  cashAnswer.value = ''
  cashStatus.value = 'idle'
  if (cultureQuiz.value && field && cashAnswerAllowed(card, field)) {
    choices.value = []
    return
  }
  if (cultureQuiz.value && field) answerMode.value = 'carre'
  choices.value = field ? buildChoices(pool.value, card, field, 4) : []
}

function clearAnswerMode() {
  if (busy.value) return
  answerMode.value = null
  cashAnswer.value = ''
  cashStatus.value = 'idle'
  choices.value = []
}

function selectAnswerMode(mode) {
  if (!targetField.value || cardDone.value || busy.value) return
  if (mode === 'cash' && !cashAnswerAllowed(currentCard.value, targetField.value)) return
  answerMode.value = mode
  cashAnswer.value = ''
  cashStatus.value = 'idle'
  choices.value =
    mode === 'carre' && currentCard.value
      ? buildChoices(pool.value, currentCard.value, targetField.value, 4)
      : []
}

function cardIsCulture(card) {
  const domainName =
    card?.Domaines?.name ||
    domains.value.find((domain) => domain.id === card?.domain)?.name ||
    ''
  return isCultureGeneraleDomain(domainName)
}

function beginCard(progress) {
  const card = currentCard.value
  if (!card) return
  cardDone.value = false
  showFeedback.value = false
  selectedChoice.value = null
  const fields = cardFields(card)
  const culture = cardIsCulture(card)
  const savedQueue = (progress?.queue || []).filter((field) => fields.includes(field))
  const savedAsksTitle = culture && savedQueue.slice(1).includes('name')
  if (savedQueue.length >= 2 && !savedAsksTitle) {
    fieldsQueue.value = savedQueue
    const answered = Math.min(progress.answered || 0, savedQueue.length - 1)
    revealedFields.value = savedQueue.slice(0, answered + 1)
  } else {
    fieldsQueue.value = quizFieldQueue(card, { culture })
    revealedFields.value = [fieldsQueue.value[0]]
  }
  if (revealedFields.value.length >= fieldsQueue.value.length) {
    cardDone.value = true
    targetField.value = null
    choices.value = []
    answerMode.value = null
    cashAnswer.value = ''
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

async function launchDaily() {
  if (starting.value) return
  starting.value = true
  startError.value = ''
  phase.value = 'loading'
  try {
    const started = await startDailyQuiz()
    await router.replace({ name: route.name, query: { id: started.id } })
  } catch (err) {
    phase.value = 'setup'
    startError.value = err.message || 'Impossible de lancer le quizz du jour.'
  } finally {
    starting.value = false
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

async function gradeAnswer(isCorrect, choiceIndex = null) {
  if (busy.value || cardDone.value || !currentCard.value || !quizzId.value) return
  busy.value = true
  selectedChoice.value = choiceIndex
  showFeedback.value = true
  if (isCorrect) score.value += promptPoints.value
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
    answerMode.value = null
    cashAnswer.value = ''
    cashStatus.value = 'idle'
    busy.value = false
    if (!finishedCard) {
      askNext()
      return
    }
    cardDone.value = true
    targetField.value = null
    choices.value = []
    if (lastCard) phase.value = 'results'
  }, cashStatus.value === 'incorrect' ? 1400 : 650)
}

async function choose(choice, index) {
  await gradeAnswer(Boolean(choice?.isCorrect), index)
}

async function submitCash() {
  if (answerMode.value !== 'cash' || !cashAnswer.value.trim()) return
  const isCorrect = answersMatch(cashAnswer.value, cashExpected.value)
  cashStatus.value = isCorrect ? 'correct' : 'incorrect'
  await gradeAnswer(isCorrect)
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

const scoreRatio = computed(() => (maxScore.value ? score.value / maxScore.value : 0))
const scoreTone = computed(() => {
  if (scoreRatio.value >= 0.8) return 'is-good'
  if (scoreRatio.value >= 0.5) return 'is-mid'
  return 'is-low'
})

async function completeQuiz() {
  if (finishing.value || !quizzId.value) return
  finishing.value = true
  finishError.value = ''
  try {
    await finishQuiz({
      quizzId: quizzId.value,
      domainId: quizMeta.value?.domain || cards.value[0]?.domain || selectedDomainId.value,
      categoryId: quizMeta.value?.category || null,
      score: score.value,
      maxScore: maxScore.value,
      cards: cards.value,
      missedIds: missedIds.value,
    })
    if (quizMeta.value?.questions100) markDailyQuizDone()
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
  if (!quizzQueryId.value && route.query.jour === '1') void launchDaily()
})
</script>

<template>
  <div class="qz-page">
    <header class="qz-header">
      <button type="button" class="qz-back" @click="goBack">
        {{ phase === 'setup' ? '← Flashcards' : '← Quizz' }}
      </button>
      <h1 class="qz-title">Quizz</h1>
      <p class="qz-subtitle">
        Une carte vaut 1 point. Avec un nom, une image et une description, elle devient deux questions à 0,5 point.
      </p>
    </header>

    <p v-if="phase === 'loading' || (phase === 'setup' && catalogLoading)" class="qz-state">Chargement…</p>
    <p v-if="catalogError || playError || startError" class="qz-error" role="alert">
      {{ playError || startError || catalogError }}
    </p>

    <section v-if="phase === 'setup' && !catalogLoading" class="qz-setup">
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
          <span class="qz-range__label">
            Nombre de cartes
            <strong>{{ questionCount }}</strong>
          </span>
          <input
            v-model.number="questionCount"
            class="qz-range"
            type="range"
            min="1"
            :max="QUIZ_QUESTION_LIMIT"
            step="1"
            :style="{ '--qz-fill': `${((questionCount - 1) / (QUIZ_QUESTION_LIMIT - 1)) * 100}%` }"
            :aria-valuetext="`${questionCount} cartes`"
          />
          <span class="qz-range__scale"><span>1</span><span>{{ QUIZ_QUESTION_LIMIT }}</span></span>
        </label>

        <label class="qz-check qz-check--solo">
          <input v-model="revisionsOnly" type="checkbox" />
          <span>Révisions uniquement</span>
        </label>
        <p v-if="scopeHint" class="qz-hint">{{ scopeHint }}</p>
        <p v-if="scopeError" class="qz-error">{{ scopeError }}</p>
        <p v-if="revisionsOnly" class="qz-hint">
          Les cartes à réviser passent en premier. S’il n’y en a pas assez, le quizz prend ensuite celles dont la date est la plus proche.
        </p>
        <p v-else class="qz-hint">
          Environ 80 % de cartes à réviser et 20 % de nouvelles cartes. S’il n’y a pas assez de révisions dues, les dates les plus proches complètent le quizz.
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
        <div v-if="cultureQuiz && cashAllowed && !answerMode" class="qz-modes">
          <button type="button" class="qz-mode" @click="selectAnswerMode('cash')">
            <strong>Cash</strong>
            <span>Écrire la réponse</span>
          </button>
          <button type="button" class="qz-mode" @click="selectAnswerMode('carre')">
            <strong>Carré</strong>
            <span>Choisir parmi 4 réponses</span>
          </button>
        </div>
        <form v-else-if="answerMode === 'cash'" class="qz-cash" @submit.prevent="submitCash">
          <input
            v-model="cashAnswer"
            type="text"
            autocomplete="off"
            placeholder="Ta réponse"
            aria-label="Réponse écrite"
            :disabled="busy"
          />
          <button type="submit" class="qz-primary" :disabled="busy || !cashAnswer.trim()">Valider</button>
          <button v-if="!busy" type="button" class="qz-mode-back" @click="clearAnswerMode">Changer</button>
          <p v-if="showFeedback" class="qz-cash__feedback" :class="cashStatus === 'correct' ? 'is-correct' : 'is-wrong'">
            {{ cashStatus === 'correct' ? 'Juste' : `Réponse : ${cashExpected}` }}
          </p>
        </form>
        <div
          v-else
          class="qz-choices"
          :class="{
            'qz-choices--icons': targetField === 'icon',
            'qz-choices--stack': targetField === 'description',
          }"
        >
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
            <span class="qz-choice__mark" aria-hidden="true">{{ choiceLetter(index) }}</span>
            <img v-if="targetField === 'icon'" :src="choice.value" alt="" />
            <RichText v-else-if="targetField === 'description'" class="qz-choice__text" :html="String(choice.value || '')" />
            <span v-else class="qz-choice__text">{{ choice.value }}</span>
          </button>
        </div>
        <button
          v-if="cultureQuiz && cashAllowed && answerMode === 'carre' && !busy"
          type="button"
          class="qz-mode-back"
          @click="clearAnswerMode"
        >
          Changer
        </button>
      </div>

      <button v-if="cardDone" type="button" class="qz-primary qz-next" @click="goNextCard">
        {{ cardIndex >= cards.length - 1 ? 'Voir le résultat' : 'Carte suivante' }}
      </button>
    </section>

    <section v-else-if="phase === 'results'" class="qz-results">
      <div class="qz-results__head">
        <div>
          <p class="qz-results__kicker">Résultat</p>
          <h2>{{ missedCards.length ? 'Cartes à revoir' : 'Tout est juste' }}</h2>
        </div>
        <p class="qz-score" :class="scoreTone">
          {{ formatPoints(score) }}
          <span>/ {{ maxScore }}</span>
        </p>
      </div>

      <ul v-if="missedCards.length" class="qz-missed">
        <li v-for="card in missedCards" :key="card.id">
          <div class="qz-missed__body">
            <strong>{{ card.name }}</strong>
            <RichText v-if="card.description" :html="card.description" />
          </div>
          <button
            type="button"
            class="qz-missed__go"
            :aria-label="`Voir la carte ${card.name}`"
            @click="openMissedCard(card)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="none"
                stroke="currentColor"
                stroke-width="2.2"
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M9 6l6 6-6 6"
              />
            </svg>
          </button>
        </li>
      </ul>

      <div class="qz-results__footer">
        <p v-if="finishError" class="qz-error" role="alert">{{ finishError }}</p>
        <button type="button" class="qz-finish" :disabled="finishing" @click="completeQuiz">
          {{ finishing ? 'Enregistrement…' : 'Terminer et Enregistrer' }}
        </button>
      </div>
    </section>
    <FlashcardsBackToTop />
  </div>
</template>

<style scoped>
.qz-page {
  flex: 1;
  width: 100%;
  max-width: none;
  padding: 1.5rem 1.25rem 2.5rem;
  box-sizing: border-box;
}

.qz-header {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  text-align: center;
  margin-bottom: 1rem;
}

.qz-back {
  align-self: flex-start;
  margin-bottom: 0.65rem;
  padding: 0.25rem 0;
  border: none;
  background: transparent;
  color: #6b4f7c;
  font: inherit;
  font-weight: 700;
  font-size: 0.9rem;
  cursor: pointer;
}

.qz-progress,
.qz-resume__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.qz-title {
  margin: 0;
  font-size: 2rem;
  font-weight: 800;
  color: #2c3e50;
  letter-spacing: -0.5px;
}

.qz-subtitle,
.qz-hint,
.qz-state {
  color: #6c757d;
  font-weight: 700;
}

.qz-subtitle {
  margin: 0.5rem auto 0;
  max-width: 40rem;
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
  width: 100%;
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
  gap: 0.4rem;
  margin: 0;
  padding: 0;
  border: 0;
  min-inline-size: 0;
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
  width: 100%;
  box-sizing: border-box;
  padding: 0.65rem 2.2rem 0.65rem 0.75rem;
  appearance: none;
  background-image:
    linear-gradient(45deg, transparent 50%, #ad81be 50%),
    linear-gradient(135deg, #ad81be 50%, transparent 50%);
  background-position:
    calc(100% - 1.05rem) 50%,
    calc(100% - 0.7rem) 50%;
  background-size: 6px 6px, 6px 6px;
  background-repeat: no-repeat;
}

.qz-checks {
  max-height: 12rem;
  overflow: auto;
  padding: 0.35rem 0.7rem;
}

.qz-range__label {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.qz-range__label strong {
  min-width: 2.2rem;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  text-align: center;
  color: #fff;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
}

.qz-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 0.45rem;
  margin: 0.35rem 0 0;
  border-radius: 999px;
  background: linear-gradient(90deg, #ad81be var(--qz-fill), rgba(213, 181, 234, 0.45) var(--qz-fill));
  cursor: pointer;
}

.qz-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 1.15rem;
  height: 1.15rem;
  border: 3px solid #ad81be;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 2px 6px rgba(173, 129, 190, 0.35);
  cursor: pointer;
}

.qz-range::-moz-range-track {
  height: 0.45rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
}

.qz-range::-moz-range-thumb {
  width: 1.05rem;
  height: 1.05rem;
  border: 3px solid #ad81be;
  border-radius: 50%;
  background: #fff;
  cursor: pointer;
}

.qz-range__scale {
  display: flex;
  justify-content: space-between;
  color: #8d7b99;
  font-size: 0.75rem;
  font-weight: 800;
}

.qz-check {
  flex-direction: row;
  align-items: center;
  gap: 0.55rem;
  font-weight: 700;
}

.qz-check input {
  width: 1.05rem;
  height: 1.05rem;
  margin: 0;
  accent-color: #ad81be;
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

.qz-next {
  align-self: flex-end;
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
  align-items: center;
  gap: 0.55rem;
  min-height: 7rem;
  text-align: center;
}

.qz-card h2,
.qz-card :deep(.rich-text) {
  width: 100%;
  text-align: center;
}

.qz-card__icon {
  width: 4.5rem;
  height: 4.5rem;
  object-fit: contain;
  border-radius: 12px;
  background: rgba(213, 181, 234, 0.25);
}

.qz-ask {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.95rem 1rem 1.05rem;
  border: 1px solid rgba(213, 181, 234, 0.4);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.55);
}

.qz-ask__label {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-weight: 800;
  color: #6b4f7c;
}

.qz-ask__label span {
  flex-shrink: 0;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  background: rgba(213, 181, 234, 0.28);
  color: #6b4f7c;
  font-size: 0.78rem;
}

.qz-modes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: 0.7rem;
  width: 100%;
}

.qz-mode {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.2rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.7);
  background: rgba(255, 255, 255, 0.9);
  color: #2c3e50;
  font: inherit;
  padding: 0.9rem 1rem;
  cursor: pointer;
  text-align: left;
}

.qz-mode strong {
  color: #6b4f7c;
  font-size: 1.05rem;
}

.qz-mode span {
  color: #6d7a86;
  font-size: 0.88rem;
  font-weight: 600;
}

.qz-mode-back {
  align-self: flex-start;
  border: 0;
  background: transparent;
  color: #6b4f7c;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
  padding: 0.2rem 0;
}

.qz-cash {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  width: 100%;
}

.qz-cash input {
  flex: 1 1 14rem;
  min-width: 0;
  border-radius: 12px;
  border: 1px solid rgba(213, 181, 234, 0.7);
  background: rgba(255, 255, 255, 0.92);
  color: #2c3e50;
  font: inherit;
  font-weight: 700;
  padding: 0.7rem 0.85rem;
}

.qz-cash__feedback {
  flex: 1 0 100%;
  margin: 0;
  font-weight: 800;
}

.qz-cash__feedback.is-correct {
  color: #2e8b57;
}

.qz-cash__feedback.is-wrong {
  color: #c0392b;
}

.qz-choices {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  width: 100%;
}

.qz-choices--stack {
  grid-template-columns: 1fr;
}

.qz-choice {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  min-width: 0;
  min-height: 3.7rem;
  text-align: left;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.55);
  background: rgba(255, 255, 255, 0.92);
  color: #2c3e50;
  font: inherit;
  font-weight: 700;
  padding: 0.7rem 0.85rem;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(173, 129, 190, 0.08);
  transition:
    transform 0.15s ease,
    border-color 0.15s ease,
    box-shadow 0.15s ease,
    background 0.15s ease;
}

.qz-choice:hover:not(:disabled) {
  transform: translateY(-1px);
  border-color: #ad81be;
  background: #fff;
  box-shadow: 0 10px 20px rgba(173, 129, 190, 0.16);
}

.qz-choice:focus-visible {
  outline: 2px solid #ad81be;
  outline-offset: 2px;
}

.qz-choice:disabled {
  cursor: default;
}

.qz-choice__mark {
  flex-shrink: 0;
  width: 1.9rem;
  height: 1.9rem;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(213, 181, 234, 0.38);
  color: #6b4f7c;
  font-size: 0.82rem;
  font-weight: 800;
}

.qz-choice__text {
  min-width: 0;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.qz-choice img {
  width: 7.2rem;
  height: 4.8rem;
  object-fit: contain;
  border-radius: 10px;
  background: rgba(213, 181, 234, 0.18);
}

.qz-choices--icons .qz-choice {
  flex-direction: column;
  justify-content: center;
  min-height: 9rem;
  padding: 0.85rem 0.7rem 1rem;
}

.qz-choices--icons .qz-choice__mark {
  align-self: flex-start;
}

.qz-choice.is-correct {
  border-color: #2e8b57;
  background: rgba(46, 139, 87, 0.14);
  box-shadow: none;
}

.qz-choice.is-wrong {
  border-color: #c0392b;
  background: rgba(192, 57, 43, 0.12);
  box-shadow: none;
}

.qz-choice.is-correct .qz-choice__mark {
  background: #2e8b57;
  color: #fff;
}

.qz-choice.is-wrong .qz-choice__mark {
  background: #c0392b;
  color: #fff;
}

.qz-results {
  gap: 1.1rem;
  padding: 1.15rem 1.15rem 1.25rem;
}

.qz-results__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  padding-bottom: 0.95rem;
  border-bottom: 1px solid rgba(213, 181, 234, 0.45);
}

.qz-results__kicker {
  margin: 0 0 0.2rem;
  color: #8d7b99;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.qz-results h2 {
  margin: 0;
}

.qz-score {
  margin: 0;
  flex-shrink: 0;
  text-align: right;
  font-size: 2.15rem;
  font-weight: 800;
  line-height: 1;
  color: #ad81be;
}

.qz-score span {
  display: block;
  margin-top: 0.2rem;
  font-size: 0.95rem;
  color: #6c757d;
}

.qz-score.is-good {
  color: #2e8b57;
}

.qz-score.is-mid {
  color: #c47b12;
}

.qz-score.is-low {
  color: #c0392b;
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
  display: grid;
  grid-template-columns: minmax(0, 1fr) 2.6rem;
  align-items: center;
  gap: 0.85rem;
  padding: 0.85rem 0.9rem;
  border: 1px solid rgba(213, 181, 234, 0.42);
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.78);
}

.qz-missed__body {
  min-width: 0;
}

.qz-missed__body strong {
  display: block;
  color: #2c3e50;
}

.qz-missed__go {
  width: 2.6rem;
  height: 2.6rem;
  border: 0;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(213, 181, 234, 0.38);
  color: #6b4f7c;
  cursor: pointer;
}

.qz-missed__go svg {
  width: 1.15rem;
  height: 1.15rem;
}

.qz-missed__go:hover {
  background: #ad81be;
  color: #fff;
}

.qz-results__footer {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.65rem;
  margin-top: 0.25rem;
  padding-top: 1rem;
  border-top: 1px solid rgba(213, 181, 234, 0.45);
}

.qz-finish {
  border: 0;
  border-radius: 999px;
  padding: 0.7rem 1.15rem;
  color: #fff;
  background: linear-gradient(135deg, #3cb371, #2e8b57);
  box-shadow: 0 8px 18px rgba(46, 139, 87, 0.28);
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.qz-finish:disabled {
  opacity: 0.6;
  cursor: default;
}

@media (max-width: 720px) {
  .qz-choices,
  .qz-choices--icons {
    grid-template-columns: 1fr;
  }

  .qz-results__head {
    align-items: flex-start;
  }
}

@media (prefers-color-scheme: dark) {
  .qz-title {
    color: #f0e8f8;
  }

  .qz-form,
  .qz-resume,
  .qz-card,
  .qz-results,
  .qz-checks,
  .qz-ask,
  .qz-choice {
    background: rgba(30, 25, 40, 0.72);
    color: #f0e8f8;
  }

  .qz-choice:hover:not(:disabled) {
    background: rgba(42, 34, 54, 0.92);
  }

  .qz-choice__mark {
    background: rgba(173, 129, 190, 0.28);
    color: #f0e8f8;
  }

  .qz-ask__label span {
    background: rgba(173, 129, 190, 0.22);
    color: #f0e8f8;
  }

  .qz-field select {
    background-color: rgba(30, 25, 40, 0.72);
    color: #f0e8f8;
  }

  .qz-field,
  .qz-card h2,
  .qz-results h2,
  .qz-resume h2,
  .qz-choice,
  .qz-missed__body strong {
    color: #f0e8f8;
  }

  .qz-missed li {
    background: rgba(30, 25, 40, 0.72);
  }

  .qz-missed__go {
    background: rgba(173, 129, 190, 0.28);
    color: #f0e8f8;
  }
}
</style>
