/**
 * 命中检测：页面上那些「看起来能点」的东西，真的能点到吗？
 *
 *   node scripts/verify/hit-test.mjs
 *
 * 做法：取元素的中心坐标，用 CDP 在真实坐标上做命中检测（document.elementFromPoint），
 * 要求命中的元素落在该元素内部；再对标签栏做一次**真实鼠标点击**，确认地址真的变了。
 *
 * 为什么不能用 element.click()：它绕过命中检测。曾经有个真实 bug——
 * 顶栏最后一个标签「免责声明」点不动，因为搜索面板关闭时只是 opacity: 0，
 * 里面一块 234×195 的区域仍然可命中，正好压在标签上；用 click() 测永远发现不了。
 */

import { BASE_URL, connect, sleep } from './cdp.mjs';

// 每个宽度下要检查的「应该能点到」的元素。选择器写成列表，命中就通过。
const TARGETS = [
  { name: '页脚 · 交流群', selector: '.ujn-footer-links a[href*="qm.qq.com"]', required: true },
  { name: '页脚 · GitHub', selector: '.ujn-footer-links a[href*="github"]', required: true },
  { name: '页脚 · Gitee', selector: '.ujn-footer-links a[href*="gitee"]', required: true },
  { name: '页头 · 校园通站标', selector: '.md-header .md-logo', required: true },
  { name: '页头 · 搜索', selector: '.md-header [data-ujn-open-search]', required: true },
  { name: '页头 · 主题切换', selector: '.md-header__option label.md-header__button:not([hidden])', required: true },
  { name: '顶栏 · 最后一个标签', selector: '.md-tabs__item:last-child .md-tabs__link' },
  // 排除 Material 的标题锚点 .headerlink：它平时不可见（悬停才显形），不是给读者点的
  { name: '正文 · 第一个链接', selector: '.md-content__inner a[href]:not(.headerlink)' },
  { name: '首页 · 搜索框', selector: '[data-ujn-search]', required: true },
  { name: '首页 · 跳蚤市场', selector: '[data-ujn-modal="flea"]', required: true },
  { name: '首页 · 教学周', selector: '.ujn-home-eyebrow', required: true },
  { name: '首页 · 添加日程', selector: '[data-add-event]', required: true },
  { name: '首页 · 本周日期', selector: '.ujn-agenda-strip button', required: true },
  { name: '首页 · 学业分类', selector: '.ujn-services-nav button:nth-child(2)', required: true },
  { name: '页脚 · 免责声明', selector: '.ujn-footer-links a[href*="disclaimer"]', required: true },
  ...['查资料', '算综测', '找电话', '找地点', '看校历'].map((name, i) => ({
    name, selector: '.ujn-home-shortcuts a:nth-child(' + (i + 1) + ')', required: true,
  })),
  ...['校园卡', '我的课表', '全部服务'].map((name, i) => ({
    name, selector: '.ujn-home-more a:nth-child(' + (i + 1) + ')', required: true,
  })),
];

const VIEWPORTS = [
  { label: '桌面 1440', width: 1440, height: 950, mobile: false, page: '/' },
  { label: '小屏 320', width: 320, height: 568, mobile: true, page: '/' },
  { label: '手机 390', width: 390, height: 844, mobile: true, page: '/' },
];

const cdp = await connect();
const problems = [];

async function until(expression) {
  for (let i = 0; i < 50; i++) {
    if (await cdp.evaluate(expression) === true) return true;
    await sleep(100);
  }
  return false;
}

// 不用 centerOf 自动滚入视口。只滚动用户可操作的结果区，检查末尾按钮能否完整露出。
async function checkSearch() {
  const start = await cdp.centerOf('[data-ujn-search]');
  if (!start) return '未找到首页搜索框';
  await cdp.clickAt(...start);
  if (!await until('document.activeElement.id === "pagefind-search-input"')) return '搜索框没有获得焦点';
  await cdp.send('Input.insertText', { text: '综测' });
  if (!await until('!!document.querySelector(\'.ujn-search-direct a[href$="/zongce-calculator/"]\')')) {
    return '未显示综测计算器直达入口';
  }
  // 专用工具的全文结果可能不足一页。换一个跨校区、多栏目都有内容的词实测翻页。
  await cdp.evaluate('document.activeElement.select()');
  await cdp.send('Input.insertText', { text: '图书馆' });
  if (!await until('!!document.querySelector("#pagefind-search-more:enabled")')) {
    return '未显示加载更多，' + await cdp.evaluate('document.querySelector("#pagefind-search-meta").textContent');
  }
  const button = await cdp.evaluate(`(() => {
    const scroll = document.querySelector('.md-search__scrollwrap');
    scroll.scrollTop = scroll.scrollHeight;
    const more = document.querySelector('#pagefind-search-more');
    const rect = more.getBoundingClientRect();
    const box = scroll.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2), y = Math.round(rect.top + rect.height / 2);
    if (rect.top < Math.max(0, box.top) - 1 || rect.bottom > Math.min(innerHeight, box.bottom) + 1 ||
        !more.contains(document.elementFromPoint(x, y))) return null;
    return [x, y, document.querySelectorAll('#pagefind-search-list a').length];
  })()`);
  if (!Array.isArray(button)) return '滚动到列表底部仍点不到加载更多';
  await cdp.clickAt(button[0], button[1]);
  if (!await until('document.querySelectorAll("#pagefind-search-list a").length > ' + button[2])) return '点击后没有新结果';
  await cdp.key('Escape', 'Escape', 27);
  if (!await until('document.activeElement.matches("[data-ujn-search]") && !document.querySelector("#__search").checked')) {
    return '退出后未回到首页搜索框';
  }
}

for (const view of VIEWPORTS) {
  await cdp.viewport({ width: view.width, height: view.height, mobile: view.mobile });
  await cdp.goto(BASE_URL + view.page, 3000);
  if (await cdp.evaluate(`document.fonts.ready.then(() => {
    const title = document.querySelector('.md-header__topic .md-ellipsis');
    return !!title && title.scrollWidth <= title.clientWidth + 1;
  })`) !== true) problems.push(view.label + ' 顶栏站名被裁剪');
  // 只跳过当前视口未显示的可选控件。
  const saved = view.mobile ? '.ujn-dock [data-open-saved]' : '.md-header [data-open-saved]';
  for (const target of [...TARGETS, { name: '我的收藏', selector: saved, required: true }]) {
    const center = await cdp.centerOf(target.selector);
    if (!center) {
      if (target.required) problems.push(view.label + ' 缺少 ' + target.name);
      continue;
    }
    const hit = await cdp.hitTest(center[0], center[1]);
    const inside = await cdp.evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(target.selector)});
      const top = document.elementFromPoint(${center[0]}, ${center[1]});
      return el && top ? el.contains(top) : false;
    })()`);
    if (inside === true) {
      console.log(`  ✓ [${view.label}] ${target.name}`);
    } else {
      problems.push(`[${view.label}] ${target.name} 点不到——坐标 (${center[0]}, ${center[1]}) 实际命中的是：${hit}`);
      console.log(`  ✗ [${view.label}] ${target.name} → ${hit}`);
    }
  }
  const error = await checkSearch();
  if (error) problems.push(view.label + ' ' + error);
  else console.log('  ✓ ' + view.label + ' 搜索、加载更多、恢复焦点');
}

// 真实鼠标点击标签栏最后一个标签，确认真的会跳转
await cdp.viewport({ width: 1440, height: 950, mobile: false });
await cdp.goto(BASE_URL + '/', 3000);
const before = await cdp.evaluate('location.pathname');
const center = await cdp.centerOf('.md-tabs__item:last-child .md-tabs__link');
if (center) {
  await cdp.clickAt(center[0], center[1]);
  await sleep(2200);
  const after = await cdp.evaluate('location.pathname');
  if (after !== before) {
    console.log(`  ✓ 真实点击最后一个标签：${before.replace('/ujn-guide', '')} → ${after.replace('/ujn-guide', '')}`);
  } else {
    problems.push(`真实点击最后一个标签后地址没变（仍是 ${before}）——说明有东西挡住了它`);
    console.log('  ✗ 真实点击最后一个标签后地址没变');
  }
}

cdp.close();
if (problems.length) {
  console.log(`\n发现 ${problems.length} 处「点不到」：`);
  for (const item of problems) console.log('  - ' + item);
} else {
  console.log('\n✅ 所有目标都能被真实点到');
}
process.exit(problems.length ? 1 : 0);
