"""Exercise the packaged Windows origin, optionally inside a running WebView2 host."""
import base64
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import unquote, urlparse

from playwright.sync_api import expect, sync_playwright

BASE = 'https://vndbest.localhost'
DIST = Path('dist').resolve()
APP_VERSION = json.loads((DIST.parent / 'package.json').read_text(encoding='utf-8'))['version']
OUTPUT = Path('.shots/local-checks')
CDP = os.environ.get('VNDBEST_WINDOWS_CDP')
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLVkAAAAASUVORK5CYII=')
VN = {
    'id': 'v17', 'title': 'Windows Fixture',
    'titles': [{'lang': 'en', 'title': 'Windows Fixture'}],
    'description': 'Synthetic Windows test.', 'released': '2024-01-01',
    'rating': 80, 'votecount': 42, 'length': 2, 'length_minutes': 120,
    'languages': ['en'], 'platforms': ['win'], 'tags': [], 'developers': [],
    'image': {'id': 'cv17', 'url': 'https://t.vndb.org/cv/17/17.png',
              'thumbnail': 'https://t.vndb.org/cv.t/17/17.png',
              'sexual': 0, 'violence': 0, 'dims': [1, 1]},
}


def fixture(route):
    url = urlparse(route.request.url)
    if url.hostname == 't.vndb.org' or url.path.startswith('/api/cover/'):
        route.fulfill(status=200, content_type='image/png', body=PNG)
    elif url.path.startswith('/api/') or url.hostname == 'api.vndb.org':
        resource = url.path.rstrip('/').split('/')[-1]
        rows = {'vn': [VN], 'producer': [{'id': 'p17', 'name': 'Fixture Producer',
                 'type': 'co', 'lang': 'en', 'description': 'Fixture', 'extlinks': []}]}
        route.fulfill(json={'results': rows.get(resource, []), 'more': False})
    elif url.hostname == 'vndbest.localhost' and not CDP:
        relative = unquote(url.path).lstrip('/') or 'index.html'
        target = (DIST / relative).resolve()
        if DIST not in target.parents or not target.is_file():
            route.fulfill(status=404, body='Not found')
        else:
            mime = 'text/javascript' if target.suffix == '.js' else mimetypes.guess_type(str(target))[0]
            route.fulfill(status=200, content_type=mime or 'application/octet-stream', body=target.read_bytes())
    elif url.hostname == 'vndbest.localhost':
        route.continue_()
    else:
        route.abort()


with sync_playwright() as pw:
    browser = pw.chromium.connect_over_cdp(CDP) if CDP else pw.chromium.launch()
    context = browser.contexts[0] if CDP else browser.new_context(viewport={'width': 1240, 'height': 850})
    page = context.pages[0] if CDP and context.pages else context.new_page()
    page.set_default_timeout(15000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda message: errors.append(message.text) if '[vndbest] unhandled error' in message.text else None)
    page.route('**/*', fixture)
    page.add_init_script("localStorage.setItem('vndb_lang', 'en')")

    def go(path):
        page.goto(BASE + '/index.html#' + path, wait_until='domcontentloaded')
        page.locator('ion-app').wait_for()

    try:
        go('/settings')
        expect(page.locator('.settings-sections a[href$="/settings/navigation"]')).to_have_count(0)
        go('/settings/navigation')
        page.wait_for_url('**#/settings')
        go('/settings/appearance')
        expect(page.locator('[data-setting="settings.vndb_translator"]')).to_have_count(0)
        go('/preferences')
        for key in ['haptic', 'timerNotice', 'wifiImages', 'hdWifi']:
            expect(page.locator('[data-setting="' + key + '"]')).to_have_count(0)
        expect(page.get_by_text('Narrow window columns', exact=True)).to_be_visible()
        expect(page.get_by_text('Wide window columns', exact=True)).to_be_visible()
        go('/settings/about')
        expect(page.locator('[data-setting="windows.releases"]')).to_have_attribute('href', 'https://github.com/isTurn/vndbest/releases/latest')
        expect(page.locator('[data-setting="settings.about.check_update"]')).to_have_count(0)
        expect(page.locator('[data-build-info]')).to_contain_text('Source revision')
        page.evaluate("localStorage.setItem('private-diagnostic-sentinel','private-password-must-not-export')")
        page.get_by_role('button',name='Preview diagnostic summary',exact=True).click()
        summary=page.get_by_role('dialog',name='Diagnostic summary',exact=True)
        report=json.loads(summary.locator('pre').inner_text())
        assert report['runtime']['platform'] == 'windows'
        assert report['build']['version'] == APP_VERSION
        assert 'private-password-must-not-export' not in json.dumps(report)
        page.keyboard.press('Control+k')
        assert page.url.endswith('#/settings/about')
        with page.expect_download() as saved:
            summary.get_by_role('button',name='Export file',exact=True).click()
        assert json.loads(Path(saved.value.path()).read_text(encoding='utf-8')) == report
        OUTPUT.mkdir(parents=True, exist_ok=True)
        for width,height in [(320,740),(768,850),(1240,850)]:
            page.set_viewport_size({'width':width,'height':height})
            page.evaluate("document.documentElement.style.fontSize = '20px'")
            page.wait_for_timeout(100)
            assert summary.evaluate('(el)=>el.scrollWidth <= el.clientWidth'), (width,height)
        page.screenshot(path=str(OUTPUT / 'diagnostics-desktop.png'))
        page.set_viewport_size({'width':320,'height':740})
        page.evaluate("document.documentElement.classList.add('dark')")
        page.screenshot(path=str(OUTPUT / 'diagnostics-narrow-dark.png'))
        page.evaluate("document.documentElement.classList.remove('dark'); document.documentElement.style.fontSize = '15px'")
        page.set_viewport_size({'width':1240,'height':850})
        page.keyboard.press('Escape')
        expect(summary).to_have_count(0)
        page.keyboard.press('Control+k')
        page.wait_for_url('**#/library')
        expect(page.locator('.ion-page:not(.ion-page-hidden) .search-field').first).to_be_focused()
        go('/list')
        page.get_by_role('searchbox').focus()
        page.keyboard.press('Control+k')
        assert page.url.endswith('#/list')
        page.get_by_role('searchbox').blur()
        page.keyboard.press('Control+k')
        page.wait_for_url('**#/library')
        # Search focus is scheduled after navigation. Wait for it before
        # blurring, otherwise a later animation frame can refocus the input
        # and intentionally suppress the Alt+Left shortcut under test.
        expect(page.locator('.ion-page:not(.ion-page-hidden) .search-field').first).to_be_focused()
        page.locator('.ion-page:not(.ion-page-hidden) .search-field').first.blur()
        page.keyboard.press('Alt+ArrowLeft')
        page.wait_for_url('**#/list')
        go('/settings/storage')
        expect(page.locator('[data-setting="settings.storage.refresh_playtime"]')).to_have_count(0)
        go('/sync')
        expect(page.get_by_text('Play-length drafts', exact=False)).to_have_count(0)

        go('/vn/v17')
        page.get_by_title('Record play time on this PC', exact=True).click()
        dialog = page.get_by_role('dialog')
        expect(dialog.get_by_text('Saving updates this PC only.', exact=False)).to_be_visible()
        expect(dialog.get_by_role('button', name='Sync to VNDB', exact=True)).to_have_count(0)
        expect(dialog.locator('a[href="https://vndb.org/v17/lengthvote"]')).to_be_visible()
        dialog.locator('input[type="number"]').nth(0).fill('2')
        dialog.locator('input[type="number"]').nth(1).fill('15')
        dialog.get_by_role('button', name='Save', exact=True).click()
        expect(dialog).to_have_count(0)
        page.wait_for_function("Object.keys(localStorage).some(k => k.includes('length_votes') && JSON.parse(localStorage.getItem(k))?.v17?.minutes === 135)")
        page.locator('.detail-tabs').get_by_role('button', name='Stats', exact=True).click()
        expect(page.get_by_role('link', name='View the vote distribution on VNDB')).to_have_attribute('href', 'https://vndb.org/v17')
        page.get_by_role('button', name='Cross-site Search', exact=False).click()
        expect(page.get_by_role('button', name='Copy keyword', exact=True)).to_be_visible()
        expect(page.get_by_text('Sites open in your default browser.', exact=False)).to_be_visible()
        OUTPUT.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(OUTPUT / ('windows-native.png' if CDP else 'windows-browser.png')))
        assert not errors, errors
        print('Windows settings, route isolation, local play time, stats and external search passed')
    except Exception:
        OUTPUT.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(OUTPUT / 'windows-failure.png'))
        raise
    finally:
        if CDP:
            page.unroute('**/*', fixture)
        else:
            browser.close()
