"""Exercise native IndexedDB across real page reloads, including failed writes."""
from storage_recovery import check_storage_recovery


def check_large_records(browser, base, fixture):
    context = browser.new_context()
    page = context.new_page()
    page.route('**/*', fixture)
    page.goto(base + '/#/library')
    page.wait_for_selector('ion-content')
    page.evaluate("""() => {
        const key = 'vndb_local_favorites:scope:production:device'
        localStorage[key] = JSON.stringify([{id:'v1', title:'Legacy', subtitle:'文'.repeat(150000)}])
        localStorage.vndb_play_log = JSON.stringify({books:{v1:{title:'Legacy', routes:[], days:{}, info:{note:'x'.repeat(150000)}}},timer:null})
    }""")
    page.reload()
    page.wait_for_selector('ion-content')
    page.evaluate("""async () => {
        const key = 'vndb_local_favorites:scope:production:device'
        const { useFavorites } = await import('/src/composables/useFavorites.js')
        const { usePlayLog } = await import('/src/composables/usePlayLog.js')
        if (localStorage[key].length > 200 || localStorage.vndb_play_log.length > 200) throw Error('Migration failed')
        if (!useFavorites().isFavorite('v1')) throw Error('Missing favorite')
        useFavorites().addFavorite({id:'v2',type:'vn',title:'Added'})
        usePlayLog().start({id:'v1', title:'Legacy'})
    }""")
    page.reload()
    page.wait_for_selector('ion-content')
    page.evaluate("""async () => {
        const key = 'vndb_local_favorites:scope:production:device'
        const { capture, prepareRestore, MAX_ARCHIVE_BYTES } = await import('/src/utils/backup/backup.js')
        const { readStored, writeStored } = await import('/src/utils/storage/largeRecords.js')
        const data = capture()
        if (data.values[key][0].id !== 'v2' || data.values[key][1].subtitle.length !== 150000) throw Error('Lost edit')
        if (!JSON.parse(readStored('vndb_play_log')).timer || data.values.vndb_play_log.timer) throw Error('Unexpected timer')
        data.values[key] = [{id:'v3', title:'Bulk', subtitle:'a'.repeat(6*1024*1024)}]
        const restore = () => prepareRestore(data, 'replace', {selected:new Set([key]),limit:MAX_ARCHIVE_BYTES}).commit()
        const set = Storage.prototype.setItem
        Storage.prototype.setItem = function (k,v) { if (k === key) throw Error('quota'); return set.call(this,k,v) }
        try { await restore(); throw Error('Expected failure') } catch (e) { if (e.message !== 'quota') throw e }
        finally { Storage.prototype.setItem = set }
        if (capture().values[key][0].id !== 'v2') throw Error('Rollback failed')
        await restore()
        if (localStorage[key].length > 200) throw Error('Large restore was not indexed')
        const edited = readStored(key).replace('Bulk','Edited title').replace('"}]','", "createdAt":"2025-01-01"}]')
        writeStored(key, edited)
        if (localStorage[key].length > 500 || readStored(key) !== edited) throw Error('Large edit was not journaled')
    }""")
    page.reload()
    page.wait_for_selector('ion-content')
    assert page.evaluate("""async () => {
        const { capture, MAX_ARCHIVE_BYTES } = await import('/src/utils/backup/backup.js')
        return capture(localStorage,MAX_ARCHIVE_BYTES).values['vndb_local_favorites:scope:production:device'][0].subtitle.length
    }""") == 6 * 1024 * 1024
    check_storage_recovery(page, base, fixture)
    context.close()
    print('IndexedDB migration, edit journal, timer, rollback and 6 MiB restore passed')
