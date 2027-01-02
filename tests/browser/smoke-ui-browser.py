"""Check shared sheets and reading controls against synthetic public data."""
from pathlib import Path
import json
from urllib.parse import parse_qs
import re
from diagnostics import smoke_browser
from playwright.sync_api import expect, sync_playwright

BASE = 'http://127.0.0.1:4178'
VN = {'id': 'v17', 'title': 'Fixture novel', 'titles': [], 'image': None, 'released': '2024-01-01',
      'rating': 80, 'tags': [], 'languages': ['en'], 'description': 'A novel description.'}
TRAITS = [{'id': 'i1', 'name': 'Long Hair', 'group_name': 'Hair', 'spoiler': 0, 'sexual': False},
          {'id': 'i2', 'name': 'Secret', 'group_name': 'Personality', 'spoiler': 2, 'sexual': False},
          {'id': 'i3', 'name': 'Filtered', 'group_name': 'Other', 'spoiler': 0, 'sexual': True}]
CHARACTER = {'id': 'c1', 'name': 'Fixture character', 'original': 'Test character', 'sex': ['f', 'f'],
             'vns': [], 'traits': TRAITS, 'description': '[b]Profile[/b]\n\n' + 'A long paragraph.\n\n' * 50 + '[spoiler]Hidden text[/spoiler]'}


translations = []


def fixture(route):
    url = route.request.url
    if url.startswith((BASE + '/api/vndb/', 'https://api.vndb.org/kana/')):
        resource = url.split('?')[0].split('/')[-1]
        if resource == 'ulist':
            route.fulfill(json={'results': [{'id': 'v17', 'vn': VN, 'labels': [{'id': 2, 'label': 'Finished'}], 'vote': 80, 'notes': ''}], 'more': False})
            return
        if resource in ('ulist_labels', 'authinfo'):
            route.fulfill(json={'labels': [], 'id': 'u999999', 'permissions': ['listread', 'listwrite']})
            return
        data = {'character': [CHARACTER], 'vn': [VN],
                'trait': [{**TRAITS[0], 'char_count': 42, 'description': '[b]Trait explanation[/b]'}],
                'tag': [{'id': 'g1', 'name': 'Romance', 'vn_count': 20, 'category': 'cont', 'description': 'Tag description.'}]}
        route.fulfill(json={'results': data.get(resource, []), 'more': False})
    elif url == 'https://api-translate.zvo.cn/translate.json':
        form = parse_qs(route.request.post_data)
        assert form['to'] == ['english'] and 'Hidden text' not in form['text'][0]
        texts = json.loads(form['text'][0])
        translations.append(texts)
        if len(translations) == 1:
            route.fulfill(status=401, json={'error': 'Token is invalid.'})
            return
        route.fulfill(json={'result': 1, 'text': ['Translated profile.' if s == 'Profile' else 'Second paragraph.' for s in texts]})
    elif url.startswith(BASE + '/'):
        route.continue_()
    else:
        route.abort()


with sync_playwright() as pw, smoke_browser(pw) as browser:
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    page.set_default_timeout(12000)
    page.add_init_script("localStorage.setItem('vndb_lang','en');localStorage.setItem('vndb_theme','light')")
    page.route('**/*', fixture)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE + '/?card=1#/vn/v17', wait_until='domcontentloaded')
    page.locator('.detail-tabs').get_by_role('button', name='Characters').click()
    card = page.locator('.tab-section')
    card.locator('.line-clamp-2').filter(has_text='Profile').click()
    disclosure = card.locator('.description-prose details')
    disclosure.locator('summary').click()
    expect(disclosure).to_have_count(1, timeout=2000)
    expect(disclosure).to_have_js_property('open', True)
    expect(disclosure.locator('summary .hide-spoiler')).to_be_visible()
    assert 'Hidden text' in disclosure.inner_text()
    disclosure.locator('summary').click()
    expect(disclosure).to_have_js_property('open', False)
    card.get_by_role('button', name='Reading options').click()
    expect(card.locator('.reader-settings')).to_be_visible()
    page.goto(BASE + '/#/character/c1', wait_until='domcontentloaded')
    assert page.evaluate('getComputedStyle(document.documentElement).fontSize') == '15px'
    # A character with no appearances still needs a single spoiler selector for traits.
    levels = page.locator('.instance-controls')
    major = levels.get_by_role('button', name='Major', exact=True)
    major.click()
    expect(page.locator('.ui-sheet')).to_have_count(1)
    page.wait_for_function('!!history.state?.vndbestOverlay')
    page.go_back()
    expect(page.locator('.ui-sheet')).to_have_count(0)
    expect(major).to_have_attribute('aria-pressed', 'false')
    major.click()
    page.get_by_role('button', name='Confirm', exact=True).click()
    expect(page.locator('.ui-sheet')).to_have_count(0)
    expect(major).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('.character-info-actions b')).to_have_text('2')
    levels.get_by_role('button', name='None', exact=True).click()
    opener = page.get_by_role('button', name='Description', exact=True)
    opener.click()
    sheet = page.locator('.ui-sheet').first
    expect(sheet).to_be_visible()
    page.wait_for_function("document.getElementById('app').inert")
    expect(sheet.locator('.description-prose strong')).to_have_text('Profile')
    # Each section owns its scroll container, switching cannot move the other one.
    scroll = sheet.locator('[data-description-scroll]')
    scroll.evaluate('(el) => el.scrollTop = 200')
    sheet.get_by_role('button', name=re.compile(r'^Traits')).click()
    page.wait_for_function("document.querySelector('.character-traits').getBoundingClientRect().height > 0")
    expect(sheet.locator('.trait-option')).to_have_count(1)
    expect(sheet.locator('.trait-summary')).to_have_text('1/3')
    expect(sheet.get_by_role('button', name='Major', exact=True)).to_have_count(0)
    filters = sheet.locator('.trait-filter')
    expect(filters).to_have_attribute('aria-expanded', 'false')
    filters.click()
    sexual = sheet.get_by_role('checkbox', name='Show sexual content')
    expect(sexual).not_to_be_checked()
    sexual.check()
    expect(sheet.locator('.trait-summary')).to_have_text('2/3')
    expect(sheet.locator('.trait-option')).to_have_count(2)
    expect(sheet.locator('.trait-option').filter(has_text='Secret')).to_have_count(0)
    sheet.get_by_role('combobox', name='Group').select_option('Hair')
    expect(sheet.locator('.trait-summary')).to_have_text('1/3')
    search = sheet.get_by_role('searchbox')
    search.fill('Filtered')
    expect(sheet.locator('.trait-option')).to_contain_text('Filtered')
    search.fill('No matching trait')
    expect(sheet.get_by_role('status').filter(has_text='No matching traits')).to_be_visible()
    sheet.get_by_role('button', name='Clear search and group').click()
    expect(search).to_have_value('')
    expect(sexual).to_be_checked()
    search.fill('')
    sexual.uncheck()
    filters.click()
    expect(sheet.locator('.trait-option')).to_have_count(1)
    sheet.get_by_role('button', name='Description', exact=True).click()
    assert scroll.evaluate('(el) => el.scrollTop') >= 190
    # The final spoiler may open below the viewport. The reader should bring
    # its first lines into view without a second scroll or click.
    original = sheet.locator('.description-prose details')
    scroll.evaluate('(el) => el.scrollTop = el.scrollHeight')
    original.locator('summary').click()
    expect(original).to_have_js_property('open', True)
    page.wait_for_function("""() => document.querySelector('.ui-sheet .description-prose details').getBoundingClientRect().bottom
        <= document.querySelector('[data-description-scroll]').getBoundingClientRect().bottom + 1""")
    original.locator('summary').click()
    expect(original).to_have_js_property('open', False)
    sheet.get_by_role('button', name='Translate', exact=True).click()
    expect(sheet.get_by_role('alert')).to_contain_text('rejected authorization')
    assert len(translations) == 1
    sheet.get_by_role('button', name='Translate', exact=True).click()
    expect(sheet.locator('.description-translated')).to_have_text('Translated profile.' + '\n\nSecond paragraph.' * 50)
    assert translations[1] + translations[2] == ['Profile'] + ['A long paragraph.'] * 50
    expect(sheet.locator('.reader-spoiler summary')).to_be_visible()
    expect(sheet.locator('.reader-spoiler .description-prose')).to_be_hidden()
    sheet.locator('.reader-spoiler summary').click()
    expect(sheet.locator('.reader-spoiler .description-prose')).to_have_text('Hidden text')
    sheet.locator('.reader-spoiler summary').press('Enter')
    expect(sheet.locator('.reader-spoiler .description-prose')).to_have_count(0)
    sheet.get_by_role('button', name='Compare', exact=True).click()
    expect(sheet.locator('.description-prose').first).to_be_visible()
    expect(sheet.locator('.description-translated')).to_be_visible()
    sheet.get_by_role('button', name=re.compile(r'^Traits')).click()
    sheet.locator('.trait-option').click()
    expect(page.locator('.ui-sheet')).to_have_count(2)
    nested = page.locator('.ui-sheet').last
    expect(nested).to_contain_text('Trait explanation')
    page.wait_for_function("document.querySelector('.ui-sheet').inert")
    nested.locator('button').last.focus()
    page.keyboard.press('Tab')
    expect(nested.locator('button').first).to_be_focused()
    page.keyboard.press('Escape')
    expect(page.locator('.ui-sheet')).to_have_count(1)
    page.wait_for_function("!document.querySelector('.ui-sheet').inert")
    for width, height in [(320, 640), (844, 390), (1180, 820)]:
        page.set_viewport_size({'width': width, 'height': height})
        page.evaluate("size => document.documentElement.style.fontSize = size", '20px' if width == 320 else '15px')
        page.wait_for_timeout(250)
        bounds = sheet.bounding_box()
        assert bounds['x'] >= 0 and bounds['y'] >= 0, bounds
        assert bounds['x'] + bounds['width'] <= width + 1, bounds
        assert bounds['y'] + bounds['height'] <= height + 1, bounds
        assert sheet.evaluate('(el) => el.scrollWidth <= el.clientWidth'), (width, height)
        assert sheet.locator('.trait-option').evaluate('''el => {
            const box = el.getBoundingClientRect(), panel = el.closest('.character-traits')
            return panel.scrollTop === 0 && box.bottom <= panel.getBoundingClientRect().bottom + 1
                && panel.scrollWidth <= panel.clientWidth
        }'''), (width, height)
    page.set_viewport_size({'width': 390, 'height': 844})
    page.evaluate("document.documentElement.classList.add('dark')")
    page.wait_for_timeout(250)
    background = sheet.evaluate('(el) => getComputedStyle(el).backgroundColor')
    assert background != 'rgb(255, 255, 255)', background
    Path('.shots/ui-review').mkdir(parents=True, exist_ok=True)
    page.screenshot(path='.shots/ui-review/character-traits-dark.png')
    page.evaluate("document.documentElement.classList.remove('dark')")
    page.wait_for_timeout(200)
    page.screenshot(path='.shots/ui-review/character-traits-light.png')
    # Dragging the grip closes the top sheet and restores the background.
    grip = sheet.locator('.ui-sheet-grip').bounding_box()
    page.mouse.move(grip['x'] + 40, grip['y'] + 8)
    page.mouse.down()
    page.mouse.move(grip['x'] + 40, grip['y'] + 115, steps=6)
    expect(sheet).to_have_class(re.compile(r'.*ui-sheet-dragging.*'))
    expect(sheet).to_have_css('transition-duration', '0s')
    offset = sheet.evaluate('(el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42')
    assert abs(offset - 107) < 1, offset
    page.mouse.up()
    expect(page.locator('.ui-sheet')).to_have_count(0)
    page.wait_for_function("!document.getElementById('app').inert && !history.state?.vndbestOverlay")
    assert page.url.endswith('/#/character/c1')
    # Browser Back dismisses a sheet before leaving the page.
    opener.click()
    expect(page.locator('.ui-sheet')).to_have_count(1)
    page.wait_for_function("!!history.state?.vndbestOverlay")
    page.go_back()
    expect(page.locator('.ui-sheet')).to_have_count(0)
    assert page.url.endswith('/#/character/c1')
    page.wait_for_function("!document.getElementById('app').inert")
    opener.click()
    expect(page.locator('.ui-sheet')).to_have_count(1)
    page.wait_for_function("!!history.state?.vndbestOverlay")
    page.evaluate("(() => {const handlers = []; document.dispatchEvent(new CustomEvent('ionBackButton', {detail: {register(priority, callback) {handlers.push([priority, callback])}}})); handlers.sort((a,b) => b[0]-a[0])[0][1]()})()")
    expect(page.locator('.ui-sheet')).to_have_count(0)
    page.wait_for_function("!history.state?.vndbestOverlay")
    # A nested sheet can navigate to related characters without racing history.back.
    opener.click()
    sheet.get_by_role('button', name=re.compile(r'^Traits')).click()
    sheet.locator('.trait-option').click()
    page.locator('.ui-sheet').last.locator('.ui-sheet-footer button').click()
    page.wait_for_url('**/#/browse/characters?trait=i1')
    expect(page.locator('.ui-sheet')).to_have_count(0)
    page.wait_for_function("!document.getElementById('app').inert")
    # Selection is draft-only until Confirm, with a stable footer on a short viewport.
    page.goto(BASE + '/#/browse/characters', wait_until='domcontentloaded')
    page.locator('.filter-actions button').first.click()
    # Select menus support keyboard navigation and preserve focus on selection.
    select = page.locator('.choice-grid [aria-haspopup="listbox"]').first
    select.focus()
    page.keyboard.press('ArrowDown')
    expect(page.get_by_role('listbox')).to_be_visible()
    page.keyboard.press('End')
    page.keyboard.press('Enter')
    expect(page.get_by_role('listbox')).to_have_count(0)
    expect(select).to_be_focused()
    page.locator('.choice-grid button').filter(has_text='Trait').click()
    expect(page.locator('.ui-filter-list')).to_be_visible()
    page.locator('.ui-filter-list button').filter(has_text='Long Hair').click()
    expect(page.locator('.ui-filter-selection')).to_contain_text('Long Hair')
    page.get_by_role('dialog').get_by_role('button', name='Close', exact=True).click()
    expect(page.locator('.selected-chip')).to_have_count(0)
    page.wait_for_function("!history.state?.vndbestOverlay")
    page.locator('.choice-grid button').filter(has_text='Trait').click()
    page.locator('.ui-filter-list button').filter(has_text='Long Hair').click()
    page.get_by_role('dialog').locator('.ui-sheet-footer button').last.click()
    expect(page.locator('.selected-chip')).to_have_count(1)
    page.wait_for_function("!history.state?.vndbestOverlay")
    page.locator('.selected-chip-name').click()
    expect(page.locator('.ui-sheet')).to_contain_text('Trait explanation')
    page.keyboard.press('Escape')
    expect(page.locator('.ui-sheet')).to_have_count(0)
    page.wait_for_function("!history.state?.vndbestOverlay")
    page.locator('.selected-chip-remove').click()
    expect(page.locator('.selected-chip')).to_have_count(0)
    # Saving a search starts at the input rather than the close button.
    page.locator('.filter-actions button').filter(has_text='Save').click()
    expect(page.locator('[data-autofocus]')).to_be_focused()
    page.keyboard.press('Escape')
    expect(page.locator('.ui-sheet')).to_have_count(0)
    page.wait_for_function("!history.state?.vndbestOverlay")
    # Collection editing owns one history entry, including after an async import.
    page.evaluate("localStorage.setItem('vndb_api_token','synthetic-ui-test-token');localStorage.setItem('vndb_user_id','u999999')")
    page.goto(BASE + '/?ui-account=1#/vn/v17', wait_until='domcontentloaded')
    edit = page.locator('.status-edit')
    edit.click()
    expect(page.locator('.ui-sheet')).to_be_visible()
    page.wait_for_function("!!history.state?.vndbestOverlay")
    page.keyboard.press('Escape')
    expect(page.locator('.ui-sheet')).to_have_count(0)
    page.wait_for_function("!history.state?.vndbestOverlay")
    assert not page.evaluate("!!history.state?.vnEditModal")
    assert page.url.endswith('#/vn/v17')
    edit.click()
    page.wait_for_function("!!history.state?.vndbestOverlay")
    page.go_back()
    expect(page.locator('.ui-sheet')).to_have_count(0)
    assert page.url.endswith('#/vn/v17')
    page.wait_for_function("!document.getElementById('app').inert")
    assert not errors, errors
    print('UI sheets, nested dialogs, translation, history, drag, responsive layout and filter drafts passed')

    # Wallpaper blur and translucent panel blur are independent. The selected
    # script and manual color should survive a reload without changing locale.
    prefs = browser.new_page(viewport={'width': 390, 'height': 844})
    prefs.on('pageerror', lambda error: errors.append(str(error)))
    prefs.route('**/*', fixture)
    prefs.add_init_script("""if (!localStorage.vndb_lang) {
        localStorage.vndb_lang = 'zh'
        localStorage.vndbest_display_v1 = JSON.stringify({dynamicColor:true, opacity:60, size:17})
        localStorage.vndb_custom_bg = JSON.stringify({image:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=',opacity:50,blur:8})
    }""")
    prefs.goto(BASE + '/#/preferences', wait_until='domcontentloaded')
    prefs.locator('#traditional').click()
    expect(prefs.locator('html')).to_have_attribute('lang', 'zh-Hant')
    expect(prefs.locator('.app-header')).to_contain_text('偏好與數據')
    prefs.locator('#blur').evaluate("el => {el.value=14; el.dispatchEvent(new Event('input',{bubbles:true}))}")
    prefs.locator('.colors button[title="海洋藍"]').click()
    expect(prefs.locator('#dynamicColor')).not_to_be_checked()
    prefs.reload(wait_until='domcontentloaded')
    expect(prefs.locator('.colors button[title="海洋藍"]')).to_have_attribute('aria-pressed', 'true')
    expect(prefs.locator('html')).to_have_css('font-size', '17px')
    expect(prefs.locator('.app-custom-bg__image')).to_have_css('filter', 'blur(8px)')
    expect(prefs.locator('.settings-grid .tool-panel').first).to_have_css('backdrop-filter', 'blur(14px)')
    prefs.locator('#traditional').click()
    expect(prefs.locator('.app-header')).to_contain_text('偏好与数据')
    assert prefs.evaluate('localStorage.vndb_lang') == 'zh'
    assert not errors, errors
    print('Traditional UI, custom accents and independent wallpaper and panel blur passed')

    integrity = browser.new_page(viewport={'width': 360, 'height': 800})
    integrity.on('pageerror', lambda error: errors.append(str(error)))
    integrity.route('**/*', fixture)
    integrity.add_init_script("""
        localStorage.vndb_lang = 'en';
        localStorage.vndb_theme = 'dark';
        localStorage.vndbest_display_v1 = JSON.stringify({size:23});
        localStorage['vndb_local_favorites:scope:production:device'] = JSON.stringify([
            {id:'v17',type:'vn',title:'Private fixture'},
            {id:'v17',type:'vn',title:'Private fixture',extra:{collection:{labelIds:[99]}}}
        ]);
        localStorage['vndb_local_folders:scope:production:device'] = JSON.stringify([
            {id:8,label:'Private folder',parent:8},{id:9,label:'Other',parent:99}
        ]);
    """)
    integrity.goto(BASE + '/#/settings/storage', wait_until='domcontentloaded')
    panel = integrity.locator('[data-setting="storage-integrity"]')
    expect(panel.locator('.integrity-issues')).to_have_count(0)
    before = integrity.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([key])=>/^vndb_local_(favorites|folders)/.test(key)))")
    action = panel.get_by_role('button', name='Run read-only check', exact=True)
    action.focus()
    integrity.keyboard.press('Enter')
    expect(panel).to_contain_text('Duplicate favorites')
    expect(panel).to_contain_text('Folders have a cyclic hierarchy')
    expect(panel).to_contain_text('Missing or invalid parent folders')
    expect(panel).not_to_contain_text('Private fixture')
    expect(panel).not_to_contain_text('Private folder')
    assert before == integrity.evaluate("Object.fromEntries(Object.entries(localStorage).filter(([key])=>/^vndb_local_(favorites|folders)/.test(key)))")
    assert integrity.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    Path('.shots/ui-review').mkdir(parents=True, exist_ok=True)
    panel.screenshot(path='.shots/ui-review/storage-integrity-narrow-dark.png')
    panel.get_by_role('link', name='Open backup and restore').click()
    integrity.wait_for_url('**/#/backup')
    assert not errors, errors
    print('Read-only collection integrity checks preserve data, support keyboard use and fit large type')

    # Hold a real loading state to check compositor shimmer and accessibility
    # preferences. The application must not animate each skeleton block.
    loading = browser.new_page(viewport={'width': 390, 'height': 844})
    loading.on('pageerror', lambda error: errors.append(str(error)))
    pending = []

    def loading_fixture(route):
        url = route.request.url
        if url.startswith((BASE + '/api/vndb/vn', 'https://api.vndb.org/kana/vn')):
            pending.append(route)
        else:
            fixture(route)

    loading.route('**/*', loading_fixture)
    loading.add_init_script("localStorage.vndb_lang='en'")
    loading.goto(BASE + '/#/browse/vn?q=motion-fixture', wait_until='domcontentloaded')
    skeleton = loading.locator('.skeleton-group').first
    expect(skeleton).to_be_visible()
    assert skeleton.evaluate("el => getComputedStyle(el, '::after').animationName").startswith('sk-shimmer-')
    assert skeleton.locator('.sk').evaluate_all("els => els.every(el => getComputedStyle(el).animationName === 'none')")
    assert skeleton.evaluate("el => el.getAnimations({subtree:true}).length") == 1
    loading.evaluate("document.documentElement.classList.add('reduced')")
    assert skeleton.evaluate("el => getComputedStyle(el, '::after').display") == 'none'
    assert skeleton.evaluate("el => getComputedStyle(el, '::after').animationIterationCount") == '1'
    loading.evaluate("document.documentElement.classList.remove('reduced')")
    loading.emulate_media(reduced_motion='reduce')
    assert skeleton.evaluate("el => getComputedStyle(el, '::after').display") == 'none'
    loading.emulate_media(reduced_motion='no-preference')
    skeleton.evaluate("el => el.closest('.ion-page').classList.add('ion-page-hidden')")
    assert skeleton.evaluate("el => getComputedStyle(el, '::after').animationPlayState") == 'paused'
    for route in pending:
        route.fulfill(json={'results': [], 'more': False})
    expect(loading.locator('.skeleton-group')).to_have_count(0)
    loading.close()
    assert not errors, errors
    print('Sheet dragging follows the pointer immediately; skeleton shimmer uses one animation, respects reduced motion and sleeps on cached pages')
