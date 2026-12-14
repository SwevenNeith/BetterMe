<script setup>
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { supabase } from '../../lib/supabase.js'
import {
  DICTIONARY_LANGUAGES,
  getDictionaryLanguage,
  keyboardForLanguage,
} from '../../constants/dictionnaire/dictionaryLanguages.js'
import { formDraftKey, useFormDraft } from '../../composables/useFormDraft.js'
import {
  createDictionaryLanguageEntry,
  deleteDictionaryLanguageEntry,
  listDictionaryLanguageEntries,
  updateDictionaryLanguageEntry,
} from '../../services/dictionnaire/dictionaryLanguageEntries.js'
import {
  applyKanaVoice,
  backspaceText,
  editText,
  languageEntryLetter,
  suggestTransliteration,
} from '../../utils/dictionnaire/dictionaryLanguage.js'
import ScriptKeyboard from './ScriptKeyboard.vue'

const props = defineProps({
  userId: { type: String, default: '' },
})

const LAST_LANGUAGE_KEY = 'betterme:dictionary-language'

const entries = ref([])
const isLoading = ref(false)
const loadError = ref('')
const formError = ref('')
const isSaving = ref(false)
const isDeletingId = ref(null)
const formOpen = ref(false)
const editingId = ref(null)
const pendingDelete = ref(null)
const languageFilter = ref('')
const letterFilter = ref('')
const search = ref('')
const wordInputRef = ref(null)
const formCardRef = ref(null)

const form = reactive(emptyForm())

const isEditMode = computed(() => Boolean(editingId.value))
const activeLanguage = computed(() => getDictionaryLanguage(form.language_code))
const keyboard = computed(() => keyboardForLanguage(form.language_code))
const suggestion = computed(() => suggestTransliteration(form.language_code, form.word))

const draftKey = computed(() => {
  if (!props.userId || !formOpen.value) return null
  return formDraftKey('dictionary-language-form', props.userId, editingId.value || 'new')
})

const { clearDraft, restoreDraft } = useFormDraft(draftKey, {
  enabled: computed(() => Boolean(props.userId) && formOpen.value && !isSaving.value),
  getState: () => ({ ...form }),
  setState: (state) => {
    if (!state || typeof state !== 'object') return
    Object.assign(form, emptyForm(), state)
  },
})

const usedLanguages = computed(() => {
  const codes = new Set(entries.value.map((entry) => entry.language_code))
  return DICTIONARY_LANGUAGES.filter((lang) => codes.has(lang.code))
})

const languageEntries = computed(() => {
  const code = languageFilter.value
  return entries.value.filter((entry) => !code || entry.language_code === code)
})

const indexLetters = computed(() => {
  const lang = getDictionaryLanguage(languageFilter.value)
  if (!lang || !['latin', 'cyrillic', 'greek'].includes(lang.script)) return []
  const letters = new Set(
    languageEntries.value.map((entry) => languageEntryLetter(entry.word, entry.language_code)),
  )
  return [...letters].sort((a, b) => a.localeCompare(b, lang.locale))
})

const visibleEntries = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  const letter = letterFilter.value
  return languageEntries.value
    .filter((entry) => {
      if (letter && languageEntryLetter(entry.word, entry.language_code) !== letter) return false
      if (!query) return true
      return [entry.word, entry.transliteration, entry.translation]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query)
    })
    .sort((a, b) =>
      String(a.word).localeCompare(String(b.word), getDictionaryLanguage(a.language_code)?.locale || 'fr', {
        sensitivity: 'base',
      }),
    )
})

const subtitle = computed(() => {
  const total = entries.value.length
  if (!total) return 'Aucun mot pour l’instant.'
  const n = visibleEntries.value.length
  const lang = getDictionaryLanguage(languageFilter.value)
  if (lang) return `${total} mot${total > 1 ? 's' : ''} · ${n} en ${lang.label.toLocaleLowerCase('fr')}`
  return `${total} mot${total > 1 ? 's' : ''} · ${n} affiché${n > 1 ? 's' : ''}`
})

function emptyForm() {
  return {
    language_code: readLastLanguage(),
    word: '',
    transliteration: '',
    translation: '',
  }
}

function readLastLanguage() {
  try {
    const stored = localStorage.getItem(LAST_LANGUAGE_KEY)
    if (getDictionaryLanguage(stored)) return stored
  } catch {
    /* private mode */
  }
  return 'en'
}

function rememberLanguage(code) {
  try {
    localStorage.setItem(LAST_LANGUAGE_KEY, code)
  } catch {
    /* private mode */
  }
}

function languageLabel(code) {
  return getDictionaryLanguage(code)?.label || code
}

async function loadEntries() {
  if (!props.userId) {
    entries.value = []
    isLoading.value = false
    return
  }
  isLoading.value = true
  loadError.value = ''
  try {
    entries.value = await listDictionaryLanguageEntries(supabase, props.userId)
  } catch (err) {
    console.error(err)
    entries.value = []
    loadError.value = err.message || 'Impossible de charger le dictionnaire de langue.'
  } finally {
    isLoading.value = false
  }
}

function resetForm() {
  Object.assign(form, emptyForm())
  formError.value = ''
}

async function openForm() {
  editingId.value = null
  resetForm()
  formOpen.value = true
  await nextTick()
  restoreDraft()
  wordInputRef.value?.focus()
  formCardRef.value?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

async function openEdit(entry) {
  editingId.value = entry.id
  Object.assign(form, {
    language_code: entry.language_code,
    word: entry.word,
    transliteration: entry.transliteration || '',
    translation: entry.translation,
  })
  formError.value = ''
  formOpen.value = true
  await nextTick()
  restoreDraft()
  wordInputRef.value?.focus()
}

function closeForm() {
  clearDraft()
  formOpen.value = false
  editingId.value = null
  resetForm()
}

function placeCaret(caret) {
  nextTick(() => {
    const input = wordInputRef.value
    if (!input) return
    input.focus()
    input.setSelectionRange(caret, caret)
  })
}

function typeIntoWord(text) {
  const input = wordInputRef.value
  const start = input?.selectionStart ?? form.word.length
  const end = input?.selectionEnd ?? start
  const next = editText(form.word, start, end, text)
  form.word = next.value
  placeCaret(next.caret)
}

function backspaceWord() {
  const input = wordInputRef.value
  const start = input?.selectionStart ?? form.word.length
  const end = input?.selectionEnd ?? start
  const next = backspaceText(form.word, start, end)
  form.word = next.value
  placeCaret(next.caret)
}

function voiceWord(kind) {
  const input = wordInputRef.value
  const caret = input?.selectionStart ?? form.word.length
  const next = applyKanaVoice(form.word, caret, kind)
  form.word = next.value
  placeCaret(next.caret)
}

function applySuggestion() {
  if (!suggestion.value) return
  form.transliteration = suggestion.value
}

async function submitForm() {
  if (!props.userId || isSaving.value) return
  isSaving.value = true
  formError.value = ''
  const payload = {
    language_code: form.language_code,
    word: form.word,
    transliteration: form.transliteration,
    translation: form.translation,
  }
  try {
    let saved
    if (isEditMode.value) {
      saved = await updateDictionaryLanguageEntry(supabase, props.userId, editingId.value, payload)
      entries.value = entries.value.map((item) => (item.id === saved.id ? saved : item))
    } else {
      saved = await createDictionaryLanguageEntry(supabase, props.userId, payload)
      entries.value = [...entries.value, saved]
    }
    rememberLanguage(saved.language_code)
    languageFilter.value = saved.language_code
    letterFilter.value = ''
    clearDraft()
    closeForm()
  } catch (err) {
    console.error(err)
    formError.value = err.message || "Impossible d'enregistrer le mot."
  } finally {
    isSaving.value = false
  }
}

function askDelete(entry) {
  pendingDelete.value = entry
}

async function confirmDelete() {
  const entry = pendingDelete.value
  if (!entry?.id || !props.userId || isDeletingId.value) return
  isDeletingId.value = entry.id
  try {
    await deleteDictionaryLanguageEntry(supabase, props.userId, entry.id)
    entries.value = entries.value.filter((item) => item.id !== entry.id)
    pendingDelete.value = null
    if (editingId.value === entry.id) closeForm()
  } catch (err) {
    console.error(err)
    loadError.value = err.message || 'Impossible de supprimer le mot.'
  } finally {
    isDeletingId.value = null
  }
}

function selectLanguage(code) {
  languageFilter.value = code
  letterFilter.value = ''
}

function selectLetter(letter) {
  letterFilter.value = letterFilter.value === letter ? '' : letter
}

watch(
  () => props.userId,
  (id) => {
    if (id) void loadEntries()
  },
  { immediate: true },
)
</script>

<template>
  <div class="lang-board">
    <p class="lang-board__subtitle">{{ subtitle }}</p>

    <div class="lang-board__toolbar">
      <button type="button" class="lang-board__add" :disabled="formOpen && !isEditMode" @click="openForm">
        Ajouter un mot
      </button>
      <input
        v-model="search"
        type="search"
        class="lang-board__search"
        placeholder="Rechercher un mot, une translittération, une traduction…"
        aria-label="Rechercher dans le dictionnaire de langue"
      />
    </div>

    <div class="lang-board__filters" role="tablist" aria-label="Langues">
      <button
        type="button"
        class="lang-board__chip"
        :class="{ 'is-on': languageFilter === '' }"
        @click="selectLanguage('')"
      >
        Toutes
      </button>
      <button
        v-for="lang in usedLanguages"
        :key="lang.code"
        type="button"
        class="lang-board__chip"
        :class="{ 'is-on': languageFilter === lang.code }"
        @click="selectLanguage(lang.code)"
      >
        {{ lang.label }}
      </button>
    </div>

    <form v-if="formOpen" ref="formCardRef" class="lang-form" @submit.prevent="submitForm">
      <h2>{{ isEditMode ? 'Modifier le mot' : 'Nouveau mot' }}</h2>
      <div class="lang-form__grid">
        <label>
          <span>Langue</span>
          <select v-model="form.language_code" required>
            <option v-for="lang in DICTIONARY_LANGUAGES" :key="lang.code" :value="lang.code">
              {{ lang.label }}
            </option>
          </select>
        </label>
        <label>
          <span>Mot</span>
          <input
            ref="wordInputRef"
            v-model="form.word"
            type="text"
            required
            maxlength="160"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            :lang="activeLanguage?.locale || 'fr'"
            :dir="activeLanguage?.dir || 'ltr'"
            placeholder="Dans la langue choisie"
          />
        </label>
        <label class="lang-form__full">
          <span>Translittération <em>facultatif</em></span>
          <input
            v-model="form.transliteration"
            type="text"
            maxlength="200"
            autocomplete="off"
            placeholder="Écriture latine, si tu en veux une"
          />
          <button
            v-if="suggestion && suggestion !== form.transliteration.trim()"
            type="button"
            class="lang-form__suggest"
            @click="applySuggestion"
          >
            Proposer « {{ suggestion }} »
          </button>
        </label>
        <label class="lang-form__full">
          <span>Traduction</span>
          <input
            v-model="form.translation"
            type="text"
            required
            maxlength="400"
            autocomplete="off"
            placeholder="En français"
          />
        </label>
      </div>

      <ScriptKeyboard
        v-if="keyboard"
        :layout="keyboard"
        @type="typeIntoWord"
        @backspace="backspaceWord"
        @voice="voiceWord"
      />
      <p v-else class="lang-form__hint">Tu peux saisir ce mot avec ton clavier habituel.</p>

      <p v-if="formError" class="lang-form__error">{{ formError }}</p>
      <div class="lang-form__actions">
        <button type="submit" class="lang-board__add" :disabled="isSaving">
          {{ isSaving ? 'Enregistrement…' : isEditMode ? 'Enregistrer' : 'Ajouter' }}
        </button>
        <button type="button" class="lang-form__cancel" :disabled="isSaving" @click="closeForm">Annuler</button>
      </div>
    </form>

    <p v-if="loadError" class="lang-board__error">{{ loadError }}</p>
    <p v-else-if="isLoading" class="lang-board__status">Chargement…</p>

    <section v-else class="lang-directory">
      <div class="lang-sheet">
        <p v-if="!visibleEntries.length" class="lang-sheet__empty">
          Aucun mot ici. Ajoute-en un, ou change de langue.
        </p>
        <article v-for="entry in visibleEntries" :key="entry.id" class="lang-entry">
          <header>
            <h3 :lang="getDictionaryLanguage(entry.language_code)?.locale" :dir="getDictionaryLanguage(entry.language_code)?.dir">
              {{ entry.word }}
              <span v-if="!languageFilter">{{ languageLabel(entry.language_code) }}</span>
            </h3>
            <div>
              <button type="button" @click="openEdit(entry)">Modifier</button>
              <button type="button" class="is-danger" @click="askDelete(entry)">Supprimer</button>
            </div>
          </header>
          <p v-if="entry.transliteration" class="lang-entry__tr">{{ entry.transliteration }}</p>
          <p class="lang-entry__fr">{{ entry.translation }}</p>
        </article>
      </div>
      <nav v-if="indexLetters.length" class="lang-index" aria-label="Index de la langue">
        <button
          v-for="letter in indexLetters"
          :key="letter"
          type="button"
          :class="{ 'is-on': letterFilter === letter }"
          @click="selectLetter(letter)"
        >
          {{ letter }}
        </button>
      </nav>
    </section>

    <div v-if="pendingDelete" class="lang-modal" role="dialog" aria-modal="true" @click.self="pendingDelete = null">
      <div>
        <h2>Supprimer ce mot ?</h2>
        <p>« {{ pendingDelete.word }} » sera retiré du dictionnaire de langue.</p>
        <div class="lang-form__actions">
          <button type="button" class="lang-board__add is-danger" :disabled="Boolean(isDeletingId)" @click="confirmDelete">
            {{ isDeletingId ? 'Suppression…' : 'Supprimer' }}
          </button>
          <button type="button" class="lang-form__cancel" :disabled="Boolean(isDeletingId)" @click="pendingDelete = null">
            Annuler
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.lang-board__subtitle,
.lang-board__status {
  margin: 0 0 0.85rem;
  text-align: center;
  color: #6c757d;
}

.lang-board__toolbar,
.lang-board__filters,
.lang-form__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.55rem;
}

.lang-board__toolbar {
  margin-bottom: 0.75rem;
}

.lang-board__search {
  flex: 1 1 16rem;
  max-width: 32rem;
  padding: 0.65rem 0.8rem;
  border-radius: 12px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  background: rgba(255, 255, 255, 0.9);
  color: #2c3e50;
  font: inherit;
}

.lang-board__add,
.lang-form__cancel,
.lang-board__chip {
  border: none;
  border-radius: 12px;
  font: inherit;
  font-weight: 800;
  cursor: pointer;
}

.lang-board__add {
  padding: 0.7rem 1rem;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: #fff;
}

.lang-board__add:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}

.lang-board__add.is-danger {
  background: linear-gradient(135deg, #e8a0a8, #c45c66);
}

.lang-board__filters {
  justify-content: flex-start;
  margin-bottom: 0.9rem;
}

.lang-board__chip {
  padding: 0.35rem 0.7rem;
  background: rgba(213, 181, 234, 0.2);
  color: #6b4f7c;
}

.lang-board__chip.is-on {
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: #fff;
}

.lang-form {
  margin-bottom: 1rem;
  padding: 1.1rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.75);
}

.lang-form h2 {
  margin: 0 0 0.8rem;
  color: #6b4f7c;
  font-size: 1.1rem;
}

.lang-form__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.lang-form label {
  display: grid;
  gap: 0.3rem;
  min-width: 0;
}

.lang-form__full {
  grid-column: 1 / -1;
}

.lang-form span {
  font-size: 0.82rem;
  font-weight: 800;
  color: #6c757d;
}

.lang-form em {
  font-style: italic;
  font-weight: 600;
}

.lang-form input,
.lang-form select {
  width: 100%;
  box-sizing: border-box;
  padding: 0.6rem 0.75rem;
  border-radius: 10px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.9);
  color: #2c3e50;
  font: inherit;
  font-size: 1.05rem;
}

.lang-form__suggest,
.lang-form__hint {
  font-size: 0.82rem;
  color: #6b4f7c;
}

.lang-form__suggest {
  justify-self: start;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  font-weight: 700;
  text-decoration: underline;
  cursor: pointer;
}

.lang-form__error,
.lang-board__error {
  color: #b02a37;
}

.lang-form__actions {
  margin-top: 0.85rem;
}

.lang-form__cancel {
  padding: 0.65rem 1rem;
  background: #fff;
  border: 1px solid rgba(213, 181, 234, 0.45);
  color: #6b4f7c;
}

.lang-directory {
  display: flex;
  min-height: 22rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.35);
  background: rgba(255, 255, 255, 0.65);
  overflow: hidden;
}

.lang-sheet {
  --dict-line: 28px;
  flex: 1;
  min-width: 0;
  padding: var(--dict-line) 1.15rem calc(var(--dict-line) * 2);
  overflow: auto;
  line-height: var(--dict-line);
  background-image: repeating-linear-gradient(
    to bottom,
    transparent 0,
    transparent calc(var(--dict-line) - 1px),
    rgba(213, 181, 234, 0.45) calc(var(--dict-line) - 1px),
    rgba(213, 181, 234, 0.45) var(--dict-line)
  );
  background-attachment: local;
}

.lang-sheet__empty,
.lang-entry__tr,
.lang-entry__fr {
  margin: 0;
  color: #6c757d;
}

.lang-sheet__empty {
  font-style: italic;
  color: #8b7a96;
}

.lang-entry {
  margin-bottom: var(--dict-line);
}

.lang-entry header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: var(--dict-line);
}

.lang-entry h3 {
  margin: 0;
  min-width: 0;
  font-size: 1.05rem;
  color: #2c3e50;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lang-entry h3 span,
.lang-entry header button {
  margin-left: 0.4rem;
  font-size: 0.75rem;
  font-weight: 700;
  color: #8b7a96;
}

.lang-entry header button {
  border: none;
  background: none;
  cursor: pointer;
}

.lang-entry header button:hover {
  color: #6b4f7c;
  text-decoration: underline;
}

.lang-entry header button.is-danger:hover {
  color: #b02a37;
}

.lang-entry__tr {
  font-style: italic;
}

.lang-index {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  max-width: 3.2rem;
  border-left: 2px solid rgba(173, 129, 190, 0.45);
  background: rgba(213, 181, 234, 0.16);
  overflow: auto;
}

.lang-index button {
  border: none;
  background: transparent;
  color: #6b4f7c;
  font-weight: 800;
  cursor: pointer;
  padding: 0.2rem 0.35rem;
}

.lang-index button.is-on {
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: #fff;
}

.lang-modal {
  position: fixed;
  inset: 0;
  z-index: 50;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(44, 36, 52, 0.45);
}

.lang-modal > div {
  width: min(100%, 24rem);
  padding: 1.2rem;
  border-radius: 16px;
  background: #fff;
}

.lang-modal h2 {
  margin: 0 0 0.4rem;
  color: #2c3e50;
}

.lang-modal p {
  margin: 0 0 0.9rem;
  color: #6c757d;
}

@media (max-width: 720px) {
  .lang-form__grid {
    grid-template-columns: 1fr;
  }

  .lang-directory {
    flex-direction: column;
  }

  .lang-index {
    flex-direction: row;
    flex-wrap: wrap;
    max-width: none;
    border-left: none;
    border-top: 2px solid rgba(173, 129, 190, 0.45);
  }
}

@media (prefers-color-scheme: dark) {
  .lang-form,
  .lang-directory,
  .lang-modal > div,
  .lang-board__search,
  .lang-form input,
  .lang-form select,
  .lang-form__cancel {
    background: rgba(35, 30, 48, 0.82);
    color: #efe8f6;
    border-color: rgba(213, 181, 234, 0.22);
  }

  .lang-entry h3,
  .lang-modal h2 {
    color: #efe8f6;
  }

  .lang-sheet {
    background-image: repeating-linear-gradient(
      to bottom,
      transparent 0,
      transparent calc(var(--dict-line) - 1px),
      rgba(213, 181, 234, 0.28) calc(var(--dict-line) - 1px),
      rgba(213, 181, 234, 0.28) var(--dict-line)
    );
  }
}
</style>
