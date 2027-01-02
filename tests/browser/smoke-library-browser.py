"""Check local collection, alert and preference controls without contacting public services."""
from diagnostics import smoke_browser
from playwright.sync_api import expect, sync_playwright
from large_library import check_large_library
from settings_navigation import check_settings_navigation

BASE = 'http://127.0.0.1:4178'


def fixture(route):
    url = route.request.url
    if url.startswith((BASE + '/api/vndb/', 'https://api.vndb.org/kana/')):
        route.fulfill(json={'results': [], 'more': False})
    elif url.startswith(BASE + '/'):
        route.continue_()
    else:
        route.abort()


with sync_playwright() as pw, smoke_browser(pw) as browser:
    check_large_library(browser, BASE, fixture)
    check_settings_navigation(browser, BASE, fixture)
    page = browser.new_page(viewport={'width': 360, 'height': 740})
    page.set_default_timeout(10000)
    page.route('**/*', fixture)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.add_init_script("""
      localStorage.setItem('vndb_lang','en')
      const key = 'vndbest_translations:scope:production:device'
      if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({
        watch: ['v1'], seen: [], ignore: [], read: [], events: [
          {id:'r1', title:'Example edition',time:Date.now(),platforms:['win']}
        ]
      }))
    """)
    page.goto(BASE + '/#/messages')
    inbox = page.locator('.inbox:not(.panel)')
    expect(inbox.get_by_text('Example edition')).to_be_visible()
    inbox.get_by_text('Mark all read').click()
    inbox.get_by_text('Unread', exact=True).click()
    expect(inbox.get_by_text('No messages')).to_be_visible()
    page.goto(BASE + '/#/list')
    page.locator('.tools-toggle').click()
    page.get_by_text('Plan & import').click()
    sheet = page.locator('.ui-sheet').last
    sheet.locator('input[type=file]').set_input_files({
        'name': 'plan.csv', 'mimeType': 'text/csv',
        'buffer': b'id,title,status,score,priority,folders,notes\nv1,Fixture novel,5,8,2,"[""Spring""]",Read later\nv1,Repeated,5,7,,,\nv2,Invalid,2,17,,,'
    })
    expect(sheet).to_contain_text('Duplicates 1')
    expect(sheet).to_contain_text('Invalid 1')
    expect(sheet).to_contain_text('Spring')
    expect(sheet).to_contain_text('Read later')
    sheet.locator('button.action').click()
    expect(sheet.get_by_role('link', name='Fixture novel')).to_be_visible()
    expect(sheet.get_by_label('Priority')).to_have_value('2')
    assert page.evaluate("""() => {
        const folders = JSON.parse(localStorage.getItem('vndb_local_folders:scope:production:device'))
        const row = JSON.parse(localStorage.getItem('vndb_local_favorites:scope:production:device'))[0]
        return folders[0].label === 'Spring' && row.extra.collection.labelIds.includes(folders[0].id)
    }""")
    sheet.get_by_label('Priority').select_option('3')
    page.wait_for_function("JSON.parse(localStorage.getItem('vndb_local_favorites:scope:production:device'))?.[0].extra.plan?.priority === 3")
    page.keyboard.press('Escape')
    expect(page.locator('.ui-sheet')).to_have_count(0)
    page.goto(BASE + '/#/translations')
    page.get_by_role('button', name='Release alerts', exact=True).click()
    sheet.get_by_label('Complete editions only').check()
    sheet.locator('footer button').last.click()
    page.wait_for_function("JSON.parse(localStorage.getItem('vndbest_translations:scope:production:device')).rules?.full")
    page.goto(BASE + '/#/browse/vn')
    page.locator('.filter-actions button[aria-expanded]').first.click()
    page.locator('.advanced-filters > summary').click()
    page.get_by_text('Share and recent filters').click()
    page.get_by_text('Remember filters').click()
    page.wait_for_function("JSON.parse(localStorage.getItem('vndbest_filter_history:scope:production:device'))?.length === 1")
    field = page.locator('.search-page .search-field')
    field.fill('Submitted novel')
    field.press('Enter')
    page.wait_for_function("JSON.parse(localStorage.getItem('vndbest_filter_history:scope:production:device'))?.[0]?.query === 'Submitted novel'")
    expect(page.get_by_role('button', name='Submitted novel', exact=False)).to_be_visible()
    page.get_by_label('Auto-save last 5 successful searches').uncheck()
    field.fill('Disabled')
    with page.expect_response(lambda r: '/vn' in r.url and r.request.method == 'POST'):
        field.press('Enter')
    assert page.evaluate("JSON.parse(localStorage.getItem('vndbest_filter_history:scope:production:device'))[0].query === 'Submitted novel'")
    page.goto(BASE + '/#/preferences')
    page.get_by_placeholder('Find settings').fill('Corner radius')
    expect(page.locator('#radius')).to_be_visible()
    page.goto(BASE + '/#/offline')
    page.get_by_text('Downloads and space').click()
    page.get_by_role('button', name='Lite', exact=True).click()
    expect(page.locator('details[open]').last).to_contain_text('Include · Text')
    assert not errors, errors
    print('Inbox, CSV preview, play queue, alerts, remembered filters, appearance and offline presets passed')
