# README 截图

22 张截图由 Playwright 在 Chromium 中打开当前项目生成。视口为 430 × 932 CSS 像素，设备像素比为 3。最终 JPEG 为 860 × 1864 像素，质量 86。

| 分组 | 截图文件名（省略 .jpg） |
| --- | --- |
| 1.2.0 新增页面 | translations、compare、merge、preferences |
| 首页与收藏 | home、list、vn-detail |
| 游玩与统计 | records、records-heat、period |
| 搜索与详情 | search、search-history、cross-search、character-detail、release-list、release-detail |
| 发现与数据 | discover、calendar、following、offline、backup、settings |

## 重新生成

在仓库根目录安装依赖并启动 Vite。

```bash
npm ci
npm run dev -- --host 127.0.0.1 --port 5188 --strictPort
```

在另一个终端安装截图工具，然后生成全部截图或指定页面。

```bash
python -m pip install playwright Pillow
python -m playwright install chromium
python scripts/screenshots/screenshot-readme.py
python scripts/screenshots/screenshot-readme.py translations compare merge preferences
```

- 以空格分隔文件名即可重截指定页面。加上 `--png-only` 可先在 `.shots/` 检查原图。默认还会更新本目录中的 JPEG。
- `SHOT_BASE` 指定 Vite 地址，`SHOT_CONCURRENCY` 控制并发页数（默认 4），`SHOT_PROXY` 可指定浏览器代理。离线资料截图通过 Vite 加载项目源码，需使用开发服务器。
- 每页使用独立浏览器上下文。脚本通过[示例数据](../../scripts/screenshots/screenshot-seed.json)填充本地收藏，并生成游玩记录、提醒和关注动态。双向收藏同步使用本地模拟的账号和列表响应，只演示差异预览。
- 搜索、推荐、发售日历、汉化动态和作品详情等依赖实时数据与封面。提交前检查可见封面、加载状态、错误提示和统计数值。遇到限流可降低并发数并单独重截受影响的页面。
