"""生成 README 里引用的界面截图。

用法：
    python scripts/screenshot-readme.py                  # 全部页面
    python scripts/screenshot-readme.py records calendar # 只跑指定页
    python scripts/screenshot-readme.py --png-only       # 只留在 .shots/，不写 docs/screenshots

前置：先起 dev server（默认 http://127.0.0.1:5188，可用环境变量 SHOT_BASE 覆盖），
并装好 Playwright 与 chromium：

    npm run dev -- --host 127.0.0.1 --port 5188 --strictPort
    pip install playwright && playwright install chromium

脚本会向 localStorage 播种一批固定的收藏 / 游玩记录 / 关注 / 提醒数据（来自
scripts/screenshot-seed.json），保证每次截图内容一致。产物：
    .shots/<name>.png          430x932 @3x 原图（不入库）
    docs/screenshots/<name>.jpg  860 宽、quality 86（入库）

为什么要等封面：ion-img 加载完成后才会去掉 opacity-0，直接 sleep 会截到占位图。
"""
import io
import json
import os
import sys
import time

from playwright.sync_api import sync_playwright

BASE = os.environ.get('SHOT_BASE', 'http://127.0.0.1:5188')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP = os.path.join(ROOT, '.shots')
OUT = os.path.join(ROOT, 'docs', 'screenshots')
SEED_FILE = os.path.join(ROOT, 'scripts', 'screenshot-seed.json')

# 430x932 是主流大屏手机的逻辑视口，也是 docs/screenshots/README.md 约定的尺寸
VIEWPORT = {'width': 430, 'height': 932}
SCALE = 3
JPEG_QUALITY = 86
JPEG_WIDTH = 860

# (名称, 路由, 等待选择器, 额外等待毫秒)
PAGES = [
    ('records', '/#/records', '.heat', 2600),
    ('discover', '/#/discover', '.page-container', 3600),
    ('calendar', '/#/calendar', '.page-container', 3000),
    ('following', '/#/following', '.page-container', 2400),
    ('backup', '/#/backup', 'main', 1800),
    ('offline', '/#/offline', 'main', 1800),
]

# 需要滚动到指定卡片再截的页面：(名称, 路由, 卡片里包含的文字)
SCROLLED = [
    ('records-heat', '/#/records', '热力图'),
    ('records-top', '/#/records', '年度十佳'),
]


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
                    'vote': 70 + (idx % 25), 'notes': '', 'started': None,
                    'finished': None, 'lastmod': int(time.time()), 'labelIds': [2],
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
    # 写 zh-Hans 之类会回落英文
    return {
        'vndb_lang': 'zh',
        'vndb_local_favorites': favorites,
        'vndb_play_log': {'books': books, 'timer': None},
        'vndbest_calendar_reminders': reminders,
        'vndb_saved_searches': saved,
        'vndbest_following_v1': follow,
        'vndb_search_history': ['幸福噩梦', 'STEINS;GATE', 'WHITE ALBUM2', '村正', '樱之诗'],
        'vndb_recent_views': recent,
        'vndb_title_lang_priority': ['zh-Hans', 'zh-Hant', 'ja', 'en'],
        'vndbest_auto_backup': '1',
    }


SEED_JS = (
    "seed => { localStorage.clear();"
    " for (const [k, v] of Object.entries(seed))"
    " localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }"
)


def wait_covers(page):
    """等所有封面加载完（ion-img 加载完会去掉 opacity-0）。"""
    try:
        page.wait_for_function(
            "() => document.querySelectorAll('ion-img').length > 0 && "
            "document.querySelectorAll('ion-img.opacity-0').length === 0",
            timeout=60000,
        )
    except Exception:
        pass  # 没有封面的页面（备份 / 离线空态）本来就没有 ion-img


def scroll_to_card(page, text):
    """把含指定文字的卡片滚到视口顶部。ion-content 的滚动元素要 await 取。"""
    page.evaluate(
        """async (needle) => {
          const area = document.querySelector('ion-content');
          const el = area.getScrollElement ? await area.getScrollElement() : area;
          el.style.scrollBehavior = 'auto';
          const card = [...document.querySelectorAll('.report-card')]
            .find(c => c.textContent.includes(needle));
          if (card) el.scrollTop = card.offsetTop - 12;
        }""",
        text,
    )


def to_jpeg(png_path, jpg_path):
    from PIL import Image
    with Image.open(png_path) as im:
        im = im.convert('RGB').resize((JPEG_WIDTH, int(JPEG_WIDTH * im.height / im.width)), Image.LANCZOS)
        im.save(jpg_path, 'JPEG', quality=JPEG_QUALITY, optimize=True, progressive=True)
    return os.path.getsize(jpg_path)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    png_only = '--png-only' in sys.argv
    known = [p[0] for p in PAGES] + [s[0] for s in SCROLLED]
    only = args or known
    for name in only:
        if name not in known:
            print(f'unknown page: {name} (known: {", ".join(known)})')
            return 1

    os.makedirs(TMP, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    vns = load_vns()
    seed = build_seed(vns)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport=VIEWPORT, device_scale_factor=SCALE,
                                  is_mobile=True, has_touch=True, locale='zh-CN')
        page = ctx.new_page()

        # 播种只在首屏做一次；add_init_script 每次 reload 都会重写，会造成假通过
        page.goto(BASE, wait_until='domcontentloaded')
        page.evaluate(SEED_JS, seed)
        page.wait_for_timeout(600)

        for name, route, sel, delay in PAGES:
            if name not in only:
                continue
            page.goto('about:blank')  # 冷启动：同页改 hash 不会重新加载
            page.goto(BASE + route, wait_until='domcontentloaded')
            try:
                page.wait_for_function("s => !!document.querySelector(s)", arg=sel, timeout=15000)
            except Exception as exc:
                print(f'  ! {name}: selector {sel} not found ({exc.__class__.__name__})')
            page.wait_for_timeout(delay)
            wait_covers(page)
            page.wait_for_timeout(800)
            path = os.path.join(TMP, f'{name}.png')
            page.screenshot(path=path, full_page=False)
            print(f'  {name}.png  {os.path.getsize(path) // 1024} KB')

        for name, route, needle in SCROLLED:
            if name not in only:
                continue
            page.goto('about:blank')
            page.goto(BASE + route, wait_until='domcontentloaded')
            page.wait_for_function("() => !!document.querySelector('.heat')", timeout=15000)
            page.wait_for_timeout(2500)
            wait_covers(page)
            scroll_to_card(page, needle)
            page.wait_for_timeout(900)
            path = os.path.join(TMP, f'{name}.png')
            page.screenshot(path=path, full_page=False)
            print(f'  {name}.png  {os.path.getsize(path) // 1024} KB')

        browser.close()

    if png_only:
        print(f'PNG written to {TMP}/')
        return 0

    print('converting to JPEG:')
    for name in only:
        png = os.path.join(TMP, f'{name}.png')
        if not os.path.exists(png):
            continue
        jpg = os.path.join(OUT, f'{name}.jpg')
        print(f'  {name}.jpg  {to_jpeg(png, jpg) // 1024} KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
