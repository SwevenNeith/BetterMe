<script setup>
import { nextTick, ref, watch } from 'vue'
import { sanitizeRichText } from '../../utils/flashcards/sanitizeRichText.js'

const props = defineProps({
  title: { type: String, required: true },
  rich: { type: Boolean, default: false },
  initial: { type: Object, default: null },
  saving: { type: Boolean, default: false },
})

const emit = defineEmits(['submit', 'cancel'])

const name = ref('')
const description = ref('')
const icon = ref('')
const editorRef = ref(null)

watch(
  () => props.initial,
  async (value) => {
    name.value = value?.name || ''
    description.value = value?.description || ''
    icon.value = value?.icon || ''
    await nextTick()
    if (editorRef.value) editorRef.value.innerHTML = description.value
  },
  { immediate: true },
)

function format(command) {
  editorRef.value?.focus()
  document.execCommand(command, false, null)
  description.value = editorRef.value?.innerHTML || ''
}

function onEditorInput() {
  description.value = editorRef.value?.innerHTML || ''
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Image illisible.'))
    reader.onload = () => {
      const source = String(reader.result || '')
      const image = new Image()
      image.onload = () => {
        const max = 240
        const scale = Math.min(1, max / Math.max(image.width, image.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
        if (mime === 'image/png') context.clearRect(0, 0, canvas.width, canvas.height)
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL(mime, mime === 'image/jpeg' ? 0.72 : undefined))
      }
      image.onerror = () => reject(new Error('Image illisible.'))
      image.src = source
    }
    reader.readAsDataURL(file)
  })
}

async function onFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  icon.value = await compressImage(file)
}

function submit() {
  if (!name.value.trim() || props.saving) return
  const html = props.rich ? sanitizeRichText(editorRef.value?.innerHTML || description.value) : description.value.trim()
  emit('submit', { name: name.value.trim(), description: html, icon: icon.value })
}
</script>

<template>
  <form class="entry-form" @submit.prevent="submit">
    <h2>{{ title }}</h2>
    <label>
      <span>Nom</span>
      <input v-model="name" type="text" maxlength="180" required autocomplete="off" />
    </label>
    <label v-if="!rich">
      <span>Description</span>
      <textarea v-model="description" rows="3" maxlength="2000"></textarea>
    </label>
    <div v-else class="entry-form__rich">
      <span>Description</span>
      <div class="entry-form__tools">
        <button type="button" @click="format('bold')"><strong>B</strong></button>
        <button type="button" @click="format('italic')"><em>I</em></button>
        <button type="button" @click="format('underline')"><u>U</u></button>
        <button type="button" @click="format('strikeThrough')"><s>S</s></button>
      </div>
      <div
        ref="editorRef"
        class="entry-form__editor"
        contenteditable="true"
        role="textbox"
        aria-multiline="true"
        aria-label="Description"
        @input="onEditorInput"
      ></div>
    </div>
    <label class="entry-form__file">
      <span>Image</span>
      <input type="file" accept="image/png,image/jpeg,image/webp" @change="onFile" />
    </label>
    <img v-if="icon" class="entry-form__preview" :src="icon" alt="" />
    <button v-if="icon" type="button" class="entry-form__clear" @click="icon = ''">Retirer l’image</button>
    <div class="entry-form__actions">
      <button type="button" @click="$emit('cancel')">Annuler</button>
      <button type="submit" class="is-primary" :disabled="saving || !name.trim()">
        {{ saving ? 'Enregistrement…' : 'Enregistrer' }}
      </button>
    </div>
  </form>
</template>

<style scoped>
.entry-form {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 100%;
  margin-bottom: 1rem;
  padding: 1rem;
  box-sizing: border-box;
  border: 1px solid rgba(213, 181, 234, 0.45);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.72);
}

.entry-form h2,
.entry-form label span,
.entry-form__rich > span {
  margin: 0;
  color: #2c3e50;
  font-weight: 800;
}

.entry-form label,
.entry-form__rich {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.entry-form input[type='text'],
.entry-form textarea,
.entry-form__editor {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid rgba(213, 181, 234, 0.55);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.92);
  color: #2c3e50;
  font: inherit;
  padding: 0.6rem 0.7rem;
}

.entry-form__editor {
  min-height: 7rem;
}

.entry-form__tools,
.entry-form__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.entry-form button {
  border: 1px solid rgba(213, 181, 234, 0.55);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.8);
  color: #6b4f7c;
  font: inherit;
  font-weight: 800;
  padding: 0.4rem 0.8rem;
  cursor: pointer;
}

.entry-form button.is-primary {
  border: none;
  color: #fff;
  background: linear-gradient(135deg, #d5b5ea, #ad81be);
}

.entry-form__preview {
  width: 4.5rem;
  height: 4.5rem;
  object-fit: cover;
  border-radius: 12px;
  background: rgba(213, 181, 234, 0.28);
}

.entry-form__clear {
  align-self: flex-start;
}

@media (prefers-color-scheme: dark) {
  .entry-form,
  .entry-form input[type='text'],
  .entry-form textarea,
  .entry-form__editor,
  .entry-form button {
    background: rgba(30, 25, 40, 0.78);
    color: #f0e8f8;
  }

  .entry-form h2,
  .entry-form label span,
  .entry-form__rich > span {
    color: #f0e8f8;
  }
}
</style>
