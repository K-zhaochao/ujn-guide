# 济南大学校园通阅读统计

静态站仍由 GitHub Pages 发布。独立的 Cloudflare Worker 只处理公开页面的浏览和帮助反馈，使用 D1 存放汇总数据。不开通时，正文、更新日期、共同维护天数、搜索和课表均可正常使用。

## 在自己的电脑上开通

准备好 Git、Node.js 22.16 或 24 LTS、npm，以及可以创建 Workers 和 D1 的 Cloudflare 账户。请在与 GitHub 同步的 `K-zhaochao/ujn-guide` 仓库 `main` 分支根目录执行一条命令。首次开通前应等本次 Pages 发布完成，确保 [公开页面清单](https://ujn.matehub.top/readership.json) 已上线。

```sh
npm run stats:deploy
```

1. 脚本检查 GitHub 远端与当前提交，按需下载指定版本的 Wrangler。无需为统计部署先装 Python、运行 MkDocs 或全局安装 Wrangler。
2. 未登录时，按浏览器提示授权。多个账户会列出名称供选择。首次使用 Workers 时，Cloudflare 可能要求设置一个可用的 `workers.dev` 子域。请勿将密码、验证码或令牌写进仓库。
3. 在所选账户中创建或复用名为 `ujn-guide-readership` 的 D1，执行可重复运行的建表语句，发布同名 Worker。请将这两个资源名留给校园通。重复运行保留已有计数。
4. 命令读取 Cloudflare 返回的公开地址，并从当前电脑请求汇总接口，检查站点来源和返回格式。通过后只提交 `workers/readership/config.json` 并正常推送至 GitHub `main`，触发 Pages 发布。不会强制推送。账户 ID、D1 绑定和发布回执不进入 Git。
5. 等待 [Pages 工作流](https://github.com/K-zhaochao/ujn-guide/actions/workflows/pages.yml) 发布。在正式站进入「主题与设置」，确认出现「参与阅读统计」。打开一篇指南并停留几秒，底部应有反馈入口。新库从零开始，达到显示门槛后数字才会出现。

## 数据口径

| 显示位置 | 统计规则 |
| --- | --- |
| 首页「大家在看」 | 按近七个北京时间自然日的浏览次数排序。至少有两篇各达 3 次才显示，最多三篇 |
| 地点通「热门地点」 | 同一规则，仅包含已在校区地图标记的地点页面 |
| 指南标题下 | 近七天浏览达到 1 次后显示，更新时间始终取自该 Markdown 文件最近的 Git 提交。无法确认时省略日期 |
| 指南末尾 | 每个浏览器对同一页面每 30 天可反馈一次，累计至少 5 条才显示有帮助的比例 |
| 关于本站 | 共同维护天数从 2026 年 7 月 28 日项目第一版提交算起。累计浏览统计首页、地点通入口及公开指南，满 1 次显示，并标明实际起算日期 |

展示门槛、北京时间和缓存时长由 Worker 与 Vue 共用 `policy.mjs`。调整后须同时发布站点和 Worker。近七天含今天和前六天，汇总在边缘节点缓存约五分钟。前台页面按快照生成时间刷新，跨北京时间午夜换日，后台暂停刷新。浏览上报不等待汇总接口，连续在前台停留约 1.5 秒才记一次，同一浏览器半小时内重复打开同一页通常不重复计数。清理本地数据或换设备可能重复计算。浏览量和反馈适合参考，不代表独立用户数或校方认可。

统计开启时，浏览器用 `GET /v1/summary` 获取公共汇总，用 `POST /v1/events` 提交页面编号与动作。页面编号仅由公开路径生成。请求省略 Cookie、来源地址、搜索词及网址参数。课表、成绩工具和通讯录等不参与统计。浏览器启用 DNT 或 GPC、手动退出、离线、镜像或服务未配置时均停用。退出时清除本地计数冷却记录。

D1 每页至多七行浏览记录和一行反馈汇总。计数原子累加，按星期轮换当日值，同时保留累计数。数据库不保存访问 IP、设备 ID 或单次浏览明细。Worker 校验来源、页面清单和动作，并在 Cloudflare 边缘按来源地址限流。限流会受校园网共享出口影响，无法保证完全去重。费用取决于账户套餐及实际使用量，请查看 [Workers 配额](https://developers.cloudflare.com/workers/platform/pricing/) 和 [D1 配额](https://developers.cloudflare.com/d1/platform/pricing/)。

## 检查与维护

- `npm run stats:check` 在临时本地 D1 建表并试打包，不登录或发布。前后端测试使用 `npm run test:frontend -- reading-worker.test.js readership.test.js readership-component.test.js`。静态站完整构建用 `npm run build`。
- 在[本机预览站](../../scripts/verify/README.md)运行 `npm run verify:readership`。浏览器只向本机发送网络请求，读写通过 Playwright 转到内存 SQLite 和 Worker 代码。检查能否写入、去重、退出、地点跳转和返回，并在五套主题的明暗模式下检查八个宽度。截图仅保存在 `reports/readership/`，其中的数字为本机测试数据。
- 如果主机所在网络无法访问 `workers.dev`，可在 Cloudflare 控制台为已部署的 Worker 绑定可访问的自定义域名，再运行 `npm run stats:deploy -- --endpoint=https://你的统计域名`，将占位地址替换为真实的 HTTPS 域名。脚本不改动 DNS。
- `npm run stats:deploy -- --no-push` 只部署并回填公开配置，适用于自管发布流程。切换站点主域名或根路径时，同步修改 `config.json` 的 `site`（含结尾斜杠）和 MkDocs 的 `site_url`，再部署。使用 CSP 时在 `connect-src` 允许统计域名。
- 建站时可用 `UJN_READERSHIP_URL` 覆盖公开入口。要停用，在 `config.json` 将 `endpoint` 改回空字符串并发布即可，保留原 D1。新指南和标题由 MkDocs 更新清单，无需逐页修改 Worker。
- 如果 GitHub 推送被拒绝，请先检查 `git status` 与本地提交，解决权限或同步问题后正常推送。服务检查失败时站点配置保持原样。登录或网络恢复后可重跑命令。
