<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { supabase } from '../../lib/supabase.js'
import { APP_PAGE_IDS } from '../../constants/common/appPages.js'
import { dictionaryWordTypeAbbr } from '../../constants/dictionnaire/dictionaryWordTypes.js'
import { usePageDisplayLabel } from '../../composables/usePageDisplayLabel.js'
import {
  isPageVisible,
  loadPageVisibility,
  mergePageVisibility,
  PAGE_VISIBILITY_UPDATED_EVENT,
} from '../../services/settings/pageVisibility.js'
import { getDictionaryLanguage } from '../../constants/dictionnaire/dictionaryLanguages.js'
import { listDictionaryEntries } from '../../services/dictionnaire/dictionaryEntries.js'
import { listDictionaryLanguageEntries } from '../../services/dictionnaire/dictionaryLanguageEntries.js'
import { pickWordOfTheDay } from '../../utils/dashboard/dashboardWordOfTheDay.js'

const props = defineProps({
  userId: {
    type: String,
    default: null,
  },
})

const { pageTitle: dictionaryPageTitle } = usePageDisplayLabel(APP_PAGE_IDS.DICTIONNAIRE)

const pageVisibility = ref(mergePageVisibility(null))
const isLoading = ref(false)
const loadError = ref('')
const entry = ref(null)
const languageEntry = ref(null)

const isDictionaryPageVisible = computed(() =>
  isPageVisible(APP_PAGE_IDS.DICTIONNAIRE, pageVisibility.value),
)

async function loadPageVisibilityState() {
  if (!props.userId) {
    pageVisibility.value = mergePageVisibility(null)
    return
  }
  try {
    pageVisibility.value = await loadPageVisibility(supabase, props.userId)
  } catch (err) {
    console.error('dashboard word visibility:', err)
    pageVisibility.value = mergePageVisibility(null)
  }
}

function isMissingLanguageTable(err) {
  return String(err?.message || '').includes('dictionary_language_entries')
}

async function loadWord() {
  if (!props.userId || !isDictionaryPageVisible.value) {
    entry.value = null
    languageEntry.value = null
    return
  }

  isLoading.value = true
  loadError.value = ''
  const [classicResult, languageResult] = await Promise.allSettled([
    listDictionaryEntries(supabase, props.userId),
    listDictionaryLanguageEntries(supabase, props.userId),
  ])

  if (classicResult.status === 'fulfilled') {
    entry.value = pickWordOfTheDay(classicResult.value, props.userId, 'classic')
  } else {
    console.error('dashboard word of the day:', classicResult.reason)
    entry.value = null
  }

  if (languageResult.status === 'fulfilled') {
    languageEntry.value = pickWordOfTheDay(languageResult.value, props.userId, 'language')
  } else if (isMissingLanguageTable(languageResult.reason)) {
    languageEntry.value = null
  } else {
    console.error('dashboard language word of the day:', languageResult.reason)
    languageEntry.value = null
  }

  if (!entry.value && !languageEntry.value && classicResult.status === 'rejected') {
    loadError.value = classicResult.reason?.message || 'Impossible de charger le mot du jour.'
  }
  isLoading.value = false
}

async function reload() {
  await loadPageVisibilityState()
  await loadWord()
}

watch(
  () => props.userId,
  () => {
    reload()
  },
)

onMounted(() => {
  reload()
  window.addEventListener(PAGE_VISIBILITY_UPDATED_EVENT, reload)
})

onUnmounted(() => {
  window.removeEventListener(PAGE_VISIBILITY_UPDATED_EVENT, reload)
})
</script>

<template>
  <section
    v-if="isDictionaryPageVisible"
    class="dashboard-wotd"
    aria-labelledby="dashboard-wotd-title"
  >
    <div class="dashboard-wotd__header">
      <h2 id="dashboard-wotd-title" class="dashboard-wotd__title">Mot du jour</h2>
      <RouterLink :to="{ name: 'dictionnaire' }" class="dashboard-wotd__link">
        {{ dictionaryPageTitle }}
      </RouterLink>
    </div>

    <div v-if="isLoading" class="dashboard-wotd__state">
      <span class="spinner" aria-hidden="true"></span>
      Chargement…
    </div>

    <p v-else-if="loadError" class="dashboard-wotd__error">{{ loadError }}</p>

    <p
      v-else-if="!entry && !languageEntry"
      class="dashboard-wotd__state dashboard-wotd__state--empty"
    >
      Aucun mot dans tes dictionnaires pour l’instant.
    </p>

    <div
      v-else
      class="dashboard-wotd__cards"
      :class="{ 'dashboard-wotd__cards--pair': entry && languageEntry }"
    >
      <div v-if="entry" class="dashboard-wotd__card">
        <p class="dashboard-wotd__kicker">Définition</p>
        <p class="dashboard-wotd__word">
          {{ entry.word }}
          <span
            v-if="dictionaryWordTypeAbbr(entry.word_type)"
            class="dashboard-wotd__type"
          >
            {{ dictionaryWordTypeAbbr(entry.word_type) }}
          </span>
        </p>
        <p class="dashboard-wotd__definition">{{ entry.definition }}</p>
      </div>

      <div v-if="languageEntry" class="dashboard-wotd__card">
        <RouterLink
          :to="{ name: 'dictionnaire', query: { onglet: 'langues' } }"
          class="dashboard-wotd__kicker"
        >
          {{ getDictionaryLanguage(languageEntry.language_code)?.label || 'Langue' }}
        </RouterLink>
        <p
          class="dashboard-wotd__word"
          :lang="getDictionaryLanguage(languageEntry.language_code)?.locale"
          :dir="getDictionaryLanguage(languageEntry.language_code)?.dir || 'ltr'"
        >
          {{ languageEntry.word }}
        </p>
        <p v-if="languageEntry.transliteration" class="dashboard-wotd__translit">
          {{ languageEntry.transliteration }}
        </p>
        <p class="dashboard-wotd__definition">{{ languageEntry.translation }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped>
.dashboard-wotd {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
  padding: 1rem 1.1rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.65);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-sizing: border-box;
}

.dashboard-wotd__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.75rem;
}

.dashboard-wotd__title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: #ad81be;
}

.dashboard-wotd__link {
  font-size: 0.78rem;
  font-weight: 700;
  color: #8c6a9e;
  text-decoration: none;
  white-space: nowrap;
}

.dashboard-wotd__link:hover {
  text-decoration: underline;
}

.dashboard-wotd__state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  color: #6c757d;
  font-weight: 700;
  font-size: 0.9rem;
  text-align: center;
}

.dashboard-wotd__state--empty {
  padding: 0.35rem 0;
}

.dashboard-wotd__error {
  margin: 0;
  color: #c0392b;
  font-weight: 700;
  font-size: 0.88rem;
  text-align: center;
}

.dashboard-wotd__cards {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.dashboard-wotd__card {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.dashboard-wotd__card + .dashboard-wotd__card {
  padding-top: 0.75rem;
  border-top: 1px solid rgba(213, 181, 234, 0.35);
}

@container (min-width: 26rem) {
  .dashboard-wotd__cards--pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0;
    align-items: start;
  }

  .dashboard-wotd__cards--pair .dashboard-wotd__card:first-child {
    padding-right: 0.9rem;
  }

  .dashboard-wotd__cards--pair .dashboard-wotd__card + .dashboard-wotd__card {
    padding-top: 0;
    padding-left: 0.9rem;
    border-top: none;
    border-left: 1px solid rgba(213, 181, 234, 0.35);
  }
}

.dashboard-wotd__word,
.dashboard-wotd__definition,
.dashboard-wotd__translit {
  overflow-wrap: anywhere;
}

.dashboard-wotd__kicker {
  margin: 0;
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #8c6a9e;
  text-decoration: none;
}

a.dashboard-wotd__kicker:hover {
  text-decoration: underline;
}

.dashboard-wotd__word {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 800;
  color: #2c3e50;
  line-height: 1.3;
}

.dashboard-wotd__type {
  margin-left: 0.35rem;
  font-size: 0.85rem;
  font-weight: 700;
  color: #ad81be;
  font-style: italic;
}

.dashboard-wotd__translit {
  margin: 0;
  font-size: 0.88rem;
  font-style: italic;
  color: #8c6a9e;
  font-weight: 700;
}

.dashboard-wotd__definition {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.45;
  color: #5a6570;
  font-weight: 600;
}

.spinner {
  width: 18px;
  height: 18px;
  border: 2px solid rgba(213, 181, 234, 0.35);
  border-top-color: #ad81be;
  border-radius: 50%;
  animation: dash-wotd-spin 1s linear infinite;
}

@keyframes dash-wotd-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 768px) {
  .dashboard-wotd__cards--pair {
    display: flex;
    flex-direction: column;
    gap: 0.85rem;
  }

  .dashboard-wotd__cards--pair .dashboard-wotd__card:first-child,
  .dashboard-wotd__cards--pair .dashboard-wotd__card + .dashboard-wotd__card {
    padding: 0;
    border-left: none;
  }

  .dashboard-wotd__cards--pair .dashboard-wotd__card + .dashboard-wotd__card {
    padding-top: 0.75rem;
    border-top: 1px solid rgba(213, 181, 234, 0.35);
  }
}

@media (prefers-color-scheme: dark) {
  .dashboard-wotd {
    background: rgba(25, 20, 35, 0.65);
    border-color: rgba(213, 181, 234, 0.2);
  }

  .dashboard-wotd__word {
    color: #f0e8f8;
  }

  .dashboard-wotd__definition,
  .dashboard-wotd__translit {
    color: #c5b8d4;
  }

  .dashboard-wotd__state {
    color: #adb5bd;
  }
}
</style>
