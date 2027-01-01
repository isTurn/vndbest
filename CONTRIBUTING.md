# 贡献指南

感谢你愿意为本项目出力。提交代码前请先读一遍下面几点，能省掉很多来回。

## 开发环境

| 依赖 | 版本要求 |
| --- | --- |
| Node.js | **>= 22.12**（`@capacitor/cli` 8.x 的硬性要求） |
| JDK | 21 |
| Android SDK | `platforms;android-36`、`build-tools;36.0.0` |

```bash
npm ci
npm run dev          # 开发服务器，代理 /api/vndb 绕过 CORS
```

## 提交前自检

```bash
npm run verify
python -m pip install playwright==1.60.0
python -m playwright install chromium
npm run test:browser
```

首次使用浏览器测试时安装 Python 依赖和 Chromium。Linux CI 使用 `python -m playwright install --with-deps chromium`。浏览器脚本自行管理服务，启动前请留出本机 4178 端口。单独调试可运行 `npm run test:browser -- navigation backup`。

测试工作流会按改动范围选择检查，只改文档、截图脚本或模板时自动跳过。提交代码时请保留检查。若启用分支必需检查，需先核对工作流的路径过滤，避免被跳过的工作流使合并一直等待。发布标签必须是与项目版本完全相符的 `v<版本>`。

改动涉及原生侧时，在 `npm run verify` 成功后运行以下命令。Windows PowerShell 使用 `.\gradlew.bat`。

```bash
npx cap sync android
npm run check:android
cd android
./gradlew --no-daemon :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
```

`npx cap sync android` 会更新网页资源和原生插件清单。`npm run check:android` 核对清单、应用内插件、翻译脚本和网页入口。详见[架构、检查和分支规则](docs/architecture.md)。

## 代码风格

- 页面和组件采用移动端优先布局，沿用现有 Tailwind 中性色、圆角和深色模式样式。路径别名 `@` 指向 `src/`。
- 图标优先使用 Lucide。先在 [icon-names.js](src/icons/icon-names.js) 查找现有名称，新增图标按需导入并在 [register-icons.js](src/icons/register-icons.js) 注册，确保离线可用。
- 提交信息用约定式前缀：`feat:` / `fix:` / `docs:` / `chore:` / `ci:`
- `.vue` 文件的 `<template>` 里，**一行 `@click` 不要写多条语句** —— 格式化工具折行后模板表达式会解析失败，请抽成方法
- 本项目 `.vue` 文件行尾混用 CRLF/LF，批量脚本改动前先探测 `'\r\n' in content`

## 脚本和测试目录

- [scripts/vendor](scripts/vendor) 保存第三方用户脚本和词典。更新中文化脚本或词典后，运行 `node scripts/build-vndb-translator.cjs` 并一并提交生成的 `public/vndb-translator.js`。跨站搜索脚本只用于对照站点规则。
- [scripts/screenshots](scripts/screenshots) 保存截图程序和示例数据。生成步骤见[截图说明](docs/screenshots/README.md)。
- 在 [tests](tests) 根目录新增 `*.test.js` 或 `*.test.mjs` 即可由 `npm test` 自动发现。该命令还会编译 Vue 组件，并单独运行 [加载性能检查](tests/performance/loading.mjs)。
- [浏览器场景](tests/browser) 由 `npm run test:browser` 执行。增加场景时在 [test-browser.mjs](scripts/test-browser.mjs) 注册名称。
- Windows 原生测试位于 [desktop/tests](desktop/tests)。在 Windows 上先执行 `npm run build`，再运行 `npm run test:desktop`。测试使用隐藏窗口和临时配置，不读写正式资料。
- `npm test` 还运行 [大收藏计算检查](tests/performance/collections.mjs)。浏览器 `library` 场景检查 5,000 项收藏的渲染数量、搜索与滚动，`sync` 场景覆盖真实 IndexedDB 的中断恢复和竞争提交。

## 日常维护

- `npm run test:performance` 使用生产构建运行冷启动与二十轮详情返回测试，输出 `.shots/performance/browser.json`。测量边界见[性能检查](docs/performance.md)。
- `npm run dev:storage` 只预览磁盘占用。显式清理的范围、安装包保留行为及缓存环境变量见[本地构建空间管理](docs/development-storage.md)。
- `npm run licenses:report -- --output .shots/local-checks/npm-licenses.json` 从现有锁文件生成 npm 许可证声明清单，不联网，不替代完整授权审核。
- 标签发布统一构建 Android 和 Windows，校验完成后公开草稿。签名配置沿用原方式，操作及重试规则见[双平台发布](docs/releasing.md)。
- 数据兼容样本位于 `tests/fixtures/compatibility`，使用合成数据覆盖旧格式及账号隔离，不包含真实账号数据。新增数据格式时补充恢复、导出与往返验证。

## 构建与诊断信息

Vite 在每次启动或构建时读取项目版本、Git 提交和工作区修改状态，注入应用，生产构建还生成 `dist/build-info.json`。未提交的修改或未跟踪文件会标记为含本地修改。源码压缩包没有 Git 信息时显示未知状态，可通过 `GITHUB_SHA` 提供完整提交。设置 `SOURCE_DATE_EPOCH` 可固定构建时间，值为非负整数秒。构建信息不包含机器名、用户名或工作区路径。构建体积检查核对元数据格式与版本，Android 检查确认已同步同一份元数据，Windows 打包前核对网页版本。

新增错误记录时使用 [diagnostics.js](src/utils/diagnostics.js) 的分类接口。不要传递或保存原始请求、异常堆栈、网址、凭据或正文。分类接口仅保留白名单字段，诊断摘要默认留在本机内存，用户预览后可自行导出。

## 需要留意的坑

这些都是踩过的，改到相关代码时容易重犯：

| 位置 | 说明 |
| --- | --- |
| `android/app/proguard-rules.pro` | release 开了 R8。改了插件的反射用法却没补 keep 规则，会在运行时崩 |
| `src/style.css` | 无层 CSS 规则优先级高于 `@layer utilities`。把规则写进 `@layer base` 才能让 Tailwind 的字号类生效 |
| `ion-img` | 不把 `src` 反射成 HTML 属性，读图片地址要 `el.src \|\| el.getAttribute('src')` |
| `ion-content` | Ionic 8 的 `getScrollElement()` **返回 Promise**，必须 `await` |
| VNDB API | `ulist_labels` 的 id=7（Voted）由服务端自动维护，不接受手动设置 |
| 跨站搜索 | 域名表用 base64 存储，避免完整域名出现在打包产物里触发静态扫描 |

## 报告问题

请使用 [Issue 模板](.github/ISSUE_TEMPLATE/bug_report.md)，并附上：

- App 版本（设置 → 关于应用）
- Android 版本与机型
- 复现步骤
- 截图或日志（如果是界面问题）

## 许可证说明

本仓库未声明开源许可证，默认保留所有权利。提交 PR 视为同意你的贡献以相同的条款授权本项目使用。
