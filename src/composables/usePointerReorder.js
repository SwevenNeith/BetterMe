import { ref } from 'vue'

/**
 * Réordonnancement au pointeur (souris et tactile) à partir d’une poignée.
 * @param {{ listRef: import('vue').Ref<HTMLElement|null>, onReorder: (from: number, to: number) => void }} options
 */
export function usePointerReorder({ listRef, onReorder }) {
  const fromIndex = ref(null)
  const overIndex = ref(null)

  function indexFromPoint(clientY) {
    const list = listRef.value
    if (!list) return fromIndex.value
    const rows = list.querySelectorAll('[data-reorder-index]')
    let next = rows.length ? Number(rows[rows.length - 1].dataset.reorderIndex) : 0
    for (const row of rows) {
      const rect = row.getBoundingClientRect()
      if (clientY < rect.top + rect.height / 2) {
        next = Number(row.dataset.reorderIndex)
        break
      }
    }
    return Number.isInteger(next) ? next : fromIndex.value
  }

  function onPointerDown(index, event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.stopPropagation()
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId)
    } catch {
      /* Certains navigateurs refusent la capture hors geste réel. */
    }
    event.preventDefault()
    fromIndex.value = index
    overIndex.value = index
  }

  function onPointerMove(event) {
    if (fromIndex.value == null) return
    overIndex.value = indexFromPoint(event.clientY)
  }

  function finish() {
    const from = fromIndex.value
    const over = overIndex.value
    fromIndex.value = null
    overIndex.value = null
    if (from == null || over == null || from === over) return
    onReorder(from, over)
  }

  return {
    fromIndex,
    overIndex,
    onPointerDown,
    onPointerMove,
    onPointerUp: finish,
    onPointerCancel: finish,
  }
}
