"""Check VN search disclosures and complete detail navigation on phones and tablets."""
from pathlib import Path
import json
import re
import struct
import zlib
from diagnostics import smoke_browser
from playwright.sync_api import expect, sync_playwright

BASE = 'http://127.0.0.1:4178'
SHOTS = Path('.shots/responsive-vn')
SHOTS.mkdir(parents=True, exist_ok=True)


def chunk(kind, data):
    return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))


PNG = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 48, 64, 8, 2, 0, 0, 0))
       + chunk(b'IDAT', zlib.compress((b'\x00' + bytes([60, 131, 151]) * 48) * 64)) + chunk(b'IEND', b''))
IMAGE = {'url': BASE + '/fixture-cover.png', 'thumbnail': BASE + '/fixture-cover.png', 'sexual': 0}
VN = {'id': 'v17', 'title': 'Fixture novel', 'titles': [], 'image': IMAGE, 'released': '2024-01-01',
      'rating': 80, 'tags': [], 'languages': ['en'], 'platforms': ['win'],
      'description': 'A long introduction.\n\n' * 40,
      'screenshots': [{**IMAGE, 'url': BASE + '/fixture-screenshot.png', 'thumbnail': BASE + '/fixture-screenshot.png'}]}
RELEASE = {'id': 'r1', 'title': 'Fixture edition with a long unabridged title', 'released': '2024-01-01',
           'images': [{**IMAGE, 'url': BASE + '/fixture-release.png', 'thumbnail': BASE + '/fixture-release.png', 'type': 'pkgfront'}],
           'languages': [{'lang': 'en', 'main': True}], 'vns': [VN], 'platforms': ['win'], 'official': True}


def navigate(page, path):
    page.evaluate("path => document.querySelector('#app').__vue_app__.config.globalProperties.$router.push(path)", path)


def fits(locator):
    assert locator.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), locator.get_attribute('class')


CASES = [(320, 640, 'zh', 'light', 20), (320, 640, 'en', 'light', 20),
         (320, 640, 'ja', 'dark', 20), (360, 740, 'en', 'light', 15),
         (390, 844, 'zh', 'dark', 15), (600, 960, 'ja', 'light', 15),
         (768, 1024, 'zh', 'light', 15), (820, 1180, 'en', 'dark', 15),
         (844, 390, 'en', 'light', 15), (1024, 768, 'zh', 'dark', 15),
         (1280, 800, 'en', 'light', 15)]

with sync_playwright() as pw, smoke_browser(pw) as browser:
    for width, height, language, theme, font in CASES:
        context = browser.new_context(viewport={'width': width, 'height': height})
        page = context.new_page()
        page.set_default_timeout(12000)
        errors, searches = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("localStorage.vndb_lang=" + json.dumps(language) + ";localStorage.vndb_theme=" + json.dumps(theme))

        def fixture(route):
            url = route.request.url
            if '/fixture-' in url:
                route.fulfill(body=PNG, content_type='image/png')
            elif url.startswith((BASE + '/api/vndb/', 'https://api.vndb.org/kana/')):
                resource = url.split('?')[0].split('/')[-1]
                body = route.request.post_data_json or {}
                if resource == 'vn':
                    searches.append(body)
                rows = {'vn': [VN], 'release': [RELEASE]}
                more = resource == 'release' and body.get('page', 1) == 1
                if resource == 'release' and body.get('page') == 2:
                    rows['release'] = [{**RELEASE, 'id': 'r2', 'title': 'Second edition',
                                        'images': [{**IMAGE, 'url': BASE + '/fixture-page2.png', 'type': 'dig'}]}]
                route.fulfill(json={'results': rows.get(resource, []), 'more': more})
            elif url.startswith(BASE + '/'):
                route.continue_()
            else:
                route.abort()

        page.route('**/*', fixture)
        page.goto(BASE + '/#/browse/vn', wait_until='domcontentloaded')
        page.locator('.filter-actions button[aria-expanded]').click()
        page.evaluate("size => document.documentElement.style.fontSize = size + 'px'", font)
        filters = page.locator('.search-filters')
        advanced = page.locator('.advanced-filters')
        expect(advanced).to_have_js_property('open', False)
        expect(filters.locator(':scope > .choice-grid [aria-haspopup=listbox]')).to_have_count(2)
        expect(page.locator('.priority-field')).to_be_hidden()
        assert filters.bounding_box()['height'] <= font * 25, filters.bounding_box()
        fits(page.locator('.search-page'))
        fits(filters)
        for control in filters.locator(':scope > .choice-grid button, :scope > .checks label').all():
            fits(control)
        assert filters.locator(':scope > .checks label').first.evaluate('''el => {
            const box = el.querySelector('input').getBoundingClientRect();
            return Math.abs(box.top - el.getBoundingClientRect().top) < 10;
        }''')
        page.screenshot(path=SHOTS / f'search-{width}-{language}.png')
        advanced.locator(':scope > summary').press('Enter')
        expect(advanced).to_have_js_property('open', True)
        expect(advanced.locator('[aria-haspopup=listbox]')).to_have_count(4)
        votes = page.locator('.limits input[type=number]')
        with page.expect_response(lambda response: response.request.method == 'POST'
                                  and response.request.post_data_json.get('filters') == ['votecount', '>=', 500]):
            votes.fill('500')
        expect(advanced.locator('summary strong')).to_have_text('1')
        assert any(['votecount', '>=', 500] in row.get('filters', []) or row.get('filters') == ['votecount', '>=', 500] for row in searches), searches
        fits(advanced)
        advanced.locator(':scope > summary').click()
        expect(advanced).to_have_js_property('open', False)
        expect(advanced.locator('summary strong')).to_have_text('1')
        page.locator('.collapse-filters').click()
        expect(page.locator('.chips')).to_contain_text('500')

        navigate(page, '/vn/v17')
        nav = page.locator('.detail-tabs')
        buttons = nav.locator('button')
        expect(buttons).to_have_count(8)
        nav.scroll_into_view_if_needed()
        fits(nav)
        for button in buttons.all():
            fits(button)
            assert button.evaluate("el => el.scrollHeight <= el.clientHeight + 1"), button.inner_text()
            box, parent = button.bounding_box(), nav.bounding_box()
            assert parent['x'] <= box['x'] and box['x'] + box['width'] <= parent['x'] + parent['width'] + 1
        tops = {round(button.bounding_box()['y']) for button in buttons.all()}
        max_rows = 3 if page.locator('.tab-section').bounding_box()['width'] <= 18 * font else 2
        assert len(tops) <= max_rows, tops
        # At the largest supported type size, complete English words still fit a cell.
        if language == 'en':
            for button in buttons.all():
                assert button.evaluate('''el => {
                    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
                    const style = getComputedStyle(el);
                    ctx.font = style.font;
                    return ctx.measureText(el.textContent.trim()).width <=
                        el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
                }'''), button.inner_text()
        for index in range(8):
            buttons.nth(index).click()
            expect(buttons.nth(index)).to_have_attribute('aria-pressed', 'true')
        buttons.first.click()
        page.screenshot(path=SHOTS / f'detail-{width}-{language}.png')
        intro = page.locator('.novel-description')
        heading = intro.locator('.description-heading')
        expect(heading).to_have_attribute('aria-expanded', 'false')
        assert intro.bounding_box()['height'] <= font * 3.4, intro.bounding_box()
        heading.click()
        expect(intro.locator('.description-prose').first).to_be_visible()
        expect(intro.locator('.description-expand')).to_be_visible()
        intro.locator('.description-expand').click()
        expect(intro.locator('.description-preview')).not_to_have_class(re.compile(r'\bcollapsed\b'))
        heading.click()
        expect(intro.locator('.description-preview')).to_be_hidden()
        # Only the primary subscription remains, including in the actions sheet.
        page.locator('.more-actions').click()
        modal = page.locator('ion-modal.novel-sheet')
        expect(modal).to_be_visible()
        assert not any(text in modal.inner_text() for text in ['追踪汉化', 'Track Chinese', '中国語版を追跡'])
        modal.locator('.comparison-row > button').last.click()
        expect(modal).to_be_hidden()

        buttons.nth(4).click()
        media = page.locator('.media-tab')
        expect(media).to_be_visible()
        covers = media.locator('.media-section').first
        screenshots = media.locator('.media-section').last
        expect(covers.locator('.cover-card')).to_have_count(2)
        cover_node = covers.locator('.cover-card img').first
        cover_node.evaluate('el => window.__coverNode = el')
        covers.locator('.media-pagination button').click()
        expect(covers.locator('.cover-card')).to_have_count(3)
        expect(covers.locator('.media-pagination')).to_have_count(0)
        media.locator('.media-switch button').last.click()
        expect(screenshots).to_be_visible()
        expect(covers).to_be_hidden()
        shot = screenshots.locator('[role=button]')
        shot.press('Enter')
        expect(page.locator('.detail-lightbox-image')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.locator('.detail-lightbox-image')).to_have_count(0)
        media.locator('.media-switch button').first.click()
        assert cover_node.evaluate('el => el === window.__coverNode')
        fits(media)
        fits(covers)
        page.screenshot(path=SHOTS / f'images-{width}-{language}.png')
        if width >= 1024:
            # A split preview must not force the search panel to use full-window widths.
            page.locator('.filter-actions button[aria-expanded]').click()
            expect(filters).to_be_visible()
            fits(filters)
            for control in filters.locator(':scope > .choice-grid button').all():
                fits(control)
        assert not errors, errors
        context.close()
    print('VN search, all 8 detail sections, compact introduction and combined images passed 11 phone/tablet, landscape, language, theme and large-font layouts, including split previews')
