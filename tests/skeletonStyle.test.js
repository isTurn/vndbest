import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parse, compileStyle } from '@vue/compiler-sfc'

const source = readFileSync(new URL('../src/components/SkeletonCard.vue', import.meta.url), 'utf8')

test('scoped skeleton colors belong to rendered blocks in both themes', () => {
  const { descriptor } = parse(source)
  const result = compileStyle({ source: descriptor.styles[0].content, filename: 'SkeletonCard.vue', id: 'data-v-skeleton-test', scoped: true })
  assert.deepEqual(result.errors, [])
  assert.match(result.code, /\.sk\[data-v-skeleton-test\]\s*\{\s*--sk-base:\s*rgb\(229 229 229\);\s*--sk-shine:\s*rgb\(245 245 245\)/)
  assert.doesNotMatch(result.code, /:root/)
  assert.match(result.code, /\.dark\s+\.sk\[data-v-skeleton-test\]\s*\{\s*--sk-base:\s*rgb\(38 38 38\);\s*--sk-shine:\s*rgb\(64 64 64\)/)
  assert.match(result.code, /prefers-reduced-motion:\s*reduce[^]*animation:\s*none/)
  assert.match(descriptor.template.content, /v-else-if="layout === 'card'"[^>]*:style="gridStyle"/)
})
