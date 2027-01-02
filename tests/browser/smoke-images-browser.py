"""Check actual image loading and cached-page reentry without replayed image motion."""
import struct
import zlib
from diagnostics import smoke_browser
from playwright.sync_api import expect, sync_playwright

BASE = 'http://127.0.0.1:4178'
COVER = BASE + '/fixture-cover.png'
PRIVATE = BASE + '/fixture-private.png'


def chunk(kind, data):
    return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data))


# A generated solid-color PNG keeps the regression independent of external hosts.
PNG = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 48, 64, 8, 2, 0, 0, 0))
       + chunk(b'IDAT', zlib.compress((b'\x00' + bytes([42, 147, 136]) * 48) * 64)) + chunk(b'IEND', b''))
IMAGE = {'url': COVER, 'thumbnail': COVER, 'sexual': 0, 'dims': [48, 64]}
VN = {'id': 'v17', 'title': 'Image fixture VN', 'titles': [], 'image': IMAGE,
      'released': '2024-01-01', 'rating': 80, 'tags': [], 'languages': ['en']}
CHARACTER = {'id': 'c1', 'name': 'Image fixture character', 'image': IMAGE, 'vns': [], 'traits': []}
PROTECTED = {**CHARACTER, 'id': 'c2', 'name': 'Protected character',
             'image': {**IMAGE, 'url': PRIVATE, 'thumbnail': PRIVATE, 'sexual': 2}}
RELEASE = {'id': 'r1', 'title': 'Image fixture edition', 'released': '2024-01-01', 'vns': [VN],
           'images': [{**IMAGE, 'type': 'pkgfront'}], 'official': True,
           'languages': [{'lang': 'en', 'main': True}], 'platforms': ['win']}


def navigate(page, path):
    page.evaluate("path => document.querySelector('#app').__vue_app__.config.globalProperties.$router.push(path)", path)


def loaded(image):
    expect(image).to_be_visible()
    expect(image).to_have_js_property('complete', True)
    expect(image).to_have_js_property('naturalWidth', 48)


with sync_playwright() as pw, smoke_browser(pw) as browser:
    for width, height, theme in [(390, 844, 'light'), (1180, 820, 'dark')]:
        context = browser.new_context(viewport={'width': width, 'height': height})
        page = context.new_page()
        page.set_default_timeout(12000)
        errors, image_requests, pending = [], [], []
        hold = [True]
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.add_init_script("""
            localStorage.vndb_lang = 'en';
            localStorage.vndbest_display_v1 = JSON.stringify({reduce:false,coverTint:false,splitView:false});
            window.__imageAnimations = [];
            document.addEventListener('animationstart', event => {
                if (event.target.tagName === 'IMG' || event.target.closest('.novel-list')) {
                    window.__imageAnimations.push(event.animationName);
                }
            }, true);
        """)
        page.add_init_script("localStorage.vndb_theme='" + theme + "'")

        def fixture(route):
            url = route.request.url
            if url in (COVER, PRIVATE):
                image_requests.append(url)
                if hold[0] and url == COVER:
                    pending.append(route)
                else:
                    route.fulfill(body=PNG, content_type='image/png')
            elif url.startswith((BASE + '/api/vndb/', 'https://api.vndb.org/kana/')):
                resource = url.split('?')[0].split('/')[-1]
                rows = {'vn': [VN], 'character': [CHARACTER, PROTECTED], 'release': [RELEASE]}
                route.fulfill(json={'results': rows.get(resource, []), 'more': False})
            elif url.startswith(BASE + '/'):
                route.continue_()
            else:
                route.abort()

        page.route('**/*', fixture)
        with page.expect_request(COVER):
            page.goto(BASE + '/#/vn/v17', wait_until='domcontentloaded')
        cover = page.locator('.novel-cover img')
        expect(cover).to_be_visible()
        # Loading must reserve the same geometry as the final bitmap.
        box_before = page.locator('.novel-cover').bounding_box()
        hold[0] = False
        for route in pending:
            route.fulfill(body=PNG, content_type='image/png')
        loaded(cover)
        box_after = page.locator('.novel-cover').bounding_box()
        for dimension in ['width', 'height']:
            assert abs(box_before[dimension] - box_after[dimension]) < 1, (box_before, box_after)
        expect(cover).to_have_css('animation-name', 'none')
        expect(cover).to_have_attribute('loading', 'eager')
        page.wait_for_timeout(300)
        page.evaluate("window.__retainedImage=document.querySelector('.novel-cover img');window.__imageAnimations=[]")
        before = image_requests.count(COVER)
        for _ in range(3):
            navigate(page, '/settings')
            expect(page.locator('.novel-page')).to_be_hidden()
            page.go_back()
            page.wait_for_url('**/#/vn/v17')
            loaded(cover)
            page.wait_for_timeout(300)
            assert page.evaluate("window.__retainedImage === document.querySelector('.novel-cover img')")
            expect(cover).to_have_css('animation-name', 'none')
            expect(cover).to_have_css('translate', 'none')
        assert page.evaluate('window.__imageAnimations') == [], page.evaluate('window.__imageAnimations')
        assert image_requests.count(COVER) == before
        # Retry replaces the failed image without adding an entrance animation.
        cover.dispatch_event('error')
        expect(cover).to_have_count(0)
        page.locator('.novel-cover button').click()
        loaded(cover)
        expect(cover).to_have_css('animation-name', 'none')

        # Both list implementations reserve image space and show loaded covers
        # without a second opacity animation, in row and grid layouts.
        for kind, path in [('vn', '/browse/vn?q=fixture'), ('releases', '/browse/releases?q=fixture')]:
            navigate(page, path)
            search = page.locator(f'.search-page[data-search-type="{kind}"]')
            expect(search).to_be_visible()
            image = search.locator('ion-img').first
            loaded(image.locator('img'))
            expect(image).to_have_css('opacity', '1')
            expect(image).to_have_css('transition-duration', '0s')
            toggles = search.locator('.layout-toggle button')
            assert toggles.count() >= 3
            for index in [1, 0]:
                toggles.nth(index).click()
                expect(toggles.nth(index)).to_have_attribute('aria-pressed', 'true')
                image = search.locator('ion-img').first
                loaded(image.locator('img'))
                expect(image).to_have_css('transition-duration', '0s')
            page.evaluate('window.__imageAnimations=[]')
            navigate(page, '/settings')
            expect(search).to_be_hidden()
            page.go_back()
            page.wait_for_url('**/#' + path)
            loaded(image.locator('img'))
            page.wait_for_timeout(250)
            assert page.evaluate('window.__imageAnimations') == []

        # Protected images must remain absent until explicitly revealed.
        navigate(page, '/browse/characters?q=privacy')
        card = page.locator('.search-page[data-search-type="characters"] .result-grid')
        loaded(card.locator('img').first)
        protected = card.locator(':scope > div').filter(has_text='Protected character')
        expect(protected).to_have_count(1)
        expect(protected.locator('img')).to_have_count(0)
        assert PRIVATE not in image_requests
        protected.locator('span.relative.inline-flex > button').click()
        loaded(protected.locator('img'))
        expect(protected.locator('img')).to_have_css('animation-name', 'none')
        assert image_requests.count(PRIVATE) == 1
        assert not errors, errors
        context.close()
    print('Real images keep their geometry, cached pages do not replay image/list motion, and row/grid covers have no extra fade in mobile light and desktop dark layouts')
