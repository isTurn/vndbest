"""Two independent browser profiles, one synthetic WebDAV directory with strong ETags."""
from playwright.sync_api import expect


def check_dav_sync(browser, base, fixture):
    files = {}
    revisions = {}
    writes = []

    def server(route):
        req = route.request
        key = req.url.split('/')[-1]
        headers = {'Access-Control-Allow-Origin': base,
                   'Access-Control-Allow-Headers': 'authorization,content-type,if-match,if-none-match,depth',
                   'Access-Control-Expose-Headers': 'ETag',
                   'Access-Control-Allow-Methods': 'GET,PUT,DELETE,PROPFIND'}
        if req.method == 'OPTIONS':
            route.fulfill(status=204, headers=headers)
        elif req.method == 'GET':
            if key not in files:
                route.fulfill(status=404, headers=headers)
            else:
                route.fulfill(body=files[key], headers={**headers, 'ETag': revisions[key]})
        elif req.method == 'PUT':
            if key in files:
                assert req.headers.get('if-match') == revisions[key]
            else:
                assert req.headers.get('if-none-match') == '*'
            writes.append(key)
            files[key] = req.post_data
            revisions[key] = f'"{len(writes)}"'
            route.fulfill(status=201, headers=headers)
        elif req.method == 'DELETE':
            del files[key]
            route.fulfill(status=204, headers=headers)
        else:
            route.abort()

    def device(name):
        page = browser.new_page(viewport={'width': 390, 'height': 844})
        page.route('**/*', fixture)
        page.route('https://sync.invalid/**', server)
        page.set_default_timeout(10000)
        page.add_init_script("""localStorage.vndb_lang='en'; localStorage.vndb_user_id='u23';
          localStorage.vndb_api_token='test-only'; localStorage.vndbest_options_v1='{"journalPrivate":true}'""")
        page.goto(base + '/#/backup')
        page.wait_for_selector('ion-content')
        page.evaluate("""async device => {
          window.dav = await import('/src/utils/sync/davArchive.js')
          window.favs = (await import('/src/composables/useFavorites.js')).useFavorites()
          window.log = (await import('/src/composables/usePlayLog.js')).usePlayLog()
          dav.connect({url:'https://sync.invalid/',user:'fixture',pass:'fixture',secret:'',
            device,retain:2,interval:0,twoWay:true})
        }""", name)
        return page

    first = device('phone')
    first.evaluate("""async () => {
      favs.addFavorite({id:'v1',type:'vn',title:'Novel',extra:{collection:{labelIds:[2,42]}}})
      log.updateBook({id:'v1'}, book => {book.info={note:'Note'}})
      if (!await dav.uploadVersion()) throw Error(JSON.stringify(dav.syncState.value))
    }""")
    assert len(writes) == 6, writes
    assert all(key.startswith('vndbest-production-u23-sync1-') for key in files)
    assert all('test-only' not in data and '42]' not in data for data in files.values())
    second = device('tablet')
    second.evaluate("""async () => {
      if (!await dav.syncDav()) throw Error(JSON.stringify(dav.syncState.value))
      if (log.books.value.v1.info.note !== 'Note' || !favs.isFavorite('v1')) throw Error('Missing record')
      if (!await dav.syncDav()) throw Error('Unchanged sync failed')
    }""")
    assert len(writes) == 6
    first.evaluate("""async () => {
      favs.addFavorite({id:'v1',type:'vn',title:'Phone edit'})
      if (!await dav.syncDav()) throw Error('Upload failed')
    }""")
    second.evaluate("""async () => {
      favs.addFavorite({id:'v1',type:'vn',title:'Tablet edit'})
      if (await dav.syncDav() || !dav.syncState.value.conflicts.length) throw Error('Missing conflict')
    }""")
    second.locator('summary').filter(has_text='WebDAV').first.click()
    second.locator('.mirror input[value="remote"]').check()
    second.get_by_role('button', name='Apply and sync').click()
    second.get_by_role('dialog').get_by_role('button', name='Apply choices').click()
    expect(second.locator('.mirror article')).to_have_count(0)
    assert second.evaluate('favs.favorites.value[0].title') == 'Phone edit'
    assert len(writes) == 8
    second.locator('.mirror input[type="checkbox"]').check()
    second.evaluate("""async () => {
      favs.addFavorite({id:'v2',type:'vn',title:'Paused'})
      await dav.uploadVersion()
    }""")
    assert len(writes) == 8
    second.locator('.mirror input[type="checkbox"]').uncheck()
    def offline(route):
        route.abort('failed')
    second.route('https://sync.invalid/**', offline)
    second.evaluate("""async () => {
      if (await dav.syncDav()) throw Error('Expected offline failure')
      if (dav.syncState.value.phase !== 'download' || !favs.isFavorite('v2')) throw Error('Missing stage or lost local data')
    }""")
    expect(second.locator('[data-sync-stage]')).to_contain_text('Reading remote data')
    expect(second.locator('.mirror')).to_contain_text('Do not clear app data')
    second.unroute('https://sync.invalid/**', offline)
    second.evaluate("""async () => {
      log.start({id:'v1'})
      await dav.syncDav()
      if (dav.syncState.value.journal !== 'timer') throw Error('Timer not protected')
      log.stop(true)
      localStorage.vndb_user_id='u24'
      if (await dav.syncDav() || dav.archiveActive.value || dav.syncState.value.time) throw Error('Account changed')
    }""")
    first.close()
    second.close()
    print('WebDAV two-way merge, incremental requests, conflict UI and active timer protection passed')
