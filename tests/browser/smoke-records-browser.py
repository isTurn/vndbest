"""Records page mobile layout probe. Requires Vite on port 4178."""
import json
from diagnostics import smoke_browser
from playwright.sync_api import sync_playwright

SEED = """(() => {
  const year = new Date().getFullYear();
  localStorage.vndb_lang = %s;
  localStorage.vndb_local_favorites = JSON.stringify(Array.from({length:120}, (_,i)=>({
    type:'vn', id:'v'+(i+1), title:'LongTitle'.repeat(9), subtitle:'v'+(i+1),
    extra:{ vn:{title:'LongTitle'.repeat(9)}, collection:{ vote:60 + (i %% 41), finished: year + '-01-' + String((i %% 28) + 1).padStart(2,'0') } }
  })));
})()"""

with sync_playwright() as pw, smoke_browser(pw) as browser:
    failures = []
    for lang in ('zh', 'en', 'ja'):
        page = browser.new_page(is_mobile=True, has_touch=True)
        page.route("https://**/*", lambda route: route.abort())
        page.on("pageerror", lambda error: failures.append(str(error)))
        page.add_init_script(SEED % json.dumps(lang))
        page.goto('http://127.0.0.1:4178/#/records')
        page.locator('.records').wait_for()
        page.wait_for_function("document.querySelectorAll('.top-list li').length > 0", timeout=15000)
        for width in (320, 360, 390, 430, 768):
            page.set_viewport_size({'width': width, 'height': 640})
            result = page.evaluate("""async () => {
              const area = await document.querySelector('ion-content').getScrollElement();
              area.style.scrollBehavior = 'auto';
              area.scrollTop = area.scrollHeight;
              await new Promise(r => setTimeout(r, 350));
              area.scrollTop = area.scrollHeight;
              await new Promise(r => setTimeout(r, 350));
              const right = el => el.getBoundingClientRect().right;
              // .heat-wrap scrolls on purpose; everything else must stay inside the viewport.
              const bad = [...document.querySelectorAll('.records, .report-card, .records .row, .top-list li, .bars, .score-grid, .stats-grid')]
                .filter(el => right(el) > innerWidth + 1);
              const note = document.querySelector('.note').getBoundingClientRect();
              return {
                scrollWidth: area.scrollWidth,
                viewport: innerWidth,
                overflow: bad.length,
                noteVisible: note.bottom <= innerHeight,
                topRows: document.querySelectorAll('.top-list li').length,
                heatScrolls: (() => { const w = document.querySelector('.heat-wrap'); return w.scrollWidth > w.clientWidth; })()
              };
            }""")
            print(lang, width, result)
            if result['scrollWidth'] > width or result['overflow'] or not result['noteVisible'] or result['topRows'] != 10:
                failures.append((lang, width, result))
            assert not failures, failures
        page.close()
    print('ALL PASS')
