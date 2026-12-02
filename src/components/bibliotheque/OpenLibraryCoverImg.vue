<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import {
  resolveGoogleBooksCoverByTitle,
  resolveGoogleBooksThumbnailsByIsbnsQueued,
} from '../../services/bibliotheque/googleBooks.js'
import {
  buildReliableCoverCandidates,
  resolveIsbnsForWorkCached,
} from '../../services/bibliotheque/reliableBookCovers.js'

/** Timeout seulement une fois la couverture visible (lazy ne doit pas l’épuiser hors écran). */
const COVER_ATTEMPT_TIMEOUT_MS = 8000

const props = defineProps({
  src: {
    type: String,
    default: '',
  },
  candidates: {
    type: Array,
    default: () => [],
  },
  /** URLs Open Library / archive déjà connues, tentées seulement en dernier recours. */
  legacyCovers: {
    type: Array,
    default: () => [],
  },
  coverId: {
    type: [Number, String],
    default: null,
  },
  isbn: {
    type: String,
    default: null,
  },
  isbns: {
    type: Array,
    default: () => [],
  },
  workKey: {
    type: String,
    default: null,
  },
  title: {
    type: String,
    default: '',
  },
  author: {
    type: String,
    default: '',
  },
  size: {
    type: String,
    default: 'M',
  },
  alt: {
    type: String,
    default: '',
  },
  imgClass: {
    type: String,
    default: '',
  },
  loading: {
    type: String,
    default: 'eager',
  },
})

const emit = defineEmits(['error', 'load'])

const rootEl = ref(null)
const failedUrls = ref([])
const extraUrls = ref([])
const allowLegacy = ref(false)
const loadedSrc = ref('')
const exhausted = ref(false)

let attemptTimer = null
let resolveAbort = null
let resolveGen = 0
let fallbackTried = false
let isNear = false
let visibilityObserver = null

const allIsbns = computed(() => {
  const list = []
  for (const value of [...(props.isbns || []), props.isbn]) {
    const clean = String(value ?? '').replace(/[^0-9Xx]/g, '')
    if (clean.length >= 10 && !list.includes(clean)) list.push(clean)
  }
  return list
})

const legacyUrls = computed(() => {
  const urls = []
  const push = (url) => {
    const value = String(url ?? '').trim()
    if (!value || urls.includes(value)) return
    if (/books\.google\.com\/books\/content\?[^#]*vid=ISBN/i.test(value)) return
    urls.push(value)
  }
  for (const url of [props.src, ...(props.candidates || []), ...(props.legacyCovers || [])]) push(url)
  const coverId = Number(props.coverId)
  if (Number.isFinite(coverId) && coverId > 0) {
    push(`https://covers.openlibrary.org/b/id/${coverId}-M.jpg`)
  }
  return urls
})

const reliableUrls = computed(() =>
  buildReliableCoverCandidates({
    src: props.src,
    candidates: props.candidates,
    isbns: [],
    size: props.size,
  }),
)

const queue = computed(() => {
  const list = [...reliableUrls.value]
  for (const url of extraUrls.value) {
    if (url && !list.includes(url)) list.push(url)
  }
  if (allowLegacy.value) {
    for (const url of legacyUrls.value) {
      if (!list.includes(url)) list.push(url)
    }
  }
  return list.filter((url) => !failedUrls.value.includes(url))
})

const currentSrc = computed(() => {
  if (loadedSrc.value && !failedUrls.value.includes(loadedSrc.value)) return loadedSrc.value
  if (exhausted.value) return null
  return queue.value[0] || null
})

const coverKey = computed(() =>
  [
    props.src,
    props.workKey,
    props.title,
    props.author,
    props.coverId,
    props.isbn,
    props.size,
    ...(props.candidates || []),
    ...(props.legacyCovers || []),
    ...(props.isbns || []),
  ].join('\n'),
)

const fallbackLabel = computed(() => String(props.title || props.alt || 'Livre').trim() || 'Livre')

function clearAttemptTimer() {
  if (attemptTimer != null) {
    clearTimeout(attemptTimer)
    attemptTimer = null
  }
}

function isSlowHost(url) {
  return /covers\.openlibrary\.org|archive\.org\/download\//i.test(String(url || ''))
}

function scheduleAttemptTimeout() {
  clearAttemptTimer()
  const url = currentSrc.value
  if (!url || loadedSrc.value === url || !isNear || !isSlowHost(url)) return
  attemptTimer = window.setTimeout(() => {
    if (currentSrc.value === url && loadedSrc.value !== url) onError()
  }, COVER_ATTEMPT_TIMEOUT_MS)
}

function onError() {
  clearAttemptTimer()
  const url = currentSrc.value
  if (!url || loadedSrc.value === url) return
  if (!failedUrls.value.includes(url)) failedUrls.value = [...failedUrls.value, url]
  if (loadedSrc.value) return
  if (queue.value.length) {
    scheduleAttemptTimeout()
    return
  }
  if (!fallbackTried) {
    void loadFallbacks()
    return
  }
  exhausted.value = true
  emit('error')
}

function onLoad(event) {
  clearAttemptTimer()
  const img = event?.target
  const url = currentSrc.value
  if (img && (img.naturalWidth < 8 || img.naturalHeight < 8)) {
    onError()
    return
  }
  if (url) loadedSrc.value = url
  emit('load', event)
}

async function loadFallbacks() {
  if (fallbackTried || loadedSrc.value) return
  fallbackTried = true
  resolveAbort?.abort()
  const controller = new AbortController()
  resolveAbort = controller
  const gen = ++resolveGen

  try {
    const title = String(props.title || '').trim()
    if (title.length >= 2) {
      const byTitle = await resolveGoogleBooksCoverByTitle({
        title,
        author: props.author,
        signal: controller.signal,
      })
      if (gen !== resolveGen || loadedSrc.value) return
      if (byTitle) extraUrls.value = [...extraUrls.value, byTitle]
    }

    if (!queue.value.length) {
      let isbns = [...allIsbns.value]
      if (!isbns.length && props.workKey && !String(props.workKey).startsWith('/google/')) {
        const fromWork = await resolveIsbnsForWorkCached(props.workKey, {
          signal: controller.signal,
        })
        if (gen !== resolveGen || loadedSrc.value) return
        if (fromWork.length) isbns = fromWork
      }
      if (isbns.length) {
        const thumbs = await resolveGoogleBooksThumbnailsByIsbnsQueued(isbns.slice(0, 4), {
          signal: controller.signal,
        })
        if (gen !== resolveGen || loadedSrc.value) return
        if (thumbs.length) extraUrls.value = [...extraUrls.value, ...thumbs]
      }
    }

    if (gen !== resolveGen || loadedSrc.value) return
    allowLegacy.value = true
    if (!queue.value.length) {
      exhausted.value = true
      emit('error')
    } else {
      exhausted.value = false
      scheduleAttemptTimeout()
    }
  } catch (err) {
    if (err?.name === 'AbortError' || gen !== resolveGen || loadedSrc.value) return
    allowLegacy.value = true
    if (!queue.value.length) {
      exhausted.value = true
      emit('error')
    }
  }
}

function resolveCovers() {
  resolveAbort?.abort()
  resolveGen += 1
  clearAttemptTimer()
  failedUrls.value = []
  extraUrls.value = []
  allowLegacy.value = false
  loadedSrc.value = ''
  exhausted.value = false
  fallbackTried = false

  if (queue.value.length) {
    scheduleAttemptTimeout()
    return
  }
  void loadFallbacks()
}

function bindVisibility() {
  visibilityObserver?.disconnect()
  visibilityObserver = null
  if (!rootEl.value || typeof IntersectionObserver === 'undefined') {
    isNear = true
    scheduleAttemptTimeout()
    return
  }
  visibilityObserver = new IntersectionObserver(
    (entries) => {
      isNear = entries.some((entry) => entry.isIntersecting)
      if (isNear) scheduleAttemptTimeout()
      else clearAttemptTimer()
    },
    { rootMargin: '240px' },
  )
  visibilityObserver.observe(rootEl.value)
}

watch(coverKey, () => {
  resolveCovers()
}, { immediate: true })

watch(currentSrc, (url) => {
  if (url && url !== loadedSrc.value) scheduleAttemptTimeout()
})

onMounted(() => {
  bindVisibility()
  if (isNear) scheduleAttemptTimeout()
})

onUnmounted(() => {
  clearAttemptTimer()
  resolveAbort?.abort()
  resolveGen += 1
  visibilityObserver?.disconnect()
  visibilityObserver = null
})
</script>

<template>
  <div ref="rootEl" class="ol-cover" :class="imgClass">
    <img
      v-if="currentSrc"
      :src="currentSrc"
      :alt="alt"
      class="ol-cover__img"
      :loading="loading"
      decoding="async"
      referrerpolicy="no-referrer"
      @error="onError"
      @load="onLoad"
    />
    <div v-else class="ol-cover__fallback" role="img" :aria-label="alt || fallbackLabel">
      <span>{{ fallbackLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.ol-cover {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 2 / 3;
}

.ol-cover__img,
.ol-cover__fallback {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.ol-cover__img {
  object-fit: cover;
}

.ol-cover__fallback {
  display: flex;
  align-items: flex-end;
  justify-content: center;
  box-sizing: border-box;
  padding: 0.45rem;
  background: linear-gradient(165deg, #f6eefb, #e4d0f0);
  color: #4a2f5c;
  text-align: center;
}

.ol-cover__fallback span {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  font-size: 0.72rem;
  font-weight: 800;
  line-height: 1.25;
}

@media (prefers-color-scheme: dark) {
  .ol-cover__fallback {
    background: linear-gradient(165deg, #3a2c48, #2a2235);
    color: #f0e8f8;
  }
}
</style>
