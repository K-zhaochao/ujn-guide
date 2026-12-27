# 无头浏览器验收工具

这些脚本对实际的静态产物执行操作、量取布局和保存界面截图。学生流程验收使用独立浏览器。截图、响应式和点击命中脚本需要单独启动带调试端口的 Chrome。

## 准备环境

激活主站 Python 环境，运行 `npm ci`。推荐先在根路径测试。使用两个终端，在第一个终端构建并提供本机预览。

```bash
export SITE_URL=http://127.0.0.1:8100/
npm run build
python -m http.server 8100 --bind 127.0.0.1 --directory site
```

在第二个终端设定同一地址（结尾不加斜杠）。PowerShell 可用 `$env:SITE_URL="http://127.0.0.1:8100/"` 和 `$env:UJN_BASE_URL="http://127.0.0.1:8100"`。

```bash
export UJN_BASE_URL=http://127.0.0.1:8100
npm run verify:campus
npm run verify:fallback
```

模拟 GitHub Pages 时，将构建地址设为 `http://127.0.0.1:8100/ujn-guide/`，并将 `site/` 挂载到服务器的 `/ujn-guide/` 目录。脚本的默认地址是 `http://127.0.0.1:8100/ujn-guide`。构建和验收地址应一致，确保站点地图、404 和即时导航使用同一前缀。发布前按实际站点地址重新构建。

## 学生流程验收

`npm run verify:fallback` 用独立的 Chrome 会话分别禁用 JavaScript、阻断 Vue 资源和正常加载，核对首页、服务中心、成绩规则、培养方案、十教实拍、社团、校历、校区入口和紧急电话。组件缺失时还会实际使用基础搜索、门牌与短号检索、收藏和快捷入口设置。

学生流程会确认 Vue 组件已实际挂载。桌面端用方向键访问导航，手机端在断网后加载阅读设置。两端都按关键词筛选服务、从搜索结果打开文章小节、切换字号并测试移除收藏后的撤销。

`npm run verify:campus` 通过 Playwright Core 启动本机 Chrome 或 Chromium，必要时设置 `UJN_CHROME_PATH` 为可执行文件的路径。脚本仅在本机预览站运行，使用一次性浏览器上下文和合成数据。无需登录，不会拨号或调用外部 AI。

如需跨浏览器复测，可用 `npx playwright-core install firefox webkit` 安装对应版本，再分别运行 `UJN_BROWSER=firefox npm run verify:campus` 和 `UJN_BROWSER=webkit npm run verify:campus`。自备 Playwright 兼容的二进制时可设 `UJN_BROWSER_PATH`。Chromium 测试会模拟设备断网，Firefox 和 WebKit 测试会在临时本机端口切断站点连接，确保设备仍显示在线时也能读取已保存的内容。

浅色手机和深色桌面均测试首页自定义、站内搜索、AI 设置、电话置顶、按节次录课、日程冲突、地图往返、收藏、日历导出、跨学期表格导入、分段周次、临时调课、停课、成绩示例、校区清单和备份。使用构造的 XLSX 测试多工作表、乱序表头、数字时间与取消预览。

搜 `J10-302` 验证十教门牌详情，在同一页切换楼层和收藏，打开本层原图并用方向键翻页，退出后检查焦点。另从校区地图直达教室，核对手机和桌面目录切换，并验证在线和断网时的课表教室预览均无需离开课表。

学业部分会比较两份培养方案，检查全站搜索在同学院内跳转到专业的定位。从转专业指南再次全站搜“计科转专业”，检查两年拟接收计划并跳到对应的原文。断网后核对专本贯通的学分和往年未收录提示，不自动下载学校附件。

手机验收还会在独立浏览器环境打开下载的备份，检查预览、冲突提示和六类本机记录恢复。把新设备时间设在示例课上课期间，核对首页倒计时、地图链接、日视图与周视图的重叠日程标记。原设备会下载离线包、关闭页面、断网重开、搜索、试算成绩、打开课表，离线读取 XLSX，最后检查删除离线包后课表仍在。关键页面用 axe-core 检查访问性规则。自动检查通过后仍需人工确认视觉层次、真实触屏手感、读屏顺序等细节。

课表日历测试会读取实际下载的文件，核对课前提醒、隐藏地点、全天考试标记与周次。另构造两张工作表的模拟成绩单，选择成绩页、核对重修记录，再按学期带入目标 GPA 与综测。检查课程名称没有进入浏览器存储或地址栏。

从学院分组切换到全校短号搜索，先验证对应校区的号码，再从置顶电话打开准确的科室行。地点通按校区查看食堂，切换到全校找十教门牌，用两次回车依次聚焦和打开，后退时检查原检索状态。切换新生校区后，确认网络运维提示同步、报修与网络说明分别保留在当前页面，且导出的备份没有报修输入。断网后复查实拍小图、维修热线与草稿初始状态。

## 截图、响应式与命中检查

下面三个脚本复用指定调试端口的浏览器，请使用独立的测试目录。在 Chrome 所在的终端启动浏览器，保留上述静态服务器。

```powershell
& "C:\Program Files\Google\Chrome\Application\chrome.exe" `
  --headless=new --disable-gpu --hide-scrollbars --no-first-run `
  --remote-debugging-port=9222 --user-data-dir="$env:TEMP\uin-cdp" `
  --window-size=1440,950 about:blank
```

可通过 `UJN_CDP_PORT`（默认 9222）、`UJN_BASE_URL`、`UJN_OUT_DIR`、`UJN_SITE_DIR` 配置调试端口、站点地址、截图目录和静态文件目录。

### 1. 截图与样式指纹

```powershell
node scripts/verify/fingerprint.mjs before     # 改代码之前
# ……改代码……
node scripts/verify/fingerprint.mjs after
python scripts/verify/compare_fingerprint.py before after
```

覆盖 8 个场景（首页桌面、手机和深色，跳蚤市场、赞助弹窗、手机地图、课表和宠物收集录），并为 15 类关键元素记录 16 项 computed style。像素比对脚本使用可选图片依赖，安装前请阅读 [BUILDING.md](../../BUILDING.md) 中的图片维护说明。

> 基线必须取自「改动前的当前提交」。拿几天前的指纹去比，会把别人的改动算进来——
> 我踩过这个坑，白查了半天。工作区已经改了代码时，用 `git stash` 收起来再取基线。

### 2. 响应式体检 —— 手机上会不会溢出

```powershell
node scripts/verify/responsive-sweep.mjs
```

检查首页、栏目页、两个校区总览、新生指南和实用工具等页面，在 320 / 390 / 768 / 1024 / 1440 五个宽度下量横向溢出，
并列出超出视口的元素（tag + class + 越界像素）。

### 3. 命中检测 —— 「看起来能点」的东西真的能点到吗

```powershell
npm run verify:hit
```

在 320、390 和 1440 像素宽度下检查站名、首页快捷入口和页脚的点击范围。打开首页搜索，输入「综测」检查计算器直达入口，再改搜「图书馆」，只滚动结果区，实测加载更多和 Escape 恢复焦点。最后对顶栏最后一个标签做一次**真实鼠标点击**
（按下 + 抬起），确认地址真的变了。

**为什么不能用 `element.click()`**：它绕过命中检测。曾经有个真 bug——顶栏最后一个标签
「免责声明」点不动，因为搜索面板关闭时只是 `opacity: 0`，里面 234×195 的一块仍然可命中、
正好压在那个标签上；用 `click()` 测了好几轮都没发现。

写这个脚本时我踩了三个坑，都已修在 `cdp.mjs` 的 `centerOf()` 里：

1. 元素在视口外时 `elementFromPoint` 一律返回 null —— 先 `scrollIntoView`；
2. 行内元素（会换行的链接）整体外接框的中心可能落在两行之间的空隙 —— 改用第一个行盒的中心；
3. 收起状态 `<details>` 里的元素照样有 `getClientRects()` —— 用 `checkVisibility()` 挡掉。

（另外要排除 Material 的标题锚点 `.headerlink`：它悬停才显形，不是给读者点的。）

### 4. 链接体检 —— 见 `scripts/site/check_links.py`

它已经接进 `npm run build`（站内链接、锚点、静态资源），不需要手动跑；
探外链时加 `--external`。

## 它们各自抓到过什么

留着这些脚本不是摆设，下面几个真问题都是它们先发现的：

- **404 页脚本地址拼成 `//javascripts/…`**（协议相对地址，浏览器会去找一台叫 javascripts 的主机）
  —— 链接体检在 4 万多个链接里挑出来的；
- **桌面端右侧「目录」栏消失两轮** —— 起因是开了 `toc.integrate`，直到做交互状态采集时
  才发现页面上根本没有这个元素；
- **搜索面板的「大家都在搜」透明、正文透出来** —— 读者截图反馈，随后用 computed style 定位到
  Material 把底色画在 `.md-search__scrollwrap` 上；
- **胶囊组件的 `line-height` 串味、ID 选择器把选中态压回去** —— 改之前先扩了状态指纹，
  第一次跑就报了 14 处差异。

## 写这类脚本的两条经验

1. **别把 DOM 异常吞成 `undefined`**。探针求值失败时要把 `exceptionDetails` 打出来，
   否则「没数据」和「没报错」分不清（我为此多查了一轮）。
2. **强制伪类/状态后要等一拍**。用 CDP 强制 `:hover` 之后要等约 300ms 让过渡跑完，
   否则会读到动画中间值（`rgba(255,255,255,0.01)` 这种），误报成差异。
