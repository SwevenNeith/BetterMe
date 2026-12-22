import { DAILY_NOTES_FOLDER_SYSTEM_KEY, parseDailyNoteDateKey } from '../../constants/dashboard/dailyNotes.js'

/**
 * Construit une arborescence triée : dossiers (alpha) puis notes (alpha), récursif.
 * Dans le dossier Daily Notes, les notes sont triées par date (ancienne → récente).
 * @param {{ id: string, parent_id: string | null, name: string, system_key?: string | null }[]} folders
 * @param {{ id: string, folder_id: string | null, title: string, system_key?: string | null }[]} notes
 * @param {string | null} [parentId]
 */
export function buildNotesTree(folders, notes, parentId = null, mindMaps = []) {
  const parentFolder =
    parentId == null ? null : (folders ?? []).find((folder) => folder.id === parentId) ?? null

  const folderChildren = (folders ?? [])
    .filter((folder) => (folder.parent_id ?? null) === parentId)
    .slice()
    .sort((a, b) => compareAlpha(a.name, b.name))
    .map((folder) => ({
      type: 'folder',
      id: folder.id,
      name: folder.name,
      system_key: folder.system_key ?? null,
      children: buildNotesTree(folders, notes, folder.id, mindMaps),
    }))

  const noteChildren = (notes ?? [])
    .filter((note) => (note.folder_id ?? null) === parentId)
    .map((note) => ({
      type: 'note',
      id: note.id,
      title: note.title,
      system_key: note.system_key ?? null,
      is_pinned: Boolean(note.is_pinned),
      content_md: String(note.content_md ?? ''),
    }))

  const mindMapChildren = (mindMaps ?? [])
    .filter((map) => (map.folder_id ?? map.folderId ?? null) === parentId)
    .map((map) => ({
      type: 'mindmap',
      id: map.id,
      title: map.title || map.titre || 'Sans titre',
      system_key: null,
      is_pinned: Boolean(map.isPinned ?? map.is_pinned),
      content_md: '',
    }))

  const leaves = [...noteChildren, ...mindMapChildren].sort((a, b) =>
    compareNotesInFolder(a, b, parentFolder),
  )

  return [...folderChildren, ...leaves]
}

function compareAlpha(a, b) {
  return String(a ?? '').localeCompare(String(b ?? ''), 'fr', {
    sensitivity: 'base',
    numeric: true,
  })
}

/**
 * @param {{ title?: string, system_key?: string | null, is_pinned?: boolean }} a
 * @param {{ title?: string, system_key?: string | null, is_pinned?: boolean }} b
 * @param {{ system_key?: string | null } | null} parentFolder
 */
function compareNotesInFolder(a, b, parentFolder) {
  const pinnedA = Boolean(a?.is_pinned)
  const pinnedB = Boolean(b?.is_pinned)
  if (pinnedA !== pinnedB) return pinnedA ? -1 : 1

  if (parentFolder?.system_key === DAILY_NOTES_FOLDER_SYSTEM_KEY) {
    const dateA = parseDailyNoteDateKey(a.system_key)
    const dateB = parseDailyNoteDateKey(b.system_key)
    if (dateA && dateB) return dateA.localeCompare(dateB)
    if (dateA) return -1
    if (dateB) return 1
  }
  return compareAlpha(a.title, b.title)
}

/**
 * Options plates pour un select de dossier (avec indentation).
 * @param {{ id: string, parent_id: string | null, name: string }[]} folders
 * @param {string | null} [excludeFolderId] — exclus (et descendants) pour éviter cycles
 */
export function flattenFolderOptions(folders, excludeFolderId = null) {
  const excluded = new Set()
  if (excludeFolderId) {
    excluded.add(excludeFolderId)
    const queue = [excludeFolderId]
    while (queue.length) {
      const current = queue.shift()
      for (const folder of folders ?? []) {
        if ((folder.parent_id ?? null) === current && !excluded.has(folder.id)) {
          excluded.add(folder.id)
          queue.push(folder.id)
        }
      }
    }
  }

  /** @type {{ id: string | null, label: string }[]} */
  const options = [{ id: null, label: 'Racine' }]

  function walk(parentId, depth) {
    const children = (folders ?? [])
      .filter((folder) => (folder.parent_id ?? null) === parentId && !excluded.has(folder.id))
      .slice()
      .sort((a, b) => compareAlpha(a.name, b.name))

    for (const folder of children) {
      const indent = depth > 0 ? `${'—'.repeat(depth)} ` : ''
      options.push({ id: folder.id, label: `${indent}${folder.name}` })
      walk(folder.id, depth + 1)
    }
  }

  walk(null, 0)
  return options
}
