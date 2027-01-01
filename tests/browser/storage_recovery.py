"""Persist interrupted publication states, then exercise real startup recovery."""
from playwright.sync_api import expect


def check_storage_recovery(page, base, fixture):
    page.evaluate("""async () => {
        const key = 'vndb_local_favorites:scope:production:device'
        const theme = 'vndb_theme'
        const db = await new Promise((resolve,reject) => {
            const request = indexedDB.open('vndbest.records', 2)
            request.onsuccess = () => resolve(request.result)
            request.onerror = () => reject(request.error)
        })
        const before = [[key,localStorage.getItem(key)],[theme,localStorage.getItem(theme)]]
        const after = [[key,JSON.stringify([{id:'v99',type:'vn',title:'Interrupted'}])],[theme,'dark']]
        // A staged, unreferenced revision must never replace the live pointer.
        const tx = db.transaction(['recovery','revisions'],'readwrite')
        tx.objectStore('recovery').put({before,after}, 'test-interrupted')
        tx.objectStore('revisions').put('[]',[key,Date.now() + '-orphan'])
        await new Promise((resolve,reject) => { tx.oncomplete=resolve; tx.onabort=()=>reject(tx.error) })
        db.close()
        localStorage.setItem(key,after[0][1])
    }""")
    page.reload()
    page.wait_for_selector('ion-content')
    page.evaluate("""async () => {
        const {readStored} = await import('/src/utils/storage/largeRecords.js')
        const row = JSON.parse(readStored('vndb_local_favorites:scope:production:device'))[0]
        if (row.title !== 'Edited title' || row.subtitle.length !== 6*1024*1024) throw Error('Interrupted publication lost the prior revision')
        const request = indexedDB.open('vndbest.records',2)
        const db = await new Promise(resolve => request.onsuccess=()=>resolve(request.result))
        const tx = db.transaction('recovery')
        const count = tx.objectStore('recovery').count()
        if (await new Promise(resolve=>count.onsuccess=()=>resolve(count.result))) throw Error('Recovery journal retained')
        db.close()
    }""")
    # Verify the second account/input validation after the journal's async write.
    page.evaluate("""async () => {
        const {commitStored,readStored} = await import('/src/utils/storage/largeRecords.js')
        const {captureAccountScope,isCurrentAccountScope,refreshAccountScope} = await import('/src/utils/storage/accountScope.js')
        const key = 'vndb_local_favorites:scope:production:device'
        const before = readStored(key), raw = localStorage.getItem(key), owner = captureAccountScope()
        const put = IDBObjectStore.prototype.put
        IDBObjectStore.prototype.put = function(...args) {
            if (this.name === 'recovery') {
                localStorage.vndb_api_token = 'test-account-change'
                localStorage.vndb_user_id = 'u99'
                refreshAccountScope()
            }
            return put.apply(this,args)
        }
        try {
            await commitStored(new Map([[key,before.replace('Edited title','Unexpected edit')],['vndb_theme','dark']]), () => {
                if (!isCurrentAccountScope(owner)) throw Error('Account changed')
            })
            throw Error('Expected stale account rejection')
        } catch (error) { if (error.message !== 'Account changed') throw error }
        finally {
            IDBObjectStore.prototype.put = put
            localStorage.removeItem('vndb_api_token'); localStorage.removeItem('vndb_user_id'); refreshAccountScope()
        }
        if (localStorage.getItem(key) !== raw) throw Error('Stale account published data')
    }""")
    # Queue competing publications from two actual tabs behind the same lock.
    second = page.context.new_page()
    second.route('**/*', fixture)
    second.goto(base + '/#/library')
    second.wait_for_selector('ion-content')
    page.evaluate("""() => new Promise(ready => {
        navigator.locks.request('vndbest-records-commit', () => new Promise(release => { window.releaseCommit=release; ready() }))
    })""")
    for tab, title in [(page, 'First writer'), (second, 'Second writer')]:
        tab.evaluate("""async title => {
            const {commitStored,readStored} = await import('/src/utils/storage/largeRecords.js')
            const key = 'vndb_local_favorites:scope:production:device', before = readStored(key)
            window.commitResult = null
            commitStored(new Map([[key,before.replace('Edited title',title)]]), () => {
                if (readStored(key) !== before) throw Error('Stale data')
            }).then(()=>window.commitResult='saved',()=>window.commitResult='stale')
        }""", title)
    page.evaluate('releaseCommit()')
    for tab in [page,second]:
        tab.wait_for_function('window.commitResult !== null')
    assert sorted([page.evaluate('commitResult'),second.evaluate('commitResult')]) == ['saved','stale']
    second.close()
    page.evaluate("""async () => {
        localStorage.vndb_lang='en'
        const key='vndb_local_favorites:scope:production:device', theme='vndb_theme'
        const before=[[key,localStorage.getItem(key)],[theme,localStorage.getItem(theme)]]
        const after=[[key,JSON.stringify([{id:'v99',type:'vn',title:'Interrupted'}])],[theme,'dark']]
        const request=indexedDB.open('vndbest.records',2)
        const db=await new Promise(resolve=>request.onsuccess=()=>resolve(request.result))
        const tx=db.transaction('recovery','readwrite')
        tx.objectStore('recovery').put({before,after},'test-later-edit')
        await new Promise(resolve=>tx.oncomplete=resolve)
        db.close()
        localStorage.setItem(key,JSON.stringify([{id:'v17',type:'vn',title:'Later independent edit'}]))
    }""")
    page.reload()
    page.wait_for_selector('ion-content')
    page.evaluate("""async () => {
        const {commitStored,writeStored}=await import('/src/utils/storage/largeRecords.js')
        const independent='vndb_local_favorites:scope:production:u77'
        await commitStored(new Map([[independent,'[]']]),()=>{})
        try {
            writeStored('vndb_local_favorites:scope:production:device','[]')
            throw Error('Expected affected records to stay protected')
        } catch(error) { if (!error.message.includes('Interrupted restore requires recovery')) throw error }
    }""")
    page.locator('.storage-recovery-banner').click()
    notice=page.locator('[data-storage-recovery]')
    expect(notice).to_be_visible()
    notice.get_by_role('button',name='Review recovery options',exact=True).click()
    dialog=page.get_by_role('dialog',name='Keep current data',exact=True)
    expect(dialog).to_contain_text('Affected data groups 2')
    dialog.get_by_role('button',name='Keep current data and reload',exact=True).click()
    expect(page.locator('.storage-recovery-banner')).to_have_count(0)
    page.wait_for_selector('ion-content')
    page.evaluate("""async () => {
        const {readStored,pendingRecoveryCount}=await import('/src/utils/storage/largeRecords.js')
        if (JSON.parse(readStored('vndb_local_favorites:scope:production:device'))[0].title !== 'Later independent edit') throw Error('Later edit overwritten')
        if (pendingRecoveryCount.value) throw Error('Write protection not cleared')
        const {archive}=await import('/src/utils/storage/localArchive.js')
        const rows=await archive('snapshots','getAll')
        if (!rows.some(row=>JSON.stringify(row.data).includes('Later independent edit'))) throw Error('Recovery snapshot missing')
    }""")
    page.evaluate("""async () => {
        const {useFavorites}=await import('/src/composables/useFavorites.js')
        const favorites=useFavorites()
        const remove=IDBObjectStore.prototype.delete
        let injected=false
        IDBObjectStore.prototype.delete=function(...args) {
            if (this.name === 'recovery' && !injected) {
                injected=true
                favorites.addFavorite({id:'v18',type:'vn',title:'Newer edit during cleanup'})
            }
            return remove.apply(this,args)
        }
        try {
            await favorites.replaceFavoritesAsync([{id:'v17',type:'vn',title:'Bulk update'}],undefined,{folderChange:{before:[],next:[{id:30,label:'New folder'}]}})
            if (!injected || !favorites.isFavorite('v18')) throw Error('Cleanup wait overwrote newer UI state')
        } finally { IDBObjectStore.prototype.delete=remove }
    }""")
    print('Interrupted restore, orphan revision, account switch during staging and competing tabs passed')
    print('Conflicting interrupted restore stays readable, requires confirmation and snapshots current data before unlocking')
