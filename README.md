# VNDBest

[![版本 1.2.1](https://img.shields.io/badge/version-1.2.1-0F766E.svg)](https://github.com/isTurn/vndbest/releases/tag/v1.2.1)
[![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84.svg)](https://www.android.com/)
[![Vue 3.5](https://img.shields.io/badge/Vue-3.5-42b883.svg)](https://vuejs.org/)
[![Capacitor 8](https://img.shields.io/badge/Capacitor-8-119EFF.svg)](https://capacitorjs.com/)
[![许可证](https://img.shields.io/badge/license-未声明-lightgrey.svg)](#许可证)

VNDBest 是 [VNDB](https://vndb.org/) 的第三方 Android 客户端。用中文查找视觉小说，追踪汉化和发售日期，整理收藏，记录每条路线的游玩进度。支持中文、英文和日文界面。

**[下载 1.2.1 APK](https://github.com/isTurn/vndbest/releases/download/v1.2.1/vndb-1.2.1.apk)** · [全部版本](https://github.com/isTurn/vndbest/releases) · [更新日志](CHANGELOG.md) · [开发与构建](#开发与构建)

需要 Android 7.0（API 24）及以上，包名为 `com.vndb`。使用本仓库 1.1.4 或 1.2.0 的用户可直接覆盖安装。旧版包名为 `com.cyancat.vndbest` 或签名不同时，请先导出可备份的数据，再迁移到新版。签名说明见[发布与签名](#发布与签名)。

## 截图

### 1.2.0 新增页面

| 汉化动态 | 作品对比 | 双向收藏同步 | 偏好与数据 |
| --- | --- | --- | --- |
| ![筛选官方中文版本](docs/screenshots/translations.jpg) | ![并排比较两部作品的评分、时长和中文支持](docs/screenshots/compare.jpg) | ![逐项选择本地或云端的评分、笔记与日期](docs/screenshots/merge.jpg) | ![调整字号、强调色和卡片字段](docs/screenshots/preferences.jpg) |

- **汉化动态**　从首页查看最近发售和即将发售的中文版本。可只看本地想玩、收藏与追踪的作品，按简繁中文、平台、官方或民间版本、补丁筛选。点作品详情中的「追踪汉化」即可加入追踪。
- **作品对比**　在作品详情点「加入对比」，也可在首页进入「作品对比」，输入作品编号、粘贴 VNDB 链接或搜索收藏标题。默认最多 4 部，可调至 2–10 部。左右滑动查看各作的评分、时长、个人收藏状态，以及共同标签、声优与主创。
- **双向收藏同步**　进入「同步中心 → 双向收藏同步」，点「检查差异」，按字段选择保留本地或云端记录，再确认写入。启用自动同步后，应用会处理已对齐作品中仅一侧变更的字段。遇到双方冲突时，可在此手动选择。
- **偏好与数据**　进入「设置 → 偏好与数据」，搜索选项，调整字号、字重、行距、强调色、OLED 模式和卡片内容。底部第三个标签可切换为列表、汉化、记录或发现。

### 首页与收藏

| 首页仪表盘 | 收藏列表 | 作品详情 |
| --- | --- | --- |
| ![本月游玩概览、功能入口和最近浏览](docs/screenshots/home.jpg) | ![本地收藏、分组计数和列表搜索](docs/screenshots/list.jpg) | ![作品封面、评分和快捷操作](docs/screenshots/vn-detail.jpg) |

### 游玩与统计

| 年度报告 | 活跃热力图与跨年累计 | 自定义时段统计 |
| --- | --- | --- |
| ![每月通关数和评分分布](docs/screenshots/records.jpg) | ![全年活跃日期、完成率和年度趋势](docs/screenshots/records-heat.jpg) | ![本季度游玩时长、通关和连续游玩天数](docs/screenshots/period.jpg) |

<details>
<summary>查看更多截图，含搜索、版本、日历、离线库与备份</summary>

| 全局搜索 | 搜索历史 | 跨站搜索 |
| --- | --- | --- |
| ![按中文关键词搜索作品和发行版本](docs/screenshots/search.jpg) | ![搜索历史和分类入口](docs/screenshots/search-history.jpg) | ![切换搜索标题和站点](docs/screenshots/cross-search.jpg) |

| 角色详情 | 版本列表 | 版本详情 |
| --- | --- | --- |
| ![角色立绘与声优资料](docs/screenshots/character-detail.jpg) | ![发行语言、平台与日期](docs/screenshots/release-list.jpg) | ![版本规格、关联作品和外部链接](docs/screenshots/release-detail.jpg) |

| 推荐榜单 | 发售日历 | 关注动态 |
| --- | --- | --- |
| ![个性推荐与推荐理由](docs/screenshots/discover.jpg) | ![按月查看发售与提醒](docs/screenshots/calendar.jpg) | ![查看关注对象的新作](docs/screenshots/following.jpg) |

| 离线资料库 | 数据备份与恢复 | 设置 |
| --- | --- | --- |
| ![离线编辑评分和收藏笔记](docs/screenshots/offline.jpg) | ![选择备份范围、恢复或回滚](docs/screenshots/backup.jpg) | ![设置搜索与分类入口](docs/screenshots/settings.jpg) |

</details>

截图来自 1.2.0 的手机尺寸浏览器视口，收藏、游玩记录和同步差异使用示例数据。[截图生成方法](docs/screenshots/README.md)

## 使用指南

### 查找作品与版本

- **全局搜索**支持中文译名、原文、作品编号和 VNDB 链接。输入「幸福噩梦」可同时查看作品、版本及关联角色和职员。输入 `v10957` 可直达作品详情。搜索历史保留最近 20 项，支持固定常用词。
- **分类与筛选**覆盖作品、版本、会社、人物、角色、标签和特征。作品可按标签组合、评分、票数、时长、发售时间和语言筛选。保存条件后可从首页复用，或开启新增结果提醒。
- **以图搜作品**可从搜索页选择封面或截图，也可从 Android 相册分享图片到应用。AnimeTrace 识别作品名后再查询 VNDB，SearchBox 可同时返回角色和作品资料。
- **作品详情**可查看简介、标签、评分分布、角色、主创、截图、系列关系和相似作品。发行版本按语言分组，可勾选 2–3 个版本对照平台、语言和规格。角色、会社、职员及标签均有独立详情页。
- **跨站搜索**内置 38 个站点，涵盖资源、攻略与补丁、数据库和社区。可切换原文、中文名、罗马音或 VN 编号。在「偏好与数据 → 跨站搜索源」中可置顶、排序、停用站点，或用 `https://example.org/search?q={q}` 格式添加搜索地址。
- **内置浏览器**可保留登录状态、将 VNDB 网页中文化，并把当前页面交给系统浏览器。跨站搜索和版本外链可分别设置打开方式。

### 收藏、关注与提醒

- 游客可使用本地收藏、评分、笔记、自定义文件夹和游玩记录。列表显示各状态的作品数，支持多语言标题、罗马音和别名搜索。筛选面板可保存智能收藏夹，也能从筛选结果或想玩列表中随机抽取作品。
- 使用 VNDB API Token 登录后可查看 VNDB 列表。检查收藏差异需要 `listread`，写入云端还需要 `listwrite`。上传自定义文件夹前，请在 VNDB 创建同名标签。同步中心可查看待处理任务、失败重试和离线下载进度。
- 首页可调整模块顺序、显示数量与预设。最近浏览保留 30 项。推荐榜单可按综合、票数、年度、中文或冷门佳作浏览，也可以按今晚、周末、长篇等条件挑选作品。
- 关注会社、声优和主创后，可集中查看新作动态。发售日历可按语言、平台和日期筛选，显示角色生日、作品周年及自设提醒，并导出 `.ics` 文件。
- 在「偏好与数据 → 隐私与提醒」中开启汉化提醒或通知栏计时控制，并授予通知权限。自动检查会在应用处于前台且联网时进行。Android 还提供桌面小组件和长按图标快捷入口。

### 游玩记录

在作品详情启动计时器，或按日期补录时长。可为每条路线记录进度、评分和笔记。向 VNDB 提交游玩时长投票时，还需在内置浏览器中登录对应账号。

「游玩统计」默认使用本地数据，可按账号选择合并 VNDB 游戏库。年度报告优先按评分日期统计，缺少评分日期时采用通关日期。时长优先使用每日日志。可查看跨年趋势、会社和主创偏好，导出年度十佳长图，或按月、季度和自选日期生成报告。

### 离线与备份

- **离线资料库**可批量保存作品，按需下载角色、发行版本和封面。离线时仍可搜索资料、编辑本地收藏，联网后再核对同步。可设置图片缓存上限，或在 Wi-Fi 下更新已保存满 30 天的资料。
- **本地备份**支持导出当前账号与环境的私有数据、设备共享数据或完整设备数据。恢复时可选择合并或覆盖。每日自动备份和回滚快照保留最近 5 份。换机前请把导出的文件保存到其他设备或云盘。
- **加密与 WebDAV**支持加密导出当前账号、解密导入，以及按设备保存多个备份版本。使用 HTTPS WebDAV 服务时，可选择仅 Wi-Fi、自动保存间隔和版本保留数量。连接信息与口令可选择在本机加密保存。

### 隐私与网络请求

本地收藏、文件夹和个人时长按账号及正式或沙盒环境分别存储。游玩日志默认在设备上共享，可在偏好中开启分账号日志。离线作品资料在本机同一环境的账号间共享。备份文件排除 API Token、登录凭据和网络缓存。应用可分别配置列表、详情、截图和剧透的显示规则。

| 服务 | 用途 |
| --- | --- |
| VNDB、Kana API 与图片服务 | 浏览、加载图片、同步收藏、查询评分和时长投票，以及检查已开启的追踪任务 |
| GitHub Releases | 首页检查更新、设置中手动检查和下载 APK |
| `workers.hekinyan.vip/v1/translate` | 点按翻译时发送相应文本 |
| AnimeTrace 或 SearchBox | 以图搜索时向所选服务发送图片 |
| 跨站搜索与外部链接 | 打开选定站点，搜索时传入标题或作品编号 |
| 用户配置的 WebDAV 服务器 | 连接、上传、下载和管理备份版本 |

## 开发与构建

项目使用 Vue 3、Vite、Ionic Vue 和 Capacitor 8。开发环境建议使用 Node.js 22.12+ 或 24 LTS。构建 Android 还需要 JDK 21、Android SDK Platform 36 和 Build Tools 36.0.0。

### 本地运行与测试

```bash
npm ci
node scripts/build-vndb-translator.cjs
npm run dev
```

安装依赖时，`postinstall` 会自动应用内置浏览器补丁。开发服务器将 `/api/vndb` 代理至 VNDB Kana API。网页环境可预览主要页面，内置浏览器、通知和桌面组件等功能依赖 Android 原生插件。

```bash
npm run verify
python -m pip install playwright==1.60.0
python -m playwright install chromium
npm run test:browser
```

`npm run verify` 依次执行 ESLint、渐进式类型检查、单元与回归测试、Vue 组件编译、加载性能检查、网页构建、版本一致性检查和脚本体积检查。`npm run test:browser` 会自动占用并释放本机 4178 端口。可用 `npm run test:browser -- navigation` 单独运行导航场景。README 截图脚本默认使用 5188 端口。参见[架构与测试说明](docs/architecture.md)和[截图与示例数据](docs/screenshots/README.md)。

### 构建 Android APK

每次更新网页代码后，在仓库根目录重新生成并同步资源。Capacitor 同步时也会生成原生插件清单。

```bash
npm run build
npx cap sync android
npm run check:android
cd android
./gradlew assembleDebug
```

Windows PowerShell 使用 `.\gradlew.bat assembleDebug`。调试包位于 `android/app/build/outputs/apk/debug/app-debug.apk`。配置签名后，在 `android/` 下运行 `./gradlew assembleRelease`，产物为 `app/build/outputs/apk/release/app-release.apk`。Release 启用了 R8 压缩与资源裁剪。

Android 的内置浏览器工具栏按钮、下载分发和 `MainActivity` 注册的本地插件依赖 Java 实现。网页预览和 iOS 工程不应用这些 Java 补丁。仓库也保留 iOS 工程。在 macOS 上安装 Xcode 后，可从根目录执行 `npx cap sync ios` 和 `npx cap open ios`。

### 代码导航

| 目录 | 内容 |
| --- | --- |
| [src/pages](src/pages) · [src/components](src/components) | 页面、作品详情、设置和可复用组件 |
| [src/api](src/api) · [src/composables](src/composables) | VNDB 接口、账号、收藏、搜索和游玩记录 |
| [src/utils](src/utils) | [按功能查找工具模块](docs/architecture.md#工具模块)，包括收藏、搜索、浏览器、记录、存储、备份和同步 |
| [src/i18n](src/i18n) · [src/router](src/router) | 多语言资源与路由 |
| [android](android) · [ios](ios) | Capacitor 原生工程 |
| [scripts](scripts) · [tests](tests) | 构建和检查脚本、单元测试、[浏览器回归](tests/browser)和[加载性能检查](tests/performance) |
| [scripts/vendor](scripts/vendor) · [scripts/screenshots](scripts/screenshots) | 第三方用户脚本与词典、[截图工具和示例数据](docs/screenshots/README.md) |
| [docs](docs) | [Kana API 中文参考](docs/vndb-api-kana.md)、截图和历次发布说明 |

## 发布与签名

1.2.1 沿用 1.2.0 的历史兼容签名。仓库中的 `android/app/debug.keystore` 是公开密钥，任何人都能用它签名。请从[本仓库的 Releases](https://github.com/isTurn/vndbest/releases) 下载安装包，可对照发布附件的 SHA-256 核验文件。

<details>
<summary>维护者构建与发布说明</summary>

- 版本号需同步更新 `package.json`、`package-lock.json`、`src/composables/useAppUpdate.js` 和 `android/app/build.gradle`。Android 版本编码按 `主版本 × 1000000 + 次版本 × 10000 + 修订号 × 100` 计算，1.2.1 对应 `1020100`。
- 本地使用独立签名时，配置 `ANDROID_KEYSTORE_PATH`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS` 和 `ANDROID_KEY_PASSWORD`。历史兼容构建可在本地单独设置 `VNDB_ALLOW_LEGACY_SIGNING=true`，此开关与独立签名变量互斥，且仅在 CI 之外生效。更换签名会影响已安装用户覆盖升级。
- [测试工作流](.github/workflows/test.yml) 在推送到 main 或向 main 提交拉取请求时执行网页、浏览器和 Android 检查，也可手动运行。[发布工作流](.github/workflows/release.yml) 由 `v*` 标签推送触发，复用上述检查，确认标签与项目版本一致后读取 `docs/release-notes/<版本>.md`，并校验 APK 签名后上传到 GitHub Releases。
- CI 需要配置 `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD` 和 `ANDROID_CERT_SHA256` 五项 Secrets。签名材料缺失或指纹不匹配时工作流会停止。
- 如只需修改已发布版本的说明，更新对应的 Markdown 文件并推送到 main。[说明同步工作流](.github/workflows/sync-release-notes.yml) 会更新已有 Release 的正文。

</details>

## 来源与致谢

本项目 fork 自 [Cyancat000/vndbest](https://github.com/Cyancat000/vndbest)，由 [isTurn](https://github.com/isTurn/vndbest) 与 [Hatsube01](https://github.com/Hatsube01) 继续维护和发布。VNDBest 是独立开发的第三方客户端，资料来自 VNDB 及其贡献者。[VNDB 使用条款](https://vndb.org/d17)

| 第三方资源 | 用途 |
| --- | --- |
| [VNDB优先原文和中文化 v5.0.1](https://greasyfork.org/zh-CN/scripts/442355) | 内置浏览器中的 VNDB 中文界面 |
| [VNDBTranslatorLib v5.0.0](https://greasyfork.org/scripts/445990-vndbtranslatorlib) | 中文化脚本使用的翻译词典 |
| [VNDB跨站搜索 v2.8.0](https://greasyfork.org/zh-CN/scripts/600569) | 跨站搜索的站点与搜索规则来源 |

## 许可证

本仓库未声明开源许可证，默认保留所有权利。如需使用代码，请先联系仓库维护者。第三方脚本、图片与资料的权利归各自权利人所有。
