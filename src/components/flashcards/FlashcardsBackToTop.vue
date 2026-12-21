<script setup>
import { onMounted, onUnmounted, ref } from 'vue'

const SHOW_AFTER_PX = 280

const visible = ref(false)

function updateVisibility() {
  visible.value = window.scrollY > SHOW_AFTER_PX
}

function goTop() {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
}

onMounted(() => {
  updateVisibility()
  window.addEventListener('scroll', updateVisibility, { passive: true })
  window.addEventListener('resize', updateVisibility)
})

onUnmounted(() => {
  window.removeEventListener('scroll', updateVisibility)
  window.removeEventListener('resize', updateVisibility)
})
</script>

<template>
  <button
    v-if="visible"
    type="button"
    class="fc-top"
    aria-label="Remonter en haut de la page"
    @click="goTop"
  >
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="none"
        stroke="currentColor"
        stroke-width="2.2"
        stroke-linecap="round"
        stroke-linejoin="round"
        d="M12 19V5M6 11l6-6 6 6"
      />
    </svg>
  </button>
</template>

<style scoped>
.fc-top {
  position: fixed;
  right: max(1rem, env(safe-area-inset-right));
  bottom: max(1rem, env(safe-area-inset-bottom));
  z-index: 40;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2.85rem;
  height: 2.85rem;
  padding: 0;
  border-radius: 999px;
  border: 1px solid rgba(143, 99, 168, 0.55);
  background: #ad81be;
  color: #fff;
  box-shadow: 0 6px 16px rgba(173, 129, 190, 0.35);
  opacity: 0.72;
  cursor: pointer;
  transition:
    opacity 0.18s ease,
    background-color 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease,
    transform 0.18s ease;
}

.fc-top svg {
  width: 1.25rem;
  height: 1.25rem;
}

.fc-top:hover,
.fc-top:focus-visible,
.fc-top:active {
  opacity: 1;
  background: #8f63a8;
  border-color: #8f63a8;
  box-shadow: 0 8px 22px rgba(143, 99, 168, 0.42);
  transform: translateY(-1px);
}

.fc-top:focus-visible {
  outline: 2px solid #ad81be;
  outline-offset: 2px;
}

@media (prefers-color-scheme: dark) {
  .fc-top {
    background: #ad81be;
    border-color: rgba(213, 181, 234, 0.7);
    color: #fff;
  }

  .fc-top:hover,
  .fc-top:focus-visible,
  .fc-top:active {
    background: #c49ad6;
    border-color: #c49ad6;
    box-shadow: 0 8px 22px rgba(0, 0, 0, 0.35);
  }
}

@media (prefers-reduced-motion: reduce) {
  .fc-top {
    transition: none;
  }
}
</style>
