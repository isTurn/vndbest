# VNDBest

[![版本 1.3.1](https://img.shields.io/badge/version-1.3.1-0F766E.svg)](https://github.com/isTurn/vndbest/releases/tag/v1.3.1)
[![Android 7.0+](https://img.shields.io/badge/Android-7.0%2B-3DDC84.svg)](#安装与升级)
[![main 分支检查](https://github.com/isTurn/vndbest/actions/workflows/test.yml/badge.svg?branch=main)](https://github.com/isTurn/vndbest/actions/workflows/test.yml)
[![Vue 3.5](https://img.shields.io/badge/Vue-3.5-42b883.svg)](https://vuejs.org/)
[![Capacitor 8](https://img.shields.io/badge/Capacitor-8-119EFF.svg)](https://capacitorjs.com/)

VNDBest 是 [VNDB](https://vndb.org/) 的第三方 Android 和 Windows 客户端，支持中文、英文和日文界面。你可以用中文译名查找视觉小说，追踪汉化和发售日期，整理收藏，记录每条路线的进度。**无需登录即可使用本地收藏和游玩记录。**

**下载 1.3.1**　[Android APK](https://github.com/isTurn/vndbest/releases/download/v1.3.1/vndb-1.3.1.apk) · [Windows x64 安装包](https://github.com/isTurn/vndbest/releases/download/v1.3.1/VNDBest-1.3.1-win-x64.msi) · [Windows x64 免安装版](https://github.com/isTurn/vndbest/releases/download/v1.3.1/VNDBest-1.3.1-win-x64.zip)

[发布说明](https://github.com/isTurn/vndbest/releases/tag/v1.3.1) · [全部版本](https://github.com/isTurn/vndbest/releases) · [更新日志](CHANGELOG.md)

> **源码与安装包**　1.3.1 包含 Windows 桌面适配、数据恢复与检查、快速返回修复等更新，见[更新日志](CHANGELOG.md)。安装包在「设置 → 关于」显示源码提交、构建时间和本地修改标记。后续 `main` 改动以尚未发布的记录为准。

[安装与升级](#安装与升级) · [新版功能](#新版功能) · [使用指南](#使用指南) · [收藏同步](#账号与收藏同步) · [备份与恢复](#离线与备份) · [隐私](#隐私与网络请求) · [截图](#截图) · [开发与构建](#开发与构建) · [许可证](#许可证)

## 安装与升级

**Android**　最低系统版本为 Android 7.0（API 24），包名为 `com.vndb`。下载 APK 后，在 Android 文件管理器中打开安装包。若系统提示，请仅为打开该文件的应用授予安装权限。

| 当前安装情况 | 升级到本仓库 1.3.1 的方式 |
| --- | --- |
| 本仓库发布的 1.1.4、1.2.0、1.2.1 或 1.3.0 | 包名和签名证书一致，可直接覆盖安装。 |
| 旧包名为 `com.cyancat.vndbest` | Android 会将它们视为两个应用。保留旧版，先导出可备份的数据，在新版导入并核对后再决定是否卸载旧版。 |
| 包名相同但签名不同 | Android 会拒绝覆盖安装。先把备份保存到应用目录之外，确认文件可读后再卸载旧版。卸载会清除应用内数据。 |

**Windows x64**　使用 MSI 安装需要管理员权限。免安装版请完整解压 ZIP 后运行 `VNDBest.exe`。两种版本均包含 .NET 运行时，仍需 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)。个人资料保存在 `%LOCALAPPDATA%\VNDBest\Profile`，升级时请保留该目录。

> **升级前请先[导出完整备份](#离线与备份)。** 自 1.3.0 起会自动迁移较大的收藏和游玩日志，旧版无法直接读取迁移后的数据。

> **下载安全**　1.3.1 沿用已公开的历史签名密钥，仅凭签名无法判断 APK 是否来自本仓库。请从上方发布页下载，并按[发布与签名](#发布与签名)核对文件的 SHA-256。

## 新版功能

1.3.1 重点完善 Windows 桌面操作、数据恢复与只读检查、设置定位和快速返回。下表概览当前版本功能，完整改动见[更新日志](CHANGELOG.md)。

| 想做什么 | 入口和操作 |
| --- | --- |
| 决定下一部玩什么 | 在「发现」按近期佳作、上次通关或关注的会社选作品。在作品的标签页标记喜欢或排除的标签，在「偏好与数据」管理推荐偏好。 |
| 安排待玩顺序 | 在「收藏列表 → 本地」打开「待玩计划与导入」。此入口和回收站位于列表工具栏，无需先展开高级工具。给想玩的作品排优先级、调整顺序、填起止日期，按每周可用时间估算剩余天数。缺少时长的作品单独计数。 |
| 从表格导入作品 | 先导出 CSV 查看列名。导入时相同 VNDB 编号会跳过，同名不同编号需手动勾选。可检查无效行和新增项再确认。支持 29 列和旧版 CSV，最多 24 MiB。可迁移本地作品收藏、状态、评分、日期、笔记、待玩计划、多语言标题和部分作品资料。文件夹按名称匹配或新建。文件夹层级、样式、其他类型收藏和游玩日志需通过备份迁移。回收站在同一面板，最多保留最近 50 项。 |
| 找到角色和相关作品 | 角色详情支持分组、评分、筛选收藏和查看相似角色。作品页提供版本差异、系列关系和图集浏览。阅读简介时可对照译文。点「展开剧透内容」仅展开当前段落，再点可收起。翻译简介时会排除剧透正文。 |
| 保存复杂筛选 | 在作品搜索中展开筛选，可导出、粘贴和导入 JSON。按账号在本机自动保留最近 5 组成功提交的非默认条件，可关闭、清空或手动记住。分享前核对关键词和筛选项。跨站搜索源可单独导入导出。 |
| 查看关注动态 | 「消息中心」按日期汇总关注、汉化、已保存搜索和日历提醒。可以分组查看、标为已读、忽略或从汇总隐藏。汉化提醒支持简繁、平台、来源、完整发行和排除试玩。升级后首次完整检查先记录已有版本，后续检查才提示新增或变更。 |
| 记录路线与周目 | 可暂停、继续、切换作品和修正时长，按路线关联角色并记录周目。首页会提示长期搁置的作品，确认后才改收藏状态。游玩统计增加目标、回顾和导出。 |
| 整理本机数据 | 离线库支持按标题、角色、标签等检索，可选择下载范围和单独清理封面。同步中心可看失败原因、处理冲突并重试。 |
| 有选择地恢复 | 备份预览可按类别或作品核对增删改。支持压缩流的设备可导出 gzip，文件与解压后的内容均不得超过 24 MiB，实际恢复容量取决于设备剩余配额。压缩文件仍需妥善保管。WebDAV 版本按设备分组，支持手动恢复或单独开启双向同步。 |
| 调整显示 | 在「偏好与数据」切换简繁、导入导出主题、调整圆角和半透明卡片模糊。系统强调色需 Android 12 或更高版本。壁纸模糊可单独设置。 |

**Android 可选功能**　在「偏好与数据 → Android」配置长按图标的快捷入口、系统验证和截屏限制。开启应用锁前请先设置系统锁屏方式。锁定时也会隐藏最近任务预览，桌面小组件和通知可能仍显示作品信息。

三项后台任务默认关闭，可分别开启。Android 根据系统调度执行，支持 1、6、12 或 24 小时间隔、仅不限流量网络、仅充电以及低电量时暂停。系统省电策略可能导致延迟。返回前台后停止后台维护。

- **关注与汉化**　按公开编号检查会社、职员新作，以及已开启汉化提醒的新增版本和发行日期。点通知进入消息中心刷新详情。
- **WebDAV 后台备份**　在备份页保存连接并选择自动保存间隔，再到 Android 设置为当前账号和环境开启后台备份。沿用加密、Wi-Fi 和版本保留设置。后台只上传和核对备份，双向合并在前台进行。
- **离线库后台更新**　同时开启「Wi-Fi 更新过期资料」。每次最多更新 8 部过期作品，跳过手动队列中的项目。

## 使用指南

### 查找作品与版本

- **全局搜索**　输入中文译名或原文查看作品、发行版本和相关人物。输入 `v10957` 或粘贴 `https://vndb.org/v10957`，点按打开按钮即可直达详情。搜索历史保留最近 20 项，常用词可以固定。
- **分类与筛选**　可搜索作品、版本、会社、职员、角色、标签和特征。作品可按标签组合、评分、票数、时长、发售时间和语言筛选。保存条件后可从首页复用，或开启新增结果提醒。
- **以图搜作品**　在搜索页选择封面或截图，也可从 Android 相册分享图片。所选服务会收到图片。AnimeTrace 识别作品名后，应用再查询 VNDB。SearchBox 可返回作品和角色资料。
- **跨站搜索**　内置 38 个站点，可切换原文、中文名、罗马音或作品编号。在「设置 → 偏好与数据 → 跨站搜索源」中可置顶、排序或停用站点。自定义搜索地址须使用 HTTPS 并包含 `{q}`，例如 `https://example.org/search?q={q}`。
- **Android 内置浏览器**　支持保留登录状态、将 VNDB 网页中文化，以及把当前页面交给系统浏览器。跨站搜索和版本外链可分别设置打开方式。Windows 统一使用系统默认浏览器，详细差异见 [Windows 客户端说明](docs/windows-client.md)。

### 作品对比与汉化追踪

| 想做什么 | 从哪里开始 |
| --- | --- |
| 比较不同作品 | 在作品详情点「加入对比」，或到首页「作品对比」输入编号、链接或收藏标题。默认最多 4 部，可调整为 2–10 部。左右滑动查看评分、时长、收藏状态和共同标签、声优、主创。 |
| 比较同一作品的发行版本 | 在作品详情的版本列表中勾选 2–3 个版本，对照平台、语言和规格，也可只看差异。 |
| 查找中文版本 | 首页「汉化动态」可看最近和即将发售的中文版本，按简繁、平台、官方或民间、是否为补丁筛选。可只看「本地想玩」或「本地收藏与追踪」。 |
| 追踪某部作品 | 在作品详情点「追踪汉化」。如需通知，在「设置 → 偏好与数据 → 隐私与提醒」开启汉化提醒，并授予通知权限。 |

### 收藏、关注与提醒

- 没有本地收藏时，首页提供入门入口，可直接搜索、打开收藏或恢复备份，也可选择不再显示。无需登录即可开始使用。
- 本地收藏支持评分、笔记、自定义文件夹和智能收藏夹。列表可按多语言标题、罗马音和别名搜索，也可以从筛选结果或想玩列表中随机抽取作品。
- 首页可调整模块顺序、显示数量和快捷入口。最近浏览保留 30 项。推荐榜单支持按综合、票数、年度、中文或冷门佳作浏览，也能按今晚、周末、长篇等条件挑选作品。
- 关注会社、声优和主创后，可在「关注动态」查看新作。发售日历可按语言、平台和日期筛选，显示角色生日、作品周年和自设提醒，支持导出 `.ics` 文件。
- 在「设置 → 偏好与数据」中可搜索选项，调整字号、字重、行距、强调色、OLED 模式和卡片字段。底部第三个标签可切换为列表、汉化、记录或发现。Android 还提供桌面小组件和长按图标快捷入口。

### 账号与收藏同步

1. 在 VNDB 网站登录，打开「My Profile → Applications」生成 API Token。检查收藏差异需要 `listread`，要写入 VNDB 列表还需要 `listwrite`。
2. 在应用的「设置」页点「未登录」，输入 Token 登录。**本地收藏按账号和环境隔离**，游客、已登录账号、正式环境和沙盒环境看到的内容可能不同。若列表看起来为空，先核对当前账号和环境。
3. 进入「设置 → 同步中心 → 双向收藏同步」，点「检查差异」。按字段选择保留本地或云端的状态、文件夹、评分、笔记和起止日期。上传自定义文件夹前，请在 VNDB 创建同名标签。
4. 核对后再确认写入。开启自动同步后，应用只会自动处理已有同步基准、两端都存在且每个差异字段都能确定来源的作品。仅一端存在的作品或双方冲突的字段，仍需手动核对。

收藏同步只处理列表字段。迁移游玩日志、搜索历史或偏好设置时，请使用[备份与恢复](#离线与备份)。VNDB 自动收藏同步需要前台联网。另提供可选的 [Android 后台检查与备份](#新版功能)。

### 游玩记录

在作品详情启动计时器，或按日期补录时长。每条路线都可记录进度、评分和笔记。Android 的通知栏计时控制可在「偏好与数据 → 隐私与提醒」中开启。Android 向 VNDB 提交时长投票还需在内置浏览器中登录对应账号，API Token 无法替代网页登录。Windows 保留本地时长填写，网页投票通过默认浏览器单独完成。

「游玩统计」默认使用本地数据，可按需勾选「合并 VNDB 游戏库」。年度报告中，**通关数按通关日期统计，评分优先按评分日期统计**，没有评分日期时才用通关日期。同一作品有有效的每日时长日志时，统计不会再叠加该作的时长投票。支持查看跨年趋势、会社和主创偏好，导出年度十佳长图，或按月、季度和自选日期生成报告。

### 离线与备份

**离线阅读**　从首页「离线库」批量保存作品，可选角色、发行版本和封面。离线时仍能搜索已保存的资料、编辑本地收藏，联网后再核对同步。开启自动更新后，移动端会在前台连接 Wi-Fi 时检查保存已满 30 天的资料。Windows 在应用打开且联网时检查，也支持有线网络。

**本地存储**　大份收藏、文件夹和游玩日志自动迁移到 IndexedDB。小记录保留原存储格式。旧客户端无法直接读取迁移后的索引，升级前和回退旧版前请先导出完整备份。不要单独清除站点数据库。

「设置 → 存储与缓存」提供收藏数据的只读检查，检查本机旧数据及各账号、环境的收藏与文件夹格式、重复项和关联关系。检查需主动点击，不上传或自动修复，不覆盖游玩日志、备份或服务器数据。发现问题后先导出当前数据或原始恢复文件，再核对处理。

**换机或重装**　进入「设置 → 存储与缓存 → 管理备份」。先结束正在运行的计时器，再按用途选择导出范围。

| 导出范围 | 适合的场景 | 主要内容 |
| --- | --- | --- |
| 当前账号和环境 | 只迁移一个账号或游客资料 | 本地收藏、文件夹、个人时长、独立日志、汉化追踪等。恢复时须匹配原账号和环境。 |
| 设备共享数据 | 迁移通用偏好和默认日志 | 共享游玩日志、搜索历史、已保存的搜索和部分设置，不含账号私有收藏。 |
| 完整设备备份 | 换机时保留多个账号的本地资料 | 本应用支持备份的各账号和设备共享数据。文件可能包含其他账号的私人记录，请妥善保管。 |

- **导出**　普通 JSON 备份上限为 5 MiB。备份不含 API Token、登录凭据、网络缓存、离线资料库或正在运行的计时器。将文件复制到应用目录之外，换机后需重新登录并下载离线资料。
- **恢复**　在「导入并恢复」中选择文件，核对预览和范围，再选「合并到本机」或「覆盖应用数据」。覆盖会替换所选范围内的数据，备份中缺失的项目也可能被清除。建议先导出当前数据。
- **本机快照**　每日自动备份、手动导出完整备份、恢复前和接收 WebDAV 双向同步变更前生成的快照共用最近 **5 份**的保留额度。开启自动备份后，应用在前台检查距上次快照是否已满 24 小时。卸载应用或清除应用数据会丢失本机快照。

#### WebDAV 与加密导出

两种 WebDAV 方式都使用 HTTPS，传输范围均为当前账号和环境。**HTTPS 保护传输过程，服务器上的备份文件是否加密取决于所选方式和口令。**

| 入口 | 文件与凭据的处理方式 |
| --- | --- |
| WebDAV 手动备份 | 手动上传或下载，文件为明文。凭据只在面板打开期间使用。下载后先预览，再确认恢复。 |
| 加密备份与 WebDAV 版本 | 填写加密口令后可加密导出或上传，**口令留空时远端文件为明文**。可设置仅 Wi-Fi、自动保存间隔和每台设备的版本保留数，也可选择在本机加密保存连接信息与口令。 |

**WebDAV 双向同步**　在「加密备份、WebDAV 版本与双向同步」中勾选「自动双向同步收藏与独立游玩日志」，两端使用相同目录、账号、环境和口令，不同的设备名。首次连接合并两端条目，前台约每分钟检查增量，支持立即检查和暂停。暂停仅在当前连接有效。未设置口令时，同步文件也会以明文保存。

- 独立日志可合并不同日期的修改。计时中暂缓日志同步。共享日志与自建文件夹归属留在本机。
- 删除或同一条记录发生冲突时，在同步面板查看本机和远端内容，逐条选择后确认。选择「已删除」会移除另一端的记录。
- 服务端须支持条件写入，允许跨域使用 `If-Match` 和 `If-None-Match` 并公开强 `ETag`。单条增量记录上限约 3 MiB。请保留同步目录中由应用管理的索引与数据文件。

加密口令与 WebDAV 应用密码用途不同。请另行妥善保存加密口令，换机后解密仍需要它。若要迁移默认的共享游玩日志，请另行导出设备共享数据或完整设备备份。

### 隐私与网络请求

「设置 → 关于 → 故障诊断」可预览并导出诊断摘要。应用仅在本次运行的内存中保留最近 40 条错误分类，重启后清空。摘要包含构建信息、平台和错误发生阶段，不读取账号、令牌、网址或正文，不自动上传。分享前请核对预览内容。

游玩日志默认在设备上共享。开启「偏好与数据 → 隐私与提醒 → 分账号使用独立日志」后可记录独立日志，切回即可查看共享日志。离线作品资料由本机同一环境的账号共享。列表、详情、截图和剧透可以分别设置显示规则。

| 服务 | 何时使用、发送什么 |
| --- | --- |
| VNDB、Kana API 与图片服务 | 搜索和浏览时请求条目与图片。登录后可读取列表，确认同步或启用自动同步后可写入所选收藏字段。追踪检查也会请求相关条目。 |
| GitHub Releases | 首页自动检查或在设置中手动检查新版本，按用户选择下载 APK。 |
| [ZVO 翻译](https://github.com/xnx3/translate) | 点按标有 ZVO 的翻译按钮后，将所选简介或摘录和目标语言发送到 `api-translate.zvo.cn`。连接失败、超时或服务端故障时，改用同一服务的备用节点 `america.api.translate.zvo.cn`。限流时停止请求。简介翻译排除剧透正文，单独翻译展开的剧透时才会发送该段。最近 150 项简介译文缓存在本机，命中缓存时无需联网。 |
| AnimeTrace 或 SearchBox | 以图搜索时向所选服务上传图片。请先裁掉截图中的个人信息。 |
| 跨站搜索与外部链接 | 打开所选站点，搜索时传入标题或作品编号。 |
| Bangumi、Steam、DLsite | 在已关联作品上点「查询详情」才向相应站点发送条目编号。可查看站点返回的评分、发售日期、价格等资料，查询失败仍可打开原站。 |
| Android 后台检查 | 开启后向 VNDB 查询公开编号，不携带账号令牌。系统决定执行时间。 |
| 用户配置的 WebDAV 服务器 | 使用连接凭据访问指定目录，上传、下载或管理备份文件。 |

## 截图

以下截图展示 `main` 分支的手机和平板浏览器布局。收藏、游玩记录、对照译文、恢复预览和同步差异使用示例数据。[截图生成方法](docs/screenshots/README.md)

### 首页与收藏

| 首页仪表盘 | 收藏列表 | 作品详情 |
| --- | --- | --- |
| ![本月游玩概览、消息中心和继续游玩](docs/screenshots/home.jpg) | ![本地收藏、分组计数和列表搜索](docs/screenshots/list.jpg) | ![作品封面、评分和快捷操作](docs/screenshots/vn-detail.jpg) |

### 角色资料与阅读

| 角色详情 | 特征筛选 | 深色模式 | 原文与译文对照 |
| --- | --- | --- | --- |
| ![角色立绘、声优和生日](docs/screenshots/character-detail.jpg) | ![按剧透等级、关键词和分组筛选特征](docs/screenshots/character-traits.jpg) | ![深色模式下的双语特征](docs/screenshots/character-dark.jpg) | ![分段对照阅读角色简介](docs/screenshots/reading.jpg) |

### 汉化、对比与同步

| 汉化动态 | 作品对比 | 双向收藏同步 | 偏好与数据 |
| --- | --- | --- | --- |
| ![筛选官方中文版本](docs/screenshots/translations.jpg) | ![并排比较两部作品的评分、时长和中文支持](docs/screenshots/compare.jpg) | ![逐项选择本地或云端的评分、笔记与日期](docs/screenshots/merge.jpg) | ![实时预览卡片、字号和圆角](docs/screenshots/preferences.jpg) |

### 游玩与统计

| 游玩日志 | 自定义目标 | 年度回顾 |
| --- | --- | --- |
| ![路线顺序、完成进度与独立计时](docs/screenshots/journal.jpg) | ![年度通关目标、每月时长目标和趋势](docs/screenshots/goals.jpg) | ![年度回顾配色与单页导出](docs/screenshots/recap.jpg) |

### 平板双栏

![左侧浏览本地收藏，右侧查看选中作品的详情和发行版本](docs/screenshots/tablet.jpg)

<details>
<summary>查看更多截图，含统计、搜索、版本、日历、离线库与备份</summary>

| 年度报告 | 活跃热力图与跨年累计 | 自定义时段统计 |
| --- | --- | --- |
| ![每月通关数和评分分布](docs/screenshots/records.jpg) | ![全年活跃日期、完成率和年度趋势](docs/screenshots/records-heat.jpg) | ![本季度游玩时长、通关和连续游玩天数](docs/screenshots/period.jpg) |

| 全局搜索 | 搜索历史 | 跨站搜索 |
| --- | --- | --- |
| ![按中文关键词搜索作品和发行版本](docs/screenshots/search.jpg) | ![搜索历史和分类入口](docs/screenshots/search-history.jpg) | ![切换搜索标题和站点](docs/screenshots/cross-search.jpg) |

| 标签筛选 | 版本列表 | 版本详情 |
| --- | --- | --- |
| ![筛选弹层与已选标签](docs/screenshots/filters.jpg) | ![发行语言、平台与日期](docs/screenshots/release-list.jpg) | ![版本规格、关联作品和外部链接](docs/screenshots/release-detail.jpg) |

| 推荐榜单 | 发售日历 | 关注动态 |
| --- | --- | --- |
| ![个性推荐与推荐理由](docs/screenshots/discover.jpg) | ![按月查看发售与提醒](docs/screenshots/calendar.jpg) | ![查看关注对象的新作](docs/screenshots/following.jpg) |

| 离线资料库 | 数据备份 | 选择性恢复 | 设置 |
| --- | --- | --- | --- |
| ![离线编辑评分和收藏笔记](docs/screenshots/offline.jpg) | ![选择导出范围与压缩格式](docs/screenshots/backup.jpg) | ![比较本机和备份数据，选择恢复内容](docs/screenshots/restore.jpg) | ![设置搜索与分类入口](docs/screenshots/settings.jpg) |

</details>

## 开发与构建

以下步骤针对 `main` 分支。要查看与双端发布包对应的源码，请切换到 [v1.3.1 标签](https://github.com/isTurn/vndbest/tree/v1.3.1)。

### 本地运行与测试

项目使用 Vue 3、Vite、Ionic Vue 和 Capacitor 8。建议使用 Node.js 22.12+ 或 24 LTS。克隆仓库后，在根目录执行以下命令。

```bash
npm ci
npm run dev
```

`npm ci` 的 `postinstall` 会自动应用 Android 内置浏览器补丁。仓库已包含生成好的中文化脚本。只有更新 [用户脚本或词典](scripts/vendor) 时，才需要运行 `node scripts/build-vndb-translator.cjs` 并提交更新后的 `public/vndb-translator.js`。

开发服务器将 `/api/vndb` 和 `/api/vndb-sandbox` 分别代理到正式和沙盒 API。网页可预览主要页面，Android 内置浏览器补丁、通知栏控制和桌面小组件需要在设备或模拟器上验证。

在另一个终端从根目录运行检查。浏览器测试可使用与 CI 相同的 Python 3.12。首次运行需安装 Playwright 和 Chromium。

```bash
npm run verify
python -m pip install playwright==1.60.0
python -m playwright install chromium
npm run test:browser
```

- `npm run verify` 执行 ESLint、类型检查、单元与回归测试、Vue 组件编译、加载性能检查、网页构建、版本一致性检查和脚本体积检查。
- `npm run test:browser` 单独执行浏览器测试，会自行启动服务，请留出 `127.0.0.1:4178`。可用 `npm run test:browser -- navigation` 只跑导航场景。Linux CI 使用 Ubuntu 24.04 和 `python -m playwright install --with-deps chromium`。
- [README 截图工具](docs/screenshots/README.md)另需 Pillow 和运行在 5188 端口的开发服务器。更多说明见[贡献指南](CONTRIBUTING.md)和[架构与验证](docs/architecture.md)。

### 构建 Windows 客户端

Windows 客户端基于 .NET 8 和 WebView2。在 Windows 上安装 .NET 8 SDK 和 [WebView2 运行时](https://developer.microsoft.com/microsoft-edge/webview2/)，完成上面的 `npm ci` 后执行以下命令。

```powershell
npm run build
dotnet build desktop/VNDBest.csproj -c Release
& ./desktop/bin/Release/net8.0-windows/VNDBest.exe
```

需要 Windows x64 安装包时，在仓库根目录运行 `npm run package:windows`。脚本会构建网页，使用本项目目录下的 WiX 和系统自带的 tar.exe，在 `desktop/bin/packages/` 生成 MSI、免安装 ZIP 和 SHA-256 校验文件。首次打包需联网获取工具和运行时。两种包均包含 .NET 运行时，仍需系统具备 WebView2。MSI 安装到 Program Files 并创建桌面和开始菜单快捷方式，需要管理员权限。ZIP 应完整解压后再运行 VNDBest.exe。卸载或删除程序目录不会删除个人资料。

客户端使用打包的本地网页，运行时无需启动 Vite。保留输出目录内的 `app`、`runtimes` 和依赖文件。个人资料存放在 `%LOCALAPPDATA%\VNDBest\Profile`。外链交给系统默认浏览器，Android 的小组件、应用锁和通知栏操作仅在 Android 上可用。Windows 版不会下载 APK 更新。Windows 提供发布页入口，使用原生另存为窗口导出文件，并隐藏依赖内置浏览器的操作。功能差异和代码入口见 [Windows 客户端说明](docs/windows-client.md)。

### 构建 Android APK

先安装 JDK 21、Android SDK Platform 36 和 Build Tools 36.0.0，并配置 Android SDK 路径。完成 `npm ci` 后，从仓库根目录执行以下命令。每次修改网页代码后都要重新构建并同步，确保 APK 包含最新资源。

```bash
npm run build
npx cap sync android
npm run check:android
cd android
```

在 `android/` 目录中按终端选择一条命令。

| 终端 | 构建调试包 |
| --- | --- |
| macOS / Linux | `./gradlew :app:assembleDebug` |
| Windows PowerShell | `.\gradlew.bat :app:assembleDebug` |

调试包位于仓库根目录下的 `android/app/build/outputs/apk/debug/app-debug.apk`。调试版与发布版使用相同包名，建议在模拟器或独立测试设备上安装，避免影响日常数据。

配置[发布签名](#发布与签名)后，将上面的任务名替换为 `:app:assembleRelease`。发布包启用 R8 压缩和资源裁剪，输出到 `android/app/build/outputs/apk/release/app-release.apk`。

### iOS 工程

仓库保留了 iOS 工程。使用安装了 Xcode 的 macOS，在仓库根目录完成 `npm ci` 后执行以下命令。

```bash
npm run build
npx cap sync ios
npx cap open ios
```

当前 [CI](.github/workflows/test.yml) 覆盖网页、Chromium、Android 及 Windows 原生宿主检查。相关改动还会做 Windows 交叉编译，实际系统对话框和多显示器交互仍需单独验证。iOS 构建需在 Xcode 中单独验证，Android 的 Java 插件和浏览器补丁不适用于 iOS。

维护文档包括[双平台发布](docs/releasing.md)、[性能基线](docs/performance.md)和[构建缓存与磁盘占用](docs/development-storage.md)。`npm run dev:storage` 默认只查看占用，不清理文件。`npm run licenses:report` 可离线生成 npm 依赖声明的许可证清单，未包含完整授权正文和非 npm 资源。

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

Android 1.3.1 沿用 1.2.1 的历史兼容签名。仓库中的 `android/app/debug.keystore` 包含公开可用的签名私钥，其他人也能用它签名。核验下载文件时，请将计算结果与 [GitHub 发布附件](https://github.com/isTurn/vndbest/releases/tag/v1.3.1)的 **APK 文件摘要** 对照。文件摘要和签名证书指纹是两个不同的值。

Android 和 Windows 安装包的 SHA-256 可在[校验文件](https://github.com/isTurn/vndbest/releases/download/v1.3.1/SHA256SUMS)中查看。核验时将下表中的文件名换成下载的 MSI 或 ZIP 文件名。

在下载目录中执行对应命令。若摘要不一致，请停止安装并重新核对下载来源和版本。

| 系统 | 计算 SHA-256 |
| --- | --- |
| Windows PowerShell | `Get-FileHash -Algorithm SHA256 .\vndb-1.3.1.apk` |
| macOS | `shasum -a 256 vndb-1.3.1.apk` |
| Linux | `sha256sum vndb-1.3.1.apk` |

<details>
<summary>维护者构建与发布说明</summary>

1. **核对版本。** 同步更新 `package.json`、`package-lock.json`、`src/composables/useAppUpdate.js` 和 `android/app/build.gradle`，填写 `docs/release-notes/<版本>.md`，运行 `npm run check:version`。Android 版本编码按 `主版本 × 1000000 + 次版本 × 10000 + 修订号 × 100` 计算，1.3.1 对应 `1030100`。
2. **配置签名。** 本地发布构建使用 `ANDROID_KEYSTORE_PATH`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS` 和 `ANDROID_KEY_PASSWORD`。如需复现历史兼容构建，可在本地单独设置 `VNDB_ALLOW_LEGACY_SIGNING=true`。该开关仅在 CI 之外且未配置独立签名变量时生效。更换证书前应考虑现有用户的升级路径。
3. **区分测试与发布。** 推送代码或向主分支提交代码拉取请求会按改动范围运行[测试工作流](.github/workflows/test.yml)。只改文档、截图脚本或模板会跳过此测试工作流。推送 `v*` 标签才会触发[双平台发布工作流](.github/workflows/release.yml)。标签须与项目版本完全匹配，例如 `v1.3.1`。当前源码会从同一提交构建 APK、Windows MSI 和 ZIP，核对构建信息并汇总 `SHA256SUMS`，先上传草稿并下载验证，全部成功后公开。流程不追补旧标签的附件。本地仍可运行 `npm run package:windows`。详见[发布流程与失败重试](docs/releasing.md)。
4. **配置发布工作流的 Secrets。** 需要 `ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD` 和 `ANDROID_CERT_SHA256`。最后一项是签名证书指纹。普通测试无需配置发布签名。发布后请同步核对 README 的版本、下载链接和文件摘要。
5. **仅更正发布说明。** 修改对应的 `docs/release-notes/<版本>.md` 并推送到 `main`，[说明同步工作流](.github/workflows/sync-release-notes.yml)会更新已有 Release 的正文，保留全部安装包附件。

</details>

## 来源与致谢

本项目 fork 自 [Cyancat000/vndbest](https://github.com/Cyancat000/vndbest)，由 [isTurn](https://github.com/isTurn/vndbest) 与 [Hatsube01](https://github.com/Hatsube01) 继续维护和发布。作品资料来自 VNDB 及其贡献者。使用数据前请阅读 [VNDB 数据许可](https://vndb.org/d17#4)。

### 第三方脚本与数据

下表列出当前源码集成的第三方脚本版本。脚本副本保存在 [scripts/vendor](scripts/vendor)。

| 第三方资源 | 仓库集成版本 | 用途及适用范围 | 上游许可 |
| --- | --- | --- | --- |
| [VNDB优先原文和中文化](https://greasyfork.org/zh-CN/scripts/442355) | 5.0.2 | Android 内置浏览器中的 VNDB 网页中文化，Windows 不注入该脚本 | GPL-3.0 |
| [VNDBTranslatorLib](https://greasyfork.org/scripts/445990-vndbtranslatorlib) | 5.0.1 | 上述网页中文化脚本使用的词典 | MIT |
| [VNDB跨站搜索](https://sleazyfork.org/zh-CN/scripts/600569) | 2.9.0 | 跨站搜索站点和规则来源。Windows 保留搜索链接，Android 另有内置网页脚本适配 | MIT |

网页中文化与应用内的简介、摘录翻译分别实现。Windows 保留应用内翻译能力。脚本的上游更新不会自动进入应用，升级时需核对规则、重新生成打包脚本并验证兼容性。

### 框架与插件

版本以 [package-lock.json](package-lock.json) 和 [Windows 工程](desktop/VNDBest.csproj) 的锁定依赖为准。

| 组件 | 当前版本 | 用途及适用范围 |
| --- | --- | --- |
| [Vue](https://github.com/vuejs/core) / [Ionic Vue](https://github.com/ionic-team/ionic-framework) | 3.5.35 / 8.8.10 | 共用界面和页面导航 |
| [Capacitor](https://github.com/ionic-team/capacitor) | 8.4.0 | 移动客户端原生桥接，Windows 使用独立的 .NET 宿主 |
| [Capgo InAppBrowser](https://github.com/Cap-go/capacitor-inappbrowser) | 8.6.13 | Android 内置浏览器、工具栏和页面注入，Windows 不启用。仓库维护配套 Android 补丁 |
| [Capacitor App](https://github.com/ionic-team/capacitor-plugins/tree/main/app) | 8.1.0 | 移动端应用生命周期监听 |
| [Capacitor Network](https://github.com/ionic-team/capacitor-plugins/tree/main/network) | 8.0.2 | 网络状态监听，网页实现用于 Windows，移动端 Wi-Fi 限制独立处理 |
| [Capacitor Local Notifications](https://github.com/ionic-team/capacitor-plugins/tree/main/local-notifications) / [Status Bar](https://github.com/ionic-team/capacitor-plugins/tree/main/status-bar) | 8.3.2 / 8.0.2 | Android 通知与状态栏适配，Windows 不启用对应原生功能 |
| [Microsoft WebView2](https://learn.microsoft.com/microsoft-edge/webview2/) | SDK 1.0.3537.50 | Windows 本地应用界面的渲染和宿主集成。运行时由系统提供，外部网页使用默认浏览器 |
| [OpenCC JavaScript](https://github.com/nk2028/opencc-js) | 1.4.2 | 简繁界面转换 |
| [Iconify Vue](https://github.com/iconify/iconify) | 5.0.1 | 界面图标，图标数据随应用打包 |
| [idb](https://github.com/jakearchibald/idb) / [Fuse.js](https://github.com/krisk/Fuse) | 8.0.4 / 7.5.0 | IndexedDB 存储与本地模糊搜索 |

文件保存、图片相册、外部浏览器选择、Cookie 持久化、分享接收及 Android 设备设置还使用项目自行维护的原生插件，源码位于 [android/app/src/main/java](android/app/src/main/java)。Windows 的文件保存由桌面宿主实现，其他端差异见 [Windows 客户端说明](docs/windows-client.md)。

## 许可证

本仓库未声明开源许可证，默认保留所有权利。如需使用代码，请先联系仓库维护者。第三方脚本、图片与资料的权利归各自权利人所有。
