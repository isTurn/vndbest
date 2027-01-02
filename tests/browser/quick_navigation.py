"""Hold a real outlet commit to reproduce back during page registration."""
import re
from playwright.sync_api import expect


def check_quick_navigation(browser, base, fixture):
    for reduced in [False, True]:
        context = browser.new_context(viewport={'width': 390, 'height': 844})
        page = context.new_page()
        page.set_default_timeout(12000)
        page.route('**/*', fixture)
        page.add_init_script("localStorage.vndb_lang='en';localStorage.vndbest_display_v1=JSON.stringify({reduce:" + str(reduced).lower() + "})")
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(base + '/#/', wait_until='domcontentloaded')
        page.wait_for_function("!!document.querySelector('#app').__vue_app__")
        # The initial root path equals START_LOCATION.path. It still needs to
        # settle without waiting for a transition event that may never fire.
        page.evaluate("() => document.querySelector('#app').__vue_app__.config.globalProperties.$router.push('/library')")
        expect(page.get_by_role('button', name='Search', exact=True).last).to_have_attribute('aria-current', 'page')
        if not reduced:
            # Exercise the real Ionic style writer, which accepts CSS property
            # names in beforeStyles. Camel-case keys silently fail here.
            page.evaluate("""() => {
                window.__motionStyles = [];
                window.__motionObserver = new MutationObserver(records => {
                    for (const {target} of records) if (target.classList?.contains('novel-page')) {
                        window.__motionStyles.push({willChange:target.style.willChange,zIndex:target.style.zIndex,
                            leavingZIndex:document.querySelector('ion-router-outlet > .ion-page:not(.ion-page-hidden):not(.novel-page)')?.style.zIndex});
                    }
                });
                window.__motionObserver.observe(document.querySelector('ion-router-outlet'), {subtree:true,attributes:true,attributeFilter:['style']});
                return document.querySelector('#app').__vue_app__.config.globalProperties.$router.push('/vn/v298');
            }""")
            novel = page.locator('.novel-page:not(.ion-page-hidden)')
            expect(novel).to_contain_text('Performance fixture v298')
            page.wait_for_function("window.__motionStyles.some(s => s.willChange === 'transform, opacity' && s.zIndex === '101' && s.leavingZIndex === '100')")
            page.wait_for_function("document.querySelector('.novel-page').style.willChange === '' && document.querySelector('.novel-page').style.transform === ''")
            page.evaluate('window.__motionObserver.disconnect()')
            page.go_back()
            page.wait_for_url('**/#/library')
            expect(novel).to_have_count(0)
        page.evaluate("""async () => {
          const router = document.querySelector('#app').__vue_app__.config.globalProperties.$router;
          const remove = router.beforeEach(to => to.path === '/vn/v99999' ? false : undefined);
          await router.push('/vn/v99999');
          remove();
          if (router.currentRoute.value.path !== '/library') throw Error('Cancelled route committed');
          const failed = router.beforeEach(to => { if (to.path === '/vn/v99998') throw Error('test navigation failure'); });
          try { await router.push('/vn/v99998'); } catch (_) {}
          failed();
          await router.replace('/library?navigation=one');
          await router.replace('/library?navigation=two');
          await router.replace('/library');
          const outlet = document.querySelector('ion-router-outlet');
          const commit = outlet.commit.bind(outlet);
          outlet.commit = async (enter, leave, options) => {
            if (window.__holdNextOutletCommit || (enter.classList.contains('novel-page') && options.direction === 'forward')) {
              window.__holdNextOutletCommit = false;
              await new Promise(resolve => { window.__releaseNavigationCommit = resolve; });
            }
            return commit(enter, leave, options);
          };
        }""")
        for index in range(10):
            vn_id = 'v' + str(300 + index)
            page.evaluate("path => document.querySelector('#app').__vue_app__.config.globalProperties.$router.push(path)", '/vn/' + vn_id)
            page.wait_for_function("typeof window.__releaseNavigationCommit === 'function'")
            visible = page.locator('.novel-page:not(.ion-page-hidden)')
            expect(visible).to_contain_text('Performance fixture ' + vn_id)
            # The incoming page has data but is still invisible to Ionic. This
            # is the exact early-return window that previously lost the back.
            expect(visible).to_have_class(re.compile(r'.*ion-page-invisible.*'))
            page.go_back()
            page.wait_for_url('**/#/library')
            page.evaluate("() => { window.__releaseNavigationCommit(); delete window.__releaseNavigationCommit; }")
            expect(visible).to_have_count(0)
            expect(page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)')).to_have_count(1)
            expect(page.locator('.ion-page:not(.ion-page-hidden) .search-field').first).to_be_visible()
        page.evaluate("() => document.querySelector('#app').__vue_app__.config.globalProperties.$router.push('/settings')")
        settings = page.locator('.settings-page:not(.ion-page-hidden)')
        expect(settings).to_be_visible()
        for index in range(10):
            page.evaluate("""() => {
                window.__holdNextOutletCommit = true;
                return document.querySelector('#app').__vue_app__.config.globalProperties.$router.push('/library');
            }""")
            page.wait_for_function("typeof window.__releaseNavigationCommit === 'function'")
            # This time the target page already exists and remains hidden while
            # its commit is held. A single visible old page is not completion.
            expect(settings).to_be_visible()
            page.go_back()
            page.wait_for_url('**/#/settings')
            page.evaluate("() => { window.__releaseNavigationCommit(); delete window.__releaseNavigationCommit; }")
            page.wait_for_function("document.querySelector('#app').__vue_app__.config.globalProperties.$router.currentRoute.value.path === '/settings'")
            expect(settings).to_be_visible()
            expect(page.locator('ion-router-outlet > .ion-page:not(.ion-page-hidden)')).to_have_count(1)
        assert not errors, errors
        context.close()
    print('Immediate back during held Ionic commits passed 10 new-page and 10 cached-page rounds each with default and reduced animations; initial, query, cancelled and failed routes remained usable')
