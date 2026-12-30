"""Isolated Playwright smoke test: backup export, IndexedDB snapshot, replace restore."""
import asyncio
import gzip
import json
import tempfile
from pathlib import Path
from playwright.async_api import async_playwright
from diagnostics import async_smoke_browser

BASE_URL = "http://127.0.0.1:4178"

SEED = {
    "vndb_lang": "en",
    "vndb_api_token": "fixture-token-must-not-export",
    "vndb_local_favorites": json.dumps([{"id": "v1", "title": "Seed VN"}]),
    "vndb_play_log": json.dumps({
        "books": {"v1": {"title": "Seed VN", "routes": [], "days": {}}},
        "timer": {"id": "v1", "start": 123},
    }),
}

async def read_state(page):
    return await page.evaluate("""() => ({
      lang: localStorage.getItem('vndb_lang'),
      favorites: JSON.parse(localStorage.getItem('vndb_local_favorites') || '[]'),
      token: localStorage.getItem('vndb_api_token'),
      playLog: JSON.parse(localStorage.getItem('vndb_play_log') || '{}')
    })""")

async def read_snapshots(page):
    return await page.evaluate("""async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('vndbest.library', 1);
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
      });
      const rows = await new Promise((resolve, reject) => {
        const req = db.transaction('snapshots').objectStore('snapshots').getAll();
        req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
      });
      db.close();
      return rows.map(row => ({ reason: row.reason, keys: Object.keys(row.data.values || {}).length }));
    }""")

async def open_backup_page(context, errors):
    page = await context.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    await page.route("https://**/*", lambda route: route.abort())
    await page.goto(f"{BASE_URL}/#/backup", wait_until="domcontentloaded")
    await page.wait_for_function("document.querySelector('#app')?.innerHTML.length > 100", timeout=20000)
    return page

async def main():
    async with async_playwright() as p, async_smoke_browser(p) as browser:
        context = await browser.new_context(accept_downloads=True)

        # Seed once. An init script would re-seed on every reload and hide real results.
        errors = []
        page = await open_backup_page(context, errors)
        await page.evaluate("seed => { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, v) }", SEED)
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_function("document.querySelector('#app')?.innerHTML.length > 100", timeout=20000)
        seeded = await read_state(page)
        assert seeded["lang"] == "en" and seeded["favorites"][0]["id"] == "v1", seeded

        results = {}
        with tempfile.TemporaryDirectory(prefix="vndbest-smoke-") as temp:
            await page.get_by_role("button", name="Export full device backup").wait_for(timeout=20000)
            async with page.expect_download() as info:
                await page.get_by_role("button", name="Export full device backup").click()
            download = await info.value
            backup_path = Path(temp) / "export.json"
            await download.save_as(backup_path)

            exported = json.loads(backup_path.read_text(encoding="utf-8"))
            assert exported["format"] == "vndbest-backup", exported.get("format")
            assert "vndb_api_token" not in exported["values"], sorted(exported["values"])
            assert exported["values"]["vndb_play_log"]["timer"] is None, exported["values"]["vndb_play_log"]
            assert exported["values"]["vndb_local_favorites"][0]["id"] == "v1"
            assert exported["values"]["vndb_lang"] == "en"
            results["export"] = "passed"
            results["credentialExcluded"] = "passed"
            results["activeTimerStripped"] = "passed"

            snapshot = await read_snapshots(page)
            assert len(snapshot) == 1 and snapshot[0]["reason"] == "manual-export", snapshot
            results["indexedDbSnapshot"] = "passed"

            await page.evaluate("""() => {
              localStorage.setItem('vndb_lang', 'zh');
              localStorage.setItem('vndb_local_favorites', JSON.stringify([{id:'v2',title:'Local VN'}]));
            }""")
            await page.locator('input[type="file"][accept*="application/json"]').set_input_files(backup_path)
            await page.get_by_role("button", name="Use backup values").click()
            await page.get_by_role("button", name="Replace", exact=True).click()

            # A running timer must block a destructive replace and leave data untouched.
            await page.get_by_text("Stop the timer or deselect that journal first.").wait_for()
            blocked = await read_state(page)
            assert blocked["lang"] == "zh", blocked
            assert blocked["favorites"][0]["id"] == "v2", blocked["favorites"]
            assert blocked["playLog"]["timer"] == {"id": "v1", "start": 123}, blocked["playLog"]
            results["activeTimerBlocksReplace"] = "passed"

            # Clear the timer and diverge the log; the same replace must now succeed.
            await page.evaluate("""() => {
              const log = JSON.parse(localStorage.getItem('vndb_play_log'));
              log.timer = null;
              log.books.v9 = { title: 'Local only', routes: [], days: {} };
              localStorage.setItem('vndb_play_log', JSON.stringify(log));
            }""")
            await page.get_by_role("button", name="Replace", exact=True).click()

            confirm = page.get_by_role("dialog", name="Review changes")
            await confirm.get_by_text("Favorites", exact=False).first.wait_for()
            await confirm.get_by_role("button", name="Replace", exact=True).click()

            # The page reloads after a successful restore; re-read once it settles.
            await page.wait_for_timeout(3000)
            state = await read_state(page)
            assert state["lang"] == "en", state
            assert state["favorites"][0]["id"] == "v1", state["favorites"]
            assert state["token"] == "fixture-token-must-not-export", "credential must survive restore untouched"
            assert "v9" not in state["playLog"]["books"], state["playLog"]
            assert state["playLog"]["timer"] is None, state["playLog"]
            results["replaceRestore"] = "passed"
            assert len(await read_snapshots(page)) >= 2, "Missing rollback snapshot"
            results["rollbackSnapshotWritten"] = "passed"

            await page.get_by_role("checkbox", name="Compress as .json.gz").check()
            async with page.expect_download() as info:
                await page.get_by_role("button", name="Export full device backup").click()
            zipped = Path(temp) / "copy.json.gz"
            await (await info.value).save_as(zipped)
            copy = json.loads(gzip.decompress(zipped.read_bytes()))
            assert copy["values"]["vndb_play_log"] == state["playLog"]
            await page.evaluate("""() => {
              const log = JSON.parse(localStorage.vndb_play_log);
              log.books.v1.title = 'Changed';
              log.books.v2 = { title: 'Keep me', routes: [], days: {} };
              localStorage.vndb_play_log = JSON.stringify(log);
              localStorage.vndb_theme = 'dark';
            }""")
            await page.locator('input[type="file"][accept*="application/json"]').set_input_files(zipped)
            await page.get_by_role('button', name='Use backup values').click()
            await page.get_by_role('button', name='Select none').click()
            await page.locator('summary').filter(has_text='Select titles').click()
            await page.get_by_role('checkbox', name='Seed VN · v1').check()
            await page.get_by_role('button', name='Replace', exact=True).click()
            await confirm.get_by_role('button', name='Replace', exact=True).click()
            await page.wait_for_function("JSON.parse(localStorage.vndb_play_log).books.v1.title === 'Seed VN'")
            partial = await read_state(page)
            assert partial["playLog"]["books"]["v2"]["title"] == 'Keep me'
            assert await page.evaluate("localStorage.vndb_theme") == 'dark'
            results['compressedSelectiveRestore'] = 'passed'
            assert not errors, errors
            print(json.dumps(results, ensure_ascii=False))

asyncio.run(main())
