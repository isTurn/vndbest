# VNDBest

[![Build and Release APK](https://github.com/isTurn/vndbest/actions/workflows/release.yml/badge.svg)](https://github.com/isTurn/vndbest/actions/workflows/release.yml)
[![Version](https://img.shields.io/badge/version-1.1.0-blue.svg)](https://github.com/isTurn/vndbest/releases)
[![Platform](https://img.shields.io/badge/platform-Android-3DDC84.svg)](https://www.android.com/)
[![Vue](https://img.shields.io/badge/Vue-3.5-42b883.svg)](https://vuejs.org/)
[![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF.svg)](https://capacitorjs.com/)
[![License](https://img.shields.io/badge/license-未声明-lightgrey.svg)](#许可证)

VNDB（Visual Novel Database）的 Android 第三方客户端。基于 **Vue 3 + Vite + Ionic Vue + Capacitor** 构建，针对手机端浏览体验做了大量优化，并集成了跨站搜索、站内中文化、登录态持久化等增强功能。

> 本项目 fork 自 [Cyancat000/vndbest](https://github.com/Cyancat000/vndbest)，由 [isTurn](https://github.com/isTurn) 与 [Hatsube01](https://github.com/Hatsube01) 继续完善与发布。

---

## 截图

| 仪表盘 | 作品详情 | 跨站搜索 |
| --- | --- | --- |
| ![](docs/screenshots/home.jpg) | ![](docs/screenshots/vn-detail.jpg) | ![](docs/screenshots/cross-search.jpg) |

| 全局搜索 | 搜索历史 | 角色详情 | 版本详情 |
| --- | --- | --- | --- |
| ![](docs/screenshots/search.jpg) | ![](docs/screenshots/search-history.jpg) | ![](docs/screenshots/character-detail.jpg) | ![](docs/screenshots/release-detail.jpg) |

| 版本列表（语言旗帜 + 标题上下互换） | 设置 |
| --- | --- |
| ![](docs/screenshots/release-list.jpg) | ![](docs/screenshots/settings.jpg) |

**1.1.0 新增页面**（本地收藏 / 游玩记录 / 关注 / 日历 / 离线 / 备份）：

| 游玩统计 | 年度热力图与十佳 | 推荐榜单 |
| --- | --- | --- |
| ![](docs/screenshots/records.jpg) | ![](docs/screenshots/records-heat.jpg) | ![](docs/screenshots/discover.jpg) |

| 发售日历 | 关注动态 | 数据备份 | 离线库 |
| --- | --- | --- | --- |
| ![](docs/screenshots/calendar.jpg) | ![](docs/screenshots/following.jpg) | ![](docs/screenshots/backup.jpg) | ![](docs/screenshots/offline.jpg) |

---

## 功能

### 数据浏览

- **作品（VN）**：封面、简介、标签、角色、职员、版本、游玩时长
- **评分统计选项卡**：评分分布横向柱状图（10 分在上）、票数 / 平均分 / 中位数 / 排名与最近投票。Kana API 不提供分布数据，改为在内置 WebView 里解析 vndb.org 作品页的 `article#stats`，结果缓存 6 小时
- **角色**：立绘、特征、出演作品、生日、三围
- **会社 / 职员**：作品列表、参与角色；会社页另有**关联会社**弹卡（子公司、品牌等）与简介折叠
- **版本（Release）**：发售日期、平台、语言、引擎、分辨率、外部链接；语言用**国旗 SVG** 标识，列表按语言**折叠分组**（中文优先、日语其次）
- 六个维度的搜索页（作品 / 版本 / 角色 / 职员 / 会社 / 标签），支持标签与特征的多级筛选、剧透等级过滤、性内容过滤
- **分类浏览**：「搜索」页的分类入口含作品 / 版本 / 会社 / 人物 / 角色 / 标签 / 特征，作品排第一；作品页可按票数 / 相关度 / 评分 / 发售日 / 标题排序并切换升降序，也支持 `?sort=rating&reverse=1` 直接指定（排序不做记忆，每次进入回到默认的票数倒序）
- **已保存搜索**：把常用筛选条件存下来，在仪表盘一键复用
- **标签 / 特征详情页**（`/tag/:id`、`/trait/:id`）：标签带分类徽章（内容 / 技术 / 性内容）与作品数，特征带所属分组与角色数，两者都有中文名、别名、清理过 BBCode 的简介和翻译按钮，下方分别接作品列表与角色列表
- **相似作品**：从当前剧透等级下可检索的直接标签中选取前三项。候选不足时，从三项交集逐级放宽到任意两项、任意一项。去重并排除自身和已知的通关、黑名单作品后，结合共同标签权重、主创、开发商、评分和票数重排，最多显示 20 部。
- **最近浏览**：访问过的作品 / 角色 / 版本 / 会社 / 职员自动记进仪表盘横向卡片条（`vndb_recent_views`，最多 30 条，重复访问提到最前，可一键清空）
- **收藏状态可视化**：每种状态配独立图标与颜色（游玩中绿 `play`、已通关蓝 `check-circle`、搁置中琥珀 `pause`、已弃坑灰 `x-circle`、想玩紫 `star`、黑名单红 `ban`、已评分琥珀 `award`），列表、瀑布流、紧凑列表、标签页与详情页统一

### 全局搜索

在「搜索」页输入任意关键词（**支持中文作品名**），一次并发查询多个分类：

| 分组 | 说明 |
| --- | --- |
| 作品 | 命中 VN 本体，带评分与时长 |
| 版本 | 该作品的各平台发行版本 |
| 会社 | 开发商 / 发行商 |
| 角色 | 该作品的角色（与直接命中的角色合并去重） |
| 职员 | 该作品的制作人员（与直接命中的职员合并去重） |
| 标签 / 特征 | 直接命中时出现 |

中文名搜索通过「先用 `search` 命中 VN，再用 VN id 反查角色 / 职员」两层查询实现，因此「幸福噩梦」这类中文译名也能定位到 `v10957` 及其会社 `Purple software`。

输入框下方还会展示**搜索历史**（最近 20 条，`vndb_search_history`），点一下即填入并重新搜索。

### 以图搜作品

「搜索」页的分类入口里有**以图搜作品**（`/browse/image`）：上传截图、插画或封面，直接识别出作品并跳到对应 VNDB 页面。提供两套识别服务，可在页面顶部切换：

| 来源 | 返回 | 说明 |
| --- | --- | --- |
| **AnimeTrace** | 作品名 + 置信度 | 只给「图片 → 作品名」，随后用 VNDB 接口反查详情；WebView 的 `fetch` 连不上时自动退到 `CapacitorHttp` |
| **SearchBox** | 角色 + VNDB 作品资料 | 一步返回「识别到的角色」与「VNDB 作品资料」两个结构化区块，信息量更大；限频较严（每 10 分钟 3 次、每天 20 次） |

两套服务都在客户端直连，不需要额外的原生插件或代理。Android 上还可以从相册 / 其他应用**分享图片进 App**：原生 `ShareImagePlugin` 把图复制到缓存目录，`src/utils/sharedImage.js` 取出后直接送到识别页（事件推送 + 冷启动主动拉取两条路径互为保险）。

### 跨站搜索

作品详情页内置 **38 个** Galgame 相关站点的跨站搜索，分四组：

| 分组 | 站点 |
| --- | --- |
| **资源站**（15） | TouchGal、失落小站、一起萌、稻荷、书音的图书馆、SearchGal、梓澪、量子ACG、ggbases、Nysoure、GalZY、SakuGAL、DMM、Fanza、DLsite |
| **攻略 / 存档 / 补丁**（6） | 誠也の部屋、誠也存档、Sagaoz攻略、2DFan、Ai2、Moyu |
| **数据库**（8） | VNDB、bangumi、批评空间、月幕、kyara、Moepedia、VGMdb、Bishogedb |
| **社区 / 18+**（9） | 绯月、鲲galgame、animeShare、nyaa、Sukebei、F95、eHentai、ExHentai、Hitomi |

支持两种搜索模式：**按标题搜**（自动挑选最合适的标题，含别名 / 罗马音 / 中译）与**按 VN 编号搜**。TouchGal 在「内置浏览器」模式下会自动填入关键词并触发搜索；SearchGal 的 `?s=` 只会填框不会自动搜，应用会补一次回车（`src/utils/siteSearchInject.js`），稻荷迁到 `inarigal.com` 后 `?search=` 直接出结果页。v2.8.0 新增的 Nysoure / GalZY / SakuGAL 都支持 URL 直接带关键词，不需要注入。

**论坛类站点**（绯月 `bbs.99gal.com` 等）按 User-Agent 返回两套页面：移动 UA 拿到的是没有搜索框、也不消费 `?search=` 的移动皮肤，所以从跨站搜索点进去只会看到「移动版页面 + 关键词没填」。`src/utils/forumSearch.js` 改为**用桌面 UA 打开**（交给 `@capgo/inappbrowser` 的 `headers['User-Agent']`，原生层设成 WebView 自己的 UA，站内翻页也保持桌面版），再注入关键词并触发搜索。填词时机由 `src/utils/searchBrowserSession.js` 控制——文档一可用就注入，不等图片加载完。

### 内置浏览器

基于 [`@capgo/inappbrowser`](https://github.com/Cap-go/capacitor-inappbrowser) 的内嵌 WebView：

- **登录态持久化**：`CookieKeeper` 原生插件为每个会话 Cookie 补上 `Max-Age`（一年）并主动 `flush()`，避免 WebView 关闭后登录失效
- **VNDB 中文化**：内置「VNDB优先原文和中文化」脚本（v5.0.1 + VNDBTranslatorLib v5.0.0），打开 vndb.org 时自动注入，界面与标签按中文显示。可在「设置 → 外观」里关闭
- **首屏加载失败自动重试**：偶发网络抖动导致 WebView 白屏时会重试一次，不再直接甩去系统浏览器
- **工具栏「用外部浏览器打开」**：内置浏览器右上角一键把当前页交给系统浏览器（遵守「自选浏览器 / 每次询问」设置，可在「设置 → 跳转」里关掉）
- **TouchGal 专用开关**：「设置 → 跳转」里默认开启，TouchGal 一律用内置浏览器打开，页面正常加载后再决定是否转外部浏览器
- **TouchGal 过渡页自动跳过**：TouchGal 点外链会先进「即将离开本站…5 秒」的中转页，现在会直接跳过。点击时先把中转链接的 `href` 改写成真实地址（动态节点由 MutationObserver 跟踪），所以根本不进中转页；已落到中转页时则立刻解析参数、`meta refresh` 与「继续访问」链接跳走

### 收藏、记录与统计

- **本地收藏**：作品按想玩 / 游玩中 / 已完成 / 搁置 / 放弃 / 神作分组，可建自定义文件夹。评分、笔记、开始与完成日期都存在本机，不登录也能用；本地收藏、文件夹与个人时长按账号及正式/沙盒环境隔离，切换账号不会串数据。升级前未标记归属的旧收藏与文件夹会一次性合并到正式环境已验证账号的本地收藏，已有账号条目优先；原始设备数据保留，登录后无需退出即可查看，不自动上传到 VNDB。个人时长和私有缓存仍保持隔离。未登录时也能完整使用，登录后可与 VNDB 账号双向同步
- **收藏编辑**：详情页直接改状态、标签、评分、笔记与日期；列表页支持批量改标签与状态、批量移动到文件夹、导出 JSON
- **游玩记录**（`/vn/:id` 内嵌）：按路线记录通关、按天记录游玩时长，内置计时器可开始 / 暂停 / 结束，也能手动补录。数据落在 `vndb_play_log`，校验较严（每条路线要有 `score`，每天要有 `note`），格式不对会直接拒绝写入而不是静默丢数据
- **年度统计**（`/records`）：月度通关数、作品数、评分数与总时长四项概览，加评分分布（按整数部分分组，标出均分）、全年活跃热力图（87 天窗口，色阶从「少」到「多」）、年度十佳三个区块。年度十佳可**导出成长图**分享。通关按结束日或全路线完成日统计，无日期的通关只计入总数；时长优先取每日日志，没有则按通关年计入个人时长投票
- **关注动态**（`/following`）：关注会社、声优、编剧画师，按时间聚合新作与汉化；支持未读 / 已读 / 忽略与来源筛选，订阅关系同样按账号隔离。未读数量会显示在首页功能导航的角标上
- **发售日历**（`/calendar`）：月视图 / 列表 / 日期待定 / 我的提醒四视图；可按语言、平台筛选，或隐藏补丁与体验版；可给单部作品设提醒，也能把本地收藏的角色生日与作品发售周年一起显示。日历能导出为 `.ics` 订阅到系统日历
- **离线库**（`/offline`）：单部作品可缓存到本机，断网时仍能看基本信息与已缓存页面。缓存走 IndexedDB（`vndbest.library`），封面在原生端用 `CapacitorHttp` 取，隐私设置为「隐藏」时不缓存封面

### 搜索与发现增强

- **高级搜索**：标签支持 must / any / exclude 并带权重，可按票数、评分、发售日期区间与长度筛选，可只看简繁中文或屏蔽指定标签
- **全局搜索分组**：一次搜作品、角色、会社、声优、标签，按实体分组渐进展示；输入 `v123` 或 vndb.org 链接直接跳转对应页
- **保存搜索**：把当前条件存成卡片，首页一键复现，支持七种搜索类型
- **推荐榜单**（`/discover`）：个人榜、综合榜、票数榜、年度榜、中文榜、冷门佳作六种视角，可切换排序与时间范围
- **相似作品**：按直接标签逐级补足候选，按重合度重排，并在条目下方标出共同标签与共同主创，不是黑盒推荐
- **版本比较**：勾选 2–3 个发行版并排对比，差异字段高亮
- **系列关系图**：系列作品画成可缩放的关系图，支持筛选与手动调整推荐顺序
- **首页仪表盘**：模块可排序、可开关、可调数量，常用搜索可固定成卡片，布局存在本机

### 数据备份

- **备份与恢复**（`/backup`）：把全部本地数据导出为 JSON；支持合并导入（保留本机独有数据）与覆盖导入（完全还原），导入前校验格式与 5 MB 上限。导出前也会先按同一套规则自检，避免出现「导出成功、导入却被拒」
- **本地回滚快照**：手动导出、合并、覆盖前都会在 IndexedDB 里留一份快照，保留最近 5 份，出问题可回滚。覆盖导入时若玩计时器还在跑会直接拦下，写入前再比对一次数据指纹，中途被改动就中止
- **不导出的内容**：API Token、登录凭据、网络缓存、封面图片一律不进备份包，换机恢复后需要重新登录
- **更新检查**：启动时检查新版本并提示，可跳转发布页

### 其他

- **中 / 英 / 日** 三语言界面，VN 标签与角色特征均有中文化词典（**6000+ 条**：标签 3088 + 特征 3237）
- **深浅色主题**、可自定义背景图、可自定义标题显示顺序（原文 / 罗马音 / 中译）
- **隐私与过滤**：18+ 内容、截图过滤（按卡片列表 / 详情页 / 截图三处分别设「完全显示 / 规避封面 / 规避卡片 / 完全屏蔽卡片」或「屏蔽截图」）、剧透等级
- **本地收藏**与 VNDB 账号同步（API Token 登录）
- **游玩时长投票**：本地弹窗填写，直接同步到 VNDB；打开前先读取你已有的投票记录回填，另有「大家的投票」页签可看其他人的时长、速度与备注。设置页提供「刷新我的游玩时长」，一次性把 VNDB 上的记录同步到本地
- **图片加载优化**：缩略图优先 + 6 并发预热队列 + 缩略图 404 自动回退原图 + 15s 超时兜底
- **两级缓存**：内存缓存 + IndexedDB 持久化（`vndbest_cache_db`），接口响应按 TTL 复用，同一请求并发时合并为一次
- **搜索历史**：「搜索」页记住最近 20 条关键词，可单条删除或一键清空
- **版本封面回退**：release 自己没有封面时（免费 / 补丁 / 同人作品），自动改用关联作品的封面，不再只显示占位图标
- **跳转设置**：跨站搜索与版本外链的浏览器打开方式分别配置
- **橡皮筋回弹**：Android WebView 的 overscroll stretch 作用在视口层面，会把底部 TabBar 一起拉扯变形，所以视口级回弹全部关掉，改成在滚动容器上自己实现（`src/utils/elasticScroll.js`），只位移内容层，TabBar 不受影响
- **离线提示**、返回键双击退出、错误态与重试、加载骨架屏

### 隐私

应用只与你主动访问的服务通信：

| 目标 | 时机 |
| --- | --- |
| `api.vndb.org` | 浏览作品、角色、版本等数据；登录后同步收藏与时长投票 |
| `t.vndb.org` | 加载封面与立绘图片 |
| `workers.hekinyan.vip/v1/translate` | **仅在你主动点击「翻译」按钮时**，把该段日文简介发去机器翻译 |
| `api.animetrace.com` | **仅在你主动用「以图搜作品」时**，把选中的图片发去识别 |
| `api.searchbox.club` | 同上，选择 SearchBox 作为识别来源时 |
| 跨站搜索目标站点 | 仅在你点击对应站点时打开 |

**没有**任何埋点、崩溃上报或匿名统计。此前的启动上报（`workers.hekinyan.vip/v1/active`）已在 1.0.5 开发分支中移除，`vndb_install_id` / `vndb_active_report_date` 也不再写入本地存储。备份包不含 Token、登录凭据与网络缓存。

---

## 下载

从 [Releases](https://github.com/isTurn/vndbest/releases) 下载最新的 APK 安装。

- 要求 Android 7.0（API 24）及以上
- 包名 `com.vndb`
- release 包已开启 R8 混淆与资源裁剪，体积约 **3 MB**

> **从旧版升级**
>
> - **包名变更**：1.0.3 及更早版本的包名是 `com.cyancat.vndbest`，与当前 `com.vndb` 不同，必须卸载旧版再装。
> - **签名变更**：1.0.5 及更早版本的 APK 由 CI runner 的临时密钥签名，与当前随仓库携带的固定密钥不同，从这些版本升级到 1.0.6+ 也需要先卸载。装过 1.0.6 之后，后续版本可正常覆盖升级。
>
> **1.1.0 升级**：与 1.0.6–1.0.17 同签名，直接覆盖安装即可。本次新增功能较多（收藏、游玩记录、年度统计、关注、日历、离线、备份），首次进入首页会多一次布局初始化，属正常现象。

---

## 开发

```bash
npm install
npm run dev
```

开发服务器会代理 `/api/vndb` 到 `https://api.vndb.org/kana`，用于绕过浏览器 CORS 限制（PATCH / DELETE 请求需要）。

### 构建 Web 产物

```bash
npm run build
```

### 同步并构建 Android

```bash
npx cap sync android
cd android && ./gradlew assembleDebug
```

产物位于 `android/app/build/outputs/apk/debug/app-debug.apk`。

> **注意**：`npx cap sync android` 不可省略。它会生成 `capacitor.plugins.json` 并注册原生插件（`CookieKeeper`、`InAppBrowser`、`ExternalBrowser`、`VndbestDocuments`、`PhotoGallery`、`ShareImage`），手工拷贝 `dist/` 到 `android/app/src/main/assets/public/` 会导致插件未注册，相关功能（登录态、外链、保存文件、分享收图）全部失效。`postinstall` 还会自动跑 `scripts/patch-inappbrowser.cjs` 给 `@capgo/inappbrowser` 打补丁（工具栏按钮、下载接管），换依赖版本后要重新确认补丁仍能应用。

### 构建 release 包

正式 release 构建必须显式提供 keystore 路径、密码、别名和密钥密码（见下方「签名配置」），不会自动回退到仓库内的公开调试密钥。

仅用于本机安装、与历史包保持同签名兼容的构建，可以显式选择旧签名：

```bash
npm run build
npx cap sync android
cd android
VNDB_ALLOW_LEGACY_SIGNING=true ./gradlew assembleRelease
```

`VNDB_ALLOW_LEGACY_SIGNING` 在 CI 中无效，且不能与正式签名变量混用。该开关使用仓库公开的旧密钥，**不提供正式发布身份保护**，只用于兼容已有安装。

release 变体开启了 `minifyEnabled` + `shrinkResources`，依赖 `android/app/proguard-rules.pro` 里的 Capacitor 反射 keep 规则。**修改插件的反射用法后务必回归测试**，否则 R8 可能裁掉运行时才用到的类。

### 测试

单元测试与浏览器冒烟都不需要额外的配置文件：

```bash
# 单元 + 回归（备份、账号隔离、收藏、隐私、请求竞态、日历、关注、组件编译与加载性能）
npm test

# 浏览器冒烟（需要先起 dev server，另需 pip install playwright && playwright install chromium）
python scripts/smoke-backup-browser.py    # 备份导出 / 快照 / 覆盖恢复 / 回滚
python scripts/smoke-records-browser.py   # 统计页在 320–768 宽度下是否横向溢出
```

冒烟脚本按真实手机视口（430×932 @3x）跑，并会向 localStorage 播种一批固定的收藏与游玩记录，跑完不留痕迹。

README 的界面截图也是脚本生成的，改动界面后可用同一条命令重跑全部 16 张：

```bash
python scripts/screenshot-readme.py            # 全部
python scripts/screenshot-readme.py records    # 只重截指定页
```

需要先在 5188 端口起 dev server（`npm run dev -- --host 127.0.0.1 --port 5188 --strictPort`），完整流程与踩坑见 [`docs/screenshots/README.md`](docs/screenshots/README.md)。

### iOS

```bash
npx cap sync ios
npx cap open ios
```

需要 macOS + Xcode。

---

## 项目结构

```
src/
├── api/vndb.js              VNDB Kana API 封装（超时、429 限流、错误映射）
├── components/              可复用组件（列表、筛选面板、骨架屏、错误态、年龄标识、
│                            离线按钮、游玩记录、系列关系图、版本比较、功能导航…）
├── composables/             组合式函数（主题、隐私、收藏、关注、图片加载、剪贴板、
│                            已保存搜索、搜索历史、最近浏览、收藏状态、游玩记录…）
├── i18n/locales/            中 / 英 / 日 语言包 + 标签与特征词典
├── icons/                   Iconify 图标注册与名称映射
├── pages/                   页面（仪表盘、搜索、详情、设置 + 六个 1.1.0 新页面）
├── router/                  路由（hash 模式）
└── utils/
    ├── crossSearch.js       跨站搜索站点表与链接构造
    ├── forumSearch.js       论坛站点改桌面 UA + 自动填词（绯月等）
    ├── searchBrowserSession.js  填词会话：文档一可用就注入，不等图片
    ├── linkOpener.js        外链打开策略（内置 / 系统浏览器 + 全局拦截）
    ├── touchgalSearch.js    TouchGal 自动填词注入脚本
    ├── redirectSkip.js      TouchGal 外链过渡页自动跳过
    ├── siteSearchInject.js  SearchGal 自动补一次回车
    ├── inAppBrowserTools.js 内置浏览器工具栏（外部浏览器按钮）
    ├── vndbTranslator.js    中文化脚本注入
    ├── imageSearch.js       AnimeTrace 以图搜作品（图 → 作品名 → VNDB 反查）
    ├── searchboxSearch.js   SearchBox 以图搜（一步返回角色 + VNDB 资料）
    ├── sharedImage.js       接收其他应用分享进来的图片
    ├── imagePrefetch.js     图片预热队列
    ├── releaseImage.js      版本封面回退到关联作品
    ├── cacheManager.js      内存 + IndexedDB 两级缓存
    ├── localArchive.js      离线库与回滚快照（IndexedDB）
    ├── offline.js           单部作品的离线缓存与封面抓取
    ├── backup.js            备份导出 / 合并导入 / 覆盖恢复与校验
    ├── saveFile.js          保存文件（Android 走系统「新建文档」）
    ├── collection.js        本地收藏条目归一化
    ├── playReport.js        年度统计聚合（月柱、评分分布、热力图、十佳）
    ├── following.js         关注订阅与动态聚合
    ├── calendar.js          发售日历、提醒与 ICS 导出
    ├── recommend.js         推荐榜单打分
    ├── advancedFilters.js   高级筛选条件构造
    ├── homeLayout.js        首页模块排序与开关
    ├── homeSearch.js        首页搜索卡片
    ├── elasticScroll.js     滚动容器上的橡皮筋回弹
    ├── lengthVote.js        游玩时长投票
    ├── vnStats.js           评分分布抓取（隐藏 WebView 解析 vndb.org）
    ├── producerInfo.js      会社关联会社抓取（同上）
    ├── cookieKeeper.js      登录态持久化
    ├── errorMessage.js      API 错误消息本地化
    ├── vndbLink.js          vndb.org 链接识别
    └── ulistLabels.js       收藏标签本地化
scripts/
├── build-vndb-translator.cjs   生成 public/vndb-translator.js
├── patch-inappbrowser.cjs      @capgo/inappbrowser 补丁（postinstall 自动执行）
├── test-calendar.mjs           日历回归（node --test）
├── test-following.mjs          关注动态回归
├── test-loading-performance.mjs  加载性能检查
├── smoke-backup-browser.py     Playwright 备份导出 / 快照 / 覆盖恢复冒烟
├── smoke-records-browser.py    Playwright 统计页手机视口溢出检查
├── screenshot-readme.py        Playwright 批量生成 README 截图
├── screenshot-seed.json        截图用的固定播种数据
└── vendor/                     第三方脚本固化（VNDBTranslatorLib）
tests/                        单元测试（备份、收藏、首页仪表盘、作品详情）
android/                        Capacitor Android 工程
docs/
├── vndb-api-kana.md            VNDB Kana API 中文参考
├── release-notes/              每个版本的发布说明
├── style/NotionStyle.vue       Notion 风格界面参考稿
└── screenshots/                README 截图
```

---

## CI / 发布

推送到 `v*` 标签会触发 GitHub Actions 构建 Release APK 并创建 GitHub Release：

```bash
git tag v1.0.6
git push origin v1.0.6
```

发布只由 `v*` 标签触发，不再提供会生成 APK 的 `workflow_dispatch`。普通推送与拉取请求由独立的测试工作流运行 `npm test` 和网页构建，不生成 APK。

发布流水线会：

1. 安装依赖（Node 22 + JDK 21）、构建 Web 产物
2. 重新生成中文化脚本（`public/vndb-translator.js`）
3. `npx cap sync android` 注册原生插件并校验插件清单
4. 构建 APK（release 变体）
5. 上传为 Action artifact；打 tag 时额外创建 GitHub Release

发布说明写在 `docs/release-notes/<版本>.md`。改完推到 `main` 会触发 `sync-release-notes.yml`，只把**这次改动到的**那几个版本的正文同步到已有 Release，不重新构建 APK（避免悄悄换掉用户已下载的包资产）。

```bash
docs/release-notes/1.1.0.md   # 手动 workflow_dispatch 可只同步指定 tag
```

---

## 签名配置

仓库内的 `android/app/debug.keystore` 是公开调试密钥，仅用于 debug 构建和明确选择的历史安装兼容构建，**不能作为受保护的正式发布签名**。

正式发布需要在仓库 Settings → Secrets 配置以下五项；发布流水线在缺失、指纹不匹配或无法验证 APK 签名时会停止，不会自动回退：

| Secret | 说明 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | keystore 文件的 base64（`base64 -w0 my.keystore`） |
| `ANDROID_KEYSTORE_PASSWORD` | keystore 密码 |
| `ANDROID_KEY_ALIAS` | 密钥别名 |
| `ANDROID_KEY_PASSWORD` | 密钥密码 |
| `ANDROID_CERT_SHA256` | 期望的签名证书 SHA-256 指纹（64 位十六进制） |

本地正式构建使用 `ANDROID_KEYSTORE_PATH`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD` 四个环境变量。仅本机兼容构建使用上文显式的 `VNDB_ALLOW_LEGACY_SIGNING=true`。更换正式签名会改变安装身份，需单独规划已有用户的迁移，不应直接轮换密钥。

> 历史兼容调试密钥的 SHA-256 指纹：`D4:A2:28:CA:12:C8:0B:14:86:07:80:CC:8A:E5:8E:E8:2C:4F:F9:0D:85:18:9D:49:8B:CC:8E:80:D7:4E:F7:6E`。正式签名迁移不在本次修改中执行。

---

## 第三方组件与致谢

本项目使用了以下第三方资源，版权归原作者所有：

| 组件 | 用途 | 来源 |
| --- | --- | --- |
| [VNDB优先原文和中文化](https://greasyfork.org/zh-CN/scripts/442355) v5.0.1 | 在内置浏览器里把 VNDB 页面中文化 | [Greasy Fork #442355](https://greasyfork.org/zh-CN/scripts/442355) |
| [VNDBTranslatorLib](https://greasyfork.org/scripts/445990-vndbtranslatorlib) v5.0.0 | 上者的翻译词典（其 `@require` 依赖） | [Greasy Fork #445990](https://greasyfork.org/scripts/445990) |
| [VNDB跨站搜索](https://greasyfork.org/zh-CN/scripts/600569) v2.8.0 | 跨站搜索站点表来源 | [Greasy Fork #600569](https://greasyfork.org/zh-CN/scripts/600569) |

以上油猴脚本以源码形式固化在仓库中（`scripts/vendor/`、`VNDB优先原文和中文化.js`、`VNDB跨站搜索.js`），由 `scripts/build-vndb-translator.cjs` 拼接成可注入的 IIFE。TouchGal 过渡页跳过的逻辑参考了同类脚本的思路，已重写并移植进 `src/utils/redirectSkip.js`。感谢以上脚本作者的劳动，版权归原作者所有；若原作者有异议，请联系移除。

界面数据来自 [VNDB](https://vndb.org/) 的公开 Kana API。本项目与 VNDB 官方无关。

---

## 免责声明

本项目仅作为 VNDB 的第三方客户端，方便在移动端浏览公开数据。所有内容版权归 VNDB 及其贡献者所有。使用时请遵守 [VNDB 使用条款](https://vndb.org/d17) 与各地法律法规。

---

## 上游

- 原项目：[Cyancat000/vndbest](https://github.com/Cyancat000/vndbest)
- 完善与发布：[isTurn/vndbest](https://github.com/isTurn/vndbest)、[Hatsube01](https://github.com/Hatsube01)

## 许可证

本仓库未声明开源许可证，默认保留所有权利。如需使用代码，请先联系仓库维护者。
