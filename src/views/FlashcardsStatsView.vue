<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FlashcardsBackToTop from '../components/flashcards/FlashcardsBackToTop.vue'
import { listFlashcardLibrary } from '../services/flashcards/flashcardsLibrary.js'
import { listQuizCatalog } from '../services/flashcards/flashcardsQuiz.js'
import { listQuizStats } from '../services/flashcards/flashcardsStats.js'
import {
  averageScorePercent,
  currentMonthRange,
  dailyScorePoints,
  matchReviewCard,
  monthCells,
  parseQuizScore,
  reviewCardNames,
  scoreTrend,
  statsInPeriod,
  statsLocalDate,
  statsLocalTime,
  statsMatchScope,
} from '../utils/flashcards/quizStats.js'

const route = useRoute()
const router = useRouter()

const loading = ref(true)
const loadError = ref('')
const domains = ref([])
const categories = ref([])
const cards = ref([])
const rows = ref([])

function queryDay(value, fallback = '') {
  const raw = String(value || '')
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : fallback
}

const month = currentMonthRange()
const domainId = ref(String(route.query.domaine || ''))
const categoryId = ref(String(route.query.categorie || ''))
const startDate = ref(queryDay(route.query.du, month.start))
const endDate = ref(queryDay(route.query.au, month.end))
const visibleMonth = ref(startDate.value.slice(0, 7))
const selectedDay = ref(queryDay(route.query.jour))
const viewMode = ref(route.query.vue === 'graphique' ? 'graph' : 'calendar')

const weekDays = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const chartBox = { width: 720, height: 280, left: 46, right: 18, top: 18, bottom: 42 }

const domainCategories = computed(() =>
  domainId.value ? categories.value.filter((category) => category.domain === domainId.value) : [],
)

const scopedRows = computed(() =>
  rows.value.filter(
    (row) =>
      statsMatchScope(row, { domainId: domainId.value, categoryId: categoryId.value }) &&
      statsInPeriod(row, startDate.value, endDate.value),
  ),
)

const quizCount = computed(() => scopedRows.value.length)
const averagePercent = computed(() => averageScorePercent(scopedRows.value))

const rowsByDay = computed(() => {
  const groups = new Map()
  for (const row of scopedRows.value) {
    const day = statsLocalDate(row.date)
    if (!groups.has(day)) groups.set(day, [])
    groups.get(day).push(row)
  }
  return groups
})

const calendarYear = computed(() => Number(visibleMonth.value.slice(0, 4)))
const calendarMonth = computed(() => Number(visibleMonth.value.slice(5, 7)) - 1)
const calendarCells = computed(() => monthCells(calendarYear.value, calendarMonth.value))

const monthLabel = computed(() =>
  new Date(calendarYear.value, calendarMonth.value, 1).toLocaleDateString('fr-FR', {
    month: 'long',
    year: 'numeric',
  }),
)

const selectedRows = computed(() => rowsByDay.value.get(selectedDay.value) || [])

const chartPoints = computed(() => dailyScorePoints(scopedRows.value))
const chartTrend = computed(() => scoreTrend(chartPoints.value))

const chartModel = computed(() => {
  const points = chartPoints.value
  const innerWidth = chartBox.width - chartBox.left - chartBox.right
  const innerHeight = chartBox.height - chartBox.top - chartBox.bottom
  const yFor = (percent) => chartBox.top + (1 - Math.min(100, Math.max(0, percent)) / 100) * innerHeight
  const coords = points.map((point, index) => {
    const x =
      points.length === 1
        ? chartBox.left + innerWidth / 2
        : chartBox.left + (index / (points.length - 1)) * innerWidth
    return { ...point, x, y: yFor(point.percent) }
  })
  const trend = chartTrend.value
  const trendLine =
    trend && coords.length >= 2
      ? {
          x1: coords[0].x,
          y1: yFor(trend.start),
          x2: coords[coords.length - 1].x,
          y2: yFor(trend.end),
        }
      : null
  const labelIndexes = new Set()
  if (coords.length) {
    const steps = Math.min(5, coords.length - 1)
    for (let step = 0; step <= steps; step += 1) {
      labelIndexes.add(Math.round((step * (coords.length - 1)) / Math.max(steps, 1)))
    }
  }
  return {
    coords,
    trendLine,
    polyline: coords.map((point) => `${point.x},${point.y}`).join(' '),
    yTicks: [0, 25, 50, 75, 100].map((value) => ({ value, y: yFor(value) })),
    labels: coords.filter((_, index) => labelIndexes.has(index)),
  }
})

const trendLabel = computed(() => {
  const trend = chartTrend.value
  if (!trend) return ''
  const delta = trend.end - trend.start
  if (delta >= 2) return 'En progression'
  if (delta <= -2) return 'En baisse'
  return 'Stable'
})

const trendTone = computed(() => {
  if (trendLabel.value === 'En progression') return 'is-good'
  if (trendLabel.value === 'En baisse') return 'is-low'
  return 'is-mid'
})

const selectedDayLabel = computed(() => {
  if (!selectedDay.value) return ''
  const [year, monthNumber, day] = selectedDay.value.split('-').map(Number)
  return new Date(year, monthNumber - 1, day).toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
})

const scopeLabel = computed(() => {
  const domain = domains.value.find((item) => item.id === domainId.value)?.name
  const category = categories.value.find((item) => item.id === categoryId.value)?.name
  if (domain && category) return `${domain} · ${category}`
  if (domain) return domain
  return 'Tous les domaines'
})

function libraryRouteName() {
  return String(route.name || '').startsWith('embed-') ? 'embed-flashcards' : 'flashcards'
}

function reviewCard(row, name) {
  return matchReviewCard(name, cards.value, { domainId: row.domain, categoryId: row.category })
}

function openReviewCard(row, name) {
  const card = reviewCard(row, name)
  if (!card?.id || !card.domain || !card.category) return
  const query = {
    domaine: card.domain,
    categorie: card.category,
    carte: card.id,
    stats: '1',
    du: startDate.value,
    au: endDate.value,
    jour: selectedDay.value,
  }
  if (domainId.value) query.statsDomaine = domainId.value
  if (categoryId.value) query.statsCategorie = categoryId.value
  if (viewMode.value === 'graph') query.vue = 'graphique'
  router.push({ name: libraryRouteName(), query })
}

function goBack() {
  const query = {}
  if (domainId.value) query.domaine = domainId.value
  if (categoryId.value) query.categorie = categoryId.value
  router.push({ name: libraryRouteName(), query })
}

function shortDay(iso) {
  const [year, monthNumber, day] = String(iso || '').split('-').map(Number)
  if (!year || !monthNumber || !day) return ''
  return new Date(year, monthNumber - 1, day).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
  })
}

function formatPercent(value) {
  if (value == null) return '—'
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
}

function scoreTone(percent) {
  if (percent == null) return ''
  if (percent >= 80) return 'is-good'
  if (percent >= 50) return 'is-mid'
  return 'is-low'
}

function quizDomain(row) {
  return row.Domaines?.name || 'Domaine retiré'
}

function quizCategory(row) {
  if (row.Categories?.name) return row.Categories.name
  return 'Toutes les catégories'
}

function dayCount(iso) {
  return rowsByDay.value.get(iso)?.length || 0
}

function dayInPeriod(iso) {
  if (startDate.value && iso < startDate.value) return false
  if (endDate.value && iso > endDate.value) return false
  return true
}

function selectDay(iso) {
  if (!dayCount(iso) || !dayInPeriod(iso)) return
  selectedDay.value = selectedDay.value === iso ? '' : iso
}

function shiftMonth(delta) {
  const next = new Date(calendarYear.value, calendarMonth.value + delta, 1)
  const range = currentMonthRange(next)
  visibleMonth.value = range.start.slice(0, 7)
  startDate.value = range.start
  endDate.value = range.end
  selectedDay.value = ''
}

function syncVisibleMonth() {
  if (startDate.value) visibleMonth.value = startDate.value.slice(0, 7)
  if (selectedDay.value && !rowsByDay.value.has(selectedDay.value)) selectedDay.value = ''
}

watch(domainId, () => {
  const allowed = new Set(domainCategories.value.map((category) => category.id))
  if (categoryId.value && !allowed.has(categoryId.value)) categoryId.value = ''
})

watch([startDate, endDate, domainId, categoryId], () => {
  if (startDate.value && endDate.value && startDate.value > endDate.value) {
    const swap = startDate.value
    startDate.value = endDate.value
    endDate.value = swap
  }
  syncVisibleMonth()
})

async function loadStats() {
  loading.value = true
  loadError.value = ''
  try {
    const [catalog, stats, library] = await Promise.all([
      listQuizCatalog(),
      listQuizStats(),
      listFlashcardLibrary(),
    ])
    domains.value = catalog.domains
    categories.value = catalog.categories
    cards.value = library.cards
    rows.value = stats
    if (categoryId.value && !domainId.value) {
      domainId.value = categories.value.find((category) => category.id === categoryId.value)?.domain || ''
    }
  } catch (err) {
    loadError.value = err.message || 'Impossible de charger les statistiques.'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadStats()
})
</script>

<template>
  <div class="st-page">
    <header class="st-header">
      <button type="button" class="st-back" @click="goBack">← Flashcards</button>
      <h1 class="st-title">Statistiques</h1>
      <p class="st-subtitle">{{ scopeLabel }}</p>
    </header>

    <p v-if="loading" class="st-state">Chargement…</p>
    <p v-else-if="loadError" class="st-error" role="alert">{{ loadError }}</p>

    <template v-else>
      <section class="st-filters">
        <label>
          <span>Domaine</span>
          <select v-model="domainId">
            <option value="">Tous les domaines</option>
            <option v-for="domain in domains" :key="domain.id" :value="domain.id">{{ domain.name }}</option>
          </select>
        </label>
        <label>
          <span>Catégorie</span>
          <select v-model="categoryId" :disabled="!domainId">
            <option value="">Toutes les catégories</option>
            <option v-for="category in domainCategories" :key="category.id" :value="category.id">
              {{ category.name }}
            </option>
          </select>
        </label>
        <label>
          <span>Du</span>
          <input v-model="startDate" type="date" />
        </label>
        <label>
          <span>Au</span>
          <input v-model="endDate" type="date" />
        </label>
      </section>

      <section class="st-summary">
        <article>
          <p>Quizz faits</p>
          <strong>{{ quizCount }}</strong>
        </article>
        <article>
          <p>Moyenne</p>
          <strong :class="scoreTone(averagePercent)">{{ formatPercent(averagePercent) }}</strong>
        </article>
      </section>

      <div class="st-views" role="tablist" aria-label="Affichage des statistiques">
        <button
          type="button"
          role="tab"
          :aria-selected="viewMode === 'calendar'"
          :class="{ 'is-active': viewMode === 'calendar' }"
          @click="viewMode = 'calendar'"
        >
          Calendrier
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="viewMode === 'graph'"
          :class="{ 'is-active': viewMode === 'graph' }"
          @click="viewMode = 'graph'"
        >
          Graphique
        </button>
      </div>

      <section v-if="viewMode === 'calendar'" class="st-calendar">
        <div class="st-calendar__nav">
          <button type="button" @click="shiftMonth(-1)">←</button>
          <h2>{{ monthLabel }}</h2>
          <button type="button" @click="shiftMonth(1)">→</button>
        </div>
        <div class="st-calendar__week">
          <span v-for="day in weekDays" :key="day">{{ day }}</span>
        </div>
        <div class="st-calendar__grid">
          <button
            v-for="cell in calendarCells"
            :key="cell.iso"
            type="button"
            class="st-day"
            :class="{
              'is-out': !cell.inMonth,
              'is-muted': !dayInPeriod(cell.iso),
              'has-quiz': dayCount(cell.iso) > 0 && dayInPeriod(cell.iso),
              'is-selected': selectedDay === cell.iso,
            }"
            :disabled="!dayCount(cell.iso) || !dayInPeriod(cell.iso)"
            @click="selectDay(cell.iso)"
          >
            <span>{{ cell.day }}</span>
            <small v-if="dayCount(cell.iso) && dayInPeriod(cell.iso)">{{ dayCount(cell.iso) }}</small>
          </button>
        </div>
        <p v-if="!quizCount" class="st-state">Aucun quizz sur cette période.</p>
        <p v-else class="st-hint">Clique sur un jour pour voir le détail des quizz.</p>
      </section>

      <section v-else class="st-chart">
        <div class="st-chart__head">
          <div>
            <h2>Progression</h2>
            <p>Moyenne quotidienne des scores, en pourcentage.</p>
          </div>
          <strong v-if="trendLabel" :class="trendTone">{{ trendLabel }}</strong>
        </div>
        <p v-if="!chartPoints.length" class="st-state">Aucun quizz sur cette période.</p>
        <svg
          v-else
          class="st-chart__svg"
          :viewBox="`0 0 ${chartBox.width} ${chartBox.height}`"
          role="img"
          :aria-label="`Courbe des scores, ${chartPoints.length} jour${chartPoints.length > 1 ? 's' : ''}`"
        >
          <g v-for="tick in chartModel.yTicks" :key="tick.value">
            <line
              :x1="chartBox.left"
              :x2="chartBox.width - chartBox.right"
              :y1="tick.y"
              :y2="tick.y"
              class="st-chart__grid"
            />
            <text :x="chartBox.left - 8" :y="tick.y + 4" class="st-chart__tick" text-anchor="end">
              {{ tick.value }}
            </text>
          </g>
          <line
            v-if="chartModel.trendLine"
            :x1="chartModel.trendLine.x1"
            :y1="chartModel.trendLine.y1"
            :x2="chartModel.trendLine.x2"
            :y2="chartModel.trendLine.y2"
            class="st-chart__trend"
          />
          <polyline v-if="chartModel.coords.length > 1" :points="chartModel.polyline" class="st-chart__line" />
          <g v-for="point in chartModel.coords" :key="point.day">
            <circle
              :cx="point.x"
              :cy="point.y"
              r="5.5"
              class="st-chart__dot"
              :class="{ 'is-selected': selectedDay === point.day }"
              role="button"
              tabindex="0"
              :aria-label="`${shortDay(point.day)}, ${formatPercent(point.percent)}`"
              @click="selectDay(point.day)"
              @keydown.enter.prevent="selectDay(point.day)"
              @keydown.space.prevent="selectDay(point.day)"
            >
              <title>{{ shortDay(point.day) }} · {{ formatPercent(point.percent) }}</title>
            </circle>
          </g>
          <text
            v-for="(point, index) in chartModel.labels"
            :key="`label-${point.day}`"
            :x="point.x"
            :y="chartBox.height - 14"
            class="st-chart__tick"
            :text-anchor="index === 0 ? 'start' : index === chartModel.labels.length - 1 ? 'end' : 'middle'"
          >
            {{ shortDay(point.day) }}
          </text>
        </svg>
        <p v-if="chartPoints.length === 1" class="st-hint">Un seul jour avec des quizz sur cette période.</p>
        <p v-else-if="chartPoints.length" class="st-hint">
          La courbe suit la moyenne de chaque jour. La ligne pointillée montre la tendance. Clique un point pour le détail.
        </p>
      </section>

      <section v-if="selectedDay" class="st-detail">
        <h2>{{ selectedDayLabel }}</h2>
        <article v-for="(row, index) in selectedRows" :key="`${row.date}-${index}`" class="st-quiz">
          <div class="st-quiz__head">
            <div>
              <p class="st-quiz__time">{{ statsLocalTime(row.date) }}</p>
              <h3>{{ quizDomain(row) }}</h3>
              <p class="st-quiz__category">{{ quizCategory(row) }}</p>
            </div>
            <p class="st-quiz__score" :class="scoreTone(parseQuizScore(row.score)?.percent)">
              {{ formatPercent(parseQuizScore(row.score)?.percent) }}
              <span>{{ row.score }}</span>
            </p>
          </div>
          <div class="st-quiz__review">
            <p>Cartes à réviser</p>
            <ul v-if="reviewCardNames(row.to_review).length">
              <li v-for="(name, nameIndex) in reviewCardNames(row.to_review)" :key="`${name}-${nameIndex}`">
                <button
                  v-if="reviewCard(row, name)"
                  type="button"
                  @click="openReviewCard(row, name)"
                >
                  {{ name }}
                </button>
                <span v-else>{{ name }}</span>
              </li>
            </ul>
            <p v-else class="st-quiz__none">Aucune carte à revoir.</p>
          </div>
        </article>
      </section>
    </template>
    <FlashcardsBackToTop />
  </div>
</template>

<style scoped>
.st-page {
  flex: 1;
  width: 100%;
  padding: 1.5rem 1.25rem 2.5rem;
  box-sizing: border-box;
}

.st-header {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  margin-bottom: 1.1rem;
  text-align: center;
}

.st-back {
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

.st-title {
  margin: 0;
  font-size: 2rem;
  font-weight: 800;
  color: #2c3e50;
  letter-spacing: -0.5px;
}

.st-subtitle,
.st-state,
.st-hint {
  color: #6c757d;
  font-weight: 700;
}

.st-subtitle {
  margin: 0.5rem auto 0;
}

.st-error {
  color: #c0392b;
  font-weight: 700;
}

.st-filters,
.st-summary,
.st-views,
.st-calendar,
.st-chart,
.st-detail {
  width: 100%;
}

.st-views {
  display: flex;
  justify-content: flex-end;
  gap: 0.4rem;
  margin-bottom: 0.85rem;
}

.st-views button {
  border: 1px solid rgba(213, 181, 234, 0.55);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  color: #6b4f7c;
  font: inherit;
  font-weight: 800;
  padding: 0.4rem 0.85rem;
  cursor: pointer;
}

.st-views button.is-active {
  border-color: transparent;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: #fff;
}

.st-filters {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.7rem;
  margin-bottom: 0.85rem;
}

.st-filters label {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  color: #2c3e50;
  font-weight: 800;
}

.st-filters select,
.st-filters input {
  border: 1px solid rgba(213, 181, 234, 0.55);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.9);
  color: #2c3e50;
  font: inherit;
  font-weight: 700;
  padding: 0.55rem 0.7rem;
}

.st-summary {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.7rem;
  margin-bottom: 0.85rem;
}

.st-summary article,
.st-calendar,
.st-detail,
.st-quiz {
  border: 1px solid rgba(213, 181, 234, 0.4);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
}

.st-summary article {
  padding: 0.9rem 1rem;
}

.st-summary p,
.st-quiz__time,
.st-quiz__category,
.st-quiz__review > p {
  margin: 0;
  color: #8d7b99;
  font-size: 0.78rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.st-summary strong {
  display: block;
  margin-top: 0.25rem;
  font-size: 1.8rem;
  color: #2c3e50;
}

.st-summary strong.is-good,
.st-quiz__score.is-good {
  color: #2e8b57;
}

.st-summary strong.is-mid,
.st-quiz__score.is-mid {
  color: #c47b12;
}

.st-summary strong.is-low,
.st-quiz__score.is-low {
  color: #c0392b;
}

.st-calendar,
.st-chart,
.st-detail {
  padding: 1rem;
  margin-bottom: 0.85rem;
}

.st-chart {
  border: 1px solid rgba(213, 181, 234, 0.4);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
}

.st-chart__head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  margin-bottom: 0.6rem;
}

.st-chart__head h2,
.st-chart__head p {
  margin: 0;
}

.st-chart__head h2 {
  color: #2c3e50;
  font-size: 1.15rem;
}

.st-chart__head p {
  margin-top: 0.2rem;
  color: #6c757d;
  font-weight: 700;
}

.st-chart__head strong {
  font-size: 1rem;
}

.st-chart__head strong.is-good {
  color: #2e8b57;
}

.st-chart__head strong.is-mid {
  color: #c47b12;
}

.st-chart__head strong.is-low {
  color: #c0392b;
}

.st-chart__svg {
  display: block;
  width: 100%;
  height: auto;
}

.st-chart__grid {
  stroke: rgba(213, 181, 234, 0.45);
  stroke-width: 1;
}

.st-chart__tick {
  fill: #8d7b99;
  font-size: 12px;
  font-weight: 700;
}

.st-chart__line {
  fill: none;
  stroke: #ad81be;
  stroke-width: 3;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.st-chart__trend {
  stroke: #6b4f7c;
  stroke-width: 2;
  stroke-dasharray: 6 5;
}

.st-chart__dot {
  fill: #fff;
  stroke: #ad81be;
  stroke-width: 2.5;
  cursor: pointer;
}

.st-chart__dot.is-selected {
  fill: #ad81be;
}

.st-calendar__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.8rem;
}

.st-calendar__nav h2,
.st-detail h2,
.st-quiz h3 {
  margin: 0;
  color: #2c3e50;
}

.st-calendar__nav h2 {
  font-size: 1.15rem;
  text-transform: capitalize;
}

.st-calendar__nav button {
  width: 2.2rem;
  height: 2.2rem;
  border: 0;
  border-radius: 50%;
  background: rgba(213, 181, 234, 0.38);
  color: #6b4f7c;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.st-calendar__week,
.st-calendar__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 0.35rem;
}

.st-calendar__week {
  margin-bottom: 0.35rem;
  color: #8d7b99;
  font-size: 0.75rem;
  font-weight: 800;
  text-align: center;
}

.st-day {
  min-height: 3.4rem;
  border: 1px solid transparent;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.55);
  color: #2c3e50;
  font: inherit;
  font-weight: 800;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.1rem;
  cursor: default;
}

.st-day small {
  color: #6b4f7c;
  font-size: 0.72rem;
}

.st-day.is-out,
.st-day.is-muted {
  opacity: 0.38;
}

.st-day.has-quiz {
  background: rgba(213, 181, 234, 0.28);
  cursor: pointer;
}

.st-day.is-selected {
  border-color: #ad81be;
  background: #ad81be;
  color: #fff;
}

.st-day.is-selected small {
  color: #fff;
}

.st-hint,
.st-calendar .st-state {
  margin: 0.8rem 0 0;
}

.st-detail h2 {
  margin-bottom: 0.8rem;
  text-transform: capitalize;
  font-size: 1.05rem;
}

.st-quiz {
  padding: 0.9rem;
}

.st-quiz + .st-quiz {
  margin-top: 0.7rem;
}

.st-quiz__head {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: flex-start;
}

.st-quiz h3 {
  margin-top: 0.15rem;
  font-size: 1.05rem;
}

.st-quiz__category {
  margin-top: 0.2rem;
  text-transform: none;
  letter-spacing: 0;
  font-size: 0.9rem;
  color: #6b4f7c;
}

.st-quiz__score {
  margin: 0;
  text-align: right;
  font-size: 1.45rem;
  font-weight: 800;
  color: #ad81be;
}

.st-quiz__score span {
  display: block;
  margin-top: 0.15rem;
  color: #6c757d;
  font-size: 0.85rem;
}

.st-quiz__review {
  margin-top: 0.8rem;
  padding-top: 0.75rem;
  border-top: 1px solid rgba(213, 181, 234, 0.4);
}

.st-quiz__review ul {
  list-style: none;
  margin: 0.5rem 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.st-quiz__review li {
  padding: 0;
  border-radius: 999px;
  background: rgba(213, 181, 234, 0.28);
  color: #2c3e50;
  font-weight: 700;
  font-size: 0.88rem;
}

.st-quiz__review button,
.st-quiz__review span {
  display: block;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: 0.28rem 0.6rem;
}

.st-quiz__review button {
  cursor: pointer;
}

.st-quiz__review button:hover {
  background: #ad81be;
  color: #fff;
}

.st-quiz__none {
  margin: 0.45rem 0 0;
  color: #6c757d;
  font-weight: 700;
  text-transform: none;
  letter-spacing: 0;
  font-size: 0.92rem;
}

@media (max-width: 800px) {
  .st-filters,
  .st-summary {
    grid-template-columns: 1fr 1fr;
  }

  .st-day {
    min-height: 2.8rem;
  }
}

@media (max-width: 520px) {
  .st-filters,
  .st-summary {
    grid-template-columns: 1fr;
  }
}

@media (prefers-color-scheme: dark) {
  .st-title,
  .st-calendar__nav h2,
  .st-chart__head h2,
  .st-detail h2,
  .st-quiz h3,
  .st-summary strong,
  .st-filters label,
  .st-day,
  .st-quiz__review li,
  .st-quiz__review button,
  .st-quiz__review span {
    color: #f0e8f8;
  }

  .st-filters select,
  .st-filters input,
  .st-summary article,
  .st-calendar,
  .st-chart,
  .st-detail,
  .st-quiz,
  .st-day,
  .st-views button {
    background: rgba(30, 25, 40, 0.72);
    color: #f0e8f8;
  }

  .st-views button.is-active {
    background: linear-gradient(135deg, #d5b5ea, #ad81be);
    color: #fff;
  }

  .st-chart__head h2 {
    color: #f0e8f8;
  }

  .st-chart__dot {
    fill: rgba(30, 25, 40, 0.92);
  }

  .st-chart__dot.is-selected {
    fill: #ad81be;
  }

  .st-day.has-quiz {
    background: rgba(173, 129, 190, 0.28);
  }

  .st-day.is-selected {
    background: #ad81be;
    color: #fff;
  }
}
</style>
