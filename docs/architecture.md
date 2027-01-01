# VNDBest 架构与验证

## 从页面定位代码

`src/main.js` 初始化语言、网络调度和路由。`src/App.vue` 负责应用级监听和双栏预览。Ionic 会缓存离开的页面，同一页面的多个实例可能同时挂载。页面离开时需要清理弹层、监听器和过期请求，不能只依赖组件卸载。

`src/router/transitionGate.js` 在下一次导航提交前等待前一次 Ionic 页面转场完成，并确认旧页已隐藏。首屏通过页面就绪状态释放等待，同路径查询参数更新与失败导航不创建新等待。快速返回回归会主动暂停真实 outlet commit，分别验证新建详情与缓存页面在默认和减少动画模式下的行为。

| 场景 | 主要文件 | 需要保持的行为 |
| --- | --- | --- |
| 作品详情 | `src/pages/VnDetail.vue`、`src/utils/detailRequests.js` | 同一 ID 返回时保留已完成的数据，旧访问的结果不能覆盖当前页面 |
| 版本、角色、引言 | `useVnReleases.js`、`useVnSections.js`、`src/utils/asyncResource.js` | 中文发行和全部发行各有游标，支持并发。角色和引言独立重试，继续使用共享 API 缓存 |
| 在线收藏 | `useVnCollection.js` | 读取成功后才能编辑，写入前后校验账号。清空手工标签时保留投票、备注和日期 |
| 图库 | `useVnLightbox.js` | 隐藏图片不进入画廊，切换图片或隐私策略后需重新确认，离场时恢复滚动 |
| 设置 | `src/pages/Settings.vue`、`src/components/settings/` | 每个路由传入固定的 `activeSection`，浏览器选择器只在链接设置页初始化 |
| 设置操作 | `useTitlePriority.js`、`useFavoriteSettings.js`、`useBackgroundPicker.js` | 重新进场读取语言偏好，敏感封面按当前策略处理，更换背景失败时保留旧图 |
| 搜索和列表 | `useSearchPages.js`、`useCollectionPages.js`、`useListWindow.js` | 请求使用已提交的筛选条件，翻页成功后才推进游标，失败时保留已有结果 |
| 弹层和简介 | AppSheet.vue、DescriptionView.vue、useOverlay.js | 弹层统一管理焦点、背景滚动和返回操作。简介支持原文与译文切换，剧透内容默认折叠 |

表中 `use*.js` 位于 `src/composables/`。调用 `src/api/vndb.js` 时，传入调用方的 `signal` 会禁用共享缓存。独占请求可以主动中止。共享请求需要在写入页面状态前校验访问序号、路由和账号。

## 工具模块

跨功能复用的标题、请求、网络和界面工具放在 [src/utils](../src/utils) 根目录。业务模块按用途归类。

| 目录 | 职责 |
| --- | --- |
| [collection](../src/utils/collection) | 收藏、文件夹、列表合并、作品对比、关注与汉化追踪 |
| [search](../src/utils/search) | 站点、筛选条件、保存的搜索、跨站与图片搜索 |
| [browser](../src/utils/browser) | 链接跳转、内置浏览器会话、Cookie 和页面脚本注入 |
| [records](../src/utils/records) | 时长投票、游玩统计和报告 |
| [storage](../src/utils/storage) | 账号隔离、偏好、列表校验、离线资料、缓存和快照存储 |
| [backup](../src/utils/backup) | 备份导出、校验、恢复与回滚 |
| [sync](../src/utils/sync) | WebDAV 传输、远端版本和同步任务 |

## 本地数据与兼容性

支持 Web Locks 的环境使用 `vndbest-records-commit` 串行化批量提交。涉及多项 Web Storage 数据的操作在发布前把原值和新值写入 `vndbest.records` 版本 2 的 `recovery` 表，并在异步写入后重新检查账号和原值。启动时完整提交保留，部分提交回退。恢复日志仍引用的 IndexedDB 版本不会被垃圾回收。单项写入继续利用 Web Storage 单次赋值的原子性。

若恢复期间发现后续独立修改，应用保留当前数据，暂停受影响项通过记录存储模块进行的写入，并提供全局提示。存储设置中可核对后选择保留当前数据，应用先自动留存当前数据快照，再删除恢复日志并重新加载。已有数据仍可读取和导出。缺少 Web Locks 或 IndexedDB 时沿用原有异常回滚方式，无法提供跨重启的多项提交恢复保证。旧客户端不应在新客户端运行时访问同一资料。

账号范围和恢复提交的基础类型位于 `src/types/storage.ts`。恢复决策和诊断分类模块启用 `@ts-check`，其余 JavaScript 逐步增加类型。

`storage/integrity.js` 提供纯只读收藏与文件夹检查，按旧资料、账号与环境分组，不读取凭据，不返回标题、账号或原始键名。存储设置仅在用户主动操作时调用，不自动修复，不检查日志或远端文件。`collection/externalResponse.js` 对关联站点的未知响应进行字段类型检查，缺失可选字段时降级，必要资料缺失时明确失败。

`settingsSearch.js` 维护搜索入口，`settingsFocus.js` 处理深链的父级展开、焦点与高亮清理，避免隐藏的 Ionic 缓存页面抢焦点。`disclosurePreference.js` 只保存白名单内的布尔展开偏好。

`src/composables/useCharacterTraits.js` 管理角色特征的搜索、分组、展开和多选。剧透等级继续由角色页统一控制，策略变化时立即移除隐藏特征的选中状态。

- `src/utils/title.js` 负责主副标题选择和旧收藏转换。`src/utils/storage/persistedSettings.js` 读取设备上的语言优先级。最近浏览仅保留标题显示需要的多语言字段。旧记录没有这些字段时沿用原先的显示标题。
- `src/utils/storage/storedLists.js` 校验收藏、文件夹、最近浏览和标题优先级。旧收藏可从 VNDB ID 推断类型。迁移在读取时进行，正常保存时仍写入兼容旧客户端的数组。读取或校验失败时，普通编辑不能覆盖损坏的原文。
- `src/utils/storage/accountScope.js` 按环境和已验证账号区分数据。生产环境首次导入旧收藏时会保留原始数据、重映射冲突文件夹 ID，并在写入失败时回滚。未验证账号和沙盒不能导入生产环境旧收藏。
- `src/utils/backup/backup.js` 维护版本为 1 的全量、设备和账号备份，按白名单验证，普通 JSON 上限为 5 MiB。压缩文件通过 `compression.js` 流式读写，解压前后均限制在 24 MiB。常规备份排除凭据和活动计时器。损坏数据可先从备份页导出原始恢复文件，再使用已验证备份恢复。恢复文件可能含个人数据，应保存在本地。

- `storage/largeRecords.js` 在账号和计时模块初始化前加载大记录。收藏、文件夹和共享或独立日志达到 131072 个 UTF-16 码元时，原键保留版本引用，完整 JSON 写入 `vndbest.records`。日常编辑先同步记录差异，再异步写入并回读新版本。导入、恢复和跨设备合并先准备新版本，重新校验本机状态后提交，失败时逆序回滚。小记录沿用原格式。备份通过 `readStored` 读取完整数据，禁止直接导出版本引用。`vndbest.library` 使用 IndexedDB 保存离线资料和恢复快照。简介译文、封面缓存另存，均不进入账号备份。回收站、临时筛选历史、消息汇总偏好和任务日志按账号保存在本机。
- `collection/releaseChanges.js` 每组最多检查 40 部作品，全部页面成功后才发布变更。失败后在同一次运行中最多保留一小时的分页进度，账号或追踪范围变化会使进度失效。`backgroundTasks.js` 处理前台任务。Android 的 `DeviceSettingsPlugin` 和 `ReleaseWorker` 使用 WorkManager 检查公开信息，无需后台登录或保存 API Token。
- Android 的 MaintenanceWorker 通过本地 maintenance.html 复用相同来源的 WebView 存储。后台维护入口不注册原生桥，按当前环境读取过期离线资料，只有明确开启后台备份的账号才会读取保存的 WebDAV 连接。
- 前台 WebDAV 双向同步由 davArchive.js 调度。davMirror.js 保留每个账号、环境和连接的上次同步基线，davDelta.js 使用强 ETag 和条件写入发布增量。接收变更前创建快照，删除和冲突需用户选择。
- `desktop/Program.cs` 在 WebView2 中按构建文件清单提供本地页面。请求仅转发到 VNDB 正式与沙盒接口、封面服务、已支持的 Bangumi、Steam 和 DLsite 公开查询地址，以及 ZVO 两个固定的翻译接口。翻译仅允许 POST 表单请求。仅 Kana 请求可带账号令牌，不转发浏览器 Cookie，外部链接通过系统打开。

## 本地和 CI 验证

`npm run verify` 包括 ESLint、`vue-tsc`、测试、构建、版本和体积检查。现有 TypeScript 使用严格检查。JavaScript 使用 `// @ts-check` 逐个模块接入，当前覆盖标题、存储列表和异步资源。Vue 模板另由编译测试和 ESLint 检查。

`npm run check:bundle` 检查构建产物的未压缩字节数。单个 JS 文件默认不超过 480000 字节，HTML 中入口与预加载脚本去重后不超过 830000 字节。可用 `VNDBEST_MAX_CHUNK_BYTES` 和 `VNDBEST_MAX_STARTUP_BYTES` 调整。此指标不含按需加载的语言、字典、页面和图片。英文随入口提供，中文和日文按选择加载。

`npm run test:browser` 运行 Chromium。`navigation`、`backup`、`records`、`ui`、`library` 使用新构建的生产文件。`windows` 使用生产资源与 Windows 宿主源地址，验证桌面专属设置、本地时长与外部网页入口。`sync` 通过开发服务器导入真实的存储与同步模块，使用模拟的 VNDB 和 WebDAV 响应，无需配置账号。测试覆盖手机返回、平板预览、筛选翻页重试、回滚快照、三种语言与五种屏幕宽度、账号隔离和同步重连。UI 场景还验证资料弹层、嵌套焦点、原文与译文切换、拖动关闭、浏览器返回、深色模式，以及筛选草稿确认。维护场景还会对打包后的后台入口测试授权、Wi-Fi、上传间隔和资料过期处理。同步场景通过不同浏览器上下文模拟两台设备，测试增量和冲突，还会验证 IndexedDB 迁移、写入失败及 6 MiB 恢复。

`library` 覆盖消息已读、CSV 冲突预览、待玩排序、提醒规则、手动和自动记录筛选、外观和离线预设，并验证设置定位、键盘操作及大字号布局。新增 `performance` 场景记录三次搜索页冷启动、二十轮详情进入与返回、长任务及垃圾回收后的内存指标，只对行为和页面数量设置断言，详见[性能检查](performance.md)。失败时 CI 保留日志、性能报告和可用的故障截图 7 天。文档、截图脚本或模板独立变更跳过常规测试，手动运行与发布标签运行全量检查。Windows 工程改动在 `test` 中交叉编译，`windows-host` 在 Windows runner 执行原生检查。

## Android 和发布

`@capgo/inappbrowser` 固定为 8.6.13。`npm ci` 会预检两份 Java 文件和四处修改，再应用工具栏与下载补丁。升级插件时需同步检查补丁锚点、更新支持版本和运行 `npm run patch:inappbrowser` 验证幂等性。Android 同步、插件检查和调试包命令见[贡献指南](../CONTRIBUTING.md)。浏览器测试无法验证设备上的下载分发、相册写入和系统应用选择器。

[发布工作流](../.github/workflows/release.yml) 先以只读权限复用[测试工作流](../.github/workflows/test.yml)，通过后从同一提交构建 Android 与 Windows，沿用原有签名机制。`scripts/check-version.mjs` 核对包版本、锁文件、更新提示、Gradle 默认版本、发布说明和标签，并输出 Android 版本编码。发布脚本验证内嵌构建信息、附件清单与摘要，草稿下载回读成功后公开，已公开附件不自动替换。详见[双平台发布](releasing.md)。

[主分支规则模板](../.github/main-checks.ruleset.json) 只匹配 `main`，默认禁用。工作流合入并成功运行后，在仓库 Settings → Rules → Rulesets 导入模板，核对 `test`、`android-debug`、`browser-smoke` 三个检查名称和现有规则，再将规则设为 Active。模板文件本身不会修改 GitHub 配置。启用前需处理路径过滤与必需检查的冲突，否则跳过工作流的文档提交可能无法合入。
