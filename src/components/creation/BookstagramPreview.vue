<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { fetchRemoteImageBlob } from '../../services/creation/fetchRemoteImage.js'
import { renderBookstagramCanvas } from '../../utils/creation/bookstagramReview.js'

const props = defineProps({
  backgroundUrl: { type: String, default: '' },
  coverUrl: { type: String, default: '' },
  words: { type: Array, default: () => [] },
  rating: { type: Number, default: null },
  dateEnd: { type: String, default: '' },
  placeholder: { type: Boolean, default: false },
  wide: { type: Boolean, default: false },
})

const canvasRef = ref(null)
const error = ref('')
let generation = 0

async function toDrawableUrl(url) {
  if (!url) return null
  if (url.startsWith('blob:') || url.startsWith('data:')) return { url, owned: false }
  const { blob } = await fetchRemoteImageBlob(url)
  return { url: URL.createObjectURL(blob), owned: true }
}

async function redraw() {
  const canvas = canvasRef.value
  if (!canvas) return
  const current = ++generation
  error.value = ''
  const owned = []
  try {
    const background = await toDrawableUrl(props.backgroundUrl).catch(() => null)
    const cover = await toDrawableUrl(props.coverUrl).catch(() => null)
    if (background?.owned) owned.push(background.url)
    if (cover?.owned) owned.push(cover.url)
    if (current !== generation) return
    await renderBookstagramCanvas(canvas, {
      backgroundUrl: background?.url || null,
      coverUrl: cover?.url || null,
      words: props.words,
      rating: props.rating,
      dateEnd: props.dateEnd,
      placeholder: props.placeholder,
    })
  } catch (err) {
    if (current === generation) error.value = err?.message || 'Aperçu impossible.'
  } finally {
    for (const url of owned) URL.revokeObjectURL(url)
  }
}

watch(
  () => [props.backgroundUrl, props.coverUrl, props.words, props.rating, props.dateEnd, props.placeholder, canvasRef.value],
  () => {
    void redraw()
  },
  { deep: true, immediate: true },
)

onBeforeUnmount(() => {
  generation += 1
})
</script>

<template>
  <div class="bs-preview" :class="{ 'bs-preview--wide': wide }">
    <canvas ref="canvasRef" class="bs-preview__canvas" aria-label="Aperçu de la revue"></canvas>
    <p v-if="error" class="bs-preview__error">{{ error }}</p>
  </div>
</template>

<style scoped>
.bs-preview {
  width: min(100%, 22rem);
}
.bs-preview--wide {
  width: min(100%, 26rem);
}
.bs-preview__canvas {
  display: block;
  width: 100%;
  height: auto;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 10px 28px rgba(44, 36, 64, 0.16);
}
.bs-preview__error {
  margin: 0.4rem 0 0;
  color: #9b2c2c;
  font-size: 0.82rem;
}
</style>
