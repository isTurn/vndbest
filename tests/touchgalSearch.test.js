import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

function loadInjectCode() {
  // Exercise the actual injection-script builder without loading native browser
  // plugins: drop module imports, then run the remaining declarations in a vm.
  const code = source('src/utils/search/touchgalSearch.js')
    .replace(/^import .*\r?\n/gm, '')
    .replace(/^export /gm, '')
  return runInNewContext(code + '\n({ buildInjectCode })', {
    Capacitor: { isNativePlatform: () => false },
    InAppBrowser: {},
    ToolBarType: {},
    buildExternalButtonOption: () => ({}),
    noteBrowserUrl: () => {},
    openSearchBrowserSession: () => { throw new Error('Inject script builder must not open a browser') }
  }, { filename: 'touchgalSearch.js', timeout: 1000 }).buildInjectCode
}

test('TouchGal injection script posts to the site search API with the CSRF header', () => {
  const script = loadInjectCode()('测试')
  assert.match(script, /var API_PATH = '\/api\/search';/)
  assert.match(script, /'X-Requested-With': 'kun-fetch'/)
  assert.match(script, /ORIGIN \+ API_PATH/)
  assert.doesNotMatch(script, /ORIGIN \+ '\/search'/)
})

test('TouchGal injection script recognizes the site chip and falls back to the search button', () => {
  const script = loadInjectCode()('测试')
  assert.match(script, /aria-label="移除"/)
  assert.doesNotMatch(script, /aria-label="close chip"/)
  assert.match(script, /function clickSearchButton\(\)/)
  assert.match(script, /clickSearchButton\(\)/)
})

test('TouchGal injection script stays syntactically valid and keeps the vendored userscript in sync', () => {
  const buildInjectCode = loadInjectCode()
  for (const keyword of ['测试', 'with "quotes" \\ and `backticks`', '']) {
    const script = buildInjectCode(keyword)
    assert.doesNotThrow(() => new Function(script), `injected script for ${JSON.stringify(keyword)} must parse`)
  }
  const vendor = source('scripts/vendor/VNDB跨站搜索.js')
  assert.match(vendor, /const TG_API_PATH = '\/api\/search';/)
  assert.match(vendor, /'X-Requested-With': 'kun-fetch'/)
  assert.match(vendor, /aria-label="移除"/)
})
