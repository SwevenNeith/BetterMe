<script setup>
/**
 * Layout minimal pour les iframes du Plan de Travail.
 * Pas de sidebar : chaque panneau est une app « pleine ».
 */
import { RouterView } from 'vue-router'
import BookstagramFinishHost from '../components/creation/BookstagramFinishHost.vue'
</script>

<template>
  <div class="embed-layout">
    <RouterView v-slot="{ Component }">
      <KeepAlive :include="['LectureView', 'TelevisionView']" :max="6">
        <component :is="Component" />
      </KeepAlive>
    </RouterView>
    <BookstagramFinishHost />
  </div>
</template>

<style scoped>
.embed-layout {
  min-height: 100vh;
  width: 100%;
  display: flex;
  flex-direction: column;
  background-color: #f9f6fd;
  overflow-x: clip;
}

@media (prefers-color-scheme: dark) {
  .embed-layout {
    background-color: #1a1724;
  }
}
</style>
