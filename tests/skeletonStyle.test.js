import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileStyle } from '@vue/compiler-sfc'

const source = readFileSync(new URL('../src/components/SkeletonCard.vue', import.meta.url), 'utf8')

test('scoped skeleton colors inherit from their group in both themes with one compositor shimmer', () => {
  const { descriptor } = parse(source)
  const result = compileStyle({ source: descriptor.styles[0].content, filename: 'SkeletonCard.vue', id: 'data-v-skeleton-test', scoped: true })
  assert.deepEqual(result.errors, [])
  assert.match(result.code, /\.skeleton-group\[data-v-skeleton-test\]\s*\{\s*--sk-base:\s*rgb\(229 229 229\);/)
  assert.doesNotMatch(result.code, /:root/)
  assert.match(result.code, /\.dark\s+\.skeleton-group\[data-v-skeleton-test\]\s*\{\s*--sk-base:\s*rgb\(38 38 38\);/)
  assert.match(result.code, /\.sk\[data-v-skeleton-test\]\s*\{\s*background:\s*var\(--sk-base\)/)
  assert.match(result.code, /\.skeleton-group\[data-v-skeleton-test\]::after\s*\{[^}]*animation:\s*sk-shimmer/)
  assert.doesNotMatch(result.code, /background-position/)
  assert.match(result.code, /html\.reduced \.skeleton-group::after\s*\{[^}]*display:\s*none/)
  assert.doesNotMatch(result.code, /html\.reduced\s*\{/)
  assert.match(result.code, /prefers-reduced-motion:\s*reduce[^]*animation:\s*none/)
  assert.match(descriptor.template.content, /v-else-if="layout === 'card'"[^>]*:style="gridStyle"/)
})
