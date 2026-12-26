<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { fetchRemoteImageBlob } from '../../services/creation/fetchRemoteImage.js'
import { renderBookstagramStoryCanvas } from '../../utils/creation/bookstagramStory.js'

const props = defineProps({
  backgroundUrl: { type: String, default: '' },
  titlePrefix: { type: String, default: '' },
  titleSuffix: { type: String, default: '' },
  year: { type: Number, default: 2026 },
  month: { type: Number, default: 11 },
  pagesTotal: { type: Number, default: 730 },
  books: { type: Array, default: () => [] },
  placeholder: { type: Boolean, default: false },
})

const canvasRef = ref(null)
let generation = 0
const owned = []

async function toDrawableUrl(url) {
  if (!url) return null
  if (url.startsWith('blob:') || url.startsWith('data:')) return { url, owned: false }
  const { blob } = await fetchRemoteImageBlob(url)
  return { url: URL.createObjectURL(blob), owned: true }
}

function revokeOwned() {
  while (owned.length) URL.revokeObjectURL(owned.pop())
}

async function redraw() {
  const canvas = canvasRef.value
  if (!canvas) return
  const current = ++generation
  revokeOwned()
  const background = await toDrawableUrl(props.backgroundUrl).catch(() => null)
  if (background?.owned) owned.push(background.url)
  const books = []
  for (const book of props.books) {
    const cover = await toDrawableUrl(book.coverUrl).catch(() => null)
    if (cover?.owned) owned.push(cover.url)
    books.push({ ...book, coverUrl: cover?.url || '' })
  }
  if (current !== generation) return
  await renderBookstagramStoryCanvas(canvas, {
    backgroundUrl: background?.url || null,
    titlePrefix: props.titlePrefix,
    titleSuffix: props.titleSuffix,
    year: props.year,
    month: props.month,
    pagesTotal: props.pagesTotal,
    books,
    placeholder: props.placeholder,
  })
}

watch(
  () => [
    props.backgroundUrl,
    props.titlePrefix,
    props.titleSuffix,
    props.year,
    props.month,
    props.pagesTotal,
    props.books,
    props.placeholder,
  ],
  () => {
    void redraw()
  },
  { deep: true },
)

onMounted(() => {
  void redraw()
})
onBeforeUnmount(revokeOwned)

defineExpose({ redraw })
</script>

<template>
  <canvas ref="canvasRef" class="bs-story-preview" width="1080" height="1920" />
</template>

<style scoped>
.bs-story-preview {
  display: block;
  width: min(100%, 18rem);
  height: auto;
  border-radius: 16px;
  background: #f7f1fb;
  box-shadow: 0 10px 28px rgba(70, 48, 90, 0.12);
}
</style>
