"""Exercise the built Android maintenance entry without a device or live account."""
import os
from urllib.parse import urlsplit
from diagnostics import smoke_browser
from playwright.sync_api import sync_playwright

BASE = os.environ.get('MAINTENANCE_TEST_BASE', 'http://127.0.0.1:4178')
files, calls, errors = {}, [], []


def respond(route):
    request = route.request
    url = urlsplit(request.url)
    if request.url.startswith(BASE + '/'):
        route.continue_()
        return
    headers = {'Access-Control-Allow-Origin': BASE,
               'Access-Control-Allow-Headers': 'authorization,content-type,depth,if-none-match',
               'Access-Control-Allow-Methods': 'POST,PUT,DELETE,GET,PROPFIND'}
    if request.method == 'OPTIONS':
        route.fulfill(status=204, headers=headers)
        return
    calls.append((request.method, url.path))
    if url.hostname == 'dav.example.org':
        name = url.path.split('/')[-1]
        if request.method == 'PROPFIND':
            hrefs = ''.join(f'<d:href>/dav/{key}</d:href>' for key in files)
            route.fulfill(status=207, body=f'<d:multistatus xmlns:d="DAV:">{hrefs}</d:multistatus>', headers=headers)
        elif request.method == 'PUT':
            assert request.headers['if-none-match'] == '*'
            files[name] = request.post_data
            route.fulfill(status=201, headers=headers)
        elif request.method == 'GET':
            route.fulfill(body=files[name], headers=headers)
        else:
            route.abort()
    elif url.hostname == 'api.vndb.org' and url.path == '/kana/vn':
        assert 'authorization' not in request.headers and 'cookie' not in request.headers
        assert request.post_data_json['filters'] == ['id', '=', 'v1']
        route.fulfill(json={'results': [{'id': 'v1', 'title': 'Revised novel'}], 'more': False}, headers=headers)
    else:
        route.abort()


with sync_playwright() as pw, smoke_browser(pw) as browser:
    page = browser.new_page()
    page.route('**/*', respond)
    page.on('pageerror', lambda error: errors.append(error))
    page.goto(BASE + '/maintenance.html')
    page.evaluate("""async () => {
      localStorage.vndb_api_token = 'synthetic-maintenance'
      localStorage.vndb_user_id = 'u1'
      localStorage.vndbest_options_v1 = JSON.stringify({offlineAuto:true, characters:false, releases:false, covers:false})
      localStorage['vndbest_offline_queue:scope:production:u1'] = '[{"id":"v2","status":"paused"}]'
      localStorage['vndb_local_favorites:scope:production:u1'] = '[]'
      function seed(name, create, populate) {
        return new Promise((resolve, reject) => {
          const req = indexedDB.open(name,1)
          req.onupgradeneeded = () => create(req.result)
          req.onsuccess = () => {
            const tx = req.result.transaction([...req.result.objectStoreNames], 'readwrite')
            tx.oncomplete = () => {req.result.close(); resolve()}
            tx.onabort = () => reject(tx.error)
            populate(tx)
          }
        })
      }
      await seed('vndbest.library', db => ['books','snapshots'].forEach(name => db.createObjectStore(name,{keyPath:'id'})), tx => {
        for (const id of ['v1','v2']) tx.objectStore('books').put({id,title:'Old',saved:1})
      })
      const config = { url:'https://dav.example.org/dav/', user:'u',pass:'fixture',device:'test',wifi:true,retain:5,interval:60 }
      const key = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const id = 'production:u1:dav'
      const encode = s => new TextEncoder().encode(s)
      const data = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:encode(id)},key,encode(JSON.stringify(config)))
      await seed('vndbest.device', db => db.createObjectStore('entries'), tx => tx.objectStore('entries').put({key,iv,data}, id))
    }""")

    def run(wifi):
        page.reload()
        assert page.evaluate('wifi => window.startMaintenance(wifi)', wifi)
        assert not page.evaluate('window.startMaintenance(true)')
        for _ in range(100):
            if page.evaluate('window.maintenanceResult') != 0:
                break
            page.wait_for_timeout(100)
        assert page.evaluate('window.maintenanceResult') == 1, (calls, errors)

    run(True)
    assert not calls
    page.evaluate("localStorage.vndbest_android = JSON.stringify({backup:'production:u1',offline:true})")
    run(False)
    assert not calls
    run(True)
    assert len(files) == 1 and 'synthetic-maintenance' not in next(iter(files.values()))
    assert 'vndb_local_favorites:scope:production:u1' in next(iter(files.values()))
    assert calls[-1] == ('POST', '/kana/vn'), calls
    calls.clear()
    run(True)
    assert calls == [('PROPFIND','/dav/')], calls
    rows = page.evaluate("""() => new Promise(resolve => {
        const req = indexedDB.open('vndbest.library')
        req.onsuccess = () => {
          const all = req.result.transaction('books').objectStore('books').getAll()
          all.onsuccess = () => resolve(all.result.map(row => row.title))
        }
    })""")
    assert rows == ['Revised novel', 'Old'] and not errors, (rows, errors)
    print('Android maintenance opt-in, Wi-Fi, scoped backup, read-back, interval and stale copies passed')
