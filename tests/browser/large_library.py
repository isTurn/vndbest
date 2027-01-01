"""Measure a large real collection and bound the rendered DOM during scrolling."""
from time import perf_counter
from playwright.sync_api import expect


def check_large_library(browser, base, fixture):
    context = browser.new_context(viewport={'width': 390, 'height': 844})
    page = context.new_page()
    page.route('**/*', fixture)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.set_default_timeout(15000)
    page.add_init_script("""
        localStorage.vndb_lang = 'en'
        localStorage.vndb_list_layout = 'compact'
        if (!localStorage.getItem('large-library-seeded')) {
            localStorage['vndb_local_favorites:scope:production:device'] = JSON.stringify(
                Array.from({length:5000},(_,i)=>({id:'v'+(i+1),type:'vn',title:'Stress '+String(i+1).padStart(5,'0'),extra:{collection:{labelIds:[5]}}})))
            localStorage.setItem('large-library-seeded','1')
        }
    """)
    try:
        started = perf_counter()
        page.goto(base + '/#/list')
        cards = page.locator('.novel-list [data-index]')
        expect(cards.first).to_be_visible()
        loaded = perf_counter() - started
        assert cards.count() < 100, cards.count()
        page.locator('ion-content').evaluate('(el) => el.getScrollElement().then(scroll => scroll.scrollTop = scroll.scrollHeight / 2)')
        page.wait_for_function("Number(document.querySelector('.novel-list [data-index]')?.dataset.index) > 100")
        assert cards.count() < 100, cards.count()
        page.locator('ion-content').evaluate('(el) => el.scrollToTop(0)')
        search = page.get_by_role('searchbox')
        search.fill('Stress 04999')
        expect(cards).to_have_count(1)
        expect(cards).to_contain_text('Stress 04999')
        search.fill('')
        page.wait_for_function("document.querySelectorAll('.novel-list [data-index]').length > 1")
        assert cards.count() < 100
        assert not errors, errors
        print(f'5,000-entry collection mounted in {loaded:.2f}s; scroll and search kept fewer than 100 cards mounted')
    finally:
        context.close()
