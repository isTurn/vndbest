import test from 'node:test'
import assert from 'node:assert/strict'
import { parseBBCode } from '../src/utils/description.js'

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
