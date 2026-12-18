<script setup>
import { computed } from 'vue'
import { sanitizeRichText } from '../../utils/flashcards/sanitizeRichText.js'

const props = defineProps({
  html: { type: String, default: '' },
})

const safeHtml = computed(() => sanitizeRichText(props.html))
</script>

<template>
  <div class="rich-text" v-html="safeHtml"></div>
</template>

<style scoped>
.rich-text {
  white-space: normal;
  word-break: break-word;
}

.rich-text :deep(b),
.rich-text :deep(strong) {
  font-weight: 800;
}

.rich-text :deep(i),
.rich-text :deep(em) {
  font-style: italic;
}

.rich-text :deep(u) {
  text-decoration: underline;
  text-underline-offset: 0.12em;
}

.rich-text :deep(s),
.rich-text :deep(strike) {
  text-decoration: line-through;
}

.rich-text :deep(p),
.rich-text :deep(div) {
  margin: 0;
}

.rich-text :deep(ul),
.rich-text :deep(ol) {
  margin: 0.3rem 0 0;
  padding-left: 1.15rem;
}
</style>
