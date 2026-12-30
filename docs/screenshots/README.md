# README 截图

[项目 README](../../README.md#截图) 的 31 张图片由 Playwright 打开当前开发分支生成。手机视口为 430 × 932 CSS 像素，设备像素比为 3，JPEG 为 860 × 1864 像素。平板双栏视口为 1280 × 824 CSS 像素，设备像素比为 2，JPEG 为 1920 × 1236 像素。两种尺寸均使用 JPEG 质量 86。

| 分组 | 脚本中的截图名称 |
| --- | --- |
| 首页、收藏和双栏 | home、list、vn-detail、tablet |
| 角色与阅读 | character-detail、character-traits、character-dark、reading |
| 汉化、对比与同步 | translations、compare、merge、preferences |
| 游玩与统计 | journal、goals、recap、records、records-heat、period |
| 搜索与版本 | search、search-history、cross-search、filters、release-list、release-detail |
| 发现与数据 | discover、calendar、following、offline、backup、restore、settings |

## 重新生成

在仓库根目录安装依赖并启动 Vite。

```bash
npm ci
npm run dev -- --host 127.0.0.1 --port 5188 --strictPort
```

在另一个终端安装截图工具，然后生成全部截图或指定页面。

```bash
python -m pip install playwright==1.60.0 Pillow
python -m playwright install chromium
python scripts/screenshots/screenshot-readme.py --png-only
python scripts/screenshots/screenshot-readme.py --publish
```

先运行 `--png-only`，在 `.shots/` 中检查原图。确认内容后，`--publish` 会复用已检查的 PNG 转换为 JPEG。直接运行脚本会重新截图并更新 JPEG。只更新部分图片时，在两条命令后附上相同的截图名称，例如 `character-traits character-dark reading tablet`。

- `SHOT_BASE` 指定 Vite 地址，`SHOT_CONCURRENCY` 控制并发页数（默认 3），`SHOT_PROXY` 可指定浏览器代理。离线资料和恢复预览需要通过开发服务器加载项目源码。
- 每页使用独立浏览器上下文。脚本通过[示例数据](../../scripts/screenshots/screenshot-seed.json)填充收藏，生成游玩记录、目标、提醒和关注动态。角色对照阅读使用本地双语示例，双向同步使用模拟账号和本地列表响应，恢复预览只展示选项。
- 搜索、推荐、发售日历、汉化动态和作品详情等依赖 VNDB 实时数据与封面。检查可见封面、加载状态、错误提示和统计数值。遇到限流时降低并发数，再单独重截受影响的页面。
