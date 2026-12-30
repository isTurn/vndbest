import test from 'node:test'
import { characterMatches, visibleTraits } from '../src/utils/characterMatches.js'
import assert from 'node:assert/strict'
import { parseBBCode, descriptionParts, visibleDescription, readingParagraphs } from '../src/utils/description.js'

test('description renders nested emphasis, lists, quotes and closed spoilers', () => {
  const result = parseBBCode('[b]Title [i]name[/i][/b]\n[quote]Text[/quote][list][li]One[/li][/list][spoiler]Secret[/spoiler]', { spoilerLabel: 'Reveal' })
  assert.match(result, /<strong>Title <em>name<\/em><\/strong>/)
  assert.match(result, /<blockquote>Text<\/blockquote>/)
  assert.match(result, /<ul><li>One<\/li><\/ul>/)
  assert.match(result, /<details><summary>Reveal<\/summary>Secret<\/details>/)
  assert.doesNotMatch(result, / open[=> ]/)
})

test('description escapes markup and rejects unsafe URL protocols and attribute injection', () => {
  const result = parseBBCode('<img src=x onerror=alert(1)> [url=javascript:alert(1)]bad[/url] [url=https://example.org/" onclick="evil]bad[/url]')
  assert.doesNotMatch(result, /<img|<a /)
  assert.match(result, /&lt;img/)
  assert.match(parseBBCode('[url=https://example.org/?a=1&b=2]A & B[/url]'), /href="https:\/\/example.org\/\?a=1&amp;b=2"/)
  assert.match(parseBBCode('[url]https://example.org[/url]'), /rel="noopener noreferrer"/)
  assert.match(parseBBCode('[spoiler]x[/spoiler]', { spoilerLabel: '<script>' }), /&lt;script&gt;/)
})

test('description keeps unsupported tags readable and balances incomplete input', () => {
  assert.equal(parseBBCode(null), '')
  assert.equal(parseBBCode('[b]unfinished'), '<strong>unfinished</strong>')
  assert.equal(parseBBCode('[code]a < b[/code]'), '[code]a &lt; b[/code]')
  assert.equal(parseBBCode('[b][i]x[/b][/i]'), '<strong><em>x[/b]</em></strong>')
  assert.match(parseBBCode('[list=1][li]One[/li][/list]'), /^<ol>/)
})

test('public translation never includes spoiler bodies or link addresses', () => {
  const input = '[b]Start[/b]\n\n[SPOILER]Secret [spoiler]inside[/spoiler] still secret[/spoiler]\nEnd'
  assert.equal(visibleDescription(input), 'Start\n\nEnd')
  assert.equal(descriptionParts(input)[1].raw, 'Secret [spoiler]inside[/spoiler] still secret')
  assert.equal(visibleDescription('[url=https://example.org]Name[/url] [spoiler]Secret'), 'Name')
  assert.equal(visibleDescription('[spoiler]spoiler only[/spoiler]'), '')
  assert.equal(visibleDescription('[spoiler=hidden]x[/spoiler]y'), 'y')
  assert.match(parseBBCode('[url=https://example.org][spoiler]secret[/spoiler][/url]'), /<details>/)
})

test('character matches use only allowed traits and unhidden appearances on both sides', () => {
  const traits = [{ id: 'i1', spoiler: 0 }, { id: 'i2', spoiler: 1 }, { id: 'i3', spoiler: 0, sexual: true }]
  const vns = [{ id: 'v1', spoiler: 0, developers: [{ id: 'p1', name: 'Studio' }], role: 'main' }]
  const character = { id: 'c1', traits, vns }
  const options = { character, traits: visibleTraits(traits, 0, false), level: 0, sexual: false, exact: true }
  const candidates = [character, { id: 'c2', traits, vns }, { id: 'c3', traits: [{ id: 'i1', spoiler: 1 }], vns },
    { id: 'c4', traits, vns: [{ ...vns[0], spoiler: 2 }] }]
  const found = characterMatches(candidates, options)
  assert.equal(found.length, 1)
  assert.equal(found[0].item.id, 'c2')
  assert.equal(found[0].studio, 'Studio')
  assert.equal(found[0].common.length, 1)
  assert.equal(characterMatches(candidates, { ...options, traits: [...traits, { id: 'i4' }] }).length, 0)
})

test('reading paragraphs preserve inline formatting and multi-paragraph spoilers', () => {
  assert.deepEqual(readingParagraphs('[b]Opening[/b]\n\n[spoiler]A\n\nB[/spoiler]\n\nC'), [
    '[b]Opening[/b]', '[spoiler]A\n\nB[/spoiler]', 'C'
  ])
})
