"""Capture the last active smoke-test page before Playwright shuts it down."""
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
import sys


SCREENSHOT = Path('.shots/ci-browser/failure.png')


def last_page(browser):
    return next((page for context in reversed(browser.contexts)
                 for page in reversed(context.pages) if not page.is_closed()), None)


@contextmanager
def capture(browser):
    # Keep the original test exception even when the renderer has crashed.
    try:
        page = last_page(browser)
        if page is not None:
            SCREENSHOT.parent.mkdir(parents=True, exist_ok=True)
        yield page
    except Exception as error:
        print(f'Could not capture failure screenshot: {error}', file=sys.stderr)


@contextmanager
def smoke_browser(playwright):
    browser = playwright.chromium.launch()
    try:
        yield browser
    except Exception:
        with capture(browser) as page:
            if page is not None:
                page.screenshot(path=SCREENSHOT, timeout=5000)
        raise
    finally:
        browser.close()


@asynccontextmanager
async def async_smoke_browser(playwright):
    browser = await playwright.chromium.launch()
    try:
        yield browser
    except Exception:
        with capture(browser) as page:
            if page is not None:
                await page.screenshot(path=SCREENSHOT, timeout=5000)
        raise
    finally:
        await browser.close()
