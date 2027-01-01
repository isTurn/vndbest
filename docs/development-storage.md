# 本地构建空间管理

## 查看占用

在项目根目录执行 `npm run dev:storage`。默认只统计目录大小和预览可清理的构建输出，不删除文件、不下载工具、不修改系统或 Git 配置。可使用 `npm run --silent dev:storage -- --json` 获取机器可读结果，`--silent` 用于移除 npm 自身的命令提示。

统计包含项目构建目录、npm、Gradle、NuGet、Android SDK 和 Playwright 的常见缓存目录，以及 `.shots`。脚本遵循已设置的缓存环境变量。大小是文件逻辑字节数之和，硬链接、文件系统压缩和系统预留空间会影响实际释放量。不可访问的目录会标记为未完整统计。

| 目录 | 用途 | 默认清理行为 |
| --- | --- | --- |
| `dist` | 网页构建产物 | 显式清理时删除 |
| `node_modules/.vite` | Vite 开发缓存 | 显式清理时删除 |
| `android/build`、`android/app/build` | Android 编译输出，包含 release APK | 显式清理时删除 |
| `desktop/obj`、`desktop/tests/obj`、`desktop/tests/bin` | .NET 中间文件和测试输出 | 显式清理时删除，保留 `desktop/obj/wix-*` 已安装工具 |
| `desktop/bin`、`android/app/release`、`android/app/debug` | 桌面安装包、原生应用及额外输出 | 额外指定 `--include-packages` 时删除 |
| `.shots` | 截图、验证日志和性能记录 | 仅统计，保留 |
| `node_modules` 其余部分 | 已安装的 Node 依赖 | 保留 |
| Gradle distributions、Android SDK、NuGet、npm、Playwright | 共享工具链和缓存 | 仅统计，保留 |
| `%LOCALAPPDATA%\VNDBest` | 应用配置和个人资料 | 不统计、不清理 |

## 显式清理构建输出

先停止开发服务器、打包和测试进程，再执行 `npm run dev:storage -- --clean`。该命令会删除表中默认清理的目录，**包括 `android/app/build` 内的 APK**。需要保留的文件应先复制到构建目录之外。

需要连同桌面安装包和桌面应用输出一并清理时，先用 `npm run dev:storage -- --include-packages` 查看范围，再执行 `npm run dev:storage -- --clean --include-packages`。这也会移除 `desktop/bin/Release` 与 `desktop/bin/packages`。

脚本只接受固定的项目子目录，不提供任意路径删除参数。执行前会验证绝对路径和实际路径，拒绝软链接、目录联接及带有链接祖先的目标。操作系统锁定的文件会报错，脚本不会强制结束其他进程。不要在清理期间改动目录联接或并行启动构建。

清理会保留现有本地 WiX 工具。已配置的共享缓存、工具链或个人资料目录与构建清理目标重叠时，脚本在删除前停止，避免误清除。路径复查可缩小并发替换的时间窗口，不能提供操作系统原子删除保证。清理不保证系统盘立即增加相同大小的可用空间。

## 控制后续缓存位置

优先继续使用已经安装的 Gradle、SDK 和 .NET。修改缓存位置不会迁移已有文件，空目录可能导致下一次构建重新下载依赖。确实需要调整时，可以先复制现有缓存，再仅在当前 PowerShell 会话设置环境变量。

```powershell
$env:GRADLE_USER_HOME = 'D:\DevCache\gradle'
$env:NPM_CONFIG_CACHE = 'D:\DevCache\npm'
$env:NUGET_PACKAGES = 'D:\DevCache\nuget'
$env:PLAYWRIGHT_BROWSERS_PATH = 'D:\DevCache\playwright'
New-Item -ItemType Directory -Force -Path '.shots\runtime-temp' | Out-Null
$env:TEMP = (Resolve-Path '.shots\runtime-temp').Path
$env:TMP = $env:TEMP
```

这些命令是可选示例，脚本不会自动执行。Android SDK 继续沿用现有 `ANDROID_HOME` / `ANDROID_SDK_ROOT`。不建议为了一次编译重新安装完整 SDK 或删除全局 Gradle distributions。
