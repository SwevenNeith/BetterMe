import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { analyzeTenseConcordance, preserveTenseCase, tenseIgnoreKey } from './auteurTenses.js'

describe('analyzeTenseConcordance', () => {
  it('signale un présent quand le texte est surtout au passé', () => {
    const result = analyzeTenseConcordance(
      'Il marchait dans la rue. Elle regardait. Il parlait encore. Puis il mange.',
    )
    assert.equal(result.dominant, 'past')
    assert.ok(result.mismatches.some((item) => item.norm === 'mange' && item.suggestion === 'mangeait'))
    assert.ok(!result.mismatches.some((item) => item.norm === 'marchait'))
  })

  it('signale un passé quand le texte est surtout au présent', () => {
    const result = analyzeTenseConcordance(
      'Il marche et il regarde. Elle parle. Il marchait.',
    )
    assert.equal(result.dominant, 'present')
    const hit = result.mismatches.find((item) => item.norm === 'marchait')
    assert.ok(hit)
    assert.equal(hit.suggestion, 'marche')
  })

  it('compte un passé composé comme du passé', () => {
    const result = analyzeTenseConcordance(
      'Il a mangé. Elle a parlé. Il a regardé. Puis il mange.',
    )
    assert.equal(result.dominant, 'past')
    assert.ok(result.mismatches.some((item) => item.norm === 'mange'))
    assert.ok(!result.mismatches.some((item) => item.norm === 'mangé'))
  })

  it('ne tranche pas sans assez de verbes', () => {
    const result = analyzeTenseConcordance('Bonjour tout le monde.')
    assert.equal(result.dominant, null)
    assert.equal(result.mismatches.length, 0)
  })

  it('repère un imparfait qui n’est pas dans la liste fermée', () => {
    const result = analyzeTenseConcordance(
      'Il hurlait. Elle murmurait. Il chuchotait. Puis il mange.',
    )
    assert.equal(result.dominant, 'past')
    assert.ok(result.pastCount >= 3)
    assert.ok(result.mismatches.some((item) => item.norm === 'mange'))
  })
  it('ne prend pas un nom ambigu pour un verbe', () => {
    const result = analyzeTenseConcordance(
      'Il marchait vers la porte. Elle regardait. Il parlait.',
    )
    assert.equal(result.dominant, 'past')
    assert.ok(!result.mismatches.some((item) => item.norm === 'porte'))
  })

  it('laisse les répliques au présent hors de la concordance', () => {
    const quoted = analyzeTenseConcordance(
      'Il marchait. Elle regardait. Il parlait. « Je mange et je bois. » Il attendait.',
    )
    assert.equal(quoted.dominant, 'past')
    assert.ok(!quoted.mismatches.some((item) => item.norm === 'mange' || item.norm === 'bois'))

    const dashed = analyzeTenseConcordance(
      'Il marchait. Elle regardait. Il parlait.\n— Je mange, dit-il.\nIl attendait.',
    )
    assert.equal(dashed.dominant, 'past')
    assert.ok(!dashed.mismatches.some((item) => item.norm === 'mange'))
  })

  it('reconnaît un récit au passé simple', () => {
    const result = analyzeTenseConcordance(
      'Il hurla. Elle murmura. Il chuchota. Puis il mange.',
    )
    assert.equal(result.dominant, 'past')
    assert.ok(result.pastCount >= 3)
    assert.ok(result.mismatches.some((item) => item.norm === 'mange'))
    assert.ok(!result.mismatches.some((item) => item.norm === 'hurla'))
  })

  it('reconnaît le passé simple en -it', () => {
    const result = analyzeTenseConcordance(
      'Il ouvrit la porte. Elle partit. Il répondit. Papa resta là.',
    )
    assert.equal(result.dominant, 'past')
    assert.ok(!result.mismatches.some((item) => item.norm === 'porte' || item.norm === 'papa'))
    assert.ok(!result.mismatches.some((item) => item.norm === 'ouvrit' || item.norm === 'partit'))
  })

  it('laisse dit avec le passé simple du récit', () => {
    const result = analyzeTenseConcordance(
      'Il hurla. Elle murmura. Il chuchota. Il dit au revoir.',
    )
    assert.equal(result.dominant, 'past')
    assert.ok(!result.mismatches.some((item) => item.norm === 'dit'))
  })

  it('ne prend pas un futur pour un passé simple', () => {
    const result = analyzeTenseConcordance(
      'Il marche et il regarde. Elle parle. Il parlera demain.',
    )
    assert.equal(result.dominant, 'present')
    assert.ok(!result.mismatches.some((item) => item.norm === 'parlera'))
  })

  it('donne une empreinte stable pour ignorer un passage', () => {
    const text = 'Il marchait. Elle regardait. Il parlait. Puis il mange dans la rue ce soir-là.'
    const result = analyzeTenseConcordance(text)
    const hit = result.mismatches.find((item) => item.norm === 'mange')
    assert.ok(hit)
    assert.equal(hit.key, tenseIgnoreKey(text, hit.start, hit.end, hit.norm))
    const again = analyzeTenseConcordance(`${text} La suite du chapitre change plus loin.`)
    const againHit = again.mismatches.find((item) => item.norm === 'mange')
    assert.equal(againHit.key, hit.key)
  })
})

describe('preserveTenseCase', () => {
  it('garde la majuscule initiale', () => {
    assert.equal(preserveTenseCase('Mange', 'mangeait'), 'Mangeait')
  })
})
