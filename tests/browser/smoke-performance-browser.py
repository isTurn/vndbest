"""Record local startup and repeated Ionic navigation with synthetic public data."""
import json
import re
from pathlib import Path
from time import perf_counter
from diagnostics import smoke_browser
from quick_navigation import check_quick_navigation
from playwright.sync_api import expect, sync_playwright

BASE = 'http://127.0.0.1:4178'


def fixture(route):
    url = route.request.url
    if url.startswith((BASE + '/api/vndb/', 'https://api.vndb.org/kana/')):
        resource = url.split('?')[0].split('/')[-1]
        body = route.request.post_data_json or {}
        text = json.dumps(body.get('filters', []))
        match = re.search(r'"(v[1-9][0-9]*)"', text)
        vn_id = match.group(1) if match else 'v17'
        vn = {'id': vn_id, 'title': 'Performance fixture ' + vn_id, 'titles': [], 'image': None,
              'released': '2024-01-01', 'rating': 80, 'tags': [], 'languages': ['en']}
        route.fulfill(json={'results': [vn] if resource == 'vn' else [], 'more': False})
    elif url.startswith(BASE + '/'):
        route.continue_()
    else:
        route.abort()


def metrics(session):
    session.send('HeapProfiler.collectGarbage')
    return {item['name']: item['value'] for item in session.send('Performance.getMetrics')['metrics']
            if item['name'] in ['JSHeapUsedSize', 'Nodes', 'JSEventListeners', 'Documents']}


with sync_playwright() as pw, smoke_browser(pw) as browser:
    cold = []
    for _ in range(3):
        context = browser.new_context(viewport={'width': 390, 'height': 844})
        page = context.new_page()
        page.route('**/*', fixture)
        page.add_init_script("localStorage.vndb_lang='en';localStorage.vndbest_display_v1=JSON.stringify({reduce:true})")
        start = perf_counter()
        page.goto(BASE + '/#/library', wait_until='domcontentloaded')
        expect(page.locator('.ion-page:not(.ion-page-hidden) .search-field').first).to_be_visible()
        cold.append(round((perf_counter() - start) * 1000))
        context.close()

    context = browser.new_context(viewport={'width': 390, 'height': 844})
    page = context.new_page()
    page.route('**/*', fixture)
    page.add_init_script("""
        localStorage.vndb_lang='en';
        localStorage.vndbest_display_v1=JSON.stringify({reduce:true});
        window.__perf={longTasks:0,longTaskMs:0};
        if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
            new PerformanceObserver(list=>{for(const e of list.getEntries()){window.__perf.longTasks++;window.__perf.longTaskMs+=e.duration}}).observe({type:'longtask'});
        }
    """)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE + '/#/library', wait_until='domcontentloaded')
    expect(page.locator('.ion-page:not(.ion-page-hidden) .search-field').first).to_be_visible()
    session = context.new_cdp_session(page)
    session.send('Performance.enable')

    def cycle(index):
        page.evaluate("path => document.querySelector('#app').__vue_app__.config.globalProperties.$router.push(path)", '/vn/v' + str(100 + index))
        visible = page.locator('.novel-page:not(.ion-page-hidden)')
        expect(visible).to_be_visible()
        expect(visible).to_contain_text('Performance fixture v' + str(100 + index))
        page.go_back()
        page.wait_for_url('**/#/library')
        try:
            expect(visible).to_have_count(0)
        except AssertionError:
            print(json.dumps(page.evaluate("""() => ({url:location.hash,history:history.state,
                pages:[...document.querySelectorAll('ion-router-outlet > .ion-page')].map(el=>({classes:el.className,
                style:el.getAttribute('style'),name:el.__vueParentComponent?.type?.name}))})""")))
            raise
        expect(page.locator('.ion-page:not(.ion-page-hidden) .search-field').first).to_be_visible()

    # Warm up lazy routes and native wrappers before comparing retained memory.
    for i in range(3):
        cycle(i)
    page.wait_for_timeout(500)
    baseline = metrics(session)
    base_pages = page.locator('ion-router-outlet > .ion-page').count()
    navigation = []
    for i in range(3, 23):
        start = perf_counter()
        cycle(i)
        navigation.append(round((perf_counter() - start) * 1000))
    page.wait_for_timeout(500)
    final = metrics(session)
    pages = page.locator('ion-router-outlet > .ion-page').count()
    assert pages <= base_pages + 1, (base_pages, pages)
    assert not errors, errors
    report = {'schema': 1, 'fixture': 'synthetic-public-data', 'coldSearchMs': cold,
              'navigationRoundTripMs': navigation, 'warm': baseline, 'after20RoundTrips': final,
              'cachedPages': {'warm': base_pages, 'final': pages}, 'tasks': page.evaluate('window.__perf'),
              'notes': 'Local Chromium measurements. Timing and heap are observations, not device guarantees or leak proofs.'}
    output = Path('.shots/performance/browser.json')
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, ensure_ascii=False))
    context.close()

    check_quick_navigation(browser, BASE, fixture)
