# 构建与验证

本仓库的静态站构建需要 Python 3.13+、Node.js 22.16.0 和 npm。Node 版本由 `.nvmrc` 固定，Python 依赖由 `requirements.txt` 精确锁定，Pagefind 由根目录 `package-lock.json` 锁定。

```powershell
python -m pip install -r requirements.txt
npm ci
npm run test:frontend
npm run build
npm run test:build
```

## Vue 3 与 Element Plus

Vite 按页面拆分脚本，将各组件的 CSS 放在同一份带内容指纹的样式表中。Material 即时导航会替换页面头部，单独通过动态导入插入的样式可能在第二次进入页面时丢失。修改打包方式后需测试站内往返。

`npm run dev:site` 在本机 8787 端口提供预览。保存 `ui/src/` 下的单文件组件时，MkDocs 会重建页面。
`npm run build:ui` 可单独检查 Vite 编译。完整的 `npm run build` 还会生成原文、搜索索引和离线包。

- `hooks/vue_ui.py` 读取 Vite 清单，预加载入口和同步依赖，发布带内容指纹的资源及 `assets/campus-ui/LICENSES.txt`。组件及图标在本站加载，不依赖外部 CDN。缓存和构建产物不提交。
- 直接访问首页时提前取回 `DayAgenda`、`HomeScene` 和校历模块。更新 `page-assets.js` 中的 `calendar.js` 版本时，需同步 `overrides/main.html` 中的预加载地址，避免在弱网重复下载。
- 桌面和手机使用同一个站标源文件 `docs/assets/ujn-logo.webp`。`hooks/app_icons.py` 调用 sharp 生成页头、标签页、苹果主屏幕和 Android 图标，自适应图标的安全边距只在构建时增加。网页优先加载 128 像素 WebP，仍提供 PNG、旧图标与原始站标。
- `ui/src/main.js` 提供页面级挂载函数。新组件放在 `ui/src/components/`，由 `docs/javascripts/page-assets.js` 根据页面标记按需启用。通过 `ui/src/runtime.js` 的 `enhance` 挂载到独立区域，`listen` 会在卸载时解绑。请保留 Material 的路由和正文容器，避免在即时导航后丢失事件、历史或焦点。
- 栏目、章节和服务的原始地址在 Markdown 和模板中维护。首页日程与课表共用 `schedule.js`，主页快捷服务与备份共用 `quick-access.js`，收藏只使用 `saved.js` 校验的站内路径。阅读设置单独保存在当前浏览器，不进入个人备份。
- `tests/fixtures/content-paths.txt` 记录了 Vue 迁移前提交 `c4bd2f6` 的页面与附件地址。严格构建会报告路径缺失，并对所有现有附件逐字节比对源文件和发布副本。增加页面无需重写这份清单。调整目录时要保留旧入口，注意大小写和中文路径。
- 本地启动构建好的静态站后执行 `npm run verify:fallback` 与 `npm run verify:campus`。前者检查无脚本和加载失败时的内容，后者核验实际挂载的 Vue 组件、键盘操作、备份与离线重启。
- `TableReader.vue` 用原表的每个单元格显示列表，保留政策链接，只在屏幕上过滤行。打印仍输出完整原表。带控件、未识别的合并单元格或空表头的表格不参与转换。`hooks/navigation.py` 针对推免分值表的两级表头标出一类和二类，手机端可并排看分数。绩点按相邻两列分组，零绩点照常显示，百分制原文的区间重叠不能自行修正。
- `MobileMenu.vue` 从既有导航树读取各层级及链接，`PageOutline.vue` 从当前文章的章节读取可搜索的本页目录。目录定位保留页面内输入和筛选状态。层级较多的学校服务入口和政策索引由 `TopicIndex.vue` 筛选现有链接。
- `GradeReview.vue` 的排序和文本过滤只影响显示顺序与可见范围。批量勾选及取消勾选只处理当前显示的常规课程。切换学期、批量操作和导入文件后，都应验证加权计算、需核对行和清空明细的逻辑。
- `PlannerPanel.vue` 与首页摘要读取同一份日程。`LessonRange.vue` 直接使用校历的节次和起止时间，冲突预览不修改课表，提交时再检查。`BackupPanel.vue` 提供只选无冲突项和导出受影响记录的入口，原有备份格式保持兼容。
- `list-memory.js` 在即时导航时使用内存。浏览器整页跳转且不保留旧页面时，最近一次站内跳转的筛选条件和滚动位置临时放入当前标签页的 `sessionStorage`。仅后退或前进时恢复一次，超过 15 分钟失效。不写入网址、`localStorage` 或个人备份。

## 综测计算器

综测计算器属于主站静态资源，访问路径为 `/green-book/scholarship/zongce-calculator/`，
不依赖独立 `server/` 仓库的 API、登录或数据库。入口位于首页、绿皮书导航与综测规则页。
绿皮书导航中的「实用工具」与「学业管理」同级，排在其上方；综测计算器归入「实用工具」。

上游为 [WHHWWHHWWHHWWHHW/zongce-calculator](https://github.com/WHHWWHHWWHHWWHHW/zongce-calculator)，
采用 Apache-2.0；本次核对的上游版本是 `7619d3d5d5577997a39dc6d934a55e22001238b9`。
页面在 `docs/green-book/scholarship/zongce-calculator.md`，样式、纯计算模块、页面脚本、
许可证、修改说明和原作者赞赏图统一放在 `docs/assets/zongce-calculator/`。
表单先展示填写模式和 GPA，计算依据、原作者仓库和「支持工具原作者」入口在结果下方。
宽度不超过 760px 时，填写后显示贴在表单底部的试算栏。它复用明细的计算结果，提示未填项按零分试算，
并跳转至有误的输入、缺少的 GPA 或试算明细。清空表单后试算栏收起。

脚本通过 Material 的 `document$` 初始化每次即时导航后的表单。成绩只留在当前页面内存，
不使用 localStorage、Cookie 或 API 保存；导入会替换当前成绩，按所选模式提示缺失字段。
导入文件大小上限为 2 MB。CSV、TXT 和 TSV 在本机直接读取并填入，XLSX 先选工作表、核对预览，再点“读取并填入”。
GPA 直接使用教务处给出的值；能力分使用学院审核值，不在此工具中推断奖学金资格。

修改计算或导入逻辑后运行 `npm run test:frontend` 与 `npm run build`，并核对直接访问、
从首页即时导航进入、手机布局和原作者链接。导入时按完整表头和别名匹配，排名列不计入 GPA。
平均绩点与课程绩点的有效范围为 0–5。空白 GPA 不出总分，填入 0 则参与计算。
计算器用十进制整数缩放完成加权和四舍五入，测试覆盖 3 和 75.1 得到 3.1888 的边界情况。

## 济大资料库

首页「查资料」和绿皮书的「实用工具」都链接到站内 `/tools/library/`。仅此页加载
`docs/javascripts/library.js`。Material 即时导航会重新执行正文中的脚本，
脚本按当前页面容器初始化一次。改动脚本时同步递增 `docs/tools/library.md` 中的 `?v=`。

课程目录的实时地址为 `https://济大资料.cc/data/campus.json`，站内目录为 `assets/library/catalogue.json`。
浏览器读取目录时使用 GET，请求不含凭据和来源页地址。校园通如设有 CSP，需允许 `connect-src` 连接资料站。
校验通过后，课程名和别名在本地匹配，忽略大小写、全半角及空格。课程链接仅使用校验后的
`id` 拼接 `https://济大资料.cc/#/?course=<id>`。输入内容不会附加到请求或链接。

课程卡片每批显示 24 门。课程名、学院或通用分类、资料类型可一起筛选整个目录。
筛选和重置不发网络请求，等价输入不会重置已加载的批次。

索引版本为 `1`，`courses` 为非空数组，每项包含以下字段。

- `id` 为唯一编号，以英文字母或数字开头，仅含英文字母、数字、短横线和下划线，最长 160 位。
- `name` 为课程名，`category` 为学院或通用课程分类，`aliases` 为别名数组。文本非空且不超过 200 字符。
- `papers`、`questions` 和 `files` 为非负整数，分别表示试卷、题目和文件数量。

开发时默认先读实时目录。Pages 发布时会按站点的规范网址检查资料站的跨域响应头。
如果 `Access-Control-Allow-Origin` 为 `*` 或校园通的来源地址，优先读取实时目录。
如果资料站未允许跨域读取，优先读取本次发布同步的站内目录，避免每次打开页面都等待一次失败的请求。
每次发布都会重新判断。调整资料站的跨域设置后，可重新运行 Pages 发布流程。

首选目录请求失败、超时或数据无效时，前端会尝试另一份目录。实时目录超时为 6 秒，站内目录为 3 秒。
使用站内目录时显示同步日期。两份目录均不可用时保留重试和交流群。未开启脚本时仍可访问交流群。

发布时，`node scripts/site/refresh_library.mjs` 用 curl 读取公开索引和响应头，复用前端校验并只保留上述字段。
它在 `site/` 中更新备用目录，记录 UTC 日期 `snapshotDate`，并设置资料库页面的 `data-ujn-library`。
构建源文件不变，源站失联时沿用仓库中的
`docs/assets/library/catalogue.json`。手工更新内置版本时，先构建并运行此命令，核对数据后再复制回仓库。

用 `npm run test:frontend -- library.test.js` 运行本地模拟测试。
浏览器验收应覆盖首页进入、返回后重新进入、断网重试和窄屏布局，首页不应请求课程目录。

## 首页与学校服务

- `AppSettings.vue` 复用 Material 的明暗开关。启动时以站点根路径对应的 `appearance-v1` 设置首屏，五套主题通过根节点的 `data-ujn-theme` 切换。主题备份只接收已知主题和明暗值。首次访问用「终末地」，有明确选择的设备沿用已有偏好，课间时钟单独记忆明暗设置。增加主题时，请同步修改 `docs/javascripts/appearance.js`、`overrides/partials/header.html` 的启动判断和 `scripts/verify/test-theme.mjs` 的验收名单。
- 「终末地」以 [endfield-ui-skill](https://github.com/hhikr/endfield-ui-skill) 的排版、配色和控件设计为参考。首屏配色和标题在 `docs/assets/stylesheets/endfield.css`。首页图书馆与雕塑、工具页等高线分别使用本站绘制的 `field-library.svg` 和 `field-terrain.svg`。数字和拉丁字符使用该仓库提供的 Saira 可变字体，许可为 SIL OFL 1.1，来源和许可全文见 `docs/assets/fonts/NOTICE.txt`。中文版使用设备上的黑体。
- `ui/src/styles/endfield/` 按控件、浮层、导航、目录、课表、工具、阅读和动效拆分，随 Vite 构建输出带内容哈希的样式。选择器限定在 `:root[data-ujn-theme=endfield]` 内。修改首屏独立样式表时同步更新 `overrides/main.html` 的版本号。
- `AppSettings.vue` 随主题挂载和释放 `ui/src/endfield.js`。选中项仍由各组件的 ARIA 状态决定，滑块不在按钮组里插入节点。只有设置、收藏、目录和阅读选项的标题栏可以下拉关闭，带编辑内容的表单不响应此手势。切换主题时取消动画、手势、监听和临时样式。日程间隔由当天已排序的起止时间推导，不写入课表或备份。
- 校刊实景使用原站点照片，`hooks/place_media.py` 为三张照片分别生成三档尺寸的 WebP。仅校刊首页根据屏幕宽度预载首图，候选文件和尺寸取自首页的无脚本图片。校刊的中文标题使用本机字体和自托管的 Noto Serif CJK SC 子集，更新方法见 `scripts/site/build_serif_font.py`。校园路标读取已有的地点索引与示意图。首页不存储用户输入的地点词。

- 默认 7 个入口保留在 `docs/index.md`，无需 JavaScript。编辑功能使用 `docs/javascripts/quick-access.js` 的服务目录，线性图标由 `docs/assets/images/services.svg` 提供。更改默认入口时同时更新两处，运行 `npm run test:frontend -- quick-access.test.js` 确认图标和页面存在。
- 保持服务标识稳定。本机保存标识和顺序，“全部服务”始终在最后一格。无效值、重复值会被过滤，空位由默认项补齐。图标引用使用 `xlink:href`，避免 Material 的即时导航把 SVG 的 `href` 当作普通链接改写。
- 入口图标使用 `currentColor`，浅色、深色和自定义入口复用同一组符号，WebKit 无需解析外部渐变。历史资源 `shortcuts.svg` 和 `campus-library.svg` 保留原地址。
- `library-dusk.webp` 与手机版 `library-dusk-sm.webp` 是参考校内图书馆照片生成的题图。栏目图 `student-life.webp`、`map-model.webp`、`campus-walk.webp` 和 `handbook.webp` 也只作装饰。请继续使用原始地图、门牌及实拍照片展示位置和路线。新增装饰素材时同时检查离线包清单与下载大小。
- 学校入口列表在 `docs/tools/index.md`，准确名称与搜索别名在 `campus-index.js`。添加时应核对学校来源、最终地址和 HTTPS。站外链接在新标签页打开，标记 `rel="noopener noreferrer"`。搜索时只匹配本地关键词。
- 两个校区的 `library-guide.md` 和 `library-faq.md` 保留馆方规定链接。规则更新时分别核实适用校区，分楼层开放时间表目前只列出主校区。

## 校历与教学周

在 `docs/school-calendar/index.md` 中按时间顺序维护每个学期的 `data-term-summary` 与官网链接。第一个学期的属性放在外层 `.ujn-term`，后续学期放在各自的摘要块。以北京时间计算周次，非教学期间预览下个学期。没有脚本时仍能读到所有关键日期和作息。

| 字段 | 维护方式 |
| --- | --- |
| `data-term-start` | 第一周的周一，YYYY-MM-DD |
| `data-term-name` | 例如秋季、春季、夏季 |
| `data-term-weeks` | 总周数，1 至 52 周 |
| `data-term-exams` | 从该周至学期结束为集中考试周。未安排集中考试周时填写 0 |
| `data-term-end` | 可省略，默认到末周周日。2027 年暑期学校到 7 月 23 日周五 |
| `time[data-milestone]` | 在摘要正文标注可导出的日期。标识在学期内唯一，保留 `exams` 与 `week-` 前缀给自动生成的项目 |
| `datetime` 与 `data-through` | 起始日和可选的结束日，均含当日，YYYY-MM-DD |
| `data-label` 与 `data-audience` | 日历中的名称。人群可选 `returning` 或 `freshman`，省略则通用 |
| `data-class-period` | 一节课一条，依次写节次和两个 `time` 元素中的 24 小时时刻 |

`hooks/home.py` 检查日期顺序、末周范围、考试周次和作息表，再把校历注入首页、课表和自习助手。2026 年秋季 20 周，第 19 周开始集中考试。2027 年春季 19 周，第 18 周开始集中考试。暑期学校 3 周。换学期时请同步核对报到日期、教学安排、原图和引用来源。

`academic-calendar.js` 将校历标记、课表和导出日期传入 `SchoolCalendar.vue`。周历按实际开课日和末日计算，月历从最早的报到或开课月份覆盖到最后学期所在月的月末。`#date-2026-09-08` 这类地址只携带公开日期。月历按天计算学期归属，注意同一个月可能跨两个学期。新学年应核对跨年、大小月、寒假和非周日结课的情况。Vue 未能加载时保留原周历、学期导出和正文。

### 个人课表与成绩规划

- `tools/timetable/#lexsched` 只打开说明窗口，用户同意后才创建登录沙箱。按 [AS_hqy/LexSched](https://gitee.com/AS_hqy/LexSched) 公开版 `337c0b3` 的请求格式独立实现对接。登录沙箱只放行 `allow-scripts`，限制第三方连接到 `https://api.lexsched.yanghx.fun`，禁止表单提交和重定向。不要在这里放站点统计、浏览器存储或通用脚本。登录信息与会话只在该窗口内短暂使用，父页通过专用通道接收排课字段。公开后端仍有 HTTP 及日志风险，详见 `docs/disclaimer.md`。
- `lexsched.js` 兼容个人课表 API 的 courses 和小程序本地 courseList。秋季用学年起始年和 3，春季用上个自然年和 12，夏季仅支持本地导入。节次使用学校作息表，超界直接报错。上传至第三方的教务信息不进入课表或备份。使用 `npm run verify:themes` 验收合成数据，不使用真实账号。

- `schedule.js` 统一处理北京时间、教学周、单双周、冲突检测与 iCalendar 导出。重复项保存录入时的学期，换校历后仍按原日期展开。相邻时段可首尾相接。跨午夜的活动应分两天记录。
- `schedule-clock.js` 负责北京时间的整分钟更新和午夜换日。在后台暂停，恢复时重新读取当前时间。按天和整周视图标记今天所有正在进行的安排，空档时标记下一时刻开始的安排。首页只更新倒计时和进度，到达开始、结束时才重建摘要。地图链接只含唯一匹配的公开建筑标识。
- 成绩规划和综测的“从成绩单算 GPA”共用 `partials/grade-import.html`、`grade-data.js` 和 `grade-import.js`。与课表共用的 `course-text.js` 按行解析制表符或英文逗号分隔的表格。XLSX 上限 8 MB，UTF-8 文本上限 2 MB，每次最多 500 行课程。只接受课程绩点列，不将百分制成绩或“学分绩点”乘积当作绩点。重复名称或代码、特殊考试记录需核对，数值不完整的行不可勾选。
- 平均绩点按勾选课程的学分加权。输入最多四位小数，放大为整数计算。显示两位、带入试算四位，两者分别从原始加权和舍入。学期改变计入范围，文本检索只过滤明细。弹窗关闭后清除文件、粘贴内容与明细，个人备份不包含成绩。成绩单功能无需连接教务系统。
- `calendar-export.js` 提供课表和校历的下载面板。课表按实际发生日期筛选，界面包含起止两天，内部采用左闭右开区间。时刻写入 UTC，重复课程用 `RRULE` 与 `EXDATE` 保留间隔和停课，可选 `VALARM` 提醒。选取部分日期时会生成独立 UID。校历使用不占忙闲时间的全天事件，`DTEND` 取结束日的次日。两种文件都在本机生成，没有后台推送或自动更新。
- `CalendarReview.vue` 在点击导出时才加载。课表和学校日历复用按项选择与批量勾选。面板关闭时释放勾选记录。课程只显示筛选范围内实际发生的日期，关闭地点选项时同时从预览中移除地点。
- 自习助手 `tools/study/` 复用课表的每周与临时调课逻辑。`study-time.js` 合并课表、路程和闭馆区间，再按所选时长过滤空档。可选起点包括每个空档的精确首末时刻和中间的整刻。保存前重新检查，撤销只删除本次添加且内容未改变的日程。维护时同时核对图书馆的[约座规则](https://library.ujn.edu.cn/bgfw/zwyy.htm)、[开放时间](https://library.ujn.edu.cn/rgzn/kfsj.htm)与两校区问答。工具不读取实时余座、不代约。
- `timetable.js` 支持按天、整周、全部三种视图。可按教务处作息表选节次，常用时段取自本人录入的日程。日视图只为唯一匹配的建筑添加地图链接，不把教室号写进链接。整周按开始时间划分上午、下午和晚间，打印时隐藏操作控件。首页的 `agenda.js` 在日程开始、结束和零点重算摘要。没有日程时展示校历节点。
- `schedule-transfer.js` 在打开“导入与备份”时加载。可选择 8 MB 以内的 XLSX、CSV、TXT、TSV 和课表 JSON 文件，也可以复制 Excel 或 WPS 的表格。表格使用导入面板中选定的学期，一次最多 500 行。导入前预览、去重、显示重叠项，保留原有记录。JSON 备份保留原学期，`.ics` 用于系统日历。
- `ImportReview.vue` 分批展示待导入项，按原始顺序核对每个实际发生日期。跳过冲突时只有保留项会占用时间。批量选择作用于所有匹配项，跳过重叠作用于全部勾选项。其他标签页更改课表后重新确认，保留可用的已选记录。
- 表格每行一门课。无表头时按课程名、星期、开始时间、结束时间、周次、重复、地点排列，末两列可省略。有表头时可打乱顺序，课程名、星期、周次和时间信息为必填。支持“上课地点”“教室”“单双周”等别名。起止时间可填 08:00 和 09:45，或分别填 1 和 2 表示第 1–2 节。也可用一列“节次”填写“第 1–2 节”或“08:00–09:45”。周次中的“1-16周（双）”与“重复”列如有冲突会提示核对。
- 课表与综测使用同一个 `workbook.js`。选择 XLSX 才加载 `fflate`。运行 `npm ci` 安装锁定版本，构建时 `hooks/workbook.py` 将其浏览器模块与 MIT 许可证复制到 `assets/workbook/`，离线包也会包含这两份文件。使用 DOMParser 在本机读取 UTF-8 的工作表数据，只显示可见工作表与非隐藏行。公式、错误值、加密或损坏的工作簿需要用户另行处理，可直接复制单元格的值。单份 XML 最多 4 MiB，相关 XML 合计最多 12 MiB。单张表最多 2000 个非空行、64 列、16000 个非空单元格。
- 分段周次可填 `1-6、8-16`。重复日程中的 `skip` 按升序保存排除的教学周。单次调课在原日程排除对应日期，把新安排保存为独立记录。按实际日期检查冲突，导出日历时用 `EXDATE` 排除范围中的停课日。含例外的备份使用格式 2，读取仍兼容格式 1。
- 新生指南的校区地址与校区总览共用同一组高德链接。修改地址时请比对学校、商学院网站和对应校区通知。校园卡挂失、补办和充值说明按信息管理处公开办事流程核对，若有新版通知需同步调整指南及电话大全。
- `targets.js` 在页面内换算期末目标与下一阶段所需的平均绩点。按输入的权重、绩点上限和学分计算，给出可达性提示。不要在成绩规则未核实的情况下把百分制自动换算成绩点。
- 课表、收藏、主题和明暗、首页入口、置顶电话和新生清单由 `personal.js` 写入按站点子路径隔离的 `localStorage`。浏览器拒绝保存时会提示改为当前标签页临时保存。成绩规划不持久化输入。分享链接会去掉查询参数，地图链接只包含公开点位 ID。
- `backup.js` 处理“备份与恢复”的明文 JSON。迁移项限于课表、收藏、置顶电话、清单进度、校区、主题和首页偏好。恢复时重新校验数据，优先保留已有记录。时间冲突或替换偏好须手动选择。预览后其他标签页修改了数据时需要重新确认，存储失败时会尝试撤销本批写入。备份不含密钥、登录信息、成绩或离线包。

## 培养方案

在 `docs/green-book/academic/curriculum.md` 维护学院入口，在同名目录的学院页面维护专业名称和下载表格。一个专业方向占一行，同一版的 PDF 与 DOCX 可以放在同一行。合集链接可加 `#page=44` 指向 PDF 文件的第 44 页，页码按阅读器的文件页序计算。旅游管理专业保留原有的 11 页图片入口与旧锚点。

`hooks/curriculum.json` 保存从原件核对过的专业代码、学制、学位、学分和专业核心课程。版本只记录有明确标注的年份。没有列出的课程或学位留空，专本贯通需注明学分对应的阶段。更新附件时，保留原有专业的 `id` 以兼容收藏，核对摘要后再更新 `sha256`。多文件按表格链接或图片的显示顺序依次送入同一个摘要计算器。单个文件可运行 `sha256sum 文件名` 获取校验值。

构建时，`hooks/curriculum.py` 为学院页生成可直接阅读的专业卡，再从发布页生成 `programs.json`。原件变更后旧摘要自动隐藏，链接继续可用。重新构建后执行 `npm run test:build`，核对每份原件的收录、摘要、锚点和跳转页码。离线包只收录文字和索引。培养方案与转专业共用 `docs/javascripts/major-names.js` 里的专业简称、学院名和方向筛选规则。

## 转专业

在 `docs/green-book/major-transfer/guide.md` 更新通知、适用年级、时间和办理步骤。最新一轮的学院方案链接位于 `ujn-transfer-start` 与 `ujn-transfer-end` 两条注释之间。每个学院一条教务处原始下载链接，`data-school` 应与历史汇总里的学院全称一致。更新轮次时同步修改 `hooks/transfer.py` 里的显示年份和无障碍标签。需验证码的附件由读者在教务处页面下载。

历年汇总按学院使用二级标题，按专业使用三级标题，专业名下面紧接一行数据的三列表格。按顺序填写“专业或大类”“2024级在校生人数”“拟接收计划人数”，其中年级按通知替换。只在核过表头和数字后新增记录。缺少资料的年份显示“未收录”，数字 0 仅表示原件明确给出的零计划，录取结果不能填作计划。

将核过的历史年份与文件名加入 `hooks/transfer.py` 的 `HISTORY`，按年份从新到旧排列。构建脚本从发布页读取实际锚点和数据，把检索列表写入指南，离线和禁用脚本时也能展开各学院。测试用 `npm run test:build` 和 `npm run test:frontend -- transfer.test.js`，在浏览器里复测“计科转专业”、当年计划、原文考核要求和“查历年方案”。

## 主校区图书馆找书

房间、楼层、分类前缀和搜索别名统一维护在 `docs/site-guide/main-campus/library-shelves.md`。按[馆方开放时间表](https://library.ujn.edu.cn/rgzn/kfsj.htm)和[馆藏分布图](https://library.ujn.edu.cn/rgzn/gzfbt.htm)核对。仅列主校区，不把校区、书库和阅览室混用。请保留 `shelf-房号` 锚点以便从收藏回访。

`hooks/finder.py` 从静态正文生成 `rooms.json` 并检查门牌、楼层和分类重复。`shelves.js` 只在找书页或明确搜索分类号、房间时加载。本页直接筛选正文，全站搜索只读取同源公开索引。索引路径需同步列入 `hooks/offline.py` 和 `docs/campus-sw.js` 的离线清单。

## 报修与校园网

进入 `tools/support/` 时可用 `#repair` 直达设施报修、`#network` 直达校园网、`#remote` 直达校外访问。页面离线可读，关闭脚本时显示三组说明、入口和服务电话。按需加载的 `support.js` 将故障草稿按类型分开，仅保留在当前文档。点击复制时写入剪贴板，失败时选中预览。编辑器没有提交地址，不在 URL 或存储中保存输入。

维护时核对学校[后勤管理处](https://hqc.ujn.edu.cn/)和[信息管理处](https://cio.ujn.edu.cn/)网站、图书馆外网访问说明及学校电话表。后勤网站上的“网络报修”指在线提交设施故障，全站搜索同时提供网络故障帮助。学校认证页面、报修受理结果和新版通知请在校方系统中核实。

## 社团与组织

`hooks/clubs.py` 从 `docs/clubs/appendix/济南大学学生社团及校级组织汇总.md` 的实际发布页面生成 `clubs/finder.json`。相同名称在列表中合并展示。分类、校区和原文定位逐条保留。收藏按完整名称定位，原文锚点按名称、类别、校区生成。汇总没有标注年份，不能根据历史记录推断本学年的注册、招新或收费情况。

校团委的组织介绍和带发布日期的活动报道分开维护。追加新来源时保留原汇总和 FTF 桌游社介绍。运行 `python -m unittest tests.test_clubs` 核对原始名称、同名记录和锚点，使用 `npm run verify:campus` 检查收藏、跳转和断网查找。

## 电话与地点索引

`hooks/finder.py` 从构建后的页面生成 `phone-book/finder.json` 和 `site-guide/finder.json`。
入口页的 `[data-finder-browse]` 链接指向各个分类或校区。电话页保留二级标题、折叠块、两列表格，
多个号码用 `<br>` 分隔。以 0531 开头且本地号码不是八位的条目提示核实，保留原文。
同一行合列多个部门和多个号码时，索引沿用原分组。构建时按「单位名称 + 科室名称」给唯一的科室行设置稳定锚点。重名岗位只跳到所在分组，避免选错人。

维护通讯录时先在浏览器里将[学校电话查询表](https://www.ujn.edu.cn/xysh/dhcx.htm)保存为 HTML，存放在仓库之外。用下面的命令比对，正常构建和测试不依赖校方网络。

~~~bash
python scripts/site/sync_phones.py /path/to/dhcx.htm
python scripts/site/sync_phones.py /path/to/dhcx.htm --write
git diff -- docs/phone-book/
~~~

第一条命令有差异时返回 1。第二条会按原有标题保留分类顺序和锚点，重新生成各分类文件首个二级标题之后的表格。每两个相邻单元格对应一项业务和它的号码。新增或缺少分组、空科室、无法解析的号码会停止更新。编辑前后请确认拨号规则，重点比对紧急电话、后勤和两校区窗口，更新电话页核对日期。仅公开五位校内号时保留原文，不合成外线。修改拨号规则需同步校验 `directory.js` 的内线显示和检索。

`contacts.js` 从这份索引里按科室名选择常用窗口。个人置顶仅保存分组名和科室名，重访时再从索引读取号码。分组或科室名称变化时请核对默认窗口。无法明确对应、号码位数异常或部门重名的记录不作为快捷窗口。

在校区页的 `.ujn-place-list` 内添加原生链接，`strong` 写名称，`small` 可补充地标。
地点详情页的二级标题会成为可直达的小节，楼层说明等非地点标题用 `{ data-finder-ignore="true" }` 跳过。
`campus-index.js` 供全站搜索、校区地图和两个入口页共用，支持 J10、十教、学十二、宿舍和食堂简称。修改它时，同步更新 `search.js`、`campus-map.js` 和 `finder.js` 中的导入版本，再递增对应加载器和模板的版本。检索词由浏览器本地处理。

### 地点通与电话大全

两个首页共用 Vue 组件 `CampusFinder.vue`。筛选、常用关键词取自原始 Markdown，地点和号码复用 `hooks/finder.py` 生成的索引。选择校区时按地图地点浏览，输入关键词时搜索全部收录的地点文章和小节。电话按原表分组，只有可确认对应窗口的号码允许置顶。即时导航时在内存中复原上次查询。浏览器整页跳转时，`listMemory` 只暂存分类、匹配的公开名称和门牌，不记录号码或任意输入。

列表按小节选用首张本地实拍预览图。可给照片加 `{ data-finder-cover="true" }` 指定本节或正文开头的优先图片。没有匹配照片时使用位置图标。构建脚本 `scripts/images/finder-thumbnails.mjs` 仅从已校正朝向的预览生成 176 × 132 WebP，输出到 `site/assets/place-thumbs/`。列表小图放入离线包，原图和正文预览仍在线加载。

### 校区示意图

`hooks/campus-points.json` 使用校区示意图的像素坐标。主校区画布为 2400 × 1234，舜耕校区为 1600 × 788（将 2400 × 1182 原图的坐标乘以 2/3）。每条记录依次为点位 ID、显示名称、x、y、地点文件名（不含扩展名）和可选的小节标题。例如 `["t10","第10教学楼",1433,645,"teaching-10"]`。左上角是原点。修改建筑后要同步核对 `docs/assets/images/map-*.svg` 底图和原始地图。

构建时 `hooks/finder.py` 校验点位、坐标和详情锚点，写入同一份地点索引。浏览器通过 `#main-t10` 一类稳定片段定位。点位 ID 已用于收藏和分享，移动地点时应保留原 ID。示意图不访问地理定位权限，不能用于计算距离或提供实时路线。

### 十教楼层图

`docs/javascripts/room-index.js` 按 `docs/site-guide/main-campus/teaching-10.md` 引用的六张楼层原图记录 117 个门牌和两处未标号场所。坐标从图左上角的第 1 列、第 1 行起算，朝右、朝下递增。楼梯、花园和卫生间等参照物在 `room-plan.js`。楼层不同的房间单独记录，不能依据其他楼层补号。调整时请一并核对 `tests/frontend/room-plan.test.js` 的原图约束。

全站入口和地点通需要明确楼名。教十页面支持独立门牌、`#floor-3` 和 `#room-302`，可通过收藏直接访问。课表只在弹窗中预览门牌，跨页链接仅携带公开楼栋编号。六层示意图可以离线使用，查看原图需要网络。

## 按页面加载资源

`docs/javascripts/page-assets.js` 在初次打开和 Material 即时导航后检查正文标记。
地图、课表、成绩规划、离线包、综测、图鉴、留言和更新脚本都通过动态导入加载。新模块以 `mount(root)` 初始化当前节点，保留的老模块自行订阅 `document$`。更新模块时，在加载器里递增对应的 `?v=`，再更新 `mkdocs.yml` 中加载器的版本。专用样式在 `overrides/partials/page-layout.html` 中按页面引入。图标使用 `<use xlink:href="#…">`，避免主题把 SVG 动画属性当成页面链接重写。

地点通保留折叠块的 `.iframe-wrapper` 写法与原高德外链。部分高德分享链接会跳转到 HTTP，HTTPS 页面无法可靠内嵌。
`hooks/place_media.py` 按校区、页面和折叠标题匹配 `campus-points.json`，构建时将分享页替换为本地 SVG、地点标记和校区地图直达链接。参照其他建筑的地点要在 `MAP_REFERENCES` 中注明原因，未知位置只显示校区总览。新增记录时请核对原图、标题和高德链接。
`PlacePreview.vue` 首次展开时启用拖动、缩放和周边地名。示意图加载失败时再请求校区 WebP 原图，原图未打入离线包。关闭脚本时仍可用原生折叠块看图。

两校区的示意图各用一份 SVG。默认配色写在图形属性里，深色通过 `#night` 切换内部配色变量，图形、文字和坐标完全共用。修改夜间底图时，一起更新 `ui/src/appearance.js` 的 `mapArtwork` 和 `docs/assets/stylesheets/campus-map.css` 的图片版本，保持深色 URL 与浅色 URL 的查询串不同，避免 WebKit 切换后显示旧颜色。
本地照片默认延迟加载。构建使用标准库解析 WebP 的 VP8、VP8L 和 VP8X 头部，按原始尺寸预留空间。
相册沿用 mkdocs-glightbox 的原图链接和本地库，在正文包装后关闭插件的全局脚本注入。只有带相册的页面加载专用样式和 `photos.js`。升级插件时应验证从首页进入照片页、切换图片、关闭后焦点、返回页面和再次打开。贡献者与动态样式也只在对应栏目加载。

由于历史提交会反复提及办事事项，更新页只索引标题和简介。`data-pagefind-body` 只标记正文，公告、页脚和 404 页不进入索引。
`docs/javascripts/search.js` 在第一次查询时加载 Pagefind，每批按排名取 10 条摘要。
组件 `SearchResults.vue` 使用同页小节锚点生成直达链接。只渲染纯文本和标记为高亮的文本片段，搜索内容不作为 HTML 或 Vue 模板执行。
快捷入口和全文检索分别返回，两个索引任一失败时仍然展示另一方的结果。
输入只触发本地检索。开启 AI 后，提交或点击快捷问题才会发起 AI 请求，失焦不会提交。共享服务需要设置公开的 `UJN_AI_WORKER_URL` 和 `UJN_AI_PUBLIC_ID`，配置详见 [Worker 说明](workers/README.md)。自带 Key 默认使用会话存储，允许用户明确选择持久化。更换服务商会清空输入框。
首页搜索按钮和 Ctrl+K / ⌘K 共用页头搜索框。推荐词与结果放在同一滚动区域，Tab 可进入设置，
Escape 先退出设置，再退出搜索并恢复焦点。切换模式、清空和继续输入都会取消旧请求。
更新脚本时同时修改搜索模板中的版本。

## 离线包与主屏幕应用

1. `docs/manifest.webmanifest` 使用相对路径，可部署在域名根目录或子路径。服务器必须以 HTTPS（本机可用 HTTP）提供 `campus-sw.js`，脚本和应用在同一目录。保持 Service Worker 的 JavaScript MIME 类型。站点通过 CSP 限制加载源时，允许同源脚本、Worker、清单和连接。
2. `hooks/offline.py` 在 Pagefind 完成后按白名单读取已生成的文件，将目录页、字体、CSS、脚本、校区示意图、资料目录及索引写入 `site/campus-pack.bin` 和 `site/campus-pack.json`。前者是应用自行解压的 gzip 字节流，请勿手动添加 `Content-Encoding: gzip`。后者含文件数、大小、版本摘要。两者必须与静态站一起发布。运行 `node scripts/site/refresh_library.mjs` 刷新已构建目录后，执行 `python hooks/offline.py` 重打包。Pages 工作流已包含此步骤。
3. 只有用户在“离线使用”点击下载后才注册 Service Worker。浏览器需支持 Cache Storage、Web Crypto 和 DecompressionStream。下载校验通过后逐条解压到独立版本的缓存，完整写入后切换版本。取消、配额不足或文件损坏应保留先前版本。不得将个人数据、带凭据的接口响应或站外资料写入公开构建包。
4. 联网优先访问在线站点，断网时从校验过的本地副本读取。实拍大图、PDF、3D 漫游、实时信息及 AI 需要网络。删除离线包只移除当前部署创建的缓存与注册，不清空 `localStorage` 或其他应用的缓存。
5. `OfflinePanel.vue` 复用 `offline.js` 的下载任务，即时切换页面时可以回来继续查看或取消。浏览器触发 `beforeinstallprompt` 时才显示安装按钮，每次邀请只使用一次。未收到邀请、取消或安装失败时保留主屏幕操作说明。安装图标不自动下载离线包。
6. `overrides/main.html` 用构建时的页面标题、摘要和规范地址生成分享信息。`og:image` 使用三猫站标的 512 像素 PNG，绝对地址由 `SITE_URL` 生成。更换域名或部署子目录后要重新构建，确认分享图片和规范地址处于同一前缀。

## 公式、流程与即时导航

`hooks/mathml.py` 在构建时将常用公式转换为经过标签和属性校验的 MathML，并保留原始 TeX。支持原生排版的浏览器离线也可阅读。无法转换的公式继续保留 `.arithmatex`。绿皮书的办事流程使用有序列表与 `.ujn-steps`，分支和期限写在文字中，不依赖在线图表脚本。

主站保留 Material 的 `navigation.instant`。`docs/javascripts/mathjax.js` 在页尾先写好
`window.MathJax` 配置，**引擎按需加载**：只有当前页面真的出现 `.arithmatex` 公式时才注入
`<script>`（约 1 MB，带 SRI 与 `crossorigin`），`overrides/main.html` 不再无条件引入引擎。
引擎地址与 SRI 只在该文件顶部的 `ENGINE` 常量里维护一份；即时导航进入公式页时由同一个
入口补加载，所以从无公式页跳进公式页也能正常排版。

首次排版等待 `MathJax.startup.promise` 完成，与后续导航共用串行队列；快速切页时跳过
尚未开始的旧页面任务。每个新页面先执行 `clearCache()`、`typesetClear()`、`texReset()`，
再仅排版当前正文内的 `.arithmatex` 公式。即时导航会移除动态样式，仅调用
`typesetPromise()` 会复用旧字形样式，导致新出现的数字、字母或符号缺失。
不要恢复定时轮询或初始自动排版；加载和排版异常在控制台以 `[MathJax]` 标记。

修改后运行 `npm run test:frontend` 与 `npm run build`，并递增 `mkdocs.yml` 中该脚本的
`?v=` 版本。浏览器验收须包含直接访问、从无公式页进入、连续切换「成绩规则 / 推免保送须知 /
荣誉评选与奖金须知」以及后退、前进；重点检查新页面新增的字形和分式，不要只统计公式节点。
无公式的页面（如 `/pets/`）在 DevTools 网络面板里**不应出现** `cdn.jsdelivr.net` 请求。

## 性能与资源约定

- **不要恢复 Google Fonts**：`mkdocs.yml` 里的 `theme.font: false` 是有意为之。Material 默认
  会引入一个阻塞渲染的外部样式表（fonts.googleapis.com），国内网络下经常挂起，还会把访客
  IP 交给 Google；关掉后走系统字体栈，中文由 PingFang SC / 微软雅黑 / Noto Sans CJK 渲染。
- **公式只在需要的页面加载引擎**，见上一节；不要再往 `main.html` 里加回引擎 `<script>`。
- 地点实拍与图鉴照片由 `hooks/place_media.py` 和 `scripts/images/place-previews.mjs` 在构建时处理。用 `npm ci` 安装的 sharp 直接读取原件，按 400、720、960 像素三档生成 WebP，最长高度 1600 像素。小图不放大，动态图跳过，预览大于原件时放弃该档。缓存放在 `.cache/place-previews/`，按原图内容、转换参数和库版本区分。不要把生成物提交到仓库。
- 正文只替换带原件链接的照片，`srcset` 标明每个文件的实际宽度。校历、流程图、二维码、楼层图和附件保留原像素。图鉴保留 `data-photos` 中的原始顺序，弹窗只请求正在看的预览，原图仍可单独打开。离线包保留首页题图和地点列表缩略图，不批量下载两套相册。
- `scripts/images/sections.mjs` 从原四宫格提取栏目配图。更换 `handbook.webp` 或 `student-life.webp` 时同时核对四个象限与页面标题的对应关系。`npm run verify:links` 检查响应式候选、延后加载的封面和相册清单，构建测试还会对照实际 WebP 尺寸。
- **大图先压缩**。检查并转换超过 200 KB 的位图：

  ```powershell
  python scripts/images/optimize_assets.py --check   # 只报告
  python scripts/images/optimize_assets.py --apply --max-width 2400
  ```

  脚本会转成 WebP、按 `--max-width` 缩放、改写 `docs/**/*.md` 里的引用。只在引用已改写且体积变小时删除原图，传入 `--keep-original` 可保留原图。已有同名目标和重复的文件名会跳过。只处理已核对过的本地素材。校区地图从 14261px / 4.88 MB 降到 2400px / 0.24 MB，属于这类
  素材的典型处理方式；PDF 等文档不在此脚本范围内。
- **卡牌封面用缩略图**。猫猫原图常见 1600~2133px（单张最大 2 MB），而卡牌只有两三百像素宽：

  ```powershell
  python scripts/images/build_thumbs.py          # 生成 thumbs/（93 张，27.6 MB -> 6.6 MB）
  python scripts/images/build_thumbs.py --check  # CI：缺失或过期即失败
  ```

  宠物缩略图是**提交进仓库的产物**，换图后要重新生成，否则
  `scripts/pets/build_gallery.py` 会明确报错，`npm run test:build` 也会失败。
- **外部运行时依赖保持最小**。只有正式站点配置了独立统计服务后才启用阅读统计，尊重 DNT 和 GPC 信号。jsDelivr 上的 MathJax 只用于回退。优先自托管静态资源，外部实时目录、反馈、地图和 AI 分别验证失败时的界面。

## 开通阅读统计

在最新的 GitHub `main` 仓库根目录运行 `npm run stats:deploy`。命令会引导登录 Cloudflare，初始化 D1、部署 Worker，验证成功后只提交服务的公开地址到 GitHub `main`。可先运行 `npm run stats:check` 在本地临时建表并试打包。两条命令均由 npm 下载固定版本的 Wrangler，不要求全局安装。

未开通时，首页只计算共同维护天数，指南只展示实际 Git 提交日期。有关数据范围、限流和切换域名，见[阅读统计部署说明](workers/readership/README.md)。

## 样式与脚本放在哪里

主题覆盖层已经从「一个 1500 行的模板文件」拆开了，改东西前先看这张表：

| 位置 | 放什么 |
| --- | --- |
| `docs/assets/stylesheets/ujn.css` | 站点自定义样式（公告栏、QQ 群入口、页脚、两个弹窗）。改完**必须递增 `mkdocs.yml` 里的 `?v=`**，否则访客继续用缓存。 |
| `docs/assets/stylesheets/search.css` | 搜索面板、热搜词和 AI 助手的样式，版本在 `mkdocs.yml` 中维护。 |
| `docs/assets/stylesheets/navigation.css` 与 `docs/javascripts/navigation.js` | 顶栏、手机抽屉、底栏和键盘焦点。配合 `overrides/partials/header.html`、`mobile-nav.html`、`ujn-icons.html` 使用。 |
| `docs/assets/stylesheets/home.css` 与 `docs/index.md` | 首页插画、快捷服务、指南分组和日程面板。其他专用样式包括 `campus-map.css`、`timetable.css`、`targets.css` 和 `offline.css`。 |
| `docs/javascripts/saved.js` 与 `overrides/partials/saved.html` | 同源页面、地图点位、地点和通讯录小节的收藏、筛选与分享。 |
| `docs/javascripts/ujn-ui.js` | 首页弹窗与即时导航滚动。首次点击才创建弹窗，打开对应页签才请求该平台的二维码。 |
| `overrides/partials/copyright.html` | 静态页脚签名、参与和联系入口。站内链接用 Material 的 `url` 过滤器处理站点子路径。 |
| `hooks/navigation.py` | 将旧的返回链接合入路径导航。带锚点的 h2/h3 在构建时生成窄屏本页目录，60em 起切换到主题的侧边目录。 |
| `docs/javascripts/hot-search.js` | 搜索推荐词。点击后填入查询词并派发一次 `input` 事件。无结果时 `UJNHotSearch.suggest` 重新显示推荐词。 |
| `overrides/main.html` | 公告和共享脚本。仅 `extra.announce` 非空时显示公告。 |
| `docs/changelog.md` | `scripts/site/build_changelog.py` 在构建时从完整的非合并提交生成。仓库保留上次生成的版本，供单独运行 MkDocs 时读取。 |
| `ui/src/components/UpdateHistory.vue` | 在原记录上做日期检索、范围选择和分页。整页跳转时只暂存公开记录的倒数行号、日期、长度、命中位置和筛选状态。返回时用原记录恢复匹配词，字母大小写和日期格式可能随原文变化。组件不可用时由 `changelog.js` 提供基础分页。 |
| `hooks/home.py` | 为首页提取最近三条更新，略过标有 `data-maintenance` 的维护提交。完整历史留在更新页。 |
| 页面里的 `<style>` | `docs/pets/index.md`、`docs/contribute/index.md` 等页面自带的样式是有意内联的：只在当页加载、不影响其它页面；代价是不能缓存，少量规则可以接受。 |

搬迁前后用「截图 + computed style」指纹做过对比（6 个页面/视口，含两个弹窗与深色模式），
像素完全一致。以后再动这类纯搬迁的改动，沿用同样办法验收：先存 before 指纹，改完再比一次。
注意基线必须取自「改动前的当前提交」——拿几天前的指纹去比，会把别的改动算进来。

### 更新记录的服务链接

涉及 Vue 组件的提交可以在 `scripts/site/build_changelog.py` 的 `FEATURE_PAGES` 中配置使用入口。只有组件文件、提交主题和仍在发布的页面同时匹配才会生成链接。按主题中的出现顺序最多补充两个入口，去重后仍保留原有的正文链接。改动后运行 `python -m unittest tests.test_changelog tests.test_page_layout` 检查首页和完整记录。

### 设计令牌与组件

`ujn.css` 顶部有一组令牌，新样式请优先复用，别再写裸数值：

| 令牌 | 用途 |
| --- | --- |
| `--ujn-radius-xs / -sm / -md / -lg / -circle` | 圆角（4px / 6px / 8px / 1rem / 50%） |
| `--ujn-hairline`、`--ujn-muted`、`--ujn-accent` | 跟随主题的线条色、弱化文字、主色 |
| `--ujn-shadow-soft`、`--ujn-shadow-modal`、`--ujn-scrim` | 轻阴影、弹窗阴影、遮罩底色 |

弹窗已经抽成「基础组件 + 各自差异」两层，新增弹窗照这个来：

- `.ujn-overlay`（固定定位 + 遮罩 + 居中 + 淡入）与 `.ujn-overlay--open`（`display: flex`）；
- `.ujn-modal`（卡片底色、圆角、阴影、相对定位、上滑动画）；
- 各弹窗自己的类只留差异，例如 `.flea-card` 只管 `max-width: 580px` 与滚动，
  `.donate-card` 只管 `max-width: 380px` 与内边距；标记上同时带基础类与自己的类
  （`class="ujn-overlay flea-overlay"`），`ujn-ui.js` 里就是按这个写法生成的。

胶囊按钮/页签也共用一个组件：`.ujn-pill`（形状、字号字重、过渡）与 `.ujn-pill.is-active`
（选中态底色与文字色），宠物图鉴的页码与反馈页的页签都用它，页面样式只留尺寸、边框与自己的
过渡列表。**注意优先级**：页面样式通常写成 `#pet-pager .pet-pager__num`，ID 选择器会压过
全局的 `.ujn-pill`；所以组件负责的声明不要留在页面里重复写，否则会把组件按回去——
页码的未选中底色就因此写成 `:not(.is-active)`，把选中态让给组件。

### `!important` 审计结论

`ujn.css` 原有 17 处 `!important`，按「能否证明它不必要」逐个处理：**去掉 8 处、保留 9 处**。

| 处理 | 位置 | 依据 |
| --- | --- | --- |
| 已去掉（8 处） | QQ 群入口的 `color`；左侧分组标题的 `font-weight/color/opacity`；AI 控制栏下边框（浅色 + 深色）；搜索清除按钮的 `opacity/pointer-events` | 默认态 + hover 态 + 搜索面板打开态的 computed style 前后对比，**0 差异** |
| 已去掉（3 处） | 右侧目录 hover 的 `color/opacity`、目录选中项 hover 的 `color` | 选择器本就比 Material 的 `.md-nav__link:hover` 更具体；CDP 强制 `:hover` 验收，0 差异。要点：强制后等 ~300ms 让过渡跑完，否则读到动画中间值、偶尔误报 |
| 已删除死规则（2 处） | `.md-nav__item--nested > .md-nav__link--active` 的加亮规则 | 6 个代表性页面上**一次都匹配不到**：Material 只给「当前页自己」的链接加 `--active`，其父项是 `.md-nav__item--active` 而不是 `--nested` |
| 已去掉（3 处） | `.ai-result-container` 的 `padding/border`、`.ai-btn--stop` 的 `animation` | 用 `?ai-debug=1` 造出真实 UI 后对比计算值，0 差异 |
| 已换成提高权重（1 处） | `.ai-mode--selected` 的 `border-color` | 它要压过 `.ai-mode-option:hover`；直接去掉后**悬停会变回灰边**（实测确认），所以改写成 `.ai-mode-option.ai-mode--selected`（与 hover 同权重，靠源顺序取胜），悬停时边框仍是主色 |

**结论：`ujn.css` 里的 `!important` 已清零（原 17 处）。** 顺序始终是「先能测，再动」——
测不到就不动，能测到的都留了依据。

### 怎么验收 AI 面板

结果容器、停止按钮、模式选中态平时要真的提问或点开设置才会出现，无头会话里取不到。
带 `?ai-debug=1` 打开任意页面时，脚本会暴露 `window.__ujnAiDebug.sampleAnswer(问题文本)`：
它调用**真实**的构造函数把结果容器（含停止按钮）插进搜索结果列表；设置面板用现成的
`window.__openAISettings()`。这样量到的就是线上样式，而不是另写一套假 DOM。

**踩过的坑：改主题特性开关（`theme.features`）时要验证「少了什么」。** 第 2 轮为了让手机端在抽屉里
看到本页目录开了 `toc.integrate`，它在**所有宽度**下都会把本页目录并进左侧导航，桌面端右侧的
`md-sidebar--secondary` 于是整个从产物里消失（`grep -c md-sidebar--secondary site/pets/index.html` = 0）。
当时只确认了「手机端抽屉里多出目录」，没确认「桌面上少了目录」，直到第 9 轮做 `!important` 审计、
要测右侧目录 hover 时才发现页面上根本没这个元素。教训：加特性前先给**将被影响的那块界面**拍指纹，
加完再比一次——「新东西出现了」不等于「旧东西还在」。

### 无障碍：动态效果与键盘

- **`prefers-reduced-motion`**：`ujn.css` 最后有一条全局媒体查询，把动画与过渡压到 `.01ms`
  （不是 `none`——事件仍要触发，否则依赖 `transitionend` 的逻辑会卡住）。这里是**故意**用
  `!important` 的：页面级内联 `<style>` 在文档里更靠后，只有它才能稳定压住；与前面
  「`!important` 审计」不冲突，那一轮清掉的是多余的。改动后用 CDP 媒体模拟验收：
  `Emulation.setEmulatedMedia({features:[{name:'prefers-reduced-motion', value:'reduce'}]})`，
  在 `reduce` 与 `no-preference` 下各测一次，确认前者≈0、后者恢复原时长（普通访客不受影响）。
  `tests/frontend/reduced-motion.test.js` 做文本级守卫，防止重构时被顺手删掉。
- **相册弹窗**：焦点锁在弹窗内（Tab / Shift+Tab 循环）、Esc 关闭后焦点回到打开它的卡牌按钮、
  翻页用一个 `role="status" aria-live="polite"` 的隐藏区域播报「第 N 张，共 M 张」。

### 导航约定

顶栏保留九个入口。首页、地点通、绿皮书、电话大全、校园生活、宠物收集录、规章制度、反馈与贡献、最近更新各占一个标签。
新生指南、社团与组织、老乡群和校历归在校园生活。联系作者、免责声明和仓库链接放在页脚。
`tests/test_nav.py` 检查标签数量、目标文件、重复入口和页脚链接。

改导航后运行 `npm run build`，检查直接访问、即时导航、手机抽屉和子路径下的页脚链接。

### 站点体检工具

`mkdocs build --strict` 只校验 Markdown 源文件之间的链接，管不到页面里 HTML 注入的链接、
锚点和静态资源。构建后可以用以下命令检查整站，包括重复的页面 ID、编码后的中文锚点和旧式 `<a name>`。

```powershell
python scripts/site/check_links.py              # 站内链接 / 锚点 / 图片 PDF 等资源，可进 CI
python scripts/site/check_links.py --external   # 再探一遍外链（需要网络，QQ、政务站会拦爬虫，仅供参考）
```

**这一关已经接进构建**：`npm run build`（= `scripts/build_site.py`）在严格构建之后会跑一次站内体检，
发现问题就让构建失败并打印报告——所以本地和 CI 都拦得住。外链只在手动加 `--external` 时探，
结果不影响退出码。

它抓到过一个真实问题：`overrides/main.html` 里手写 `{{ base_url }}/javascripts/...`，
在 404 页（`base_url` 是 `/`）会拼成 `//javascripts/...`——那是「协议相对地址」，
浏览器会去找一台叫 `javascripts` 的主机。**资源路径一律交给 Material 的 `| url` 过滤器**，
它会把各种情况都归一化。

## 无头浏览器验收

用本机 HTTP 服务提供构建后的 `site/`。地址、Chrome 路径和调试端口的设置见 [验收工具说明](scripts/verify/README.md)。验收使用测试数据和独立浏览器配置，避免影响日常浏览。

```bash
npm run verify:campus       # 手机和桌面的学生操作流程、离线重启、axe 无障碍规则
npm run verify:responsive   # 320、390、768、1024、1440 像素下的横向溢出检查
npm run verify:hit          # 检查真实坐标的点击命中
npm run verify:ui -- after  # 关键页面截图和样式记录
npm run verify:ui:compare   # 比较 before 和 after
npm run verify:links        # 站内页面、锚点与资源链接，构建时自动执行
```

## 本地预览
站点是**纯静态**的，本地预览不需要任何后端：

```powershell
python -m mkdocs serve --dev-addr 127.0.0.1:8000
# 打开 http://127.0.0.1:8000/
```

宠物收集录的照片、分页和相册弹窗全部在浏览器本地完成，不请求接口；`/admin`、`/api/*`
属于独立的私有后端仓库，本仓库不包含、本地也没有。`mkdocs serve` 在部分环境（后台会话、
无桌面通知）收不到文件变更，改了内容页面没变时重启一次即可。

猫猫卡牌墙由脚本生成，新增或修改猫猫页面后要重新生成（忘了跑，`npm run test:build` 会报错）：

```powershell
python scripts/pets/build_gallery.py
```

`npm run build` 会执行 `mkdocs build --strict --clean`，由 `hooks/pagefind.py` 使用本地 `pagefind` 生成搜索索引，再验证 `site/pagefind/pagefind.js`、索引文件和已知的 `pets/index.html` 页面。

## 部署到 GitHub Pages

推送到 `main` 或手动运行 `.github/workflows/pages.yml` 时，发布流程会复用 `verify.yml`。
同一提交的 Linux、Windows 验证、凭据扫描和 Pages 构建都通过后才会部署。
其他分支推送和拉取请求独立运行验证。Node 审计包含开发依赖，Python 审计拒绝空报告及跳过的依赖。
要求仓库公开，并在 `Settings → Pages → Build and deployment` 把 Source 选为 **GitHub Actions**。

发布构建从 `actions/configure-pages` 读取主机名和完整路径，设置 HTTPS `SITE_URL`。
本站使用 `https://ujn.matehub.top/`，普通项目站点使用 `https://<用户名>.github.io/<仓库名>/`。
页面规范链接和站点地图跟随 `SITE_URL`。Pagefind 按脚本地址确定搜索索引与结果链接的根路径。
本地验证域名根路径时直接运行 `npm run build`。复现项目子路径时，先指定站点地址。

```powershell
$env:SITE_URL='https://k-zhaochao.github.io/ujn-guide/'
npm run build
```

反馈页同学留言区的 issue 列表由浏览器直接读 GitHub 公开接口，**要求仓库公开**（匿名读公开仓库不需要
token；私有仓库必须带 token，而 token 不能放在静态页面里）。GitHub Pages 不设 CSP，无需额外配置；
若改回自建 Nginx 并启用 CSP，需要在 `connect-src` 里放行 `https://api.github.com`，否则列表会显示
「暂时读不到」。本站已提供 Issues 列表与按需展开回复；若以后选择独立的讨论系统，可接入 giscus（需公开仓库、安装 giscus App 并开启 Discussions）。

`npm run test:frontend` 使用 Vitest + jsdom 运行前端脚本测试：猫猫图鉴的分页与相册弹窗、
反馈页的 GitHub issue 列表（用假 fetch）、综测计算器、MathJax 的按需加载与即时导航排版、
AI 助手与 Cloudflare AI Worker（源码在 `workers/ai-worker.js`）。另外覆盖检索、收藏、置顶、新生清单、地图、课表、备份恢复、成绩和离线包校验。这些测试不访问真实 API。

## 宠物后台归档

宠物投稿后台的发布工具、本地代理、测试与运维材料已归档到 `_archive/pet-submission-backend/`，不参与当前构建。静态宠物图鉴不变。

本站使用 MkDocs 静态构建；`npm run dev:site` 启动本地预览，生产站点由 GitHub Pages 发布。

## 统一验证

激活虚拟环境后运行 `npm run verify`，会按当前系统调用下面的脚本。装好依赖后可用 `npm run verify -- --skip-install`。默认先运行前端测试，再严格构建并检查链接，最后运行 Python 测试与审计。这样新工作区的生成物测试可以读取本轮页面、专业索引和离线包。

```powershell
.\verify.ps1 -Target site
```

```bash
./verify.sh --target site
```

默认验证目标为主站。排障时可使用 `--skip-audit`，直接调用 PowerShell 脚本时对应参数为 `-SkipInstall`、`-SkipAudit`。报告写入被 Git 忽略的 `reports/site/`。


## 更新记录与反馈展示

首页摘要和更新页的「内容与功能」视图跳过标记为 `data-maintenance` 的提交。
「全部记录」可查看维护提交。两种范围分别分页，切换时从第一页开始。

Pages checkout 使用 `fetch-depth: 0`，更新生成器读取完整非合并提交，不限 30 条；前端每页 10 条，无 JavaScript 时保留全部记录。维护说明与测试证据放在仓库文档或本地 reports，不写进同学使用的页面。

反馈页使用公开 Issues 和按需加载回复，全部外部正文按纯文本渲染。留言草稿跳转 GitHub，由同学登录确认发布；站点不存放 GitHub token。贡献者按 GitHub/Gitee 分组，原生单选按钮与 CSS 驱动滑动指示器，无需等待 JavaScript 初始化；切换栏仅显示平台名称，卡片保留个人提交次数。构建时获取、访客零请求；单个平台暂时失败时保留缓存。首屏只显示默认平台，无 JavaScript 时仍可切换两组名单。头像加载前显示姓名首字母占位。贡献指南直接展开，图片转换按钮直达 WebPForge 的在线转换区。


## Gitee 更新同步到 GitHub Pages

目标链路：Gitee main 合并贡献 → GitHub main 同步 → pages.yml 构建并部署。

已启用 Gitee → GitHub 推送镜像，以 Gitee 为内容入口、GitHub 为部署镜像。本地提交后执行 `git push gitee main`；需要立即同步时，在 Gitee「仓库镜像管理」点击对应镜像的「更新」，再核对两端 main 提交与 GitHub Pages 部署状态。若历史分叉，先合并冲突，不覆盖任意一端的独有提交。

### 方法一：Gitee 推送镜像

若账号的仓库管理提供「仓库镜像管理 / 推送镜像」，选 **Gitee → GitHub 的推送镜像**，目标仓库 https://github.com/K-zhaochao/ujn-guide.git，配置 GitHub 身份与访问令牌。不要选择反方向的拉取镜像。功能开放及收费情况以当前账号界面为准。

令牌仅授予目标仓库所需的 Contents 写入；同步 .github/workflows/ 的提交还需 Workflows 写入权限。GitHub main 的分支保护也必须允许该身份。令牌只填在镜像配置，不写进仓库、网页、URL 或说明截图。

GitHub 仓库 Settings → Pages → Build and deployment → Source 选 GitHub Actions。推送镜像到 GitHub main 的提交会触发现有 Pages workflow。别人创建 PR 后仍需合并进 Gitee main，单纯 fork 或创建 PR 不更新主站。

### 方法二：GitHub Actions 定时拉取

以下是待启用模板，**本轮未安装定时同步任务**。先统一两端 main，再将模板保存为 .github/workflows/gitee-sync.yml 并提交 GitHub。一般内容更新可使用仓库 GITHUB_TOKEN；分支保护或工作流文件写入要求另行适配限定权限的 GitHub App/令牌。

```yaml
name: Sync Gitee to GitHub
on:
  schedule:
    - cron: '17,47 * * * *'
  workflow_dispatch:
permissions:
  contents: write
  actions: write
concurrency:
  group: gitee-sync
  cancel-in-progress: false
jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: main
          fetch-depth: 0
      - name: Fast-forward main from Gitee
        id: sync
        shell: bash
        run: |
          set -euo pipefail
          git fetch --no-tags https://gitee.com/Draven323/ujn-guide.git main:refs/remotes/gitee/main
          if git merge-base --is-ancestor refs/remotes/gitee/main HEAD; then
            echo 'changed=false' >> "$GITHUB_OUTPUT"
            exit 0
          fi
          git merge --ff-only refs/remotes/gitee/main
          git push origin HEAD:main
          echo 'changed=true' >> "$GITHUB_OUTPUT"
      - name: Start Pages deployment with verification
        if: steps.sync.outputs.changed == 'true'
        env:
          GH_TOKEN: ${{ github.token }}
        run: |
          gh workflow run pages.yml --ref main
```

模板每半小时检查一次，定时触发可能排队延迟；两端分叉时 --ff-only 停止并留下错误，不强推、不丢提交。GITHUB_TOKEN 的 push 默认不触发另一个 push workflow，因此模板显式调用 workflow_dispatch；忽略这一步会出现“代码同步了但页面未部署”。公开仓库的定时任务长期无活动可能被停用，需要在 Actions 中恢复。

参考：[GitHub 工作流触发规则](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)、[Gitee 官方镜像说明](https://blog.gitee.com/2021/07/15/repo-mirror/)、[GitHub 访问令牌](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens)。
## 页面布局与手机适配

`overrides/partials/page-layout.html` 在构建时按页面路径选择导航、阅读、照片、通讯录、工具等布局，保留 Material 原有正文与操作。`docs/assets/stylesheets/experience.css` 统一标题、卡片、主题色、触控尺寸和宽表滚动；修改后递增 `mkdocs.yml` 的样式版本。不要用加载后的脚本切换整页布局。

电话与同乡页面通过 `docs/javascripts/directory.js` 和 `DirectoryFilter.vue` 按标题及行内容筛选，电话生成独立 `tel:` 链接，清空筛选恢复原有展开状态。无脚本时仍显示全部原始数据。脚本订阅 Material 即时导航，重复初始化不会重复控件。

验证需覆盖 360 / 390 / 768 / 桌面宽度、浅深两色、菜单与目录、通讯录无结果及清空恢复、照片相册、计算器输入和提交；不要把维护测试文案写进读者页面。

长文默认使用系统字体，读者可以通过「Aa」切换到霞鹜文楷并调节字号与行距。标题、导航、首页、工具和表单使用系统字体，代码区保留等宽字体。窄屏导航和浏览器标签共用应用小图标，桌面页头保留原站标。

首页使用图书馆暮色题图、搜索框、热门词和八个快捷入口。手机快捷入口分两排，底栏可进入首页、地点、工具、校历和收藏。手机先展示日程，校园指南按常用、学业和生活分组。
常用服务包含新生指南、校园跳蚤市场、学业与办事、校园生活。跳蚤市场使用键盘可操作的微信与 QQ 页签，
每次只显示一张二维码。关闭弹窗时恢复滚动位置和入口焦点。更新摘要和站点介绍位于常用服务下方。
装饰图标不进入读屏内容，动效遵循 `prefers-reduced-motion`。

两校区总览的地点列表中，每一行由一个原生链接包住图标、名称与说明，手机使用单列。
新生指南位于 `docs/campus-life/getting-started.md`，以校区切换报到信息。

宠物图鉴默认电脑每页 12 份、手机 8 份，支持 8/12/24 三档。Vue 复用原始卡片和照片链接，支持多图相册、已收藏筛选、快捷页码及直接跳转。页码输入会拒绝空值、非整数和越界页码。每页数量使用系统选择器。卡片缩略图只在该页显示时设置 `src`，未访问页面保留 `data-pet-src`，无 JavaScript 时由 `noscript` 保留照片。

### 全站共享布局与原生滚动条

全站使用同一个居中宽屏容器（桌面最大 64rem、占可用宽度 94%），页眉、导航、主内容外层与页脚边界保持一致。非首页使用统一的主题化内容面板，手机去掉面板边框和额外内边距。文章以 78ch 控制行长，图鉴为桌面四列、手机两列，工具与表格在内容面板内自适应。桌面保留有效的栏目侧栏与多级目录。手机抽屉导航支持 Tab、左方向键和 Escape。

右侧保留浏览器原生滚动条：Chromium 使用 10px 圆角轨道与滑块，Firefox 使用标准细滚动条；深浅色由页面主题切换，强制高对比度使用系统色。无需滚动模拟脚本，仍支持拖动、滚轮与键盘。
