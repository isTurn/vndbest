import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

function declarationSection(code, startMarker, endMarker) {
  const start = code.indexOf(startMarker)
  const end = code.indexOf(endMarker)
  assert.ok(start >= 0, 'Vendor declarations no longer contain ' + startMarker + '. Review the extraction boundary.')
  assert.ok(end > start, 'Vendor declarations no longer end at ' + endMarker + '. Review the extraction boundary.')
  assert.equal(code.indexOf(startMarker, start + startMarker.length), -1, 'Vendor declaration start must be unique')
  assert.equal(code.indexOf(endMarker, end + endMarker.length), -1, 'Vendor declaration end must be unique')
  return code.slice(start, end)
}

function loadVendor() {
  // Evaluate the upstream URL builders and their own dependencies. Stop before
  // styles or page initialization so no userscript DOM behavior is executed.
  const code = declarationSection(
    source('scripts/vendor/VNDB跨站搜索.js'),
    'const PANEL_ID =',
    'const PANEL_CSS ='
  )
  assert.match(code, /const GROUPS\s*=\s*\[/, 'Review the extraction if upstream moves its group table')
  assert.match(code, /const SITES\s*=\s*\[/, 'Review the extraction if upstream moves its site table')
  const tables = runInNewContext(code + '\n({ groups: GROUPS, sites: SITES })', {
    location: Object.freeze({ hostname: 'vndb.org', pathname: '/v1' })
  }, { filename: 'cross-search-vendor-declarations.js', timeout: 1000 })
  assert.ok(Array.isArray(tables.groups) && tables.groups.length > 0, 'Vendor group table must be nonempty')
  assert.ok(Array.isArray(tables.sites) && tables.sites.length > 0, 'Vendor site table must be nonempty')
  return tables
}

function loadApplication() {
  // Only platform imports are replaced. Exercise the actual application table
  // and buildCrossSearchLinks without loading native browser plugins.
  const code = source('src/utils/search/crossSearch.js')
    .replace(/^import .*\r?\n/gm, '')
    .replace(/^export /gm, '')
  const browserCall = () => assert.fail('Building cross-search links must not open or configure a browser')
  return runInNewContext(code + '\n({ groups: CROSS_SEARCH_GROUPS, buildCrossSearchLinks })', {
    atob,
    isWindowsClient: false,
    getCrossSearchBrowserMode: browserCall,
    getTouchGalInAppEnabled: browserCall,
    LINK_BROWSER_INAPP: 'inapp',
    openExternalUrl: browserCall
  }, { filename: 'cross-search-application.js', timeout: 1000 })
}

function assertLinksMatchVendor(vendor, buildCrossSearchLinks, keyword, options = {}) {
  const groups = buildCrossSearchLinks(keyword, options)
  assert.deepEqual(Array.from(groups, group => group.key), Array.from(vendor.groups, group => group.key))
  const normalizedKeyword = String(keyword).trim()
  const zhTitle = String(options.zhTitle || '').trim()
  for (const group of groups) {
    const upstreamSites = Array.from(vendor.sites).filter(site => site.group === group.key)
    assert.deepEqual(Array.from(group.sites, site => site.name), upstreamSites.map(site => site.name))
    for (const [index, site] of group.sites.entries()) {
      const upstream = upstreamSites[index]
      const usedKeyword = upstream.kw === 'zh' && options.preferZh && zhTitle ? zhTitle : normalizedKeyword
      const message = site.name + ' with keyword ' + JSON.stringify(keyword) + ' and options ' + JSON.stringify(options)
      assert.equal(site.kw, upstream.kw || '', 'Keyword preference differs for ' + message)
      assert.equal(site.usedKeyword, usedKeyword, 'Selected keyword differs for ' + message)
      assert.equal(site.url, upstream.url(usedKeyword), 'Search URL differs for ' + message)
      assert.equal(site.makeUrl(usedKeyword), site.url, 'Title-switch URL builder differs for ' + message)
    }
  }
}

test('application cross-search groups and Chinese keyword markers match the vendored userscript', () => {
  const vendor = loadVendor()
  const { groups } = loadApplication()
  const expected = Array.from(vendor.groups, group => ({
    key: group.key,
    sites: Array.from(vendor.sites).filter(site => site.group === group.key)
      .map(site => ({ name: site.name, kw: site.kw || '' }))
  }))
  const actual = Array.from(groups, group => ({
    key: group.key,
    sites: Array.from(group.sites, site => ({ name: site.name, kw: site.kw || '' }))
  }))
  const upstreamSites = Array.from(vendor.sites)
  const appSites = actual.flatMap(group => group.sites)
  assert.equal(new Set(vendor.groups.map(group => group.key)).size, vendor.groups.length, 'Vendor groups must be unique')
  assert.equal(new Set(upstreamSites.map(site => site.name)).size, upstreamSites.length, 'Vendor site names must be unique')
  assert.equal(appSites.length, upstreamSites.length, 'Every vendor site must belong to an application group')
  assert.deepEqual(actual, expected)
})

test('application builds the same cross-search URLs as the vendor for multilingual and reserved characters', () => {
  const vendor = loadVendor()
  const { buildCrossSearchLinks } = loadApplication()
  for (const keyword of [
    'テスト title 100%!?',
    ' 中文　「特典」～ ',
    'a&b/c?d=e#f+g',
    '「空」 ～100％～\tSpecial Edition',
    '　%％「」!?　',
    'テスト+中文🦊',
    'vn12345'
  ]) {
    assertLinksMatchVendor(vendor, buildCrossSearchLinks, keyword)
  }
})

test('preferZh only substitutes a nonempty Chinese title for vendor-marked sites', () => {
  const vendor = loadVendor()
  const { buildCrossSearchLinks } = loadApplication()
  assert.ok(vendor.sites.some(site => site.kw === 'zh'), 'Keep a Chinese-priority fixture when upstream changes')
  assert.ok(vendor.sites.some(site => site.kw !== 'zh'), 'Keep an original-title fixture when upstream changes')
  for (const options of [
    { zhTitle: '　「中文标题」 100％！　', preferZh: true },
    { zhTitle: '中文标题', preferZh: false },
    { zhTitle: '中文标题' },
    { preferZh: true },
    { zhTitle: '　 \t', preferZh: true }
  ]) {
    assertLinksMatchVendor(vendor, buildCrossSearchLinks, '  Original 日本語 title!?  ', options)
  }
})

test('empty keywords never produce cross-search links even when a Chinese title is available', () => {
  const { buildCrossSearchLinks } = loadApplication()
  for (const keyword of ['', '　 \t\n', null, undefined]) {
    assert.equal(buildCrossSearchLinks(keyword).length, 0)
    assert.equal(buildCrossSearchLinks(keyword, { zhTitle: '中文标题', preferZh: true }).length, 0)
  }
})
