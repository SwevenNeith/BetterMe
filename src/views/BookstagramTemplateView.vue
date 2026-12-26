<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { APP_PAGE_IDS } from '../constants/common/appPages.js'
import { usePageDisplayLabel } from '../composables/usePageDisplayLabel.js'
import BookstagramPreview from '../components/creation/BookstagramPreview.vue'
import BookstagramStoryPreview from '../components/creation/BookstagramStoryPreview.vue'
import { supabase } from '../lib/supabase.js'
import {
  getBookstagramTemplate,
  saveBookstagramBackground,
  saveBookstagramBackgroundFromUrl,
} from '../services/creation/bookstagram.js'
import {
  getBookstagramStoryTemplate,
  saveBookstagramStoryBackground,
  saveBookstagramStoryBackgroundFromUrl,
  saveBookstagramStoryTitle,
} from '../services/creation/bookstagramStories.js'
import { fetchRemoteImageBlob } from '../services/creation/fetchRemoteImage.js'
import { resolveSessionUser } from '../utils/auth/sessionUser.js'
import { previousMonth } from '../utils/creation/bookstagramStory.js'

const router = useRouter()
usePageDisplayLabel(APP_PAGE_IDS.CREATION, 'Template Bookstagram', { setDocumentTitle: true })

const previewMonth = previousMonth(new Date())
const userId = ref(null)
const loading = ref(true)
const saving = ref(false)
const error = ref('')
const previewUrl = ref('')
const imageUrl = ref('')
const pendingFile = ref(null)
const pendingBlob = ref(null)
const fileInput = ref(null)
const storyPreviewUrl = ref('')
const storyImageUrl = ref('')
const storyPendingFile = ref(null)
const storyPendingBlob = ref(null)
const storyFileInput = ref(null)
const titlePrefix = ref('What I devoured in')
const titleSuffix = ref('🐉')
let ownedPreviewUrl = ''
let ownedStoryPreviewUrl = ''

function setPreview(url, owned = false) {
  if (ownedPreviewUrl) URL.revokeObjectURL(ownedPreviewUrl)
  ownedPreviewUrl = owned ? url : ''
  previewUrl.value = url
}

function setStoryPreview(url, owned = false) {
  if (ownedStoryPreviewUrl) URL.revokeObjectURL(ownedStoryPreviewUrl)
  ownedStoryPreviewUrl = owned ? url : ''
  storyPreviewUrl.value = url
}

async function load() {
  const user = await resolveSessionUser()
  userId.value = user?.id || null
  if (!userId.value) {
    loading.value = false
    return
  }
  try {
    const template = await getBookstagramTemplate(supabase, userId.value)
    setPreview(template.backgroundUrl || '')
    const storyTemplate = await getBookstagramStoryTemplate(supabase, userId.value)
    setStoryPreview(storyTemplate.storyBackgroundUrl || '')
    titlePrefix.value = storyTemplate.titlePrefix
    titleSuffix.value = storyTemplate.titleSuffix
  } catch (err) {
    error.value = err?.message || 'Impossible de charger le template.'
  } finally {
    loading.value = false
  }
}

function onFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  pendingFile.value = file
  pendingBlob.value = null
  imageUrl.value = ''
  setPreview(URL.createObjectURL(file), true)
  error.value = ''
}

function onStoryFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  storyPendingFile.value = file
  storyPendingBlob.value = null
  storyImageUrl.value = ''
  setStoryPreview(URL.createObjectURL(file), true)
  error.value = ''
}

async function applyUrl() {
  const url = imageUrl.value.trim()
  if (!url) {
    error.value = 'Colle le lien de l’image.'
    return
  }
  error.value = ''
  try {
    const { blob } = await fetchRemoteImageBlob(url)
    pendingFile.value = null
    pendingBlob.value = blob
    setPreview(URL.createObjectURL(blob), true)
  } catch (err) {
    error.value = err?.message || 'Impossible de lire ce lien d’image.'
  }
}

async function applyStoryUrl() {
  const url = storyImageUrl.value.trim()
  if (!url) {
    error.value = 'Colle le lien de l’image.'
    return
  }
  error.value = ''
  try {
    const { blob } = await fetchRemoteImageBlob(url)
    storyPendingFile.value = null
    storyPendingBlob.value = blob
    setStoryPreview(URL.createObjectURL(blob), true)
  } catch (err) {
    error.value = err?.message || 'Impossible de lire ce lien d’image.'
  }
}

async function save() {
  if (!userId.value) {
    error.value = 'Connecte-toi pour enregistrer le fond.'
    return
  }
  saving.value = true
  error.value = ''
  try {
    if (pendingFile.value) {
      await saveBookstagramBackground(supabase, userId.value, pendingFile.value)
    } else if (pendingBlob.value) {
      const file = new File([pendingBlob.value], 'fond.jpg', {
        type: pendingBlob.value.type || 'image/jpeg',
      })
      await saveBookstagramBackground(supabase, userId.value, file)
    } else if (imageUrl.value.trim()) {
      await saveBookstagramBackgroundFromUrl(supabase, userId.value, imageUrl.value)
    }

    if (storyPendingFile.value) {
      await saveBookstagramStoryBackground(supabase, userId.value, storyPendingFile.value)
    } else if (storyPendingBlob.value) {
      const file = new File([storyPendingBlob.value], 'fond-story.jpg', {
        type: storyPendingBlob.value.type || 'image/jpeg',
      })
      await saveBookstagramStoryBackground(supabase, userId.value, file)
    } else if (storyImageUrl.value.trim()) {
      await saveBookstagramStoryBackgroundFromUrl(supabase, userId.value, storyImageUrl.value)
    }

    await saveBookstagramStoryTitle(supabase, userId.value, {
      titlePrefix: titlePrefix.value,
      titleSuffix: titleSuffix.value,
    })
    router.push({ name: 'bookstagram' })
  } catch (err) {
    error.value = err?.message || 'Impossible d’enregistrer le template.'
  } finally {
    saving.value = false
  }
}

onMounted(load)
onBeforeUnmount(() => {
  if (ownedPreviewUrl) URL.revokeObjectURL(ownedPreviewUrl)
  if (ownedStoryPreviewUrl) URL.revokeObjectURL(ownedStoryPreviewUrl)
})
</script>

<template>
  <div class="bs-template">
    <header class="bs-template__header">
      <button type="button" class="bs-template__back" @click="router.push({ name: 'bookstagram' })">
        ← Bookstagram
      </button>
      <h1>Modifier la template</h1>
      <p>Le fond des revues et le fond des stories sont indépendants. Le mois et l’année de la story restent automatiques.</p>
    </header>

    <p v-if="loading" class="bs-template__hint">Chargement…</p>
    <p v-else-if="!userId" class="bs-template__hint">Connecte-toi pour enregistrer le fond.</p>

    <div v-if="!loading" class="bs-template__layout">
      <BookstagramPreview
        wide
        :background-url="previewUrl"
        placeholder
        :words="['Word', 'Word', 'Word']"
        :rating="5"
        date-end=""
      />

      <section class="bs-template__panel">
        <h2>Fond des revues</h2>
        <input
          ref="fileInput"
          class="bs-template__file"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          @change="onFile"
        />
        <button type="button" class="bs-template__btn" @click="fileInput?.click()">Choisir une image</button>
        <p class="bs-template__or">ou un lien d’image</p>
        <input
          v-model="imageUrl"
          class="bs-template__url"
          type="url"
          placeholder="https://exemple.com/fond.jpg"
          aria-label="Lien de l’image de fond des revues"
          @keydown.enter.prevent="applyUrl"
        />
        <button type="button" class="bs-template__btn" @click="applyUrl">Utiliser ce lien</button>
      </section>
    </div>

    <div v-if="!loading" class="bs-template__layout bs-template__layout--story">
      <BookstagramStoryPreview
        :background-url="storyPreviewUrl"
        :title-prefix="titlePrefix"
        :title-suffix="titleSuffix"
        :year="previewMonth.year"
        :month="previewMonth.month"
        :pages-total="0"
        placeholder
        :books="[]"
      />

      <section class="bs-template__panel">
        <h2>Fond des stories</h2>
        <input
          ref="storyFileInput"
          class="bs-template__file"
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          @change="onStoryFile"
        />
        <button type="button" class="bs-template__btn" @click="storyFileInput?.click()">Choisir une image</button>
        <p class="bs-template__or">ou un lien d’image</p>
        <input
          v-model="storyImageUrl"
          class="bs-template__url"
          type="url"
          placeholder="https://exemple.com/fond-story.jpg"
          aria-label="Lien de l’image de fond des stories"
          @keydown.enter.prevent="applyStoryUrl"
        />
        <button type="button" class="bs-template__btn" @click="applyStoryUrl">Utiliser ce lien</button>

        <label class="bs-template__label">
          Texte avant le mois
          <input v-model="titlePrefix" class="bs-template__url" maxlength="60" />
        </label>
        <label class="bs-template__label">
          Texte après le mois et l’année
          <input v-model="titleSuffix" class="bs-template__url" maxlength="20" />
        </label>

        <p v-if="error" class="bs-template__error" role="alert">{{ error }}</p>

        <div class="bs-template__actions">
          <button type="button" class="bs-template__btn" @click="router.push({ name: 'bookstagram' })">
            Annuler
          </button>
          <button type="button" class="bs-template__btn bs-template__btn--primary" :disabled="saving" @click="save">
            {{ saving ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.bs-template {
  flex: 1;
  width: 100%;
  padding: 1.5rem 1.25rem 3rem;
  box-sizing: border-box;
}
.bs-template__header {
  text-align: center;
  margin-bottom: 1.25rem;
}
.bs-template__back {
  border: 0;
  background: transparent;
  color: #6c757d;
  cursor: pointer;
  font: inherit;
}
.bs-template__header h1 {
  margin: 0.35rem 0 0;
  color: #2c3e50;
}
.bs-template__header p,
.bs-template__hint,
.bs-template__or {
  color: #6c757d;
}
.bs-template__layout {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: flex-start;
  gap: 1.25rem;
}
.bs-template__layout--story {
  margin-top: 1.5rem;
}
.bs-template__panel {
  width: min(100%, 22rem);
  padding: 1rem;
  border-radius: 16px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  background: rgba(255, 255, 255, 0.78);
  display: grid;
  gap: 0.65rem;
}
.bs-template__panel h2 {
  margin: 0;
  font-size: 1.05rem;
  color: #2c3e50;
}
.bs-template__file {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.bs-template__url {
  width: 100%;
  box-sizing: border-box;
  padding: 0.55rem 0.7rem;
  border: 1px solid rgba(173, 129, 190, 0.45);
  border-radius: 12px;
  font: inherit;
  background: #fff;
}
.bs-template__label {
  display: grid;
  gap: 0.3rem;
  color: #5a3480;
  font-size: 0.9rem;
}
.bs-template__btn {
  border: 1px solid rgba(173, 129, 190, 0.5);
  background: #fff;
  color: #5a3480;
  border-radius: 999px;
  padding: 0.5rem 0.95rem;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}
.bs-template__btn--primary {
  background: #ad81be;
  border-color: #ad81be;
  color: #fff;
}
.bs-template__actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  margin-top: 0.35rem;
}
.bs-template__error {
  margin: 0;
  color: #9b2c2c;
  font-size: 0.88rem;
}
.bs-template__or {
  margin: 0.2rem 0 0;
  font-size: 0.85rem;
}
@media (prefers-color-scheme: dark) {
  .bs-template__header h1,
  .bs-template__panel h2 {
    color: #f0e8f8;
  }
  .bs-template__header p,
  .bs-template__hint,
  .bs-template__or,
  .bs-template__back,
  .bs-template__label {
    color: #adb5bd;
  }
  .bs-template__panel,
  .bs-template__btn,
  .bs-template__url {
    background: #241c30;
    color: #f0e8f8;
  }
  .bs-template__btn--primary {
    background: #ad81be;
    color: #fff;
  }
}
</style>
