"""生成 README 引用的界面截图。

用法：
    python scripts/screenshots/screenshot-readme.py                  # 全部页面
    python scripts/screenshots/screenshot-readme.py records calendar # 只跑指定页
    python scripts/screenshots/screenshot-readme.py --png-only       # 预览到 .shots/
    python scripts/screenshots/screenshot-readme.py --publish        # 将已检查的预览转换为 JPEG

前置：先起 dev server（默认 http://127.0.0.1:5188，可用环境变量 SHOT_BASE 覆盖），
并装好 Playwright 与 chromium：

    npm run dev -- --host 127.0.0.1 --port 5188 --strictPort
    pip install playwright==1.60.0 Pillow && playwright install chromium

脚本在隔离的浏览器环境生成示例收藏、游玩记录、关注及提醒数据。
部分页面包含 VNDB 实时数据，发布前请检查图片内容。
    .shots/<name>.png            手机 430x932 @3x、平板 1280x824 @2x
    docs/screenshots/<name>.jpg  手机宽 860、平板宽 1920、quality 86

默认同时打开 3 个独立浏览器上下文，遇到限流可调低 SHOT_CONCURRENCY。

为什么要等封面：ion-img 加载完成后才会去掉 opacity-0，直接 sleep 会截到占位图。
"""
import asyncio
import io
import json
import os
import sys
import time

from playwright.async_api import async_playwright

BASE = os.environ.get('SHOT_BASE', 'http://127.0.0.1:5188')
CONCURRENCY = max(1, int(os.environ.get('SHOT_CONCURRENCY', '3')))
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
TMP = os.path.join(ROOT, '.shots')
OUT = os.path.join(ROOT, 'docs', 'screenshots')
SEED_FILE = os.path.join(HERE, 'screenshot-seed.json')

# 430x932 是主流大屏手机的逻辑视口，也是 docs/screenshots/README.md 约定的尺寸
VIEWPORT = {'width': 430, 'height': 932}
TABLET = {'width': 1280, 'height': 824}
SCALE = 3
JPEG_QUALITY = 86
JPEG_WIDTH = 860

# 全局搜索用的关键词，同时进搜索历史
SEARCH_KEYWORD = '幸福噩梦'

# 截图清单。
#   name    产物名
#   route   哈希路由
#   sel     等待该选择器出现（骨架屏结束）
#   delay   再等多久让封面 / 布局稳定（毫秒，只在必要处给大值）
#   action  截图前的交互（见 do_action）
#   scroll  截图前的滚动目标：('card', 文字) 滚到卡片顶部 / ('view', 文字) 滚到元素可见
SHOTS = [
    ('home', '/#/', '.page-container', 1500, None, None),
    ('vn-detail', '/#/vn/v10957', '.tab-section .filter-row', 500, None, None),
    ('character-detail', '/#/character/c6487', '.character-info-actions', 1200, None, None),
    ('character-traits', '/#/character/c6487', '.character-info-actions', 600, 'traits', None),
    ('character-dark', '/#/character/c6487', '.character-info-actions', 600, 'traits', None),
    ('reading', '/#/character/c6487', '.character-info-actions', 600, 'reading', None),
    ('tablet', '/#/list?preview=v2002', '.detail-pane .filter-row', 900, None, None),
    ('filters', '/#/browse/vn', '.filter-actions', 600, 'filters', None),
    ('journal', '/#/vn/v2002', '.journal-btn', 500, 'journal', None),
    ('recap', '/#/records', '.review', 500, 'recap', None),
    ('goals', '/#/records', '.review', 500, 'goals', None),
    ('restore', '/#/backup', '.export-card', 600, 'restore', ('.preview', '恢复预览')),
    ('release-detail', '/#/release/r47516', '.page-container', 1200, None, None),
    ('release-list', '/#/browse/releases', '.page-container', 1500, None, None),
    ('list', '/#/list', '.source-tabs', 800, None, None),
    ('translations', '/#/translations', 'article.release', 800, 'official', None),
    ('compare', '/#/compare', 'main.compare', 1000, None, None),
    ('merge', '/#/merge', 'main', 500, 'preview-merge', None),
    ('preferences', '/#/preferences', '.tool-panel', 500, None, None),
    ('search-history', '/#/library', '.page-container', 800, None, None),
    ('search', '/#/library', '.page-container', 600, 'fill-search', None),
    ('settings', '/#/settings', '.page-container', 800, None, None),
    ('cross-search', '/#/vn/v10957', '.page-container', 1500, 'expand-cross',
     ('button', '跨站搜索')),
    ('records', '/#/records', '.heat', 1200, None, ('.report-card:has(.stats-grid)', '年度报告')),
    ('records-heat', '/#/records', '.heat', 1200, 'metadata', ('.report-card:has(.heat)', '热力图')),
    ('period', '/#/records', '.heat', 600, 'period', None),
    ('discover', '/#/discover', '.page-container', 1800, None, None),
    ('calendar', '/#/calendar', '.page-container', 1500, None, None),
    ('following', '/#/following', '.page-container', 1200, None, None),
    ('backup', '/#/backup', 'main', 800, None, None),
    ('offline', '/#/offline', 'main', 800, 'offline-edit', None),
]

NAMES = [s[0] for s in SHOTS]


def load_vns():
    with io.open(SEED_FILE, encoding='utf-8') as fh:
        vns = json.load(fh)
    # 列表页用缩略图（cv.t），原图（cv）在手机视口下既慢又容易被 WebView 拦
    for vn in vns:
        vn['image'] = vn['image'].replace('/cv/', '/cv.t/')
    return vns


def build_seed(vns):
    def fav(vn, idx):
        return {
            'id': vn['id'], 'type': 'vn', 'title': vn['title'], 'subtitle': vn['title'],
            'image': vn['image'],
            'extra': {
                'vn': {
                    'title': vn['title'], 'id': vn['id'], 'released': vn['released'],
                    'rating': vn['rating'],
                    'image': {'url': vn['image'], 'thumbnail': vn['image']},
                },
                'rating': vn['rating'], 'released': vn['released'],
                'collection': {
                    'vote': 92 - idx if idx < 22 else None, 'notes': '', 'started': None,
                    'finished': None, 'lastmod': int(time.time()) - idx,
                    'labelIds': [2 if idx < 22 else [1, 3, 5][idx % 3]],
                },
            },
            'createdAt': f'2026-0{1 + idx % 9}-1{idx % 9}T10:00:00.000Z',
        }

    favorites = [fav(vn, i) for i, vn in enumerate(vns)]

    # 游玩记录：前 22 部当作本年度通关，每条路线都要有 score 字段、每天都要有 note，
    # 否则 src/composables/usePlayLog.js 会直接抛 "Invalid play log"
    books = {}
    for i, vn in enumerate(vns[:22]):
        month = 1 + (i * 12 // 22)
        day = 3 + (i * 7) % 24
        days = {}
        for d in range(4):
            dd = day - d
            if dd >= 1:
                days[f'2026-{month:02d}-{dd:02d}'] = {'ms': 3600000 * (1 + (i + d) % 4), 'note': ''}
        books[vn['id']] = {
            'title': vn['title'], 'updated': int(time.time() * 1000),
            'finished': f'2026-{month:02d}-{day:02d}',
            'routes': [
                {'name': 'True Route', 'done': True, 'note': '', 'score': None},
                {'name': 'Side Route', 'done': True, 'note': '', 'score': None},
            ],
            'days': days,
        }

    reminders = [
        {'id': 'v2002', 'kind': 'anniversary', 'title': 'STEINS;GATE', 'date': '2026-12-20'},
        {'id': 'v7771', 'kind': 'anniversary', 'title': 'WHITE ALBUM2', 'date': '2026-12-24'},
        {'id': 'v92', 'kind': 'anniversary', 'title': 'Muv-Luv Alternative', 'date': '2026-12-28'},
    ]

    saved = [
        {'id': 's1', 'name': '高分未通关', 'type': 'vn',
         'filters': {'rating': [80, 100], 'tags': [], 'length': [], 'released': [],
                     'lang': 'all', 'exclude': []}},
        {'id': 's2', 'name': '2026 新作', 'type': 'releases',
         'filters': {'released': ['2026-01-01', '2026-12-31'], 'lang': 'all', 'platforms': []}},
    ]

    follow = {'guest': {
        'targets': [
            {'id': 'p10', 'type': 'producer', 'title': 'Nitroplus', 'manual': True},
            {'id': 's82', 'type': 'staff', 'title': 'Urobuchi Gen', 'manual': True},
        ],
        'events': [
            {'id': 'v2002', 'title': 'STEINS;GATE', 'released': '2009-10-15', 'read': False,
             'time': int(time.time() * 1000), 'languages': ['ja'], 'official': True,
             'links': [{'id': 'p10', 'roles': ['developer']}]},
            {'id': 'v30925', 'title': 'Ooe', 'released': '2025-06-27', 'read': True,
             'time': int(time.time() * 1000) - 86400000, 'languages': ['ja'], 'official': True,
             'links': [{'id': 's82', 'roles': ['scenario']}]},
        ],
        'wishlist': False, 'exclusions': [], 'script': 'all', 'source': 'all',
        'lastCheck': int(time.time() * 1000),
    }}

    recent = [
        {'id': vn['id'], 'type': 'vn', 'title': vn['title'], 'image': vn['image'],
         'time': int(time.time() * 1000) - i * 60000}
        for i, vn in enumerate(vns[:8])
    ]

    # vndb_lang 只能写 zh / en / ja —— src/i18n/index.js 直接拿它当 locale，
    # 写 zh-Hans 之类会回落英文。
    # 示例只使用本地收藏和日志。按页面复制后再切换主题与演示状态。
    year = str(time.localtime().tm_year)
    for book in books.values():
        book['finished'] = year + book['finished'][4:]
        book['days'] = {year + day[4:]: entry for day, entry in book['days'].items()}
        for route in book['routes']:
            route['finishedAt'] = int(time.mktime(time.strptime(book['finished'], '%Y-%m-%d'))) * 1000
    return {
        'vndb_lang': 'zh',
        'vndbest_play_goals:scope:production:device': {year: [
            {'name': '年度通关计划', 'metric': 'finished', 'month': 0, 'target': 30},
            {'name': '每月阅读', 'metric': 'hours', 'month': 12, 'target': 36},
        ]},
        'vndb_theme': 'light',
        'vndb_local_favorites:scope:production:device': favorites,
        'vndbest_picks:scope:production:device': {
            'compare': ['v2002', 'v4'], 'skip': [], 'like': [], 'avoid': [],
        },
        'vndb_play_log': {'books': books, 'timer': None},
        'vndbest_calendar_reminders': reminders,
        'vndb_saved_searches': saved,
        'vndbest_following_v1': follow,
        'vndb_search_history': [
            SEARCH_KEYWORD, 'STEINS;GATE', 'WHITE ALBUM2', '村正', '樱之诗', 'Muv-Luv',
        ],
        'vndb_recent_views': recent,
        'vndb_title_lang_priority': ['zh-Hans', 'zh-Hant', 'ja', 'en'],
        'vndbest_auto_backup': '1',
    }


SEED_JS = (
    "seed => { localStorage.clear();"
    " for (const [k, v] of Object.entries(seed))"
    " localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }"
)

SETTLE_JS = """() => {
  // Ionic 的页面入场动画会给 .ion-page 加 opacity/transform 过渡，
  // 截早了会得到半透明的一屏。这里等动画结束并强制归位。
  document.querySelectorAll('.ion-page').forEach(p => {
    p.style.transition = 'none';
    p.style.opacity = '1';
    p.style.transform = 'none';
    p.classList.remove('ion-page-invisible');
  });
  document.querySelectorAll('ion-router-outlet > *').forEach(p => {
    p.style.animation = 'none';
    p.style.transition = 'none';
    p.style.opacity = '1';
    p.style.transform = 'none';
  });
  document.querySelectorAll('ion-content').forEach(c => {
    const s = c.shadowRoot && c.shadowRoot.querySelector('.inner-scroll');
    if (s) s.style.scrollBehavior = 'auto';
  });
  return true;
}"""


async def wait_covers(page, timeout=7000):
    """只等待视口内的图片，避免未触发的懒加载阻塞截图。"""
    try:
        await page.wait_for_function(
            """() => [...document.querySelectorAll('ion-img.opacity-0, img')].every(img => {
                const box = img.getBoundingClientRect();
                const image = img.shadowRoot?.querySelector('img') || img;
                return !box.width || box.bottom <= 0 || box.top >= innerHeight || image.complete;
            })""",
            timeout=timeout,
        )
    except Exception:
        print('    ! cover timeout')


async def wait_loaded(page, timeout=25000):
    """等骨架屏消失。详情页在 loading 为真时渲染 .animate-pulse 占位块，
    截太早会拿到一整屏灰块。"""
    await page.wait_for_selector('.animate-pulse, .sk, main p[role=status]:not(:empty)',
                                 state='hidden', timeout=timeout)


async def settle(page, ms=350):
    """等入场动画收敛，再给布局一点时间。"""
    await page.evaluate(SETTLE_JS)
    await page.wait_for_timeout(ms)
    await page.evaluate(SETTLE_JS)


async def prepare_reading(page):
    """用本地双语示例展示逐段对照，避免调用翻译服务。"""
    original = ['Kurisu is a neuroscience researcher at an American university.',
                'She speaks English fluently and published her first paper at the age of eighteen.']
    translation = ['红莉栖在美国的一所大学从事神经科学研究。',
                   '她能说一口流利的英语，十八岁时就发表了第一篇论文。']

    async def description(route):
        response = await route.fetch()
        data = await response.json()
        for character in data['results']:
            if character['id'] == 'c6487':
                character['description'] = '\n\n'.join(original)
        await route.fulfill(response=response, json=data)

    async def translate(route):
        message = {'content': '\n\n'.join(translation)}
        await route.fulfill(json={'choices':[{'message': message}]})

    await page.route('**/api/vndb/character', description)
    await page.route('**/v1/translate', translate)


async def prepare_merge(page, seed):
    """只在隔离的截图上下文提供示例差异，所有账号请求在本地响应。"""
    favorites = seed['vndb_local_favorites:scope:production:device'][1:6]
    seed.update(vndb_user_id='u123', vndb_api_token='screenshot')
    seed['vndb_local_favorites:scope:production:u123'] = favorites
    rows = [{'id': item['id'], 'vn': item['extra']['vn'], 'labels': [{'id': 2}],
             'vote': 85 - i, 'notes': '完成全部路线' if not i else '',
             'finished': '2026-05-12' if not i else None}
            for i, item in enumerate(favorites)]

    async def respond(route):
        path = route.request.url.split('?')[0].split('/')[-1]
        if path == 'authinfo':
            await route.fulfill(json={'id': 'u123', 'permissions': ['listread']})
        else:
            await route.fulfill(json={'results': rows if path == 'ulist' else [], 'more': False})

    await page.route('**/api/vndb/**', respond)


async def do_action(page, action):
    """截图前的交互。返回是否成功。"""
    if action == 'traits':
        await page.locator('.character-info-actions button').last.click()
        await page.locator('.trait-option').first.wait_for()
        if await page.locator('html').evaluate("el => el.classList.contains('dark')"):
            await page.locator('.character-traits').evaluate('el => el.scrollTop = 390')
        return True
    if action == 'reading':
        await page.locator('.character-info-actions button').first.click()
        await page.get_by_role('button', name='翻译简介', exact=True).click()
        await page.get_by_role('button', name='对照', exact=True).click()
        await page.locator('.description-compare').first.wait_for()
        return True
    if action == 'filters':
        await page.locator('.filter-actions button').first.click()
        await page.get_by_role('button', name='选择标签').click()
        choices = page.locator('.ui-filter-list button[aria-pressed]')
        await choices.nth(0).click()
        await choices.nth(2).click()
        return True
    if action == 'journal':
        await page.locator('.journal-btn').click()
        await page.locator('.journal .route-fields summary').last.click()
        return True
    if action == 'recap':
        await page.locator('.review button').first.click()
        await page.locator('.slides').wait_for()
        return True
    if action == 'goals':
        await page.locator('.review summary').first.click()
        await page.locator('.review summary').last.click()
        return True
    if action == 'restore':
        data = await page.evaluate('''async () => {
            const { exportDeviceSharedBackup } = await import('/src/utils/backup/backup.js');
            return JSON.parse(exportDeviceSharedBackup());
        }''')
        data['values']['vndb_play_log']['books']['v10957'] = {'title': 'HAPYMAHER', 'days': {}, 'routes': []}
        await page.locator('input[type=file]').first.set_input_files({
            'name':'demo.json', 'mimeType':'application/json', 'buffer':json.dumps(data).encode()
        })
        await page.locator('.preview .choice').first.wait_for()
        await page.wait_for_timeout(2800)
        return True
    if action == 'preview-merge':
        await page.get_by_text('检查差异', exact=True).click()
        await page.locator('fieldset summary').first.click()
        await page.locator('fieldset input[type=radio]').first.check()
        return True
    if action == 'metadata':
        await page.get_by_role('button', name='补全全部缺失资料').click()
        await page.get_by_role('button', name='清除已缓存的偏好资料').wait_for()
        await page.locator('.report-card h4 + button').first.wait_for(state='hidden', timeout=30000)
        return True
    if action == 'period':
        await page.get_by_text('月报、季报与自定义统计', exact=True).click()
        await page.get_by_text('本季度', exact=True).click()
        return True
    if action == 'offline-edit':
        await page.locator('main summary').filter(has_text='STEINS;GATE').first.click()
        return True
    if action == 'official':
        await page.get_by_role('button', name='筛选', exact=True).click()
        await page.get_by_label('来源', exact=True).select_option('official')
        await page.locator('article.release').first.wait_for()
        return True
    if action == 'fill-search':
        # 输入后 useGlobalSearch 会按类型并发拉取；等结果分组真正渲染出来
        await page.fill('input[type="text"]', SEARCH_KEYWORD)
        await page.wait_for_selector('.page-container .result-grid > section button', timeout=30000)
        await page.wait_for_selector('h3 svg[aria-label]', state='hidden', timeout=30000)
        return True
    if action == 'expand-cross':
        await page.get_by_role('button').filter(has_text='跨站搜索').first.click()
        await page.wait_for_timeout(350)
        return True
    print(f'    ! unknown action: {action}')
    return False


async def do_scroll(page, scroll):
    """滚动到目标位置。scroll = ('card', 文字) 或 ('view', 文字)。"""
    mode, needle = scroll
    # 滚动踩过的坑（全部实测）：
    # 1) 直接给 ion-content 赋 scrollTop，会被 Ionic 的路由滚动管理复位（600ms 归 0）；
    # 2) scrollIntoView 会被 ion-router-outlet 里保留的隐藏页干扰；
    # 3) 滚轮在 is_mobile 上下文里不生效；
    # 4) 页面里有 3 个 .ion-page（外层壳、outlet 保留的上一页、当前页），按下标取不可靠。
    # 可靠做法：用只存在于当前页的元素（如 .heat）反查它自己的 ion-content，
    # 再用 Ionic 官方 scrollToPoint 精确滚到该元素顶部。
    moved = await page.evaluate(
        """async ([anchor, label]) => {
          let target = anchor === 'button'
            ? [...document.querySelectorAll('button')].find(b => b.textContent.includes(label))
            : document.querySelector(anchor);
          if (!target) {
            target = [...document.querySelectorAll('h3, span, div')]
              .find(n => n.children.length === 0 && n.textContent.trim() === label);
          }
          if (!target) return {ok: false, reason: 'anchor not found'};
          const content = target.closest('ion-content');
          if (!content || !content.scrollToPoint) return {ok: false, reason: 'no scrollToPoint'};
          const el = await content.getScrollElement();
          const delta = target.getBoundingClientRect().top - el.getBoundingClientRect().top;
          const y = Math.max(0, el.scrollTop + delta - 12);
          await content.scrollToPoint(0, y, 0);
          await new Promise(r => setTimeout(r, 400));
          return {ok: true, before: el.scrollTop, after: (await content.getScrollElement()).scrollTop,
                  y};
        }""",
        [scroll[0], needle],
    )
    if not moved.get('ok'):
        print(f'    ! scroll failed for {needle}: {moved.get("reason")}')
    elif not moved.get('after'):
        print(f'    ! scroll had no effect for {needle} (target y={moved.get("y")})')


async def grab(browser, seed, shot):
    """在独立 context 里截一页。每页独立 context 才能并发且互不污染。"""
    name, route, sel, delay, action, scroll = shot
    tablet = name == 'tablet'
    theme = 'dark' if name == 'character-dark' else 'light'
    ctx = await browser.new_context(viewport=TABLET if tablet else VIEWPORT,
                                    device_scale_factor=2 if tablet else SCALE,
                                    is_mobile=True, has_touch=True, locale='zh-CN',
                                    color_scheme=theme)
    page = await ctx.new_page()
    await page.route_web_socket('**/*', lambda ws: None)
    await page.route('https://api.github.com/**', lambda route: route.fulfill(status=404))
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    try:
        # 空白同源页面可在应用初始化之前写入示例数据，避免首页重复请求。
        await page.route('**/seed.html', lambda route: route.fulfill(content_type='text/html', body='<html></html>'))
        await page.goto(BASE + '/seed.html')
        seed = dict(seed, vndb_theme=theme)
        if name in ('journal', 'home'):
            seed = json.loads(json.dumps(seed))
            entry = seed['vndb_local_favorites:scope:production:device'][1]
            entry['extra']['collection']['labelIds'] = [1]
            entry['extra']['vn']['length_minutes'] = 2340
            book = seed['vndb_play_log']['books']['v2002']
            book.update(finished=None, updated=int(time.time() * 1000) + 1,
                        info={'route': '红莉栖路线', 'progress': 64},
                        routes=[{'name': '共通路线', 'done': True, 'note': '', 'score': 9, 'ms': 21600000},
                                {'name':'红莉栖路线', 'done':False, 'progress':28, 'note':'', 'score':None, 'ms':14400000}])
            book['days'] = {time.strftime('%Y-%m-%d'): {'ms': 36000000, 'note': ''}}
        if name == 'reading':
            await prepare_reading(page)
        if name == 'merge':
            await prepare_merge(page, seed)
        await page.evaluate(SEED_JS, seed)
        if name == 'offline':
            await page.evaluate("""async () => {
              const { downloadBook } = await import('/src/utils/storage/offline.js');
              localStorage.vndbest_options_v1 = JSON.stringify({characters:false, releases:false, covers:false});
              await downloadBook('v2002', {environment:'production', check(){}, progress(){},
                signal:new AbortController().signal});
            }""")
        await page.goto(BASE + route, wait_until='domcontentloaded')
        await page.wait_for_selector(sel, timeout=25000)
        await page.wait_for_timeout(delay)
        await wait_loaded(page)
        if action:
            await do_action(page, action)
        if scroll:
            await do_scroll(page, scroll)
        await wait_covers(page)
        await settle(page)
        if errors:
            raise RuntimeError(f'{name}: {errors}')
        if 'NaN' in await page.locator('body').inner_text():
            raise ValueError(f'{name}: invalid number in screenshot')
        path = os.path.join(TMP, f'{name}.png')
        await page.screenshot(path=path, full_page=False)
        print(f'  {name}.png  {os.path.getsize(path) // 1024} KB')
    finally:
        await ctx.close()


def to_jpeg(png_path, jpg_path):
    from PIL import Image
    with Image.open(png_path) as im:
        width = 1920 if im.width > im.height else JPEG_WIDTH
        im = im.convert('RGB').resize((width, round(width * im.height / im.width)),
                                      Image.LANCZOS)
        im.save(jpg_path, 'JPEG', quality=JPEG_QUALITY, optimize=True, progressive=True)
    return os.path.getsize(jpg_path)


async def run(only, seed, png_only):
    os.makedirs(TMP, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as pw:
        proxy = os.environ.get('SHOT_PROXY')
        browser = await pw.chromium.launch(proxy={'server': proxy, 'bypass': '127.0.0.1,localhost'} if proxy else None)
        sem = asyncio.Semaphore(CONCURRENCY)

        async def guarded(shot):
            async with sem:
                await grab(browser, seed, shot)

        results = await asyncio.gather(*(guarded(s) for s in only), return_exceptions=True)
        await browser.close()
        failures = [(shot[0], error) for shot, error in zip(only, results) if isinstance(error, Exception)]
        for name, error in failures:
            print(f'Failed {name}: {error}')
        if failures:
            return 1

    if png_only:
        print(f'PNG written to {TMP}/')
        return 0

    return publish(only)


def publish(only):
    missing = [name for name, *_ in only if not os.path.isfile(os.path.join(TMP, name + '.png'))]
    if missing:
        raise FileNotFoundError('Generate previews first: ' + ', '.join(missing))
    print('converting to JPEG:')
    for shot in only:
        png = os.path.join(TMP, f'{shot[0]}.png')
        if not os.path.exists(png):
            continue
        jpg = os.path.join(OUT, f'{shot[0]}.jpg')
        print(f'  {shot[0]}.jpg  {to_jpeg(png, jpg) // 1024} KB')
    return 0


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    png_only = '--png-only' in sys.argv
    unknown = [a for a in args if a not in NAMES]
    if unknown:
        print(f'unknown page: {", ".join(unknown)} (known: {", ".join(NAMES)})')
        return 1
    only = [s for s in SHOTS if not args or s[0] in args]
    if '--publish' in sys.argv:
        return publish(only)
    seed = build_seed(load_vns())
    return asyncio.run(run(only, seed, png_only))


if __name__ == '__main__':
    sys.exit(main())
