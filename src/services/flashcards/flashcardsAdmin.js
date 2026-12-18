import { flashcardsConfigured, supabaseFlashcards } from '../../lib/supabaseFlashcards.js'

const BUCKETS = {
  domain: 'domain-icon',
  category: 'category-icon',
  card: 'flashcard-icon',
}

function client() {
  if (!flashcardsConfigured || !supabaseFlashcards) {
    throw new Error('Le projet Flashcards n’est pas relié.')
  }
  return supabaseFlashcards
}

function explain(error, action) {
  const message = String(error?.message || '')
  const code = String(error?.code || '')
  if (code === '23505') return 'Ce nom existe déjà.'
  if (code === '42501' || /permission|row-level security|jwt/i.test(message)) {
    return `Supabase refuse d’${action}. Dans le projet Flashcards, autorise le rôle anon à écrire sur cette table et sur le stockage des images.`
  }
  return message || `Impossible d’${action}.`
}

function parseIdList(value) {
  if (Array.isArray(value)) return value.map((id) => String(id)).filter(Boolean)
  if (typeof value !== 'string' || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    if (Array.isArray(parsed)) return parsed.map((id) => String(id)).filter(Boolean)
  } catch {
    /* texte simple */
  }
  return value
    .replace(/[[\]"]/g, '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
}

async function chunked(ids, run) {
  for (let index = 0; index < ids.length; index += 80) {
    const slice = ids.slice(index, index + 80)
    if (!slice.length) continue
    const { error } = await run(slice)
    if (error) throw error
  }
}

async function uploadIcon(kind, value) {
  const source = String(value || '')
  if (!source.startsWith('data:')) return source || null
  const [meta, encoded] = source.split(';base64,')
  if (!encoded) return null
  const contentType = meta.slice('data:'.length) || 'image/png'
  const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0))
  const extension = contentType.includes('png') ? 'png' : 'jpg'
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}.${extension}`
  const bucket = BUCKETS[kind]
  const { error } = await client().storage.from(bucket).upload(path, bytes, { contentType, upsert: false })
  if (error) throw new Error(explain(error, 'envoyer l’image'))
  return client().storage.from(bucket).getPublicUrl(path).data.publicUrl
}

async function removeStoredIcon(kind, url) {
  const bucket = BUCKETS[kind]
  if (!url || !String(url).includes(`/public/${bucket}/`)) return
  const fileName = decodeURIComponent(String(url).split('/').pop().split('?')[0])
  if (!fileName) return
  await client().storage.from(bucket).remove([fileName])
}

async function deleteMatching(table, column, value) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const { error } = await client().from(table).delete().eq(column, value)
    if (error) throw new Error(explain(error, `nettoyer ${table}`))
    const { count, error: countError } = await client()
      .from(table)
      .select('*', { count: 'exact', head: true })
      .eq(column, value)
    if (countError) throw new Error(explain(countError, `vérifier ${table}`))
    if (!count) return
  }
  throw new Error(`Supabase n’a pas pu vider ${table}. Autorise le rôle anon à supprimer ces lignes.`)
}

async function removeRevisions(cardIds) {
  if (!cardIds.length) return
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await chunked(cardIds, (slice) => client().from('Revision').delete().in('flashcard', slice))
    let remaining = 0
    await chunked(cardIds, async (slice) => {
      const { count, error } = await client()
        .from('Revision')
        .select('flashcard', { count: 'exact', head: true })
        .in('flashcard', slice)
      if (error) return { error }
      remaining += count || 0
      return { error: null }
    })
    if (!remaining) return
  }
  throw new Error('Des révisions sont encore liées à ces cartes.')
}

async function removeQuizzes({ domainId = '', categoryIds = [], cardIds = [] }) {
  const { data, error } = await client().from('Quizz').select('id, flashcards, category, domain')
  if (error) throw new Error(explain(error, 'lire les quizz'))
  const categories = new Set(categoryIds)
  const cards = new Set(cardIds)
  const removeIds = []
  const updates = []

  for (const quiz of data ?? []) {
    const owned = quiz.domain === domainId || categories.has(quiz.category)
    const current = parseIdList(quiz.flashcards)
    const remaining = current.filter((id) => !cards.has(id))
    const touchesCards = remaining.length !== current.length
    if (owned || (touchesCards && !remaining.length)) {
      removeIds.push(quiz.id)
      continue
    }
    if (touchesCards) updates.push({ id: quiz.id, flashcards: remaining })
  }

  await chunked(removeIds, (slice) => client().from('Quizz').delete().in('id', slice))
  for (const quiz of updates) {
    const { error: updateError } = await client().from('Quizz').update({ flashcards: quiz.flashcards }).eq('id', quiz.id)
    if (updateError) throw new Error(explain(updateError, 'retirer les cartes du quizz'))
  }
}

async function removeStats({ domainId = '', categoryIds = [] }) {
  if (domainId) await deleteMatching('Statistiques', 'domain', domainId)
  for (const categoryId of categoryIds) {
    await deleteMatching('Statistiques', 'category', categoryId)
  }
}

async function saveRow(table, kind, payload, id) {
  const icon = await uploadIcon(kind, payload.icon)
  const row = {
    name: payload.name.trim(),
    description: payload.description || '',
    icon,
  }
  const query = id
    ? client().from(table).update(row).eq('id', id)
    : client().from(table).insert([row])
  const { data, error } = await query.select('id, name, description, icon').single()
  if (error) throw new Error(explain(error, id ? 'modifier l’élément' : 'ajouter l’élément'))
  if (payload.previousIcon && payload.previousIcon !== icon) await removeStoredIcon(kind, payload.previousIcon)
  return data
}

export async function saveDomain(payload, existing) {
  return saveRow('Domaines', 'domain', { ...payload, previousIcon: existing?.icon }, existing?.id)
}

export async function saveCategory(payload, existing, domainId) {
  const icon = await uploadIcon('category', payload.icon)
  const row = {
    name: payload.name.trim(),
    description: payload.description || '',
    icon,
    domain: domainId,
  }
  const query = existing?.id
    ? client().from('Categories').update(row).eq('id', existing.id)
    : client().from('Categories').insert([row])
  const { data, error } = await query.select('id, name, description, icon, domain').single()
  if (error) throw new Error(explain(error, existing ? 'modifier la catégorie' : 'ajouter la catégorie'))
  if (existing?.icon && existing.icon !== icon) await removeStoredIcon('category', existing.icon)
  return data
}

export async function saveCard(payload, existing, { domainId, categoryId }) {
  const icon = await uploadIcon('card', payload.icon)
  const row = {
    name: payload.name.trim(),
    description: payload.description || '',
    icon,
    domain: domainId,
    category: categoryId,
  }
  const query = existing?.id
    ? client().from('Flashcards').update(row).eq('id', existing.id)
    : client().from('Flashcards').insert([row])
  const { data, error } = await query.select('id, name, description, icon, category, domain').single()
  if (error) throw new Error(explain(error, existing ? 'modifier la carte' : 'ajouter la carte'))
  if (!existing?.id) {
    const { error: revisionError } = await client().from('Revision').insert([
      { flashcard: data.id, maitrise: 0, due_date: null },
    ])
    if (revisionError) {
      await client().from('Flashcards').delete().eq('id', data.id)
      throw new Error(explain(revisionError, 'créer la révision de la carte'))
    }
  }
  if (existing?.icon && existing.icon !== icon) await removeStoredIcon('card', existing.icon)
  return data
}

async function cardRows(column, id) {
  const pageSize = 1000
  const rows = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client()
      .from('Flashcards')
      .select('id, icon')
      .eq(column, id)
      .range(from, from + pageSize - 1)
    if (error) throw new Error(explain(error, 'lire les cartes'))
    rows.push(...(data ?? []))
    if (!data || data.length < pageSize) break
  }
  return rows
}

export async function deleteCard(card) {
  await removeRevisions([card.id])
  await removeQuizzes({ cardIds: [card.id] })
  await deleteMatching('Flashcards', 'id', card.id)
  await removeStoredIcon('card', card.icon)
}

export async function deleteCategory(category) {
  const cards = await cardRows('category', category.id)
  const ids = cards.map((card) => card.id)
  await removeRevisions(ids)
  await removeQuizzes({ categoryIds: [category.id], cardIds: ids })
  await removeStats({ categoryIds: [category.id] })
  await deleteMatching('Flashcards', 'category', category.id)
  await deleteMatching('Categories', 'id', category.id)
  await Promise.all(cards.map((card) => removeStoredIcon('card', card.icon)))
  await removeStoredIcon('category', category.icon)
}

export async function deleteDomain(domain) {
  const cards = await cardRows('domain', domain.id)
  const ids = cards.map((card) => card.id)
  const { data: categories, error: categoriesError } = await client()
    .from('Categories')
    .select('id, icon')
    .eq('domain', domain.id)
  if (categoriesError) throw new Error(explain(categoriesError, 'lire les catégories'))
  const categoryIds = (categories ?? []).map((category) => category.id)
  await removeRevisions(ids)
  await removeQuizzes({ domainId: domain.id, categoryIds, cardIds: ids })
  await removeStats({ domainId: domain.id, categoryIds })
  await deleteMatching('Flashcards', 'domain', domain.id)
  await deleteMatching('Categories', 'domain', domain.id)
  await deleteMatching('Domaines', 'id', domain.id)
  await Promise.all([
    ...cards.map((card) => removeStoredIcon('card', card.icon)),
    ...(categories ?? []).map((category) => removeStoredIcon('category', category.icon)),
    removeStoredIcon('domain', domain.icon),
  ])
}
