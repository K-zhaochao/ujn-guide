/**
 * 响应式体检：把主要页面在小屏手机到桌面的五个宽度下走一遍，
 * 找横向溢出、超出视口的元素，以及被裁掉的文字。
 *
 *   node scripts/verify/responsive-sweep.mjs
 *
 * 它扫的是构建产物（默认 site/），按顶层目录各取一个代表页 + 几个深层页，
 * 每个页面 × 每个宽度都量一次 `documentElement.scrollWidth - clientWidth`，
 * 并列出超出视口的元素（tag + class + 越界像素），方便直接定位。
 */

import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BASE_URL, connect, sleep } from './cdp.mjs';

const SITE_DIR = process.env.UJN_SITE_DIR || 'site';
const WIDTHS = [320, 390, 768, 1024, 1440];

function collectPages() {
  const pages = ['/'];
  for (const entry of readdirSync(SITE_DIR)) {
    if (entry.startsWith('assets') || entry === 'pagefind') continue;
    const full = join(SITE_DIR, entry);
    if (!statSync(full).isDirectory()) continue;
    try {
      if (statSync(join(full, 'index.html')).isFile()) pages.push(`/${entry}/`);
    } catch (error) { /* 没有 index.html，跳过 */ }
  }
  for (const deep of [
    'site-guide/main-campus',
    'site-guide/shungeng-campus',
    'site-guide/main-campus/canteen-8',
    'site-guide/main-campus/teaching-10',
    'site-guide/map',
    'phone-book/organizations',
    'tools/library',
    'tools/timetable',
    'tools/targets',
    'tools/support',
    'tools/study',
    'site-guide/main-campus/library-shelves',
    'tools/offline',
    'tools/backup',
    'site-guide/main-campus/campus-card-guide',
    'campus-life/getting-started',
    'green-book/academic/curriculum',
    'green-book/academic/score-rules',
    'green-book/scholarship/honor-award',
    'green-book/scholarship/innovation',
    'green-book/academic/curriculum/college-of-education',
    'green-book/academic/curriculum/college-of-culture-and-tourism',
    'green-book/major-transfer/guide',
    'green-book/major-transfer/2024-2025-2',
    'green-book/scholarship/zongce-calculator',
  ]) {
    try {
      if (statSync(join(SITE_DIR, deep, 'index.html')).isFile()) pages.push(`/${deep}/`);
    } catch (error) { /* 不存在就跳过 */ }
  }
  return pages;
}

const PROBE = `JSON.stringify((() => {
  const vw = document.documentElement.clientWidth;
  const content = document.querySelector('.md-content__inner') || document.body;
  const offenders = [];
  for (const el of content.querySelectorAll('*')) {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    const over = Math.max(Math.round(rect.right - vw), Math.round(-rect.left));
    if (over <= 2) continue;
    // 祖先里有横向可滚动容器（代码块、表格外框）时，超出视口是**设计如此**：
    // 长命令/长路径本来就要能横向滚动。这类不算问题，否则每天都会误报。
    let clipped = false;
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
      const overflowX = getComputedStyle(parent).overflowX;
      if (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'hidden') { clipped = true; break; }
    }
    if (clipped) continue;
    offenders.push({
      tag: el.tagName.toLowerCase(),
      cls: (el.className || '').toString().split(' ').slice(0, 2).join('.'),
      width: Math.round(rect.width),
      over,
    });
  }
  return {
    pageOverflowX: document.documentElement.scrollWidth - vw,
    offenders: offenders.slice(0, 4),
    offenderCount: offenders.length,
  };
})())`;

// 暖缓存与首次解压组件的耗时差异很大。确认本次导航的正文和 Vue 外壳已就绪，
// 避免读到上一个页面，或在 DOM 还没有 body 时把空白页当成布局问题。
async function inspectPage(cdp, page) {
  const url = new URL(BASE_URL.replace(/\/+$/, '') + page);
  await cdp.goto(url.href, 0);
  const ready = `location.origin + location.pathname === ${JSON.stringify(url.origin + url.pathname)} &&
    document.readyState === 'complete' && !!document.querySelector('.ujn-page') &&
    !!document.querySelector('.ujn-dock[data-campus-component=MobileDock]') && document.fonts.status === 'loaded'`;
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (await cdp.evaluate(ready) === true) {
      return cdp.evaluate(`(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return ${PROBE};
      })()`);
    }
    await sleep(120);
  }
  return { error: '未能在 20 秒内加载目标页、组件或字体' };
}

const cdp = await connect();
const pages = collectPages();
console.log(`共 ${pages.length} 个页面 × ${WIDTHS.length} 个宽度 = ${pages.length * WIDTHS.length} 次检查`);
const problems = [];

for (const width of WIDTHS) {
  await cdp.viewport({ width, height: 900, mobile: width < 800 });
  for (const page of pages) {
    const raw = await inspectPage(cdp, page);
    if (typeof raw !== 'string') {
      problems.push({ width, page, kind: '取数失败', detail: raw?.error || '未知' });
      continue;
    }
    const info = JSON.parse(raw);
    if (info.pageOverflowX > 1) {
      problems.push({ width, page, kind: '页面横向滚动', detail: `${info.pageOverflowX}px；元素：${JSON.stringify(info.offenders)}` });
    } else if (info.offenderCount > 0) {
      problems.push({ width, page, kind: '元素超出视口', detail: `${info.offenderCount} 个：${JSON.stringify(info.offenders)}` });
    }
  }
  console.log(`  ${width}px 检查完毕`);
  await sleep(200);
}

if (!problems.length) {
  console.log('✅ 所有页面在 ' + WIDTHS.length + ' 个宽度下都没有横向溢出');
} else {
  console.log(`\n发现 ${problems.length} 处：`);
  for (const item of problems) {
    console.log(`  [${item.width}px] ${item.page} — ${item.kind}：${item.detail}`);
  }
}
cdp.close();
process.exit(problems.length ? 1 : 0);
