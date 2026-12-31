import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, Script } from 'node:vm'
import translator from '../scripts/build-vndb-translator.cjs'

const bundled = readFileSync(new URL('../public/vndb-translator.js', import.meta.url), 'utf8')

test('bundled translator matches the vendored sources', () => {
  assert.ok(bundled === translator, 'Regenerate the translator with node scripts/build-vndb-translator.cjs')
  new Script(translator, { filename: 'vndb-translator.js' })
})

test('cross-search userscript parses without executing browser code', () => {
  const url = new URL('../scripts/vendor/VNDB跨站搜索.js', import.meta.url)
  new Script(readFileSync(url, 'utf8'), { filename: 'VNDB跨站搜索.js' })
})

test('third-party credits and README versions match the vendored scripts', () => {
  const settings = readFileSync(new URL('../src/pages/Settings.vue', import.meta.url), 'utf8')
  const creditsSource = settings.match(/const THIRD_PARTY_CREDITS\s*=\s*(\[[\s\S]*?^\])/m)?.[1]
  assert.ok(creditsSource, 'Settings must declare its third-party credits')
  const credits = new Script(`(${creditsSource})`).runInNewContext({}, { timeout: 1000 })
  const rows = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
    .split(/\r?\n/).filter(line => line.startsWith('|'))
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()))
  for (const file of ['VNDB优先原文和中文化.js', 'VNDBTranslatorLib.user.js', 'VNDB跨站搜索.js']) {
    const source = readFileSync(new URL(`../scripts/vendor/${file}`, import.meta.url), 'utf8')
    const name = source.match(/^\/\/\s*@name\s+([^\r\n]+)/m)?.[1].trim()
    const version = source.match(/^\/\/\s*@version\s+(\S+)/m)?.[1]
    assert.ok(name && version, `${file} must retain its upstream name and version metadata`)
    assert.equal(credits.find(credit => credit.name === name)?.version, `v${version}`, `${name} settings credit`)
    assert.equal(rows.find(row => row[0].startsWith(`[${name}](`))?.[1], version, `${name} README integrated version`)
  }
})

// Supply only the DOM surface used by the translator. Mutation records are
// delivered explicitly so these tests need neither a browser nor timing waits.
function createElement(tag, text = '', attributes = {}) {
  const attrs = new Map(Object.entries(attributes))
  const element = {
    nodeType: 1,
    nodeName: tag.toUpperCase(),
    childNodes: [],
    getAttribute: key => attrs.get(key) ?? null,
    setAttribute: (key, value) => attrs.set(key, String(value)),
    get title() { return this.getAttribute('title') || '' },
    set title(value) { this.setAttribute('title', value) },
    get id() { return this.getAttribute('id') || '' },
    get type() { return this.getAttribute('type') || 'text' },
    appendChild(child) {
      child.parentNode = this
      this.childNodes.push(child)
      return child
    }
  }
  if (text) element.appendChild({ nodeType: 3, nodeValue: text })
  return element
}

function translatorFixture(pathname, elements) {
  const body = createElement('body')
  createElement('html').appendChild(body)
  elements.forEach(element => body.appendChild(element))
  const observers = []
  const errors = []
  const context = createContext({
    document: { body },
    location: { pathname },
    performance: { now: () => 0 },
    console: { log() {}, time() {}, timeEnd() {}, error: (...args) => errors.push(args) },
    MutationObserver: class {
      constructor(callback) {
        this.callback = callback
        observers.push(this)
      }
      observe() {}
      disconnect() {}
    }
  })
  context.window = context
  const script = new Script(bundled, { filename: 'vndb-translator.js' })
  const run = () => {
    script.runInContext(context, { timeout: 1000 })
    assert.deepEqual(errors, [], 'Translator must execute without browser errors')
  }
  return {
    body, context, observers, run,
    notify(target) {
      observers.forEach(observer => observer.callback([{ target }]))
      assert.deepEqual(errors, [], 'Translator must handle DOM updates without errors')
    }
  }
}

test('bundled translator applies the updated global language translations', () => {
  const pairs = [
    ['Belarusian', '白俄罗斯语'], ['Bosnian', '波斯尼亚语'],
    ['Galician', '加利西亚语'], ['Kazakh', '哈萨克语'],
    ['Estonian', '爱沙尼亚语'], ['Nepali', '尼泊尔语']
  ]
  const elements = pairs.map(([text]) => createElement('span', text))
  translatorFixture('/', elements).run()
  elements.forEach((element, index) => {
    assert.equal(element.childNodes[0].nodeValue, pairs[index][1])
    assert.equal(element.title, pairs[index][0], 'Original text remains available as a tooltip')
  })
})

for (const pathname of ['/v17', '/c17', '/g17', '/i17']) {
  test(`bundled translator applies updated tags and traits on ${pathname}`, () => {
    const pairs = [
      ['Built-in Walkthrough', '内置攻略'], ['Kuudere', '冷娇(クウデレ)'],
      ['Role', '身份'], ['Drama', '剧情']
    ]
    const elements = pairs.map(([text]) => createElement('span', text))
    translatorFixture(pathname, elements).run()
    assert.deepEqual(elements.map(element => element.childNodes[0].nodeValue), pairs.map(([, text]) => text))
  })
}

test('bundled translator keeps tag and trait translations scoped away from the home page', () => {
  const label = createElement('span', 'Built-in Walkthrough')
  const fixture = translatorFixture('/', [label])
  fixture.run()
  assert.equal(label.childNodes[0].nodeValue, 'Built-in Walkthrough')
  assert.equal(label.title, '')
})

test('bundled translator avoids duplicate observers and translates later DOM updates', () => {
  const label = createElement('span', 'Belarusian')
  const fixture = translatorFixture('/v17', [label])
  fixture.run()
  assert.equal(fixture.context.__vndbTranslatorInstalled, true)
  assert.equal(fixture.observers.length, 1)
  fixture.run()
  assert.equal(fixture.observers.length, 1)
  assert.equal(label.childNodes[0].nodeValue, '白俄罗斯语')
  assert.equal(label.title, 'Belarusian')

  label.childNodes[0].nodeValue = 'Nepali'
  fixture.notify(label)
  assert.equal(label.childNodes[0].nodeValue, '尼泊尔语')
  const added = fixture.body.appendChild(createElement('span', 'Built-in Walkthrough'))
  fixture.notify(fixture.body)
  assert.equal(added.childNodes[0].nodeValue, '内置攻略')
})

test('bundled translator handles form placeholders while preserving search and hidden values', () => {
  const input = createElement('input', '', { placeholder: 'Search' })
  const textarea = createElement('textarea', '', { placeholder: 'Search' })
  const search = createElement('input', '', { id: 'q', value: 'Search' })
  const hidden = createElement('input', '', { type: 'hidden', value: 'Search' })
  translatorFixture('/', [input, textarea, search, hidden]).run()
  assert.equal(input.getAttribute('placeholder'), '搜索')
  assert.equal(textarea.getAttribute('placeholder'), '搜索')
  assert.equal(input.title, 'Search')
  assert.equal(search.getAttribute('value'), 'Search')
  assert.equal(hidden.getAttribute('value'), 'Search')
})
