/**
 * 在全新的临时浏览器中验证跨页操作。仅连接本机静态站，不复用个人资料或调用外部服务。
 * 用法见 scripts/verify/README.md。Chrome 路径可由 UJN_CHROME_PATH 指定。
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { strToU8, zipSync } from 'fflate';
import { chromium, firefox, webkit } from 'playwright-core';
import { BASE_URL } from './cdp.mjs';
import { seedTheme, theme } from './test-theme.mjs';

const categories = theme ? 7 : 6;

const source = new URL(BASE_URL.replace(/\/?$/, '/'));
assert(['localhost', '127.0.0.1'].includes(source.hostname), '请在本机预览地址上运行验收');
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const executablePath = [
  process.env.UJN_CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  String.raw`C:\Program Files\Google\Chrome\Application\chrome.exe`,
].find(path => path && existsSync(path));
const engine = process.env.UJN_BROWSER || 'chromium';
assert(['chromium', 'firefox', 'webkit'].includes(engine), 'UJN_BROWSER 可用 chromium、firefox 或 webkit');
const browser = engine === 'chromium' ? await chromium.launch({
  ...(executablePath ? { executablePath } : { channel: 'chrome' }),
  headless: true,
  args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1'],
}) : await ({ firefox, webkit })[engine].launch({ headless: true, executablePath: process.env.UJN_BROWSER_PATH });
console.log('测试浏览器', engine, browser.version());

// 部分浏览器的 setOffline 会在 Service Worker 接手前阻止 goto。
// 在本机单独开一个只读入口，断开此入口即可验证“有 Wi-Fi 但站点不可达”的真实回退。
async function switchableServer() {
  let disconnected = false;
  const server = createServer(async (request, response) => {
    if (disconnected) return request.socket.destroy();
    try {
      const url = new URL(request.url, source);
      if (url.origin !== source.origin || !url.pathname.startsWith(source.pathname) || request.method !== 'GET') {
        response.writeHead(403).end();
        return;
      }
      const data = await fetch(url, { redirect: 'manual' });
      const body = Buffer.from(await data.arrayBuffer());
      response.writeHead(data.status, {
        'Content-Type': data.headers.get('content-type') || 'application/octet-stream',
        'Cache-Control': 'no-store',
      }).end(body);
    } catch { response.writeHead(502).end(); }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    base: new URL(source.pathname, 'http://127.0.0.1:' + server.address().port),
    disconnect(value) { disconnected = value; server.closeAllConnections(); },
    close() { server.close(); server.closeAllConnections(); },
  };
}

async function check(page, name) {
  await page.evaluate(() => document.fonts.ready);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),
    name + ' 页面出现横向溢出');
  if (!await page.evaluate(() => Boolean(window.axe))) await page.addScriptTag({ path: axe });
  const issues = await page.evaluate(async () => {
    const results = await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      resultTypes: ['violations'],
    });
    return results.violations.map(item => [item.id, item.nodes[0].target, item.nodes[0].failureSummary]);
  });
  assert.deepEqual(issues, [], name + ' 无障碍检查发现问题\n' + JSON.stringify(issues, null, 2));
  console.log('  通过', name);
}

async function fileText(page, button) {
  const download = page.waitForEvent('download');
  await button.click();
  const stream = await (await download).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

// 动态构造最小工作簿。首张表是说明，第二张才有数据。
function workbookFile(title, rows) {
  const row = values => '<row>' + values.map(value => typeof value === 'number'
    ? '<c><v>' + value + '</v></c>' : '<c t="inlineStr"><is><t>' + value + '</t></is></c>').join('') + '</row>';
  const sheet = data => strToU8('<worksheet><sheetData>' + data + '</sheetData></worksheet>');
  const files = {
    'xl/workbook.xml': strToU8('<workbook xmlns:r="urn:example"><sheets>' +
      '<sheet r:id="r1" name="说明"/><sheet r:id="r2" name="' + title + '"/></sheets></workbook>'),
    'xl/_rels/workbook.xml.rels': strToU8('<Relationships>' +
      '<Relationship Id="r2" Target="worksheets/sheet2.xml"/>' +
      '<Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>'),
    'xl/worksheets/sheet1.xml': sheet(row(['请切换到' + title])),
    'xl/worksheets/sheet2.xml': sheet(rows.map(row).join('')),
  };
  return { name: title + '.xlsx', buffer: Buffer.from(zipSync(files)),
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
}

async function previewWorkbook(page) {
  const get = selector => page.locator(selector);
  await get('[data-transfer]').click();
  await get('[data-import-term]').selectOption({ index: 0 });
  await get('[data-file]').setInputFiles(workbookFile('上课安排', [
    ['开始时间', '教室', '课程名称', '星期', '上课周次', '结束时间'],
    [10.25 / 24, '十教 403', '工作簿实验课', '周二', '1-5、7-10周（双）', .5],
  ]));
  await get('[data-import-sheet]').selectOption({ label: '上课安排' });
  await get('[data-read]').click();
  await get('[data-import-rows] li').waitFor();
  assert.equal(await get('[data-campus-component=ImportReview]').count(), 1);
  assert.match(await get('[data-import-rows]').textContent(), /工作簿实验课.*10:15–12:00.*十教 403.*双周.*跳过第 6 周/);
  await check(page, '多工作表 Excel 预览');
  await get('[data-return]').click();
  await get('[data-paste]').fill([
    '分组实验,周六,08:00,09:00,1-4',
    '分组讨论,周六,08:30,09:30,1-4',
    '实践课,周六,09:00,10:00,1-4',
  ].join('\n'));
  await get('[data-read]').click();
  await get('[data-skip-overlaps]').click();
  const checked = get('[data-import-rows] input:checked');
  assert.equal(await checked.count(), 2);
  await check(page, '按原顺序跳过重叠课程');
  await get('[data-import-undo]').click();
  assert.equal(await checked.count(), 3);
  await get('[data-transfer-close]').last().click();
  assert(!await page.evaluate(() => /工作簿实验课|分组实验/.test(JSON.stringify(localStorage))));
}

async function importGrades(page, calculator) {
  const get = selector => page.locator(selector);
  await get('[data-open-grades]').click();
  const modal = get('[data-grade-dialog][open]');
  await modal.waitFor();
  await get('[data-grade-file]').setInputFiles(workbookFile('成绩明细', [
    ['学期', '课程名称', '学分', '绩点', '考试性质'],
    ['2026 春', '工作簿专业课', 3, 0, '正常'],
    ['2026 春', '课程设计', 3, 4.2, '正常'],
    ['2026 秋', '工作簿专业课', 3, 3.5, '重修'],
    ['2026 秋', '程序设计', 2, 4, '正常'],
  ]));
  await get('[data-grade-sheet]').selectOption({ label: '成绩明细' });
  await get('[data-grade-read]').click();
  await get('[data-grade-review]').waitFor();
  await get('[data-campus-component=GradeReview] .grade-course').first().waitFor();
  assert.equal(await get('[data-grade-result]').textContent(), '4.1200');
  assert(await get('[data-grade-apply]').isDisabled());
  await get('[data-grade-order]').selectOption('check');
  assert.match(await get('.grade-course').first().textContent(), /工作簿专业课/);
  assert((await get('[data-grade-order]').boundingBox()).height <= 50);
  await get('[data-grade-bulk]').click();
  assert.equal(await get('.grade-course input:checked').count(), 0);
  await get('[data-grade-undo]').click();
  assert.equal(await get('[data-grade-result]').textContent(), '4.1200');
  await get('[data-grade-chart] summary').click();
  await get('.grade-bar').first().waitFor();
  await get('[data-grade-scope]').selectOption('2026 秋');
  await get('[data-grade-flag]').click();
  assert.equal(await get('.grade-course:visible').count(), 1);
  await get('.grade-course:visible input').check();
  await get('[data-grade-confirm]').check();
  assert.equal(await get('[data-grade-result]').textContent(), '3.7000');
  await check(page, calculator ? '断网读取成绩单并核对重修记录' : '成绩单按学期查看加权绩点');
  await get('[data-grade-apply]').click();
  await modal.waitFor({ state: 'detached' });
  assert.equal(await get(calculator ? '#zc-gpa' : '#target-current').inputValue(), '3.7000');
  if (!calculator) assert.equal(await get('#target-earned').inputValue(), '5');
  await get('.grade-course').first().waitFor({ state: 'detached' });
  assert(!await page.evaluate(() =>
    JSON.stringify([localStorage, sessionStorage, location.href]).includes('工作簿专业课')));
}

// 新建不共享存储的上下文，模拟把个人文件带到另一台设备。先检查预览，再检查落盘与去重。
async function restoreOnNewDevice(base, json, errors) {
  const second = await browser.newContext({
    viewport: { width: 390, height: 844 }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', reducedMotion: 'reduce',
  });
  try {
    await second.route('**/*', route => {
      const request = route.request();
      if (request.method() !== 'GET') errors.push(request.method() + ' ' + request.url());
      return request.url().startsWith(base.origin + '/') && request.method() === 'GET' ? route.continue() : route.abort();
    });
    const page = await second.newPage();
    page.on('pageerror', error => errors.push(error.message));
    const get = selector => page.locator(selector);
    const visit = path => page.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded' });
    await visit('tools/backup/#restore');
    await get('[data-backup-pick]').waitFor();
    await get('[data-backup-file]').setInputFiles({
      name: 'campus.json', mimeType: 'application/json', buffer: Buffer.from(json),
    });
    await get('[data-backup-list] input[value=timetable]').waitFor();
    const stored = () => page.evaluate(() => JSON.stringify(localStorage).includes('示例课程'));
    assert(!await stored(), '预览时不得提前修改课表');
    assert.equal(await get('[data-backup-list] input').count(), categories);
    const timetable = get('[data-backup-list] input[value=timetable]');
    assert(!await timetable.isChecked(), '有冲突的日程需要本人确认');
    await timetable.check();
    await check(page, '换机恢复预览');
    await get('[data-backup-apply]').click();
    assert.match(await get('[data-backup-status]').textContent(), new RegExp('已恢复 ' + categories + ' 类'));
    assert(await stored());
    assert(await get('[data-backup-apply]').isDisabled());
    // 不依赖运行测试时的真实学期。校历首日的两项重叠安排已由导入前的步骤添加。
    const course = JSON.parse(json).data.timetable.find(item => item.title === '示例课程');
    await page.clock.setFixedTime(new Date(course.date + 'T08:42:00+08:00'));
    await visit('');
    await get('.ujn-home-quick [data-quick=seat]').waitFor();
    await get('.ujn-agenda-route').waitFor();
    assert.equal(await get('.ujn-agenda-countdown').textContent(), '还剩 63 分钟');
    const summary = await get('.ujn-agenda-summary').textContent();
    assert(summary.includes('示例课程') && summary.includes('进行中'));
    if (theme) assert.equal(await get('html').getAttribute('data-ujn-theme'), theme, '换机恢复主题');
    assert.equal(await get('.ujn-agenda-route').getAttribute('href'), new URL('site-guide/map/#main-t10', base).href);
    await page.waitForFunction(() => [...document.querySelectorAll('.ujn-home-quick use')]
      .filter(node => node.getAttribute('xlink:href').includes('services.svg#') && node.getBBox().width > 0).length === 8);
    await check(page, '恢复后首页实时时间和楼宇链接');
    await get('.ujn-agenda-summary').click();
    await get('.plan-row[data-phase=active]').first().waitFor();
    assert.equal(await get('.plan-row[data-phase=active]').count(), 2);
    await get('[data-view=week]').click();
    assert.equal(await get('.plan-column [data-phase=active]').count(), 2);
    await get('[data-view=list]').click();
    assert.equal(await get('.plan-due').count(), 0);
    await visit('');
    await get('[data-open-saved]:visible').first().click();
    assert.match(await get('#ujn-saved li a').textContent(), /第10教学楼/);
    await visit('phone-book/');
    await get('.ujn-contact:first-child [data-pin][aria-pressed=true]').waitFor();
    await visit('campus-life/getting-started/');
    await get('#arrival-shungeng-class').waitFor();
    assert(await get('#arrival-shungeng-class').isChecked());
  } finally { await second.close(); }
}

async function checkUpdates(page, offline = false) {
  const filters = page.locator('[data-campus-component=UpdateHistory]');
  await filters.waitFor();
  const items = page.locator('[data-change-item]');
  const visible = page.locator('[data-change-item]:visible');
  const search = filters.locator('input');
  const month = filters.locator('select');
  const scopes = filters.locator('.ujn-change-filter button');
  if (await scopes.count()) {
    assert.equal(await page.locator('[data-maintenance]:visible').count(), 0);
    await scopes.last().click();
  }
  const total = await items.count();
  const day = await items.first().locator('time').getAttribute('datetime');
  const height = await month.evaluate(node => node.clientHeight);
  await month.selectOption(day.slice(0, 7));
  assert(await month.evaluate((node, height) => node.clientHeight === height && node.scrollWidth <= node.clientWidth + 1,
    height), '选中月份后文字溢出或换行');
  await search.fill(day.replaceAll('-', '/'));
  await search.blur();
  assert(await visible.count() > 0);
  assert(await visible.locator('time').evaluateAll((dates, day) => dates.every(t => t.dateTime === day), day));
  await check(page, offline ? '断网查阅更新记录' : '按月份和日期筛选更新记录');
  await filters.locator('.updates-count button').click();
  assert.equal(await month.inputValue(), '');
  assert.equal(await search.inputValue(), '');
  assert.equal(await items.count(), total);
  const size = Number(await page.locator('#ujn-changelog').getAttribute('data-page-size'));
  if (!offline && total > size) {
    const jump = page.locator('#ujn-changelog-page');
    await jump.fill('0');
    await jump.press('Enter');
    await page.locator('#ujn-changelog-page-error').waitFor();
    await jump.fill('2');
    await jump.press('Enter');
    await items.nth(size).waitFor();
    assert(await items.first().isHidden());
    assert(await filters.locator('[role=status]').evaluate(node => node === document.activeElement));
    await check(page, '完整历史校验页码并跳转');
  }
  // 从已有的服务入口取测试文字，兼容只带部分提交历史的本地构建。
  const finderLink = 'a[href$="/site-guide/"]';
  const finderChange = items.filter({ has: page.locator(finderLink) }).first();
  if (!offline && await finderChange.count()) {
    const query = (await finderChange.locator('p').textContent()).trim().slice(0, 48);
    await search.fill(query);
    await finderChange.locator(finderLink).first().click();
    await page.locator('[data-campus-component=CampusFinder]').waitFor();
    await page.goBack();
    await filters.waitFor();
    assert.equal(await search.inputValue(), query);
    assert(await finderChange.isVisible());
    await check(page, '从地点通返回保留更新筛选');
  }
}

async function journey(width, scheme) {
  const mobile = width < 900;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 844 : 960 }, isMobile: mobile && engine !== 'firefox',
    hasTouch: mobile, locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai', colorScheme: scheme, reducedMotion: 'reduce',
  });
  context.setDefaultTimeout(15000);
  const server = mobile && engine !== 'chromium' ? await switchableServer() : null;
  const base = server?.base || source;
  await seedTheme(context, base);
  const errors = [];
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  // 同源请求也只允许读取静态资源。测试使用合成日程，绝不拨号。
  await context.route('**/*', route => {
    const request = route.request();
    if (!['GET', 'HEAD'].includes(request.method())) errors.push(request.method() + ' ' + request.url());
    return request.url().startsWith(base.origin + '/') && request.method() === 'GET'
      ? route.continue() : route.abort();
  });

  let page = await context.newPage();
  const get = selector => page.locator(selector);
  const click = selector => get(selector).first().click();
  const visit = async path => {
    const response = await page.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded' });
    assert(response?.ok(), '页面不可用 ' + path);
    return response;
  };
  try {
    await visit('');
    await get('.ujn-agenda-strip').waitFor();
    assert.equal(await get('html').getAttribute('data-ujn-theme'), theme || 'endfield');
    const logo = get('.md-header .md-logo img');
    await logo.waitFor();
    await logo.evaluate(image => image.decode());
    assert(await logo.evaluate(image => image.currentSrc.endsWith('/app-ujn-128.webp') &&
      image.naturalWidth === 128 && image.clientWidth >= 32 && image.clientWidth === image.clientHeight));
    assert(await get('link[rel=icon]').evaluate(link => link.href.endsWith('/app-ujn-64.png')));
    assert(await get('link[rel=apple-touch-icon]').evaluate(link => link.href.endsWith('/app-ujn-180.png')));
    for (const component of ['TopNavigation', 'MobileDock', 'SavedPanel', 'GuideTabs', 'DayAgenda', 'QuickAccess']) {
      await get('[data-campus-component="' + component + '"]').waitFor({ state: 'attached' });
    }
    const unusedOnHome = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(e => /glightbox|photos\.js|lxgw-wenkai|fflate\.js|clubs\/finder\.json|ClubFinder-/.test(e.name)).map(e => e.name));
    assert.deepEqual(unusedOnHome, [], '首页不应预载原图相册、正文字体或 Excel 解析器');
    const covers = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(entry => entry.name.includes('/campus-edition-')).map(entry => entry.name));
    if (theme !== 'journal') assert.deepEqual(covers, [], '非校刊首页不应请求实景');
    await check(page, '首页');
    if (!mobile) {
      const tab = get('.md-tabs__link').filter({ hasText: '绿皮书' }).first();
      await tab.hover();
      await tab.press('ArrowDown');
      assert.equal(await get('.campus-flyout, .md-tabs [aria-haspopup]').count(), 0);
      assert(await tab.evaluate(el => el === document.activeElement));
      await tab.press('Enter');
      await get('.ujn-page[data-page-section="green-book"]').waitFor();
      const tools = await get('.md-sidebar--primary a').evaluateAll(links =>
        links.map(a => a.pathname).filter(path => path.includes('/tools/')));
      assert(tools.some(path => path.endsWith('/tools/timetable/')));
      assert(!tools.some(path => /\/tools\/(study|targets|offline|backup)\/$/.test(path)));
      await visit('');
      await get('.ujn-agenda-strip').waitFor();
    }
    await click('.ujn-home-quick [data-quick=all]');
    await get('[data-campus-component="ServiceCatalog"]').waitFor();
    const services = get('.ujn-browse li a:visible, .ujn-topics li a:visible');
    const before = await services.evaluateAll(items => items.map(link => link.href));
    assert(before.length >= 51);
    await get('.service-catalog input').fill('一卡通');
    assert.equal(await services.count(), 3);
    await check(page, '全部服务搜索');
    await get('.service-catalog input').fill('gpa');
    assert.equal(await services.count(), 2);
    assert.equal(await services.filter({ hasText: '成绩与绩点' }).count(), 1);
    await services.filter({ hasText: '成绩规划' }).click();
    await get('.ujn-page h1:has-text("成绩")').waitFor();
    await page.goBack();
    await get('.service-catalog input').waitFor();
    assert.equal(await get('.service-catalog input').inputValue(), 'gpa');
    assert(!(await page.evaluate(() => JSON.stringify(localStorage).includes('"query":"gpa"') ||
      JSON.stringify(sessionStorage).includes('"query":"gpa"'))));
    assert.equal(await services.count(), 2);
    await get('.service-catalog input').fill('');
    assert.deepEqual(await services.evaluateAll(items => items.map(link => link.href)), before);
    await click('.ujn-tools-title [data-quick-edit]');
    await get('.quick-editor[open]').waitFor();
    await check(page, '首页入口设置');
    await get('.quick-editor input').fill('预约座位');
    await click('.quick-library [data-quick=seat]');
    await click('.quick-order [data-after]');
    await click('.quick-actions [data-apply]');
    await click('.ujn-context a');
    await get('.ujn-home-quick [data-quick=seat]').waitFor();
    const second = get('.ujn-home-quick a').nth(1);
    assert.equal(await second.getAttribute('href'), 'https://seat.ujn.edu.cn/');
    assert.equal(await second.getAttribute('rel'), 'noopener noreferrer');
    await page.waitForFunction(() => [...document.querySelectorAll('.ujn-home-quick use')].filter(node => node.getBBox().width > 0).length === 8);
    await page.keyboard.press('Control+k');
    await get('.start-grid').waitFor();
    const launch = get('.start-grid a');
    assert.deepEqual(await launch.evaluateAll(links => links.map(link => link.href)),
      await get('.ujn-home-quick a').evaluateAll(links => links.map(link => link.href)));
    assert.equal(await launch.nth(1).getAttribute('rel'), 'noopener noreferrer');
    await check(page, '搜索内复用自定义常用服务');
    await get('.start-options button').last().click();
    await get('.start-saved').waitFor();
    await page.keyboard.press('Escape');
    if (mobile) {
      await get('[data-campus-component=MobileMenu]').waitFor({ state: 'attached' });
      await click('[data-ujn-menu]');
      await get('[data-ujn-menu][aria-expanded=true]').waitFor();
      await page.keyboard.press('Tab');
      assert(await get('.md-nav--primary').evaluate(nav => nav.contains(document.activeElement)));
      await click('button[aria-label="展开地点通子目录"]');
      assert.equal(await get('[data-menu-expand]').count(), 0, '进入栏目后所有页面都应直接可选');
      await get('.menu-tree a[href*="teaching-10/"]').waitFor();
      await click('.menu-categories button:has-text("舜耕校区")');
      await get('.menu-tree a[href*="shungeng-campus/library/"]').waitFor();
      assert.equal(await get('.menu-tree a[href*="teaching-10/"]').count(), 0);
      assert.match(await get('.menu-parent a[href$="site-guide/#shungeng-campus"]').textContent(), /舜耕校区/);
      await page.keyboard.press('ArrowLeft');
      await get('button[aria-label="展开地点通子目录"]:focus').waitFor();
      const menuInput = get('.menu-find input');
      await menuInput.fill('图书馆');
      await menuInput.press('ArrowLeft');
      assert(await menuInput.evaluate(input => input === document.activeElement));
      await get('.menu-tree a[href*="shungeng-campus/library/"]').first().waitFor();
      await check(page, '抽屉导航一次展开与跨校区筛选');
      await click('.menu-full');
      await get('#pagefind-search-input').waitFor();
      assert.equal(await get('#pagefind-search-input').inputValue(), '图书馆');
      await get('.md-search-result__item a').first().waitFor();
      await page.keyboard.press('Escape');
      assert(await get('[data-ujn-menu]').evaluate(button => document.activeElement === button));
      await click('[data-ujn-menu]');
      assert.equal(await menuInput.inputValue(), '');
      await page.keyboard.press('Escape');
    }
    await page.keyboard.press('Control+k');
    await get('#pagefind-search-input').fill('图书馆');
    await click('[data-area="电话"]');
    await get('.md-search-result__item a[href*="phone-book/"]').first().waitFor();
    assert.equal(await get('#pagefind-search-list').getAttribute('data-campus-component'), 'SearchResults');
    await check(page, '电话搜索');
    await click('#ai-settings-btn');
    await click('[name=ai-mode][value=byok]');
    await get('#ai-api-key-input').fill('sample-only');
    if (await get('#ai-provider-select').isVisible()) {
      await get('#ai-provider-select').selectOption('openai');
    } else {
      await click('#ai-provider-select + .ujn-select-trigger');
      await get('#ai-settings-panel .ujn-select-menu [role=option]').filter({ hasText: /^OpenAI$/ }).click();
    }
    assert.equal(await get('#ai-api-key-input').inputValue(), '');
    await check(page, 'AI 问答设置');
    await page.keyboard.press('Escape');
    await get('#ai-settings-panel').waitFor({ state: 'detached' });
    await click('[data-area="学业"]');
    await get('#pagefind-search-input').fill('约座');
    await get('.ujn-search-direct a[href="https://seat.ujn.edu.cn/"]').waitFor();
    await page.keyboard.press('Escape');

    await click('.ujn-home-quick a[href*="phone-book/"]');
    await get('.ujn-contact').first().waitFor();
    await check(page, '常用电话');
    const query = get('[data-ujn-finder] input');
    await get('[data-campus-component=CampusFinder]').waitFor();
    assert(await get('[data-finder-browse=phone]').isHidden());
    await click('.finder-scopes [data-scope=colleges]');
    await get('.finder-units .finder-primary').first().waitFor();
    assert.match(await get('.finder-info p').textContent(), /学院.*分组/);
    await check(page, '浏览学院电话分组');
    await click('.finder-units .finder-primary');
    await get('.finder-phone .ujn-dial').first().waitFor();
    assert.equal(await get('.finder-urgent').getAttribute('href'), '#urgent');
    assert(await get('.finder-units .finder-primary').count() > 1, '展开时相邻单位仍可选');
    await click('.finder-units .finder-primary[aria-expanded=true]');
    await get('.finder-units .finder-primary:focus').waitFor();
    assert.equal(await get('.finder-phone').count(), 0);
    assert.equal(await get('#urgent [data-office="舜耕校区校园110报警电话"]').getAttribute('href'), 'tel:053182769110');
    await query.fill('校内 66033');
    await click('.finder-retry button');
    const matched = get('[data-ujn-finder] a.ujn-dial').first();
    assert.equal(await matched.getAttribute('href'), 'tel:053189736033');
    assert.match(await matched.textContent(), /舜耕校区.*66033/);
    await check(page, '校内短号与分校区拨号链接');
    await query.fill('教学运行科');
    await click('[data-ujn-finder] [data-pin]');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await get('.ujn-contact:first-child [data-pin][aria-pressed=true]').waitFor();
    assert.match(await get('.ujn-contact:first-child a[href^="tel:"]').first().getAttribute('href'), /^tel:0531\d{8}$/);
    await click('.ujn-contact:first-child a[href*="#office-"]');
    const office = get('tr[id^="office-"][aria-current="location"]');
    await office.waitFor();
    assert.match(await office.textContent(), /教学运行科/);
    await page.waitForFunction(() => {
      const row = document.querySelector('tr[id^="office-"][aria-current="location"]');
      const rect = row?.getBoundingClientRect();
      return rect?.top >= 54 && rect.bottom < innerHeight - 50 && location.hash === '#' + row.id &&
        getComputedStyle(row.cells[0]).boxShadow !== 'none';
    });
    await check(page, '定位到置顶的教学运行科');

    await visit('site-guide/main-campus/teaching-2/');
    if (width >= 1220) {
      const nearby = get('.md-sidebar--primary .ujn-related');
      assert(await nearby.isVisible());
      assert.equal(await nearby.locator('a[aria-current]').textContent(), '第2教学楼');
      assert.equal(await nearby.locator('a[href*="shungeng-campus"]').count(), 0);
      assert(await get('.md-sidebar--primary .md-nav--primary').isHidden());
    }
    assert.equal(await get('iframe[src*="amap.com"]').count(), 0);
    await click('details:has([data-ujn-map]) > summary');
    const mapView = get('.place-scroll');
    const spot = mapView.locator('[data-point="main-t2"]');
    await spot.waitFor();
    await mapView.locator('img').evaluate(image => image.decode());
    const nightMap = await get('body').getAttribute('data-md-color-scheme') === 'slate';
    assert.equal((await mapView.locator('img').getAttribute('src')).endsWith('#night'), nightMap);
    const initial = await mapView.evaluate(view => view.scrollWidth);
    await click('.place-tools [aria-label="放大地图"]');
    await page.waitForFunction(w => document.querySelector('.place-scroll').scrollWidth > w, initial);
    await click('.place-tools [aria-label="地图复位"]');
    await page.waitForFunction(w => document.querySelector('.place-scroll').scrollWidth === w, initial);
    assert(await spot.evaluate(pin => {
      const rect = pin.getBoundingClientRect();
      const area = pin.closest('.place-scroll').getBoundingClientRect();
      return rect.left >= area.left && rect.right <= area.right && rect.top >= area.top && rect.bottom <= area.bottom;
    }), '复位后能看到第2教学楼标记');
    assert.match(await get('.place-links a[target]').getAttribute('href'), /^https:\/\/surl\.amap\.com\//);
    await check(page, '第2教学楼展开、缩放与复位');
    await click('.place-links a[href$="#main-t2"]');
    await get('[data-map-detail][href$="teaching-2/"]').waitFor();
    assert.match(await get('[data-map-current]').textContent(), /主校区.*第2教学楼/);
    assert.equal(await get('.map-layer').evaluate(node => getComputedStyle(node).backgroundImage.includes('#night')), nightMap);

    await visit('site-guide/');
    const placeDirectory = get('[data-place-directory]');
    await get('.finder-overview').waitFor();
    if (width >= 1220) assert(await get('.md-sidebar--primary').isHidden());
    assert(await placeDirectory.isVisible());
    assert.deepEqual((await placeDirectory.locator('.place-open small').allTextContents()).slice(0, 2), ['主校区', '舜耕校区']);
    assert.equal(await placeDirectory.locator('.place-open').count(), await placeDirectory.locator('.place-locate').count());
    for (const url of await placeDirectory.locator('.place-inset img').evaluateAll(images => images.map(image => image.src))) {
      assert.equal(url.endsWith('#night'), nightMap);
    }
    if (mobile) {
      // 列表向上滚动时，回顶键不能挡住右列的定位按钮，也不能把设置挤出屏幕。
      await page.evaluate(() => { window.scrollTo({ top: 1800, behavior: 'instant' }); });
      await get('.md-header__title--active').waitFor();
      await page.evaluate(() => { window.scrollTo({ top: 1300, behavior: 'instant' }); });
      await get('.ujn-header-actions .md-top').waitFor();
      assert.equal(await get('button.md-top').count(), 1);
      assert(await get('.ujn-header-actions').evaluate(actions =>
        [...actions.querySelectorAll('button')].filter(button => button.offsetWidth).every(button => {
          const box = button.getBoundingClientRect();
          return box.width >= 44 && box.right <= innerWidth &&
            button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        })));
      await click('.ujn-header-actions .md-top');
      await page.waitForFunction(() => window.scrollY === 0);
    }
    await query.press('Enter');
    assert.match(await get('.place-open:focus').getAttribute('href'), /teaching-1\/$/);
    await check(page, '全部校区直接显示两个校区的地点和地图');
    await click('.finder-scopes [data-scope="舜耕校区"]');
    assert(await placeDirectory.isHidden());
    assert(await get('[data-finder-browse=place]').isHidden());
    assert.match(await get('.finder-address').textContent(), /舜耕路/);
    await get('.finder-place img').first().waitFor();
    assert.match(await get('.finder-info p').textContent(), /舜耕校区.*处地点/);
    assert.match(await get('.finder-map-all').getAttribute('href'), /map\/#shungeng$/);
    await click('.finder-types button:has-text("餐饮")');
    assert.match(await get('.finder-place strong').first().textContent(), /食堂/);
    await check(page, '按校区浏览餐饮和实景');
    await query.fill('十教 302');
    await click('.finder-retry button');
    await get('.finder-place').first().waitFor();
    assert(await placeDirectory.isHidden());
    await query.press('Enter');
    assert.match(await get('.finder-primary:focus').getAttribute('href'), /teaching-10\/#room-302$/);
    await check(page, '跨校区查找十教门牌');
    await page.keyboard.press('Enter');
    await get('.room-unit[aria-pressed=true][data-room="302"]').waitFor();
    await page.goBack();
    await get('[data-campus-component=CampusFinder]').waitFor();
    await page.waitForFunction(() => document.querySelector('.campus-finder input')?.value === '十教 302');
    await page.keyboard.press('Control+k');
    await get('#pagefind-search-input').fill('J10-302');
    await click('.ujn-search-direct a[href$="#room-302"]');
    const selectedRoom = id => get('.room-unit[aria-pressed=true][data-room="' + id + '"]').waitFor();
    await selectedRoom('302');
    assert.match(await get('.room-info').textContent(), /304/);
    await get('[data-campus-component=RoomControls]').waitFor();
    await check(page, '十教楼层图');
    await get('.room-controls input').fill('30');
    await click('.room-suggestions button[aria-label^="302"]');
    await selectedRoom('302');
    await click('[data-save-page]');
    await click('[data-floor="2"]');
    await click('[data-room=hall-5]');
    assert.match(await get('.room-info').textContent(), /第五学术报告厅/);
    await click('[data-open-saved]:visible');
    await click('#ujn-saved a[href$="#room-302"]');
    await selectedRoom('302');
    await get('[data-save-page][aria-pressed=true]').waitFor();
    await click('[data-save-page]');
    await page.waitForFunction(() => typeof window.GLightbox === 'function');
    await click('[data-floor-photo]');
    await page.waitForFunction(() => document.querySelector('.gslide.current img')?.naturalWidth > 0);
    assert.match(await get('.ujn-photo-caption').textContent(), /3楼/);
    await check(page, '楼层原图相册');
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => document.querySelector('.ujn-photo-caption')?.textContent.includes('4楼'));
    await page.keyboard.press('Escape');
    await get('.glightbox-container').waitFor({ state: 'detached' });
    assert(await get('[data-floor-photo]').evaluate(a => document.activeElement === a));
    await click('[data-room-campus]');
    await get('[data-map-detail][href$="teaching-10/"]').waitFor();
    await get('[data-campus-component=MapControls]').waitFor();
    await click('[data-map-expand]');
    await get('#map-enlarged[open] .map-viewport').waitFor();
    await click('[data-campus=shungeng]');
    await get('[data-campus-map] input').fill('十教 504');
    await click('.map-alternate');
    await get('[data-map-detail][href$="#room-504"]').waitFor();
    await check(page, '跨校区切换与全屏地图');
    await click('[data-map-exit]');
    await get('#map-enlarged').waitFor({ state: 'hidden' });
    await get('[data-map-expand]:focus').waitFor();
    await click('[data-map-detail][href$="#room-504"]');
    await selectedRoom('504');
    if (mobile) {
      await click('a[data-list-return]:visible');
      await get('[data-campus-component=CampusFinder]').waitFor();
      assert.equal(await query.inputValue(), '十教 302');
      await visit('site-guide/main-campus/');
    } else await click('.ujn-context a[href$="main-campus/"]');
    await get('.ujn-mobile-toc').waitFor({ state: 'attached' });
    if (mobile) {
      await click('[data-open-outline]');
      const originalMenu = await get('.ujn-mobile-toc').elementHandle();
      const section = await get('#page-outline nav a').first().evaluate(link => link.hash);
      await click('#page-outline nav a');
      await page.waitForURL(url => url.hash === section);
      assert.equal(await get('#page-outline').getAttribute('open'), null);
      assert(await originalMenu.evaluate(menu => menu.isConnected), '目录跳转应保留当前页面与筛选状态');
      assert(await get('.ujn-mobile-toc').isHidden());
    } else assert(await get('.ujn-mobile-toc').isHidden());

    await click(mobile ? '.ujn-dock a' : '.ujn-context a');
    await click('.ujn-home-agenda a[href$="tools/timetable/"]');
    await get('[data-planner-ready]').waitFor();
    await get('[data-campus-component=PlannerPanel]').waitFor();
    const date = await get('[data-ujn-timetable]').getAttribute('data-term-start');
    await click('[data-new]');
    const field = name => get('.plan-edit [name=' + name + ']');
    await field('title').fill('示例课程');
    await field('place').fill('十教 302');
    await field('date').fill(date);
    await click('[data-select-range]');
    await click('[data-slot-number="2"]');
    await check(page, '按校历选择连续上课节次');
    await click('[data-slot-number="4"]');
    assert.equal(await field('lesson').inputValue(), '08:55–12:00');
    assert.equal(await field('start').inputValue(), '08:55');
    assert.equal(await field('end').inputValue(), '12:00');
    await field('lesson').selectOption('08:00–09:45');
    assert.equal(await field('start').inputValue(), '08:00');
    assert.equal(await field('end').inputValue(), '09:45');
    await check(page, '按节次添加日程');
    await click('.plan-edit [type=submit]');
    await get('.plan-map').waitFor();
    assert.match(await get('.plan-map').getAttribute('href'), /\/map\/#main-t10$/);
    const scheduleAddress = page.url();
    await click('.plan-find-room');
    await selectedRoom('302');
    await click('.plan-room [data-room="304"]');
    await selectedRoom('304');
    await click('[data-room-origin]');
    await selectedRoom('302');
    await check(page, '课表内查看教室');
    await click('[data-close-room]');
    assert.equal(page.url(), scheduleAddress, '课表中的教室和时间不应出现在浏览地址中');
    await click('.plan-map');
    await get('[data-map-detail][href*="teaching-10/"]').waitFor();
    assert(!page.url().includes('302'));
    await click('[data-save-page]');
    await check(page, '地图');
    await page.goBack();
    await get('.plan-map').waitFor();
    assert.equal(await get('.plan-description strong').textContent(), '示例课程');
    await click('[data-new]');
    await field('title').fill('同一时间的事项');
    await click('[data-slots] button');
    await click('.plan-edit [type=submit]');
    assert.match(await get('[data-warning]').textContent(), /时间重叠/);
    await click('.plan-edit [type=submit]');
    await click('[data-view=week]');
    assert.equal(await get('.plan-conflict').count(), 2);
    assert.equal(await get('.plan-column').count(), 7);
    await check(page, '整周课表');
    await click('[data-view=list]');
    await click('[data-filter-kind=conflict]');
    assert.equal(await get('.plan-row').count(), 2);
    await get('.plan-filters input').fill('示例 十教');
    await get('.plan-filters input').press('Enter');
    assert.equal(await get('.plan-row').count(), 1);
    await check(page, '按冲突和上课地点筛选课表');
    await click('[data-view=week]');
    await click('[data-download]');
    await get('[data-export-dialog][open]').waitFor();
    await click('[data-choose-events]');
    await get('.cal-choice input').first().uncheck();
    assert.match(await get('[data-cal-count]').textContent(), /1 项安排/);
    await click('[data-cal-select]');
    assert.equal(await get('.cal-choice input:checked').count(), 2);
    await check(page, '逐项核对课表日历');
    const reminder = get('.cal-download [name=reminder]');
    if (await reminder.isVisible()) await reminder.selectOption('15');
    else {
      await click('.cal-download [name=reminder] + .ujn-select-trigger');
      await click('.cal-download .ujn-select-menu:popover-open [role=option]:nth-child(4)');
      await get('.cal-download .ujn-select-menu:popover-open').waitFor({ state: 'hidden' });
    }
    await check(page, '选择课表日历提醒');
    const ics = await fileText(page, get('[data-export-apply]'));
    assert.equal(ics.split('BEGIN:VEVENT').length - 1, 2);
    assert(ics.includes('LOCATION:十教 302'));
    assert.equal(ics.split('TRIGGER:-PT15M').length - 1, 2);

    await visit('school-calendar/');
    await get('[data-campus-component=SchoolCalendar]').waitFor();
    assert.equal(await get('[data-class-period]').count(), 11);
    assert.equal(await get('[data-term-summary]').count(), 3);
    const tabs = get('[data-term-switch] button');
    await tabs.first().click();
    await get('[data-jump-week]').selectOption('1');
    const firstOfTerm = get('.date-cell').first();
    await firstOfTerm.click();
    assert.equal(await get('.school-day li').count(), 2);
    assert.match(await get('.school-day').textContent(), /示例课程/);
    await click('[data-calendar-mode=month]');
    await get('[data-jump-month]').waitFor();
    assert.equal(await get('.date-cell').count(), 30);
    await click('.date-cell:has([datetime="2026-09-08"])');
    assert.match(await get('.school-event').textContent(), /新生报到注册/);
    await check(page, '月历中的新生和在校生时间');
    await get('[data-jump-month]').selectOption({ index: 4 });
    assert.equal(await get('.date-cell.is-exam').count(), 14);
    await click('.date-cell:has([datetime="2027-01-11"])');
    assert.equal(await get('[data-open-week]').evaluate(link => link.hash), '#day-2027-01-11');
    await get('.date-cell[aria-pressed=true]').focus();
    await page.keyboard.press('ArrowRight');
    await get('.date-cell[aria-pressed=true] [datetime="2027-01-12"]').waitFor();
    assert.equal(await get('.school-add a').evaluate(link => link.hash), '#new-2027-01-12');
    await check(page, '键盘切换集中考试周日期');
    await get('[data-jump-month]').selectOption({ index: 10 });
    assert.equal(await get('.date-cell.is-exam').count(), 4);
    await click('.date-cell:has([datetime="2027-07-05"])');
    assert.match(await get('[data-term-switch] [aria-pressed=true]').innerText(), /夏季/);
    await click('.school-week button[aria-label*="第3周"]');
    assert.equal(await get('.date-cell').count(), 5);
    assert.equal(await get('[data-next]').isDisabled(), true);
    await tabs.nth(1).click();
    await get('[data-jump-week]').selectOption('1');
    const firstDay = await get('[data-week-view] li time').first().getAttribute('datetime');
    await check(page, '按学期查看校历');
    await click('[data-open-dates]');
    await get('[data-export-dialog][open]').waitFor();
    await click('[data-cal-select]');
    assert(await get('[data-export-apply]').isDisabled());
    await get('.cal-choice input').last().check();
    const exams = await fileText(page, get('[data-export-apply]'));
    assert.equal(exams.split('BEGIN:VEVENT').length - 1, 1);
    assert(exams.includes('集中考试') && !exams.includes('报到注册'));
    await click('[data-open-dates]');
    await get('[data-export-dialog][open]').waitFor();
    await get('.cal-download [name=weeks]').check();
    await check(page, '下载报到、上课、考试和教学周次');
    const semester = await fileText(page, get('[data-export-apply]'));
    assert.equal(semester.split('TRANSP:TRANSPARENT').length - 1, 22);
    assert(semester.includes('DTEND;VALUE=DATE:20270705'));
    assert(semester.includes('第 19 周（单周）') && !semester.includes('示例课程'));
    await click('[data-open-week]');
    await get('[data-planner-ready]').waitFor();
    await click('[data-transfer]');
    await get('[data-transfer-dialog][open]').waitFor();
    assert.equal(await get('[data-import-term]').inputValue(), firstDay);
    await get('[data-paste]').fill('示例春季课程,周三,3,4,1-5、7-10,双周,十一教');
    await click('[data-read]');
    assert.match(await get('[data-import-rows]').textContent(), /10:15–12:00/);
    await check(page, '跨学期导入预览');
    await click('[data-apply]');
    assert.equal(await get('.plan-row').count(), 3);
    assert.match(await get('[data-events]').textContent(), /跳过第 6 周/);
    await click('[data-view=day]');
    await click('.plan-row');
    assert.equal(await get('[data-scope=one]').getAttribute('aria-pressed'), 'true');
    await check(page, '单次调课');
    await click('[data-scope=all]');
    await click('[data-choose-weeks]');
    assert.equal(await get('[data-week="6"]').getAttribute('aria-pressed'), 'false');
    await click('[data-week="8"]');
    assert.equal(await get('[data-week="8"]').getAttribute('aria-pressed'), 'false');
    await check(page, '自选上课周');
    await click('.plan-edit [type=submit]');
    await click('.plan-row');
    await field('place').fill('十教 302');
    await click('.plan-edit [type=submit]');
    assert.match(await get('.plan-description').textContent(), /十教 302/);
    await click('[data-view=list]');
    assert.equal(await get('.plan-row').count(), 4);
    assert.match(await get('[data-events]').textContent(), /跳过第 2、6、8 周/);
    await click('[data-view=day]');
    await click('[data-later]');
    assert.equal(await get('.plan-row').count(), 0);
    await click('[data-later]');
    assert.match(await get('.plan-description').textContent(), /十一教/);
    await click('.plan-row');
    page.once('dialog', dialog => dialog.accept());
    await click('[data-remove]');
    assert.equal(await get('.plan-row').count(), 0);
    await click('[data-view=list]');
    assert.match(await get('[data-events]').textContent(), /跳过第 2、4、6、8 周/);
    if (!mobile) await previewWorkbook(page);

    await visit('tools/targets/');
    await get('[data-campus-component=GradeTargets]').waitFor();
    await click('[data-example]');
    assert.equal(await get('[data-result]').textContent(), '77 分');
    await click('.target-adjust button');
    assert.equal(await get('[data-projection]').textContent(), '79.6 分 · 未达标');
    await click('[data-mode=gpa]');
    await click('[data-example]');
    assert.equal(await get('[data-result]').textContent(), '3.90');
    await click('.target-adjust button');
    assert.equal(await get('[data-range-value]').textContent(), '3.89');
    await check(page, '成绩规划');
    await importGrades(page, false);
    assert.equal(await get('#target-credits').inputValue(), '20');
    assert.equal(await get('#target-target').inputValue(), '3.5');
    await click('[data-open-saved]:visible');
    assert.match(await get('#ujn-saved li a').textContent(), /第10教学楼/);
    await page.keyboard.press('Escape');

    await visit('campus-life/getting-started/#arrival-main');
    await get('[data-campus-component=ArrivalChecklist]').waitFor();
    await get('#arrival-main [data-address-copy]').waitFor();
    await click('.arrival-actions .el-switch');
    await click('[data-next-arrival]');
    assert(await get('#arrival-main-gates').evaluate(el => el === document.activeElement));
    await get('#arrival-main-gates').check();
    assert(await get('#arrival-main-gates').isHidden());
    if (mobile) {
      await click('[data-finder-link$="-food"]');
      await get('.finder-place').first().waitFor();
      assert.equal(await query.inputValue(), '食堂');
      assert.equal(await get('.finder-scopes [aria-pressed=true]').textContent(), '主校区');
      await click('a[data-list-return]:visible');
      await get('[data-campus-component=ArrivalChecklist]').waitFor();
      assert(await get('#arrival-main-gates').isHidden());
      assert(await get('.arrival-actions [role=switch]').isChecked());
      await click('[data-finder-link$="/#colleges"]');
      await get('.finder-units .finder-primary').first().waitFor();
      assert.equal(await get('.finder-scopes [aria-pressed=true]').textContent(), '学院');
      await click('a[data-list-return]:visible');
      await get('[data-campus-component=ArrivalChecklist]').waitFor();
      assert(await get('.arrival-actions [role=switch]').isChecked());
    }
    await click('.arrival-actions .el-switch');
    await get('#arrival-main-gates').uncheck();
    await click('.tabbed-labels label:nth-child(2)');
    await get('#arrival-shungeng-class').check();
    assert.match(await get('[data-arrival-count]').textContent(), /舜耕校区.*1 \/ 8/);
    await check(page, '新生指南与校区切换');
    await page.keyboard.press('Control+k');
    await get('#pagefind-search-input').fill('校园网怎么连');
    await click('.ujn-search-direct a[href$="/tools/support/#network"]');
    await get('[data-support-ready] #network').waitFor();
    await page.waitForFunction(() => {
      const top = document.querySelector('.support-nav')?.getBoundingClientRect().top;
      return top >= 58 && top < 315;
    });
    assert.equal(await get('.support-numbers .current a').getAttribute('href'), 'tel:053182769126');
    await check(page, '校园网与分校区运维');
    await click('#network details:first-of-type summary');
    await get('#network details[open]').waitFor();
    await click('.support-nav a[href$="#repair"]');
    await click('#repair [data-write]');
    const address = get('[data-draft-place]');
    assert(await address.evaluate(field => document.activeElement === field));
    await address.fill('模拟楼一层');
    await get('[data-draft-description]').fill('水龙头滴水');
    const preview = get('[data-draft-preview]');
    assert.match(await preview.inputValue(), /舜耕校区 · 模拟楼一层\n水龙头滴水/);
    await click('[data-draft-clear]');
    assert.equal(await preview.inputValue(), '');
    await click('[data-draft-undo]');
    assert.match(await preview.inputValue(), /模拟楼一层\n水龙头滴水/);
    await check(page, '设施报修说明预览');
    await click('.support-nav a[href$="#network"]');
    assert.equal(await preview.inputValue(), '');
    await click('.support-nav a[href$="#repair"]');
    assert.equal(await address.inputValue(), '模拟楼一层');
    await click('.support-nav a[href$="#remote"]');
    assert(await get('[data-composer]').isHidden());
    assert(!decodeURIComponent(page.url()).includes('模拟楼'));
    await check(page, '校外访问与图书馆服务');
    await visit('tools/backup/');
    await get('[data-backup-list] input:checked').first().waitFor();
    assert.equal(await get('[data-backup-list] input:checked').count(), categories);
    await check(page, '本机备份');
    const json = await fileText(page, get('[data-backup-apply]'));
    assert(!json.includes('sample-only'));
    assert(!json.includes('模拟楼') && !json.includes('滴水'), '报修草稿不能进入本机备份');
    assert.equal(JSON.parse(json).data.timetable.length, 4);
    if (mobile) await restoreOnNewDevice(base, json, errors);

    await visit('tools/timetable/');
    await click('.plan-files a[href*="study/"]');
    await get('[data-ujn-study][data-study-mounted]').waitFor();
    assert.match(await get('[data-study-map]').getAttribute('href'), /map\/#shungeng-library$/);
    await click('[data-study-days] button:nth-child(2)');
    const duration = get('[data-study-duration]');
    if (await duration.isVisible()) await duration.selectOption('90');
    else {
      await click('[data-study-duration] + .ujn-select-trigger');
      await click('.study-query .ujn-select-menu:popover-open [role=option]:nth-child(4)');
    }
    await click('[data-study-parts] button:last-child');
    assert.equal(await get('[data-study-clock]').textContent(), '19:00–20:30');
    assert.match(await get('[data-study-arrive]').textContent(), /19:15/);
    await click('.study-start-row button[aria-label="下一个可选时间"]');
    assert.equal(await get('[data-study-clock]').textContent(), '19:15–20:45');
    await click('.study-start-row button[aria-label="上一个可选时间"]');
    await check(page, '图书馆自习空档与签到提示');
    await click('[data-study-add]');
    await get('[data-study-result]').waitFor();
    assert.match(await get('[data-study-result-tip]').textContent(), /尚未预约/);
    await check(page, '加入课表后仍需单独约座');
    await click('[data-study-undo]');
    assert.equal(await get('[data-study-clock]').textContent(), '19:00–20:30');
    await click('[data-study-add]');
    await click('[data-study-open]');
    await get('.plan-row').filter({ hasText: '图书馆自习' }).waitFor();
    await click('.plan-map[href$="#shungeng-library"]');
    await get('[data-campus-map][data-bookmark=shungeng-library]').waitFor();
    assert.match(await get('[data-map-current]').textContent(), /舜耕校区.*图书馆/);
    await page.keyboard.press('Control+k');
    await get('#pagefind-search-input').fill('主校区自习');
    await click('.ujn-search-direct a[href$="/tools/study/#main"]');
    await get('[data-ujn-study][data-study-mounted]').waitFor();
    assert.match(await get('[data-study-map]').getAttribute('href'), /map\/#main-library$/);
    await page.keyboard.press('Control+k');
    await get('#pagefind-search-input').fill('TP312.8/ABC');
    await click('.ujn-search-direct a[href$="/library-shelves/#shelf-501"]');
    const tp = get('[data-shelf="501"][aria-current=location]');
    await tp.waitFor();
    assert.equal(await get('[data-shelf-query]').inputValue(), '501');
    assert(!page.url().includes('ABC'));
    await check(page, '按索书号直达主校区阅览室');
    await click('#shelf-501 [data-save-section]');
    await get('[data-shelf-query]').fill('小说');
    await get('[data-shelf="607"][aria-current=location]').waitFor();
    await page.keyboard.press('Enter');
    assert(await get('#shelf-607').evaluate(heading => heading === document.activeElement));
    await click('[data-open-saved]:visible');
    await click('#ujn-saved a[href$="#shelf-501"]');
    await tp.waitFor();
    assert.equal(await get('#shelf-501 [data-save-section]').getAttribute('aria-pressed'), 'true');
    await click('[data-shelf-clear]');
    assert.equal(await get('[data-shelf]:visible').count(), 16);
    await check(page, '楼层表与收藏');

    await visit('green-book/scholarship/zongce-calculator/');
    await get('[data-campus-component=ScoreResults]').waitFor();
    await click('.zc-card .zc-disclosure > summary');
    const courseFields = get('[data-zc-course] input');
    await courseFields.nth(1).fill('3');
    await courseFields.nth(2).fill('4');
    await page.keyboard.press('Enter');
    await courseFields.nth(4).fill('1');
    await courseFields.nth(5).fill('2');
    await click('[data-zc-action=apply-gpa]');
    assert.equal(await get('#zc-gpa').inputValue(), '3.5000');
    await click(mobile ? '.zc-next button' : '[data-zc-next]');
    assert(await get('#zc-zhengzhi').evaluate(input => input === document.activeElement));
    if (mobile) await click('[data-zc-view]');
    await click('.zc-target summary');
    await get('#zc-goal').fill('3.625');
    assert.match(await get('#zc-goal-hint').textContent(), /至少需要 80.00 分/);
    await page.waitForFunction(() => {
      const box = document.querySelector('#zc-goal').getBoundingClientRect();
      return box.top >= 44 && box.bottom < innerHeight;
    });
    await check(page, '综测课程加权与目标分反推');
    await click('.zc-reset');
    await click('[data-zc-action=reset]');
    assert.equal(await get('#zc-gpa').inputValue(), '');
    await click('.zc-import > summary');
    await click('[data-zc-action=sample]');
    await click('[data-zc-action=import]');
    assert.equal(await get('[data-zc-total]').textContent(), '3.7252');
    await check(page, '综测表格导入与明细');

    await visit('tools/library/');
    await get('[data-campus-component=CourseLibrary]').waitFor();
    await get('.course-controls input').fill('操作系统');
    await get('.ujn-library__course').first().waitFor();
    await get('.course-selectors select[name=order]').selectOption('papers');
    await click('.course-controls .resource-types button:nth-child(2)');
    assert.match(await get('.ujn-library__course').first().textContent(), /操作系统/);
    assert.equal(await get('.ujn-library__course').first().getAttribute('rel'), 'noopener noreferrer');
    await check(page, '课程资料筛选与排序');
    await click('.course-selectors button');
    assert.equal(await get('.course-controls input').inputValue(), '');
    assert.equal(await get('.ujn-library__group a').getAttribute('href'), 'https://qm.qq.com/q/ur1KpvaqT6');

    await visit('green-book/academic/curriculum/');
    await get('[data-program-controls]').waitFor();
    await check(page, '培养方案与学院入口');
    await click('[data-program-search] .directory-groups button.finder-primary');
    await get('.program-attachments a[download]').first().waitFor();
    assert(await get('.program-attachments a').count() > 1);
    await check(page, '原位展开专业与原件');
    await get('[data-program-search] input').fill('网工');
    assert.equal(await get('.ujn-program-result').count(), 2);
    await click('.ujn-program-result button');
    await click('.ujn-program-result button[aria-pressed=false]');
    const pair = get('.ujn-program-table');
    await pair.waitFor();
    assert.match(await pair.textContent(), /168 学分160 学分/);
    await check(page, '专业对比');
    const rows = pair.locator('tbody tr');
    const allRows = await rows.count();
    await click('.compare-toolbar .el-switch');
    assert((await rows.count()) < allRows);
    assert.match(await pair.textContent(), /168 学分160 学分/);
    await check(page, '培养方案只看差异');
    await click('.ujn-program-table a[href$="#major-080903-joint"]');
    await get('#major-080903-joint [data-save-section]').waitFor();
    await click('[data-program]:has(#major-080903-joint) summary');
    await check(page, '可展开的专业核心课程');
    await page.keyboard.press('Control+k');
    await get('#pagefind-search-input').fill('计科培养方案');
    if (mobile) await page.waitForFunction(() => document.body.hasAttribute('data-md-scrolllock'));
    await click('.ujn-search-direct a[href$="#major-080901"]');
    await page.waitForFunction(() => {
      const top = document.getElementById('major-080901')?.getBoundingClientRect().top;
      return location.hash === '#major-080901' && top >= 44 && top < 250 &&
        !document.body.hasAttribute('data-md-scrolllock');
    });
    // 窄屏搜索收起后，主题仍可能异步恢复之前的滚动位置。
    await check(page, '同学院专业锚点');
    assert(await get('#major-080901').evaluate(el => el.getBoundingClientRect().top > 40));

    await visit('green-book/major-transfer/guide/');
    const transferInput = get('[data-transfer-controls] input');
    await transferInput.fill('信息学院');
    const initialControls = await transferInput.elementHandle();
    assert.equal(await get('.ujn-transfer-school[open]').count(), 1);
    await page.keyboard.press('Control+k');
    await get('#pagefind-search-input').fill('计科转专业');
    if (mobile) await page.waitForFunction(() => document.body.hasAttribute('data-md-scrolllock'));
    await click('.ujn-search-direct a[href*="/major-transfer/guide/#find="]');
    await page.waitForFunction(() => document.querySelector('[data-transfer-controls] input')?.value === '计科');
    const plan = get('.ujn-transfer-row:visible');
    await plan.waitFor();
    assert.equal(await plan.count(), 1);
    assert(await initialControls.evaluate(el => el.isConnected), '同页查询不应重新加载正文');
    assert.match(await plan.textContent(), /2025 春 · 11 人2024 春 · 6 人/);
    await check(page, '转专业往年计划');
    await click('[data-transfer-clear]');
    await click('.reference-meta button');
    assert.equal(await get('.ujn-transfer-school[open]').count(), await get('.ujn-transfer-school').count());
    await click('.reference-meta button');
    assert.equal(await get('.ujn-transfer-school[open]').count(), 0);
    await transferInput.fill('计科');
    await plan.locator('a').first().click();
    const major = get('h3[data-history-major="2025"]').filter({ hasText: '计算机科学与技术' });
    await major.locator('[data-save-section]').waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(id => {
      const top = document.getElementById(id)?.getBoundingClientRect().top;
      return top >= 44 && top < 250;
    }, await major.getAttribute('id'));
    assert(await major.evaluate(el => el.nextElementSibling.textContent.includes('拟接收计划人数')));

    // 拦截公开接口并返回本地样例，整个旅程从不向仓库发布消息。
    const issueRoute = 'https://api.github.com/repos/K-zhaochao/ujn-guide/issues**';
    let apiCalls = 0;
    await page.route(issueRoute, route => {
      assert.equal(route.request().method(), 'GET');
      const url = route.request().url();
      if (++apiCalls === 1) return route.abort();
      const issue = { number: 11, title: '预约时间', body_text: '补充预约规则', labels: ['图书馆'],
        user: { login: 'student' }, comments: 1 };
      const other = { ...issue, number: 12, title: '校历', labels: ['教务'] };
      const json = url.includes('/comments?') ? [{ body_text: '感谢反馈' }]
        : url.includes('state=closed') ? [other] : [{ number: 13, pull_request: {} }, issue, other];
      return route.fulfill({ json, headers: { 'access-control-allow-origin': '*' } });
    });
    await visit('contribute/');
    await get('[data-campus-component=IssueBoard]').waitFor();
    await get('.issue-status button').waitFor();
    await check(page, '留言断线重试和发布入口');
    await click('.issue-status button');
    await get('.gh-issue').first().waitFor();
    assert.equal(await get('.gh-issue').count(), 2);
    await get('#issue-results input').fill('图书馆');
    await get('#issue-results input').blur();
    await get('.gh-issue:visible .thread-actions button').click();
    await get('.gh-reply').waitFor();
    await check(page, '留言筛选与加载回复');
    await get('.issue-tabs button').first().press('End');
    await get('.gh-issue__title').filter({ hasText: '校历' }).waitFor();
    await get('.issue-tabs button').first().click();
    await get('.gh-issue__title').filter({ hasText: '预约' }).waitFor();
    assert.equal(apiCalls, 4);
    await page.unroute(issueRoute);

    await visit('pets/');
    await get('[data-campus-component=PetGallery]').waitFor();
    const petSearch = get('#pet-filter-input');
    const petShot = get('.pet-card:not(.is-hidden) .pet-card__shot');
    const favoritePet = get('.pet-card:not(.is-hidden) .pet-save');
    await petSearch.fill('图书馆学长');
    await petSearch.press('Enter');
    assert.equal(await petShot.count(), 1);
    await petShot.click();
    await get('#pet-viewer').waitFor();
    const photos = await petShot.evaluate(shot => shot.closest('.pet-card').dataset.photos.split('|')
      .map(src => new URL(src, document.baseURI).href));
    const viewerImage = get('#pet-viewer .pet-viewer__img');
    const original = get('#pet-viewer .pet-viewer__original');
    await viewerImage.evaluate(img => img.decode());
    assert.match(await viewerImage.getAttribute('src'), /\/pet-previews\//);
    assert.equal(await original.evaluate(link => link.href), photos[0]);
    await page.keyboard.press('ArrowRight');
    await get('.pet-viewer__img[alt*="2/7"]').waitFor();
    await viewerImage.evaluate(img => img.decode());
    assert.equal(await original.evaluate(link => link.href), photos[1]);
    assert(!await page.evaluate(paths => performance.getEntriesByType('resource')
      .some(item => paths.includes(item.name)), photos), '翻页不应触发原图下载');
    await check(page, '相册按需预览和原图入口');
    await page.keyboard.press('Escape');
    assert(await petShot.evaluate(el => el === document.activeElement));
    await favoritePet.click();
    await petSearch.fill('');
    await get('.pet-modes button').last().click();
    assert.equal(await petShot.count(), 1);
    await check(page, '图鉴筛选、相册翻页和收藏');
    await get('.pet-card:not(.is-hidden) .pet-card__plate').click();
    await get('.pet-photos').waitFor();
    assert.equal(await get('.pet-photos a.glightbox').count(), 7);
    await page.goBack();
    await get('[data-campus-component=PetGallery]').waitFor();
    await favoritePet.click();
    await click('#pet-filter-count button');
    assert((await petShot.count()) > 1);

    await visit('clubs/');
    await get('[data-campus-component=ClubFinder]').waitFor();
    const clubQuery = get('.club-finder input');
    await clubQuery.fill('耕耘创业者协会');
    await clubQuery.blur();
    const results = get('.club-matches li');
    assert.equal(await results.count(), 1);
    assert.equal(await results.locator('a').count(), 2);
    await click('.club-bookmark');
    await get('.club-bookmark[aria-pressed=true]').waitFor();
    await check(page, '跨校区的同名社团与收藏');
    await click('.club-campus button:has-text("舜耕校区")');
    assert.match(await results.first().textContent(), /科技创新类/);
    assert.equal(await results.locator('a').count(), 1);
    await click('.club-matches a');
    await get('li[id^=entry-][aria-current=location]').waitFor();
    assert.match(await get('li[aria-current=location]').first().textContent(), /耕耘创业者协会/);
    await page.goBack();
    await clubQuery.waitFor();
    assert.equal(await clubQuery.inputValue(), '耕耘创业者协会');
    assert.equal(await results.locator('a').count(), 1);
    assert.match(await results.first().textContent(), /科技创新类/);
    await click('.club-matches a');
    await get('li[id^=entry-][aria-current=location]').waitFor();
    await click('[data-open-saved]:visible');
    await click('#ujn-saved a:has-text("耕耘")');
    await get('.club-matches li.selected').waitFor();
    assert.equal(await results.locator('a').count(), 2);
    assert.equal(await get('.club-matches').evaluate(el => getComputedStyle(el).display), 'grid');
    await click('.club-bookmark');
    await get('.club-bookmark[aria-pressed=false]').waitFor();

    await visit('');
    await get('.ujn-agenda-strip').waitFor();
    await page.keyboard.press('Control+k');
    await get('#pagefind-search-input').fill('绩点');
    const section = get('.campus-result-sections a').filter({ hasText: '绩点换算表' }).first();
    await section.waitFor();
    await check(page, '搜索结果中的章节');
    const anchor = await section.evaluate(link => link.hash.slice(1));
    await section.click();
    await get('[data-open-reader]').waitFor();
    await page.waitForFunction(id => {
      const y = document.getElementById(id)?.getBoundingClientRect().top;
      return y > 42 && y < 230;
    }, anchor);
    await click('[data-open-reader]');
    await click('.read-choice label:nth-of-type(3)');
    await click('.read-choice [aria-label="正文字体"] label:nth-of-type(2)');
    await click('.read-choice .el-switch');
    await check(page, '长文阅读设置');
    await click('.read-confirm .el-button--primary');
    await get('[data-read-size=larger][data-read-loose][data-read-kai]').waitFor();
    await click('[data-save-page]');
    await click('[data-open-saved]:visible');
    await get('#ujn-saved input').fill('成绩规则');
    await click('#ujn-saved li button');
    await get('[data-undo-saved]').waitFor();
    await check(page, '收藏移除与撤销');
    await click('[data-undo-saved]');
    assert.match(await get('#ujn-saved li a').first().textContent(), /成绩规则/);
    await page.keyboard.press('Escape');
    await click('[data-save-page]');
    const conversion = get('table[data-table-view=grades]');
    await conversion.waitFor();
    assert(await conversion.evaluate(table => {
      const region = table.closest('.md-typeset__scrollwrap');
      return region.scrollWidth <= region.clientWidth + 1;
    }));
    await click('.table-grades button:has-text("五级制")');
    assert.equal(await conversion.locator('tbody tr:visible').count(), 5);
    assert.equal(await conversion.locator('td:visible').last().innerText(), '0');
    await check(page, '按记分制看绩点');
    await visit('green-book/scholarship/honor-award/');
    const awards = get('table[data-table-view]').first();
    await awards.waitFor();
    assert.equal(await awards.getAttribute('data-table-view'), mobile ? 'list' : 'grid');
    const allLinks = await get('table[data-table-view] a').evaluateAll(nodes => nodes.map(link => link.href));
    assert(allLinks.length >= 41);
    await click('.table-toolbar > button');
    const filterAward = get('.table-query input').first();
    await filterAward.fill('国家 １０月');
    assert.equal(await awards.locator('tbody tr:visible').count(), 2);
    await filterAward.fill('宋健');
    const awardURL = page.url();
    await filterAward.press('Enter');
    assert.equal(page.url(), awardURL, '首次回车应聚焦结果，不应直接跳到政策原文');
    assert.match(await get('table[data-table-view] a:focus').textContent(), /宋健/);
    await page.keyboard.press('Enter');
    await get('.ujn-page h1:has-text("宋健")').waitFor();
    await page.goBack();
    await filterAward.waitFor();
    assert.equal(await filterAward.inputValue(), '宋健');
    assert.equal(await awards.locator('tbody tr:visible').count(), 1);
    await check(page, '从政策原文返回筛选结果');
    await filterAward.press('Escape');
    await click('.table-view button:last-child');
    assert.equal(await awards.locator('tbody tr:visible').count(), 7);
    assert.deepEqual(await get('table[data-table-view] a').evaluateAll(nodes => nodes.map(link => link.href)), allLinks);
    for (const [path, query, expected] of [
      ['green-book/', '保研', '推免保送'], ['rules/', '体测', '体质健康'],
      ['site-guide/main-campus/', '十教', '10教学楼'], ['site-guide/shungeng-campus/', '六餐', '食堂'],
    ]) {
      await visit(path);
      const field = get('[data-campus-component=TopicIndex] input');
      await field.waitFor();
      const cards = get('.ujn-page :is(.ujn-topics, .ujn-place-list) li:visible a');
      const before = await cards.evaluateAll(rows => rows.map(row => row.href));
      await field.fill(query);
      await field.press('Enter');
      assert.equal(await cards.count(), 1);
      assert((await cards.textContent()).replace(/\s/g, '').includes(expected));
      await check(page, '分类查找 · ' + query);
      if (mobile && (path === 'rules/' || path === 'green-book/')) {
        await cards.click();
        await page.waitForURL(url => url.pathname !== new URL(path, base).pathname);
        await click('a[data-list-return]:visible');
        await field.waitFor();
        assert.equal(await field.inputValue(), query);
        assert.equal(await cards.count(), 1);
      }
      await click('.topic-feedback .el-button');
      assert.deepEqual(await cards.evaluateAll(rows => rows.map(row => row.href)), before);
    }

    await visit('phone-book/organizations/');
    const directory = get('[data-campus-component=DirectoryFilter] input');
    await directory.fill('校园卡');
    await directory.press('Enter');
    const groups = get('.ujn-page > h2:visible');
    assert(await groups.count() > 0);
    await check(page, '查找校园卡电话');
    if (mobile) {
      await click('[data-open-outline]');
      assert.equal(await get('#page-outline nav a').count(), await groups.count());
      await page.keyboard.press('Escape');
    }
    await click('.directory-filter button.el-button');
    assert.equal(await get('.ujn-page tbody tr[hidden]').count(), 0);
    await directory.press('Enter');
    if (mobile) {
      await click('[data-open-outline]');
      const find = get('#page-outline input');
      await find.fill('教务');
      await check(page, '手机章节目录');
      const hash = await get('#page-outline nav a').first().evaluate(a => a.hash);
      await find.press('Enter');
      await page.waitForURL(url => url.hash === hash);
      await get(hash + ' + details[open]').waitFor();
    }
    await visit('changelog/');
    await checkUpdates(page);
    if (mobile) {
      await visit('tools/offline/');
      await get('[data-campus-component=OfflinePanel] [data-pack-save]').waitFor();
      assert.equal(await get('[data-pack-size] dd').count(), 3);
      const invitation = await page.evaluate(async () => {
        // 只触发本轮构造的邀请，不唤起系统安装窗口。
        const event = new Event('beforeinstallprompt', { cancelable: true });
        let calls = 0;
        event.prompt = async () => { calls++; };
        event.userChoice = Promise.resolve({ outcome: 'dismissed' });
        window.dispatchEvent(event);
        await Promise.resolve();
        const previous = calls;
        document.querySelector('[data-install-app]')?.click();
        return [event.defaultPrevented, previous, calls];
      });
      assert.deepEqual(invitation, [true, 0, 1]);
      await get('.install-message:has-text("已取消")').waitFor();
      assert.equal(await get('.pack-manual').getAttribute('href'), '#' + await get('[data-install-guide]').getAttribute('id'));
      assert(await page.evaluate(async () => !navigator.serviceWorker.controller && !(await caches.keys()).length));
      await check(page, '主屏幕安装入口');
      await click('[data-pack-save]');
      await get('[data-pack-remove]').waitFor({ timeout: 60000 });
      await check(page, '离线包');
      await page.close();
      if (server) server.disconnect(true);
      else await context.setOffline(true);
      page = await context.newPage();
      assert((await visit('')).fromServiceWorker(), '断网后未命中离线包');
      await get('.ujn-connectivity').waitFor();
      await get('.ujn-home-quick [data-quick=seat]').waitFor();
      await get('[data-campus-component=DayAgenda]').waitFor();
      await page.waitForFunction(() => [...document.querySelectorAll('.ujn-home-quick use')].filter(node => node.getBBox().width > 0).length === 8);
      await page.keyboard.press('Control+k');
      await get('#pagefind-search-input').fill('图书馆');
      await get('.md-search-result__item article').first().waitFor();
      await get('.campus-result-sections a').first().waitFor();
      assert((await visit('green-book/academic/score-rules/')).fromServiceWorker());
      await get('[data-read-size=larger][data-read-loose][data-read-kai]').waitFor();
      await click('[data-open-reader]');
      await click('.read-confirm .is-text');
      await click('.read-confirm .el-button--primary');
      assert.equal(await get('[data-read-size]').count(), 0);
      assert((await visit('changelog/')).fromServiceWorker());
      await checkUpdates(page, true);
      assert((await visit('school-calendar/#date-2027-07-05')).fromServiceWorker());
      await get('[data-campus-component=SchoolCalendar] [data-jump-month]').waitFor();
      assert.match(await get('.school-event').textContent(), /暑期学校/);
      assert.equal(await get('.date-cell.is-exam').count(), 4);
      await click('.ujn-page--calendar details:has([data-ujn-diagram]) > summary');
      await page.waitForFunction(() => typeof window.GLightbox === 'function');
      await click('.ujn-page--calendar a[data-ujn-diagram]');
      await page.waitForFunction(() => document.querySelector('.gslide.current img')?.naturalWidth >= 1000);
      await check(page, '断网展开并放大秋季校历原图');
      await page.keyboard.press('Escape');
      await get('.glightbox-container').waitFor({ state: 'detached' });
      assert((await visit('site-guide/')).fromServiceWorker());
      const firstPlace = get('[data-place-directory] .place-open img').first();
      await firstPlace.scrollIntoViewIfNeeded();
      await firstPlace.evaluate(image => image.decode());
      assert.equal(await firstPlace.evaluate(image => image.naturalWidth), 176);
      await click('.finder-scopes [data-scope="主校区"]');
      const thumbnail = get('.finder-place img').first();
      await thumbnail.waitFor();
      await thumbnail.scrollIntoViewIfNeeded();
      await thumbnail.evaluate(image => image.decode());
      assert.equal(await thumbnail.evaluate(image => image.naturalWidth), 176);
      await check(page, '断网查看地点实拍小图');
      assert((await visit('site-guide/main-campus/teaching-2/')).fromServiceWorker());
      await click('details:has([data-ujn-map]) > summary');
      await get('.place-scroll [data-point="main-t2"]').waitFor();
      await get('.place-scroll img').evaluate(image => image.decode());
      await check(page, '断网展开教学楼地图');
      assert((await visit('tools/support/#repair')).fromServiceWorker());
      await get('[data-support-ready] #repair .ujn-copy-phone').waitFor();
      assert.equal(await get('[data-draft-place]').inputValue(), '');
      assert.equal(await get('#repair a[href^="tel:"]').getAttribute('href'), 'tel:053182769000');
      assert((await visit('tools/study/#main')).fromServiceWorker());
      await get('[data-ujn-study][data-study-mounted]').waitFor();
      await click('[data-study-days] button:nth-child(2)');
      assert.match(await get('[data-study-target]').textContent(), /主校区图书馆/);
      assert.match(await get('[data-study-summary]').textContent(), /已避开/);
      assert.equal(await get('[data-study-start] option[value="1140"]').count(), 0);
      await page.keyboard.press('Control+k');
      await get('#pagefind-search-input').fill('索书号 I247.5');
      await click('.ujn-search-direct a[href$="/library-shelves/#shelf-607"]');
      await get('[data-shelf="607"][aria-current=location]').waitFor();
      await get('[data-shelf-query]').fill('五楼东');
      await get('[data-shelf="501"][aria-current=location]').waitFor();
      await page.keyboard.press('Control+k');
      await get('#pagefind-search-input').fill('舜耕羽毛球社');
      await click('.ujn-search-direct a[href*="/clubs/#club-"]');
      await get('.club-matches li.selected').waitFor();
      assert.match(await get('.club-matches li.selected').textContent(), /炫羽羽毛球协会/);
      assert((await visit('green-book/academic/curriculum/')).fromServiceWorker());
      await get('[data-program-search] input').fill('特教 3+2');
      await get('.ujn-program-result').waitFor();
      assert.match(await get('.ujn-program-result').textContent(), /本科阶段 56.5 学分/);
      assert((await visit('green-book/major-transfer/guide/')).fromServiceWorker());
      await get('[data-transfer-controls] input').fill('人工智能');
      await get('.ujn-transfer-row:visible').waitFor();
      assert.match(await get('.ujn-transfer-row:visible').textContent(), /2024 春 · 未收录/);
      assert((await visit('green-book/scholarship/zongce-calculator/')).fromServiceWorker());
      await importGrades(page, true);
      assert.equal(await get('[data-zc-total]').textContent(), '2.7750');
      await check(page, '综测计算器带入成绩单结果');
      assert((await visit('tools/timetable/#day-' + date)).fromServiceWorker());
      await get('.plan-map').waitFor();
      await click('.plan-find-room');
      await selectedRoom('302');
      await click('[data-close-room]');
      await click('[data-download]');
      await get('[data-export-dialog][open]').waitFor();
      await get('.cal-download [name=location]').uncheck();
      const privateCalendar = await fileText(page, get('[data-export-apply]'));
      assert(privateCalendar.includes('示例课程'));
      assert(!privateCalendar.includes('LOCATION:') && !privateCalendar.includes('BEGIN:VALARM'));
      await previewWorkbook(page);
      assert((await visit('tools/offline/')).fromServiceWorker());
      if (server) {
        server.disconnect(false);
        await visit('tools/offline/');
        await get('.ujn-connectivity').waitFor({ state: 'hidden' });
      } else await context.setOffline(false);
      await get('[data-pack-remove]').waitFor();
      page.once('dialog', dialog => dialog.accept());
      await click('[data-pack-remove]');
      await get('[data-pack-save]').waitFor();
      assert(await page.evaluate(() => JSON.stringify(localStorage).includes('示例课程')));
    }
    assert.deepEqual(errors, []);
    console.log('通过', width, scheme, '首页设置、搜索、置顶、地图、室内门牌、相册、收藏、调课、导入导出、培养方案、转专业、成绩、清单、备份及无障碍', mobile ? '和换机、离线重启' : '');
  } finally {
    server?.close();
    await context.close();
  }
}

try {
  await journey(390, 'light');
  await journey(1440, 'dark');
} finally {
  await browser.close();
}
