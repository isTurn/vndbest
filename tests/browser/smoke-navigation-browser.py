"""Exercise Ionic route caching and responsive navigation with synthetic API data."""
from diagnostics import smoke_browser
from playwright.sync_api import expect, sync_playwright

BASE = "http://127.0.0.1:4178"
VN = {"id": "v17", "title": "Fixture VN", "titles": [{"lang": "en", "title": "Fixture VN"}],
      "image": None, "released": "2024-01-01", "rating": 80, "tags": [], "languages": ["en"]}


search_requests = []


def api_fixture(route):
    url = route.request.url
    if url.startswith((BASE + "/api/vndb/", "https://api.vndb.org/kana/")):
        resource = url.split("?")[0].split("/")[-1]
        if resource == "vn" and "/browse/vn" in route.request.frame.url:
            body = route.request.post_data_json
            search_requests.append(body)
            if body["page"] == 2 and len(search_requests) == 2:
                route.fulfill(status=400, json={"message": "Synthetic page failure"})
            else:
                result = VN if body["page"] == 1 else {**VN, "id": "v18", "title": "Second work", "titles": []}
                route.fulfill(json={"results": [result], "more": body["page"] == 1})
            return
        if resource == "trait":
            route.fulfill(json={"results": [{"id": "i1", "name": "Blue Hair", "char_count": 1}], "more": False})
            return
        rows = {"vn": [VN], "character": [{"id": "c1", "name": "Fixture Character",
                "description": "Introduction [spoiler]Secret ending[/spoiler]",
                "vns": [{"id": "v17", "role": "main", "spoiler": 0}], "traits": []}],
                "release": [{"id": "r1", "title": "Fixture Edition", "released": "2024-01-01",
                             "languages": [{"lang": "en", "main": True}], "platforms": ["win"]}]}
        route.fulfill(json={"results": rows.get(resource, []), "more": False})
    elif url.startswith(BASE + "/"):
        route.continue_()
    else:
        route.abort()


with sync_playwright() as pw, smoke_browser(pw) as browser:
    page = browser.new_page(viewport={"width": 390, "height": 844})
    page.set_default_timeout(15000)
    page.route("**/*", api_fixture)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if "[vndbest] unhandled error" in message.text else None)
    page.add_init_script("""localStorage.setItem('vndb_local_favorites', JSON.stringify([
        {type:'vn',id:'v17',title:'Fixture VN'}]))""")
    page.goto(BASE + "/#/settings", wait_until="domcontentloaded")
    root = page.locator(".settings-root:not(.ion-page-hidden)")
    rows = root.locator(".settings-sections .settings-row")
    rows.first.click()
    page.wait_for_url("**/#/settings/appearance")
    appearance = page.locator(".appearance")
    appearance.locator(".settings-choices").first.locator("button").last.click()
    page.wait_for_function("document.documentElement.classList.contains('dark')")
    appearance.get_by_text("English", exact=True).click()
    page.wait_for_function("localStorage.getItem('vndb_lang') === 'en'")
    page.go_back()
    page.wait_for_url("**/#/settings")
    expect(appearance).to_be_hidden()
    rows.nth(3).click()
    page.wait_for_url("**/#/settings/navigation")
    page.locator('[data-setting="settings.browser_custom"]').click()
    expect(page.get_by_role("dialog")).to_be_visible()
    page.get_by_role("dialog").locator("button").nth(1).click()
    expect(page.get_by_role("dialog")).to_be_hidden()
    page.go_back()
    page.wait_for_url("**/#/settings")
    rows.nth(2).click()
    favorite = page.locator(".favorite .open-item")
    favorite.click()
    page.wait_for_url("**/#/vn/v17")
    detail = page.locator(".novel-page:not(.ion-page-hidden)")
    expect(detail).to_contain_text("Fixture Edition", timeout=15000)
    tabs = detail.locator(".detail-tabs button")
    tabs.nth(1).click()
    expect(detail).to_contain_text("Fixture Character")
    for index in (3, 7, 0):
        tabs.nth(index).click()
        expect(tabs.nth(index)).to_have_attribute("aria-pressed", "true")
    page.go_back()
    page.wait_for_url("**/#/settings/favorites")
    expect(favorite).to_be_visible()
    page.set_viewport_size({"width": 1180, "height": 820})
    favorite.click()
    page.wait_for_url("**/#/settings/favorites?preview=v17")
    expect(page.locator(".detail-pane")).to_contain_text("Fixture VN", timeout=15000)
    expect(favorite).to_be_visible()
    page.go_back()
    expect(page.locator(".detail-pane")).to_have_count(0)
    page.set_viewport_size({"width": 844, "height": 390})
    page.goto(BASE + "/?layout=landscape#/browse/vn?q=Fixture", wait_until="domcontentloaded")
    assert not errors, errors
    search = page.locator(".page-wide:not(.ion-page-hidden)")
    expect(search).to_contain_text("Fixture VN", timeout=15000)
    page.evaluate("""async () => {
        const content = document.querySelector('.page-wide:not(.ion-page-hidden) ion-content')
        await content.scrollToBottom(0)
    }""")
    search.locator('[role="alert"] button').click()
    expect(search).to_contain_text("Second work", timeout=15000)
    expect(search).to_contain_text("Fixture VN")
    assert [request["page"] for request in search_requests] == [1, 2, 2]
    assert search_requests[1] == search_requests[2]
    assert search_requests[0]["filters"] == search_requests[1]["filters"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    card = search.get_by_role("link", name="Fixture VN", exact=True)
    card.click(button="right")
    menu = page.get_by_role("dialog", name="Fixture VN")
    expect(menu).to_be_visible()
    page.keyboard.press("Escape")
    expect(menu).to_have_count(0)
    card.click(button="right")
    expect(menu).to_be_visible()
    page.go_back()
    expect(menu).to_have_count(0)
    expect(card).to_be_visible()
    card.click(button="right")
    menu.locator('a[href*="compare"]').click()
    page.wait_for_url("**#/compare")
    page.go_back()
    expect(card).to_be_visible()
    assert not page.evaluate("history.state?.vndbestOverlay")
    page.goto(BASE + "/?direct=1#/character/c1")
    page.locator(".app-header button").first.click()
    page.wait_for_url("**#/browse/characters")
    results = page.locator(".ion-page:not(.ion-page-hidden) .result-grid")
    expect(results).to_contain_text("Introduction")
    expect(results).not_to_contain_text("Secret ending")
    results.get_by_role("link").first.press("Enter")
    page.wait_for_url("**#/character/c1")
    assert not errors, errors
    page.goto(BASE + "/?favorite=1#/trait/i1")
    favorite_term = page.locator(".app-header button[aria-pressed]")
    expect(favorite_term).to_have_attribute("aria-pressed", "false")
    favorite_term.click()
    expect(favorite_term).to_have_attribute("aria-pressed", "true")
    page.goto(BASE + "/?favorite=2#/settings/favorites")
    expect(page.locator(".favorite .open-item").filter(has_text="Blue Hair")).to_be_visible()
    assert not errors, errors
    print("Navigation, settings, tabs, split preview and landscape search passed")
