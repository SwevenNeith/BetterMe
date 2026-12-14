<script setup>
import { ref } from 'vue'
import { keyboardKeyLabel } from '../../constants/dictionnaire/dictionaryLanguages.js'
import { hiraganaToKatakana } from '../../utils/dictionnaire/dictionaryLanguage.js'

const props = defineProps({
  layout: { type: Object, required: true },
})

const emit = defineEmits(['type', 'backspace', 'voice'])

const shifted = ref(false)
const kanaMode = ref('hira')

function shown(key) {
  const label = keyboardKeyLabel(key, shifted.value && props.layout.shift, props.layout.locale)
  if (props.layout.kana && kanaMode.value === 'kata') return hiraganaToKatakana(label)
  return label
}

function press(key) {
  emit('type', shown(key))
  if (shifted.value) shifted.value = false
}
</script>

<template>
  <div class="script-keyboard" :aria-label="layout.title">
    <p class="script-keyboard__title">{{ layout.title }}</p>
    <div v-if="layout.kana" class="script-keyboard__modes">
      <button type="button" :class="{ 'is-on': kanaMode === 'hira' }" @mousedown.prevent @click="kanaMode = 'hira'">
        ひらがな
      </button>
      <button type="button" :class="{ 'is-on': kanaMode === 'kata' }" @mousedown.prevent @click="kanaMode = 'kata'">
        カタカナ
      </button>
    </div>
    <div v-for="(row, index) in layout.rows" :key="index" class="script-keyboard__row">
      <button
        v-for="key in row"
        :key="key"
        type="button"
        class="script-keyboard__key"
        @mousedown.prevent
        @click="press(key)"
      >
        {{ shown(key) }}
      </button>
    </div>
    <div class="script-keyboard__row">
      <button
        v-if="layout.shift"
        type="button"
        class="script-keyboard__key script-keyboard__key--wide"
        :class="{ 'is-on': shifted }"
        @mousedown.prevent
        @click="shifted = !shifted"
      >
        Maj
      </button>
      <button
        v-if="layout.kana"
        type="button"
        class="script-keyboard__key"
        @mousedown.prevent
        @click="emit('voice', 'dakuten')"
      >
        ゛
      </button>
      <button
        v-if="layout.kana"
        type="button"
        class="script-keyboard__key"
        @mousedown.prevent
        @click="emit('voice', 'handakuten')"
      >
        ゜
      </button>
      <button type="button" class="script-keyboard__key script-keyboard__key--space" @mousedown.prevent @click="press(' ')">
        espace
      </button>
      <button type="button" class="script-keyboard__key script-keyboard__key--wide" @mousedown.prevent @click="emit('backspace')">
        ⌫
      </button>
    </div>
  </div>
</template>

<style scoped>
.script-keyboard {
  display: grid;
  gap: 0.35rem;
  margin-top: 0.45rem;
  padding: 0.55rem;
  border-radius: 12px;
  border: 1px solid rgba(213, 181, 234, 0.4);
  background: rgba(248, 244, 252, 0.9);
}

.script-keyboard__title,
.script-keyboard__modes {
  margin: 0;
  font-size: 0.75rem;
  font-weight: 800;
  color: #8b7a96;
}

.script-keyboard__modes {
  display: flex;
  gap: 0.35rem;
}

.script-keyboard__modes button,
.script-keyboard__key {
  border: 1px solid rgba(173, 129, 190, 0.35);
  border-bottom-width: 3px;
  border-radius: 8px;
  background: #fff;
  color: #2c3e50;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}

.script-keyboard__modes button {
  padding: 0.25rem 0.55rem;
  font-size: 0.78rem;
}

.script-keyboard__row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.28rem;
}

.script-keyboard__key {
  min-width: 2rem;
  min-height: 2.15rem;
  padding: 0.2rem 0.4rem;
  font-size: 1rem;
}

.script-keyboard__key--wide {
  min-width: 3.2rem;
  font-size: 0.82rem;
}

.script-keyboard__key--space {
  flex: 1 1 8rem;
  font-size: 0.78rem;
  color: #6b4f7c;
}

.script-keyboard__key.is-on,
.script-keyboard__modes button.is-on {
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
  color: #fff;
  border-color: #ad81be;
}

@media (prefers-color-scheme: dark) {
  .script-keyboard {
    background: rgba(28, 24, 38, 0.72);
    border-color: rgba(213, 181, 234, 0.22);
  }

  .script-keyboard__key,
  .script-keyboard__modes button {
    background: #2a2436;
    color: #efe8f6;
    border-color: rgba(213, 181, 234, 0.28);
  }
}
</style>
