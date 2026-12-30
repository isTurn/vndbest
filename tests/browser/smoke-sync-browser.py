"""Run against Vite on port 4178. Both remote services use isolated fixtures."""
from urllib.parse import urlsplit
from diagnostics import smoke_browser
from large_records import check_large_records
from dav_sync import check_dav_sync
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:4178'
patches = []
files = {}
errors = []


def respond(route):
    request = route.request
    url = urlsplit(request.url)
    if url.hostname == 'dav.example.org':
        file = url.path.split('/')[-1]
        headers = {'Access-Control-Allow-Origin': BASE,
                   'Access-Control-Allow-Headers': 'authorization,content-type,depth,if-none-match',
                   'Access-Control-Allow-Methods': 'PUT,DELETE,GET,PROPFIND'}
        if request.method == 'OPTIONS':
            route.fulfill(status=204, headers=headers)
        elif request.method == 'PUT':
            files[file] = request.post_data
            route.fulfill(status=201, headers=headers)
        elif request.method == 'GET':
            route.fulfill(body=files[file], headers=headers)
        elif request.method == 'PROPFIND':
            hrefs = ''.join(f'<d:href>/dav/{key}</d:href>' for key in files)
            body = f'<d:multistatus xmlns:d="DAV:">{hrefs}</d:multistatus>'
            route.fulfill(status=207, body=body, headers=headers)
        elif request.method == 'DELETE':
            del files[file]
            route.fulfill(status=204, headers=headers)
        else:
            route.abort()
    elif url.path.startswith('/api/vndb') or url.hostname == 'api.vndb.org':
        if request.method == 'PATCH':
            patches.append(request.post_data_json)
            route.fulfill(status=204)
            return
        rows = []
        if '/ulist' in url.path:
            rows = [dict(id='v1', vn=dict(id='v1', title='One'), vote=60, notes='remote',
                         labels=[dict(id=2, label='Finished')])]
        route.fulfill(json=dict(results=rows, more=False, labels=[], id='u1',
                                permissions=['listread', 'listwrite']))
    elif request.url.startswith(BASE + '/'):
        route.continue_()
    else:
        route.fulfill(json={})


with sync_playwright() as pw, smoke_browser(pw) as browser:
    check_large_records(browser, BASE, respond)
    page = browser.new_page(viewport={'width': 390, 'height': 826})
    page.on('pageerror', lambda error: errors.append(error))
    page.route('**/*', respond)
    page.add_init_script("localStorage.vndb_lang = 'zh'")
    page.set_default_timeout(6000)
    page.goto(BASE + '/#/library')
    page.locator('input[type="text"]').first.fill('游戏')
    page.get_by_role('button', name='遊戲 ↗').wait_for(timeout=5000)
    page.evaluate("""async () => {
      const { refreshAccountScope } = await import('/src/utils/storage/accountScope.js')
      const { useFavorites } = await import('/src/composables/useFavorites.js')
      const { usePlayLog } = await import('/src/composables/usePlayLog.js')
      const { exportScopedBackup } = await import('/src/utils/backup/backup.js')
      const { setOption } = await import('/src/utils/storage/options.ts')
      localStorage.vndb_user_id = 'u1'
      localStorage.vndb_api_token = 'fixture-token'
      refreshAccountScope()
      const log = usePlayLog()
      setOption('journalPrivate', true)
      log.reload()
      log.updateBook({id:'v1'}, book => book.routes.push({name:'route',done:false,note:'',score:null}))
      log.start({id:'v1'}, 0)
      const raw = exportScopedBackup()
      if (raw.includes('fixture-token') || raw.includes('"start":')) throw Error('Unexpected export')
      log.stop()
      useFavorites().addFavorite({type:'vn',id:'v1',title:'One',
        extra:{collection:{vote:90,labelIds:[1],notes:'local'}}})
    }""")
    page.on('dialog', lambda dialog: dialog.accept())
    page.evaluate("location.hash='/merge'")
    page.get_by_role('button', name='检查差异').click()
    page.get_by_role('button', name='优先云端').click()
    page.locator('summary').filter(has_text='One').click()
    page.locator('label').filter(has_text='本地 · 90').click()
    page.get_by_role('button', name='同步选定作品').click()
    page.get_by_role('dialog').get_by_role('button', name='确认同步').click()
    page.get_by_text('已一致', exact=True).wait_for(timeout=5000)
    state = page.evaluate("""async () => {
      const { refreshAccountScope } = await import('/src/utils/storage/accountScope.js')
      const { useLocalCollection } = await import('/src/composables/useLocalCollection.js')
      const { usePlayLog } = await import('/src/composables/usePlayLog.js')
      const log = usePlayLog()
      const row = useLocalCollection().getLocalItem('v1')
      localStorage.vndb_user_id = 'u2'
      refreshAccountScope()
      return [row.vote, row.notes, row.labels.map(l=>l.id),
        useLocalCollection().localItems.value.length, Object.keys(log.books.value).length]
    }""")
    assert patches == [{'vote': 90}], patches
    assert state == [90, 'remote', [2, 7], 0, 0], state
    page.evaluate("""async () => {
      const dav = await import('/src/utils/sync/davArchive.js')
      const config = {url:'https://dav.example.org/dav/',user:'fixture',pass:'fixture',
        secret:'fixture-passphrase',device:'browser',retain:2,interval:0}
      dav.connect(config)
      await dav.rememberConnection(config)
      for (let i=0; i<3; i++) await dav.uploadVersion(true)
    }""")
    assert len(files) == 2
    assert all('vndbest-encrypted-1' in body and 'fixture' not in body for body in files.values())
    page.reload()
    page.wait_for_selector('ion-content')
    result = page.evaluate("""async () => {
      const dav = await import('/src/utils/sync/davArchive.js')
      await dav.resumeConnection()
      await dav.listVersions()
      const file = dav.versions.value[0]
      const backup = JSON.parse(await dav.readVersion(file))
      const info = dav.versionInfo.value[file]
      if (info.device !== 'browser' || !info.bytes || !info.encrypted || !dav.lastUpload.value) throw Error('Missing WebDAV metadata')
      await dav.forgetConnection()
      await dav.resumeConnection()
      return [backup.account, dav.archiveActive.value]
    }""")
    assert result == ['u2', False], result
    assert not errors, errors
    print('Search, selected field sync, account isolation and WebDAV retention/reconnect passed')
    check_dav_sync(browser, BASE, respond)
