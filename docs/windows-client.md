# Windows 客户端

本文说明当前源码的 Windows 行为和与 Android 的功能差异。已发布安装包的功能以对应版本说明为准。

Windows 使用 .NET 8 WinForms 和 WebView2 显示打包在本机的应用界面。WebView2 是应用运行依赖，外部网站统一交给 Windows 默认浏览器。

## 功能差异

| 功能 | Windows | Android |
| --- | --- | --- |
| 普通外链、发行版本外链 | 系统默认浏览器 | 按各自的浏览器设置打开 |
| TouchGal、绯月等跨站搜索 | 系统默认浏览器，可复制关键词后搜索 | 保留内置浏览器和站点搜索脚本 |
| 内置浏览器选择、网页中文化、网页 Cookie 持久化 | 不提供设置，也不安装相关监听 | 保留现有行为 |
| 简介和摘录翻译 | 保留，通过桌面端固定接口转发 | 保留现有请求方式 |
| 游戏时长填写 | 本地保存，可另开 VNDB 网页填写投票 | 本地保存并支持使用网页账号同步 |
| 时长草稿待同步列表、从网页刷新个人时长 | 隐藏对应入口，已有记录继续保留 | 保留现有行为 |
| 评分统计 | 显示 API 返回的平均分、票数和个人评分，完整分布通过外链查看 | 保留网页评分分布读取 |
| 关联会社 | 通过外链查看 | 保留网页关系读取 |
| 图片保存 | 下载图片后使用 Windows 另存为窗口 | 使用原生相册插件 |
| 备份、报表、主题、搜索源导出 | 使用 Windows 另存为窗口 | 保留原生文件保存 |
| 应用更新入口 | 打开 GitHub 发布页，选择 MSI 或 ZIP | 保留 APK 更新检查 |
| 触感反馈、通知栏计时控制 | 隐藏 | 保留 |
| 网格列数 | 按窄窗口和宽窗口命名 | 按手机和平板命名 |
| 自动离线更新、汉化更新检查 | 应用打开且联网时执行，关闭后停止 | 保留现有前台任务和可选 Android 后台能力 |
| 小组件、应用锁、桌面快捷操作、接收 Android 分享 | 不启用 Android 插件 | 保留 |

外部浏览器中的 VNDB 登录状态独立于应用的 API 令牌。Windows 不读取外部浏览器的 Cookie，也不通过网页账号在后台提交时长投票。本地保存时长仍会显示在作品详情、列表和相关记录中。

跨站搜索保留站点提供的搜索地址。部分站点依赖网页内脚本才能自动填词，在 Windows 默认浏览器中需要粘贴关键词后搜索。自定义搜索源继续使用其网址模板。

## 网络和文件

Windows 不使用移动端的 Wi-Fi 限制来阻止图片缓存、列表图片和自动任务。有线网络也可使用这些功能。导入备份中的旧 Wi-Fi 选项不会阻断 Windows 请求，省流量模式仍可单独设置。

VNDB API、翻译、VNDB 图片及受支持的外部评分接口通过桌面宿主的固定目的地转发。API 令牌只转发到 VNDB Kana 接口。未知接口路径返回 404，关闭窗口时取消未完成的转发请求。

WebDAV 保持现有 HTTPS 和 CORS 传输要求。Windows 端没有增加任意地址转发功能，服务器仍需允许应用所需的跨域方法和请求头。WebDAV 的加密和冲突处理保持原有实现。

应用导出先在本机生成文件，再显示 Windows 另存为窗口。用户可以修改文件名、保存目录或取消保存。桌面宿主只接收应用自己生成的 Blob 下载，外部网站下载由默认浏览器处理。

个人资料保存在 %LOCALAPPDATA%\VNDBest\Profile。MSI 和 ZIP 共用这一目录，升级时应保留。删除该目录会同时影响账号、本地记录、备份及缓存，应先导出需要的数据。

## 代码入口

| 文件 | 职责 |
| --- | --- |
| `desktop/Program.cs` | 本地界面资源、固定接口转发、外链打开和原生下载窗口 |
| `desktop/VNDBest.csproj` | Windows 构建和资源打包，排除移动端网页中文化脚本与后台入口 HTML |
| `src/utils/windowsClient.js` | 根据打包宿主的完整源地址识别 Windows 客户端，生成图片转发地址 |
| `src/utils/preferenceGroups.js` | Windows 偏好项的显示范围和窗口相关命名 |
| `src/components/settings/` | 各设置页的 Windows 入口 |
| `src/utils/browser/linkOpener.js` | Windows 外链固定交给系统浏览器 |
| `src/utils/search/crossSearch.js` | Windows 跳过内置浏览器的站点注入流程 |
| `src/pages/VnDetail.vue` | Windows 时长、评分统计的显示和入口 |
| `src/composables/useVnLightbox.js` | Windows 图片下载保存 |

Windows 识别使用 `https://vndbest.localhost` 的完整源地址。普通网页、宽屏 Android 和平板不会因为窗口尺寸或浏览器 User-Agent 被识别为 Windows 客户端。

## 本地验证

`npm run verify` 运行静态检查、类型检查、单元测试、Vue 编译、生产构建和版本及体积检查。`dotnet build desktop/VNDBest.csproj -c Release` 编译 Windows 宿主。

`npm run test:browser -- windows` 使用生产资源和打包宿主的源地址，配合模拟 API 响应验证 Windows 设置项、旧路由跳转、本地时长保存、评分外链和跨站搜索。默认浏览器回归也包含此场景。

该场景验证前端分支，原生文件对话框和系统浏览器调用需要单独在 Windows 桌面宿主中验证。
