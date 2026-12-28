import test from 'node:test'
import assert from 'node:assert/strict'
import { alternateTitle, favoriteVn, preferredTitle } from '../src/utils/title.js'

const vn = {
  id: 'v17',
  title: 'Original',
  alttitle: '',
  titles: [
    { lang: 'en', title: 'English', latin: 'English' },
    { lang: 'ja', title: '日本語', latin: 'Nihongo' },
    { lang: 'zh-Hans', title: '中文' },
  ]
}

test('title formatting honors explicit language priority without storage access', () => {
  assert.equal(preferredTitle(vn, ['ja', 'en']), '日本語')
  assert.equal(preferredTitle(vn, ['future']), 'Original')
  assert.equal(alternateTitle(vn, '中文'), 'Original')
})

test('favorite normalization preserves current and legacy records', () => {
  const current = favoriteVn({ id: 'v17', title: '中文', image: 'https://t.vndb.org/a.jpg', extra: { vn } })
  assert.equal(current.id, 'v17')
  assert.equal(current.title, 'Original')
  assert.equal(current.image.thumbnail, 'https://t.vndb.org/a.jpg')

  const legacy = favoriteVn({ id: 'v18', title: '旧标题', subtitle: 'Old title', image: '' })
  assert.deepEqual({ id: legacy.id, title: legacy.title, alttitle: legacy.alttitle }, {
    id: 'v18', title: '旧标题', alttitle: 'Old title'
  })
})
