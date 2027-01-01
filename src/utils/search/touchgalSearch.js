/**
 * TouchGal 站内搜索：内嵌 WebView + 注入脚本
 *
 * 背景：TouchGal 的搜索框是 React 受控组件，站点本身不消费 `?tgq=` 这类深链参数
 * （原用户脚本 VNDB跨站搜索.js 是在 TouchGal 页面内注入 JS 才实现「填入 + 回车」）。
 * 跳到系统浏览器后无法注入脚本，所以这里改用 @capgo/inappbrowser 的内嵌 WebView，
 * WebView 打开后尽早通过 executeScript 注入，脚本自行等待 DOM 和 React 就绪。
 *
 * 注入脚本与用户脚本 v2.9.2 的 TouchGal 分支保持一致：
 * tgOnInputReady（等 React hydrate）→ tgFillAndSubmit（填入 + 校验 + 回车 +
 * 重填重试直至关键词 chip / 搜索请求出现）→ tgApiFallback（调站内搜索 API 渲染浮层）。
 */

import { buildExternalButtonOption, noteBrowserUrl } from '../browser/inAppBrowserTools.js'
import { Capacitor } from '@capacitor/core'
import { InAppBrowser, ToolBarType } from '@capgo/inappbrowser'
import { openSearchBrowserSession } from '../browser/searchBrowserSession.js'

/** TouchGal 搜索页（与用户脚本保持一致） */
const TG_SEARCH_URL = 'https://www.touchgal.pro/search'

/** 当前打开的 TouchGal WebView（同一时间只允许一个，避免叠加） */
let active = null

/** 注入到 TouchGal 页面里执行的脚本（对应用户脚本 511-762 行的 TouchGal 分支） */
function buildInjectCode(keyword) {
  return `(function () {
  var KEYWORD = ${JSON.stringify(String(keyword))};
  var HOST = location.hostname.replace(/^www\\./, '');
  var ORIGIN = location.origin;
  if (HOST !== 'touchgal.pro' || !document.body || !document.documentElement) return;
  /* 站内搜索接口在 /api 下（页面地址是 /search），且必须带 X-Requested-With 头，
     否则站点按 CSRF 拒绝（403），拿到 HTML 解析失败 */
  var API_PATH = '/api/search';
  var INPUT_SEL = 'input[role="combobox"][aria-label="搜索 Galgame"]';
  var REACT_READY_TIMEOUT = 4000;
  var INPUT_SETTLE_MS = 160;
  /* 按回车后观察关键词 chip / 搜索请求的时间；chip 未出现时会重填再按回车 */
  var SEARCH_WATCH_MS = 900;
  var SUBMIT_DEADLINE_MS = 6500;
  /* 预取：脚本一注入就并行查站内搜索 API，比等 React hydrate 再输入快得多 */
  var PREFETCH_PANEL_ID = 'tg-prefetch-panel';

  /* 幂等守卫：同一个关键词搜索成功后不再重复。
     注意不能用一次性全局标记 —— 首次注入可能落在 Cloudflare 挑战页上，
     挑战通过后页面会重新加载并再次注入，那时必须允许继续执行。
     运行标记按「关键词 + 运行令牌」记，换关键词时旧一轮的定时器会被判定过期，
     不会再去打断新搜索。 */
  var DONE_MAP = window.__vndbestTgDone || (window.__vndbestTgDone = {});
  if (DONE_MAP[KEYWORD]) return;
  var PREV_RUN = window.__vndbestTgRun;
  if (PREV_RUN && PREV_RUN.kw === KEYWORD) return;
  var MY_RUN = { kw: KEYWORD, id: String(Math.random()) };
  window.__vndbestTgRun = MY_RUN;

  /* Cloudflare 人机验证页：不设任何标记直接退出，等验证通过后重新注入 */
  try {
    var _t = (document.title || '').toLowerCase();
    var _b = document.body ? (document.body.textContent || '') : '';
    if (_t.indexOf('just a moment') !== -1 || _t.indexOf('attention required') !== -1 ||
        _b.indexOf('Checking your browser') !== -1 || _b.indexOf('Verifying you are human') !== -1 ||
        document.querySelector('#challenge-form, #cf-challenge-running, .cf-browser-verification')) {
      window.__vndbestTgRun = PREV_RUN || null;
      return;
    }
  } catch (e) {}

  /* 本轮已被更新的搜索取代 */
  function stale() {
    return window.__vndbestTgRun !== MY_RUN;
  }

  function finish(ok) {
    if (window.__vndbestTgRun === MY_RUN) window.__vndbestTgRun = null;
    if (ok) DONE_MAP[KEYWORD] = true;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function toast(msg, duration) {
    try {
      var el = document.createElement('div');
      el.setAttribute('style', [
        'position:fixed', 'left:50%', 'top:14px', 'transform:translateX(-50%)',
        'z-index:2147483647', 'max-width:90vw',
        'background:rgba(31,29,38,.94)', 'color:#e8e6ef',
        'border:1px solid #3a3650', 'border-radius:8px',
        'padding:8px 14px', 'font:13px/1.5 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif',
        'box-shadow:0 6px 24px rgba(0,0,0,.35)', 'word-break:break-all',
        'opacity:0', 'transition:opacity .25s'
      ].join(';'));
      el.textContent = msg;
      document.body.appendChild(el);
      requestAnimationFrame(function () { el.style.opacity = '1'; });
      setTimeout(function () {
        el.style.opacity = '0';
        setTimeout(function () { el.remove(); }, 300);
      }, duration || 4000);
    } catch (e) {}
  }

  /* 搜索是否已真正触发：只认「提交之后」发出的 /api/search 主搜索请求，
     不能把脚本自己的预取请求或站点输入防抖后的 /api/search/tag 联想请求算作成功 */
  var started = { ok: false, armedAt: 0 };
  function isApiSearchRequest(name) {
    try {
      var u = new URL(name, ORIGIN);
      return u.origin === ORIGIN && u.pathname === API_PATH;
    } catch (e) { return false; }
  }
  function armSearch() {
    started.armedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }
  function requestAt(entry) {
    if (typeof entry.startTime === 'number') return entry.startTime;
    try { return performance.getEntriesByName(entry.name || '', 'resource').pop().startTime; } catch (e) { return 0; }
  }
  try {
    if (typeof PerformanceObserver !== 'undefined') {
      var po = new PerformanceObserver(function (list) {
        var entries = list.getEntries();
        for (var i = 0; i < entries.length; i++) {
          var entry = entries[i];
          var at = requestAt(entry);
          if (started.armedAt && at >= started.armedAt - 5 &&
              (entry.initiatorType === 'fetch' || entry.initiatorType === 'xmlhttprequest') &&
              isApiSearchRequest(entry.name || '')) {
            started.ok = true;
          }
        }
      });
      po.observe({ type: 'resource', buffered: false });
    }
  } catch (e) {}

  /* 关键词 chip 必须包含本次关键词（多词关键词会被站点拆成多个 chip）：
     站点搜索历史或其他条件 chip 也有「移除」按钮，只查 [aria-label="移除"]
     会把历史 chip 误判成已搜索成功 */
  function hasKeywordChip() {
    var closes = document.querySelectorAll('[aria-label="移除"]');
    if (!closes.length) return false;
    var labels = [];
    for (var i = 0; i < closes.length; i++) {
      var chip = closes[i];
      for (var up = 0; up < 3 && chip; up++) {
        chip = chip.parentElement;
        if (!chip) break;
        var text = (chip.textContent || '').replace(/^排除\s+/, '').trim().toLowerCase();
        if (text) { labels.push(text); break; }
      }
    }
    var all = labels.join(' ');
    if (!all.trim()) return false;
    var tokens = KEYWORD.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return tokens.every(function (t) { return all.indexOf(t) !== -1; });
  }
  function searchStarted() {
    return started.ok || hasKeywordChip();
  }

  /* 结果卡里的封面图有时不加载：多为上一次搜索被打断、或 next/image 懒加载
     没被触发。这里把懒加载改成 eager，并对加载失败的图做一次带参数的重新请求。 */
  function fixImages() {
    try {
      var lazy = document.querySelectorAll('img[loading="lazy"]');
      for (var i = 0; i < lazy.length; i++) lazy[i].setAttribute('loading', 'eager');
      var all = document.querySelectorAll('img');
      for (var j = 0; j < all.length; j++) {
        (function (img) {
          if (img.naturalWidth > 0) return;
          var src = img.getAttribute('src');
          if (!src || src.indexOf('data:') === 0) return;
          function retry() {
            if (img.getAttribute('data-tg-retried')) return;
            img.setAttribute('data-tg-retried', '1');
            var sep = src.indexOf('?') === -1 ? '?' : '&';
            img.setAttribute('src', src + sep + '_tg=' + Date.now());
          }
          img.addEventListener('error', retry);
          /* 注入时已经加载失败（complete 但无尺寸）的图，error 事件不会再来，直接重试 */
          if (img.complete) retry();
        })(all[j]);
      }
    } catch (e) {}
  }

  function hideFallback() {
    var old = document.getElementById('tg-fallback-panel');
    if (old) old.remove();
  }

  /* 预取：脚本一注入就并行请求站内搜索 API，不必等 React hydrate 完成 */
  var PREFETCH = { started: false, done: false, games: null, error: false };
  var panelWanted = false;

  /* TouchGal 把输入框按空白拆成多个关键词 chip 再搜（每个 chip 独立匹配标题/别名），
     预取必须用同样语义，否则整串当成一个 chip 只会命中带副标题的个别版本 */
  var KEYWORD_TOKENS = KEYWORD.trim().split(/\\s+/).filter(Boolean);

  function searchBody() {
    return {
      queryString: JSON.stringify(KEYWORD_TOKENS.map(function (token) {
        return { type: 'keyword', mode: 'include', name: token };
      })),
      limit: 24,
      searchOption: { searchInIntroduction: false, searchInAlias: false, searchInTag: false },
      page: 1,
      selectedType: 'all',
      selectedLanguage: 'all',
      selectedPlatform: 'all',
      sortField: 'resource_update_time',
      sortOrder: 'desc',
      selectedYears: ['all'],
      selectedMonths: ['all'],
      minRatingCount: 0
    };
  }

  function prefetch() {
    if (PREFETCH.started) return;
    PREFETCH.started = true;
    fetch(ORIGIN + API_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'kun-fetch' },
      body: JSON.stringify(searchBody()),
      credentials: 'include'
    }).then(function (res) {
      return res.json();
    }).then(function (data) {
      /* 站点的 kunFetch 失败时返回字符串（业务失败 / HTTP 失败），也按失败处理 */
      if (typeof data === 'string') throw new Error(data);
      PREFETCH.games = (data && Array.isArray(data.galgames)) ? data.galgames : [];
      PREFETCH.done = true;
      if (panelWanted) showPrefetched();
    }).catch(function () {
      PREFETCH.error = true;
      PREFETCH.done = true;
      if (panelWanted) showPrefetched();
    });
  }

  /* 用预取结果立刻铺浮层；还没回来就先记下意图，回来后自动铺 */
  function showPrefetched() {
    if (stale()) return;
    if (searchStarted()) { hideFallback(); return; }
    if (!PREFETCH.done) {
      panelWanted = true;
      return;
    }
    if (PREFETCH.error) {
      hideFallback();
      toast('自动搜索失败，请手动输入并搜索：' + KEYWORD, 9000);
      return;
    }
    renderFallback(PREFETCH.games || []);
  }

  /* React 受控输入框：必须用原型上的原生 value setter 赋值，再派发 input 事件 */
  function setInputValue(input, value) {
    var desc = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value');
    desc.set.call(input, value);
    var Ev = window.InputEvent || Event;
    input.dispatchEvent(new Ev('input', { bubbles: true, cancelable: false, data: value, inputType: 'insertText' }));
  }

  function pressEnter(input) {
    var init = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
    input.dispatchEvent(new KeyboardEvent('keydown', init));
    input.dispatchEvent(new KeyboardEvent('keyup', init));
  }

  /* 兜底触发：回车没被消费时（例如建议弹层抢走了回车），直接点站点自己的「搜索」按钮 */
  function clickSearchButton() {
    try {
      var buttons = document.querySelectorAll('button');
      for (var i = 0; i < buttons.length; i++) {
        var b = buttons[i];
        if (b.textContent && b.textContent.trim() === '搜索') {
          var opts = { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse', isPrimary: true };
          if (typeof PointerEvent !== 'undefined') b.dispatchEvent(new PointerEvent('pointerdown', opts));
          if (typeof PointerEvent !== 'undefined') b.dispatchEvent(new PointerEvent('pointerup', opts));
          b.click();
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  function markStarted() {
    hideFallback();
    toast('已自动搜索：' + KEYWORD);
    finish(true);
  }

  /* 填入 + 校验 + 回车 + 观察，直到出现关键词 chip 或主搜索请求：
     站点搜索框是 React 受控组件，input 事件与 keydown 若落在同一帧，回车处理器读到的
     query 仍是旧状态（handleExecuteSearch 因 !query.trim() 直接返回），就会概率性「没贴
     上名字」。因此只要关键词 chip 没出现，就重新填值再按回车，而不是直接放弃。 */
  function fillAndSubmit(input, attempt) {
    attempt = attempt || 1;
    var t0 = Date.now();
    (function trySubmit() {
      if (stale()) return;
      if (Date.now() - t0 >= SUBMIT_DEADLINE_MS) return apiFallback();
      if (searchStarted()) return markStarted();
      input.focus();
      setInputValue(input, KEYWORD);
      setTimeout(function () {
        if (stale()) return;
        if (searchStarted()) return markStarted();
        if (input.value !== KEYWORD) {
          if (Date.now() - t0 < SUBMIT_DEADLINE_MS) return trySubmit();
          return apiFallback();
        }
        armSearch();
        pressEnter(input);
        setTimeout(function () {
          if (stale()) return;
          if (searchStarted()) return markStarted();
          /* 回车可能被建议弹层吃掉（activate 返回 true 就 preventDefault 不搜索），
             再点站点自己的「搜索」按钮，并重新 arm 以捕获这次点击触发的请求 */
          if (attempt === 1 && clickSearchButton()) {
            armSearch();
            setTimeout(function () {
              if (stale()) return;
              if (searchStarted()) return markStarted();
              attempt = 2;
              trySubmit();
            }, SEARCH_WATCH_MS);
            return;
          }
          attempt++;
          trySubmit();
        }, SEARCH_WATCH_MS);
      }, INPUT_SETTLE_MS);
    })();
  }

  /* 兜底：用预取结果直接铺浮层（预取没起来就现查一次） */
  function apiFallback() {
    if (stale()) return;
    if (searchStarted()) {
      hideFallback();
      finish(true);
      return;
    }
    toast('自动操作搜索框失败，正在直接查询…');
    if (PREFETCH.done) {
      showPrefetched();
      return;
    }
    panelWanted = true;
    prefetch();
  }

  function renderFallback(games) {
    var old = document.getElementById('tg-fallback-panel');
    if (old) old.remove();

    var panel = document.createElement('div');
    panel.id = 'tg-fallback-panel';
    panel.setAttribute('style', [
      'position:fixed', 'left:50%', 'top:16px', 'transform:translateX(-50%)',
      'z-index:2147483647', 'width:min(560px,92vw)', 'max-height:70vh', 'overflow:auto',
      'background:#1f1d26', 'color:#e8e6ef', 'border:1px solid #3a3650', 'border-radius:10px',
      'box-shadow:0 6px 24px rgba(0,0,0,.35)',
      'font:13px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif'
    ].join(';'));

    var html = '<div style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #3a3650;">' +
      '<span style="font-weight:600;">“' + esc(KEYWORD) + '” 的搜索结果（' + games.length + '）</span>' +
      '<button id="tg-fallback-close" style="margin-left:auto;background:none;border:none;color:#b9b4cc;cursor:pointer;font-size:15px;">×</button></div>';
    if (!games.length) {
      html += '<div style="padding:14px 12px;color:#9a94b8;">没有找到相关游戏，可换个标题关键词试试。</div>';
    } else {
      html += '<ul style="list-style:none;margin:0;padding:6px;">' + games.map(function (g) {
        /* 带上封面图：优先用站内 API 返回的 cover/banner，失败就自然留白 */
        var cover = g.cover || g.banner || g.image || '';
        if (cover && cover.indexOf('//') === 0) cover = 'https:' + cover;
        var thumb = cover
          ? '<img src="' + esc(cover) + '" alt="" loading="eager" referrerpolicy="no-referrer" ' +
            'style="width:44px;height:60px;object-fit:cover;border-radius:5px;flex:none;background:#2b2836;">'
          : '';
        return '<li style="margin:2px 0;"><a href="/' + encodeURIComponent(g.uniqueId) + '" rel="noopener" ' +
          'style="display:flex;align-items:center;gap:9px;padding:6px 8px;border-radius:6px;color:#cfcae4;text-decoration:none;">' +
          thumb + '<span>' + esc(g.name || g.uniqueId) + '</span></a></li>';
      }).join('') + '</ul>';
    }
    panel.innerHTML = html;
    panel.querySelector('#tg-fallback-close').addEventListener('click', function () { panel.remove(); });
    document.body.appendChild(panel);
  }

  /* 等搜索框出现，并等 React 真正挂载（DOM 节点出现 __react* 内部键）后再动手 */
  function onInputReady(input, cb) {
    function hasReact() {
      try {
        return Object.keys(input).some(function (k) { return k.indexOf('__react') === 0; });
      } catch (e) { return false; }
    }
    var t0 = Date.now();
    (function poll() {
      if (hasReact()) {
        setTimeout(cb, 200);
        return;
      }
      if (Date.now() - t0 >= REACT_READY_TIMEOUT) {
        setTimeout(cb, 250);
        return;
      }
      setTimeout(poll, 80);
    })();
  }

  /* 先发预取请求，再去找搜索框（并行，谁先好谁先用） */
  prefetch();

  /* 立刻给个反馈：预取结果回来之前先显示「搜索中」，避免用户以为没反应 */
  (function showPending() {
    try {
      hideFallback();
      var p = document.createElement('div');
      p.id = 'tg-fallback-panel';
      p.setAttribute('style', [
        'position:fixed', 'left:50%', 'top:16px', 'transform:translateX(-50%)',
        'z-index:2147483647', 'padding:10px 16px', 'border-radius:10px',
        /* 只是提示，不拦截点击，否则会盖住页面顶部 */
        'pointer-events:none',
        'background:#1f1d26', 'color:#e8e6ef', 'border:1px solid #3a3650',
        'box-shadow:0 6px 24px rgba(0,0,0,.35)', 'font:13px/1.6 -apple-system,"Segoe UI",sans-serif'
      ].join(';'));
      p.textContent = '正在搜索“' + KEYWORD + '”…';
      document.body.appendChild(p);
    } catch (e) {}
  })();

  var existing = document.querySelector(INPUT_SEL);
  if (existing) {
    onInputReady(existing, function () { fillAndSubmit(existing, 1); });
  } else {
    var settled = false;
    var observer = new MutationObserver(function () {
      var input = document.querySelector(INPUT_SEL);
      if (input && !settled) {
        settled = true;
        observer.disconnect();
        onInputReady(input, function () { fillAndSubmit(input, 1); });
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });

    setTimeout(function () {
      if (settled) return;
      settled = true;
      observer.disconnect();
      apiFallback();
    }, 12000);
  }

  /* 兜底浮层只在自动提交确实失败后才展示，避免抢在站点正常结果前面
     先弹出单条不准结果；站点搜索一旦成功就隐藏浮层并走真实结果列表 */
  setTimeout(function () {
    if (stale()) return;
    if (searchStarted()) {
      hideFallback();
      finish(true);
      fixImages();
      return;
    }
    apiFallback();
  }, 7000);

  /* 结果卡渲染完成后修一次图片（懒加载改 eager + 失败重试），
     之后每 1.2s 复查一次，最多 12 次，覆盖图片晚到的情况 */
  var imgTicks = 0;
  var imgTimer = setInterval(function () {
    if (stale()) { clearInterval(imgTimer); return; }
    fixImages();
    if (++imgTicks >= 12) clearInterval(imgTimer);
  }, 1200);
})();`
}

/**
 * 用内嵌 WebView 打开 TouchGal 并自动填入关键词搜索。
 * 非原生平台（浏览器/开发环境）返回 false，调用方应回退为普通链接。
 *
 * @param {string} keyword 搜索关键词
 * @returns {Promise<boolean>} 是否已由内嵌浏览器接管
 */
export async function openTouchGalSearch(keyword) {
  const kw = String(keyword || '').trim()
  if (!kw) return false
  if (!Capacitor.isNativePlatform()) return false

  /* 同一时间只允许一个 TouchGal WebView：连续点击时复用已打开的那个，
     只换关键词重新注入，避免叠出多个 WebView 让界面卡顿 */
  if (active) {
    active.keyword = kw
    if (!active.webviewId) return true
    try {
      await InAppBrowser.executeScript({
        code: buildInjectCode(kw),
        ...(active.webviewId ? { id: active.webviewId } : {})
      })
    } catch (e) {
      console.error('[touchgal] executeScript on active webview failed:', e)
    }
    return true
  }

  const state = { keyword: kw, webviewId: null }
  active = state
  try {
    const session = await openSearchBrowserSession(InAppBrowser, {
      url: TG_SEARCH_URL,
      title: 'TouchGal',
      toolbarType: ToolBarType.NAVIGATION,
      activeNativeNavigationForWebview: true,
      backgroundColor: 'white',
      ...buildExternalButtonOption()
    }, {
      getCode: () => buildInjectCode(state.keyword),
      onClose: () => { if (active === state) active = null }
    })
    state.webviewId = session.id
    noteBrowserUrl(session.id, TG_SEARCH_URL)
    return true
  } catch (e) {
    console.error('[touchgal] openWebView failed:', e)
    if (active === state) active = null
    return false
  }
}
