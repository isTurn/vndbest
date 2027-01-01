import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { rowOffsets, listWindow } from '../../src/utils/listWindow.js'
import { filterAndSort, matchesCollectionText } from '../../src/utils/collection/collection.js'

// A generous algorithm budget catches regressions without assuming a fast CI
// CPU. The browser suite separately asserts the number of mounted cards.
const rows = Array.from({ length: 10000 }, (_, index) => ({
  id: 'v' + (index + 1), vn: { title: 'Novel ' + String(index).padStart(5, '0'), titles: [{ title: '作品 ' + index, latin: 'Alias ' + index }] },
  labels: [{ id: 5 }], added: index, vote: index % 100
}))
const started = performance.now()
assert.equal(rows.filter(row => matchesCollectionText(row, 'alias 9999')).length, 1)
assert.equal(filterAndSort(rows, 5, 'title', false).length, rows.length)
const items = rows.map(row => row.vn), offsets = rowOffsets(items, new WeakMap(), 64, 0, 1)
let maxMounted = 0
for (let top = 0; top < offsets.at(-1); top += 431) {
  const window = listWindow(offsets, top, 900)
  maxMounted = Math.max(maxMounted, window.end - window.start)
  assert.ok(window.before >= 0 && window.after >= 0)
}
const elapsed = performance.now() - started
assert.ok(maxMounted < 40, 'Virtual rendering must stay bounded')
assert.ok(elapsed < 4000, '10,000-row search, sort and window calculations exceeded 4 seconds')
console.log(JSON.stringify({ collectionRows: rows.length, searchSortAndWindowsMs: Math.round(elapsed), maxMounted }, null, 2))
