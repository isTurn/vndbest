# 截图

README 里引用的界面截图，均来自真实运行环境（430×932 视口，3x 像素密度，Pillow 转为 860×1864 JPEG）。

| 文件 | 场景 | 说明 |
| --- | --- | --- |
| `home.jpg` | 仪表盘 | 六个功能入口、平台数据、最近浏览、角色生日（今日 / 明日） |
| `vn-detail.jpg` | 作品详情 | Hapymaher（`v10957`）信息卡与封面，含时长投票、游玩记录入口 |
| `cross-search.jpg` | 跨站搜索 | 展开后的四组站点列表：资源站 / 攻略存档补丁 / 数据库 / 社区 |
| `search.jpg` | 全局搜索 | 关键词「幸福噩梦」的多分类结果 |
| `search-history.jpg` | 搜索历史 | 输入框下方的最近关键词 chip，可单条删除或清空全部 |
| `character-detail.jpg` | 角色详情 | Rhea（`c19634`）立绘、声优、三围与特征入口 |
| `release-detail.jpg` | 版本详情 | `r47516`（Hapymaher - Download Edition） |
| `release-list.jpg` | 版本列表 | 语言旗帜、标题原文在上 / 罗马音在下 |
| `settings.jpg` | 设置 | 设置首页 |
| `records.jpg` | 游玩统计 | 22 通关 / 30 收藏 / 30 已评分 / 216.0h，月柱、评分分布（均分 8.05）纵向拼在一屏 |
| `records-heat.jpg` | 年度热力图 | 向下滚动后的活跃热力图（87 天色阶、图例）、年度十佳 1–10 名与「导出十佳长图」 |
| `discover.jpg` | 推荐榜单 | 「为你推荐」六种视角、时长与中文优先筛选、列表 / 网格 / 紧凑三视图 |
| `calendar.jpg` | 发售日历 | 2026 年 12 月月视图，隐藏补丁 / 体验版已开，底部按日展开当日发售 |
| `following.jpg` | 关注动态 | 一条未读（STEINS;GATE，Nitroplus）与一条已读（Ooe，虚渊玄） |
| `backup.jpg` | 数据备份 | 导出 / 导入 / 本机回滚快照（一条 auto 快照） |
| `offline.jpg` | 离线库 | 空态：搜索框 + 「保存离线资料」提示 |

## 更新截图

全部截图由脚本生成，一条命令重跑：

```bash
npm run dev -- --host 127.0.0.1 --port 5188 --strictPort   # 另开一个终端
python scripts/screenshot-readme.py                         # 全部 16 张
python scripts/screenshot-readme.py records calendar        # 只跑指定页
```

脚本会向 localStorage 播种固定的收藏 / 游玩记录 / 关注 / 提醒数据（`scripts/screenshot-seed.json`），
并把主题固定为浅色、隐私过滤全部关闭，保证每张图内容一致且可重复。产物在 `.shots/*.png`（430×932@3x，
不入库）与 `docs/screenshots/*.jpg`（860 宽、quality 86）两处。默认并发 4 页，整轮约 30 秒。

需要覆盖的参数：`SHOT_BASE`（开发服务器地址）、`SHOT_CONCURRENCY`（并发数）。

## 踩坑

- **同页改 hash 不重新加载**：要截冷启动效果必须重新 `goto` 目标路由，否则拿到上一页残留状态。
- **骨架屏**：详情页在 `loading` 为真时渲染 `.animate-pulse` 占位块，要等它清零再截，否则得到一整屏灰块。
- **入场动画**：Ionic 给 `.ion-page` 加 opacity / transform 过渡，截早了文字是半透明的；脚本注入样式强制归位。
- **滚动**：直接给 `ion-content` 赋 `scrollTop` 会被 Ionic 的路由滚动管理复位（实测 600ms 归 0）；
  `scrollIntoView` 会被 `ion-router-outlet` 里保留的隐藏页干扰；`is_mobile` 下滚轮不生效。
  可靠做法是用只存在于当前页的元素反查它的 `ion-content`，再调 `scrollToPoint`。
- **隐私过滤默认开启**：`usePrivacy` 的默认档位是 1（图标占位），不关掉会截到一屏禁止图标。
- **搜索历史要先塞数据**：历史为空时整块隐藏；且必须在搜索动作之前截，`hasSearched` 为真时就不显示了。
- **统计数据依赖内置浏览器**：作品详情「统计」选项卡在普通浏览器里会显示提示，因此没有对应截图。

单张请控制在 300KB 以内，避免仓库膨胀。
