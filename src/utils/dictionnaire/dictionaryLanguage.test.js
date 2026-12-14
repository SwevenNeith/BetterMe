import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  applyKanaVoice,
  backspaceText,
  editText,
  hiraganaToKatakana,
  languageEntryLetter,
  suggestTransliteration,
} from './dictionaryLanguage.js'
import { keyboardKeyLabel } from '../../constants/dictionnaire/dictionaryLanguages.js'

describe('dictionaryLanguage', () => {
  it('insère et efface au curseur', () => {
    assert.deepEqual(editText('bonjour', 3, 3, 'Ж'), { value: 'bonЖjour', caret: 4 })
    assert.deepEqual(editText('bonjour', 0, 3, 'α'), { value: 'αjour', caret: 1 })
    assert.deepEqual(backspaceText('привет', 2, 2), { value: 'пивет', caret: 1 })
    assert.deepEqual(backspaceText('привет', 1, 3), { value: 'пвет', caret: 1 })
  })

  it('propose une translittération pour le russe, le grec et le japonais', () => {
    assert.equal(suggestTransliteration('ru', 'Привет'), 'privet')
    assert.equal(suggestTransliteration('el', 'Ευχαριστώ'), 'efcharisto')
    assert.equal(suggestTransliteration('ja', 'きょう'), 'kyou')
    assert.equal(suggestTransliteration('ja', 'カタカナ'), 'katakana')
    assert.equal(suggestTransliteration('en', 'hello'), '')
  })

  it('met une voyelle japonaise en dakuten et passe en katakana', () => {
    assert.deepEqual(applyKanaVoice('か', 1, 'dakuten'), { value: 'が', caret: 1 })
    assert.equal(hiraganaToKatakana('あ'), 'ア')
    assert.equal(keyboardKeyLabel('й', true, 'ru'), 'Й')
    assert.equal(keyboardKeyLabel('ς', true, 'el'), 'Σ')
  })

  it('range les mots latins en A–Z et le cyrillique sur sa lettre', () => {
    assert.equal(languageEntryLetter('école', 'fr'), 'E')
    assert.equal(languageEntryLetter('ñandú', 'es'), 'N')
    assert.equal(languageEntryLetter('привет', 'ru'), 'П')
  })
})