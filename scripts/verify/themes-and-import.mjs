/**
 * 在本机站点验收主题、设置、教务导入和撤销。全程拦截外站请求，仅使用合成数据。
 * 用法与 student-journey.mjs 一致，UJN_BASE_URL 必须指向本机。
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright-core';
import { BASE_URL } from './cdp.mjs';

const base = new URL(BASE_URL.replace(/\/?$/, '/'));
assert(['localhost', '127.0.0.1'].includes(base.hostname), '只在本机验收');
const url = path => new URL(path, base).href;
const engine = process.env.UJN_BROWSER || 'chromium';
const path = engine === 'chromium'
  ? [process.env.UJN_CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(p => p && existsSync(p))
  : process.env.UJN_BROWSER_PATH;
const browser = await ({ chromium, firefox, webkit })[engine].launch({ headless: true, executablePath: path });
const api = 'https://api.lexsched.yanghx.fun/api/ujn/';
const account = '0000000000', password = 'test-only-password', session = 'test-only-session';
const course = {
  name: '测试课', teacher: '模拟教师', position: '十教 302', day: 2, startSection: 3, endSection: 4, weeks: [1, 3, 7, 17],
};
const headers = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,x-session,cache-control,pragma',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
};
async function run() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: engine !== 'firefox',
    locale: 'zh-CN', timezoneId: 'Asia/Shanghai', colorScheme: 'light', reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const get = selector => page.locator(selector);
  const errors = [], requests = [], covers = [];
  let answer = 'success';
  context.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', entry => {
    if ([account, password, session].some(v => entry.text().includes(v))) errors.push('登录信息出现在日志');
    if (entry.type() === 'error' && /[Cc]ontent [Ss]ecurity|[Ss]andbox/.test(entry.text())) errors.push(entry.text());
  });
  await context.route('**/*', async route => {
    const req = route.request();
    if (req.url().startsWith(url('assets/images/campus-edition-'))) covers.push(req.url());
    if (req.url().startsWith(base.origin + '/') && req.method() === 'GET') return route.continue();
    if (!req.url().startsWith(api)) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    requests.push(req);
    if (answer === 'offline') return route.abort();
    if (req.url() === api + 'login') return route.fulfill({
      headers, status: answer === 'denied' ? 401 : 200,
      json: answer === 'denied' ? { success: false, message: 'do-not-reflect' } : { success: true, session },
    });
    return route.fulfill({ headers, json: { success: true, courses: [course, course], ignored: password } });
  });
  await page.clock.setFixedTime(new Date('2026-12-29T09:50:00+08:00'));
  await page.goto(url(''));
  await get('.ujn-agenda-strip').waitFor();
  await get('html[data-ujn-theme=endfield] .field-map[href$="site-guide/map/"]').waitFor();
  assert.deepEqual(covers, [], '默认主题不应加载隐藏的校刊照片');
  assert.equal(await get('[data-theme-pick=endfield]').getAttribute('aria-pressed'), 'true');
  await page.reload();
  await get('.ujn-agenda-strip').waitFor();
  assert.equal(await get('[data-color-pick=system]').getAttribute('aria-pressed'), 'true');
  await page.emulateMedia({ colorScheme: 'dark' });
  await get('body[data-md-color-scheme=slate]').waitFor();
  await page.emulateMedia({ colorScheme: 'light' });
  await get('body[data-md-color-scheme=default]').waitFor();
  console.log(engine, '通过首次访问、刷新和系统明暗切换');
  await get('.ujn-agenda-strip button').nth(3).click();
  for (const [theme, selector] of Object.entries({
    agenda: '.library-mark', endfield: '.field-map', clock: '.campus-dial', sign: '.inset-label.target', journal: '.edition-line',
  })) {
    await get('[data-open-settings]').click();
    for (const path of ['tools/offline/', 'tools/backup/']) {
      assert.equal(await get('#ujn-settings a[href$="' + path + '"]').count(), 1);
    }
    await get('[data-theme-pick=' + theme + ']').click();
    await get('html[data-ujn-theme=' + theme + '] ' + selector).waitFor({ state: 'attached' });
    const scheme = theme === 'clock' ? 'slate' : 'default';
    assert.equal(await get('body').getAttribute('data-md-color-scheme'), scheme);
    await get('[data-color-pick=dark]').click();
    assert.equal(await get('body').getAttribute('data-md-color-scheme'), 'slate');
    await get('[data-color-pick=light]').click();
    await get('#ujn-settings header button').click();
    assert.equal(await get('.ujn-agenda-strip button').nth(3).getAttribute('aria-pressed'), 'true');
    assert.equal(await get('.field-map').isVisible(), theme === 'endfield', '静态校区地图入口只在终末地显示');
    if (theme === 'sign') {
      // 在另一个页面冷启动，避免干扰当前页面选好的日期。
      const fresh = await context.newPage();
      try {
        covers.length = 0;
        await fresh.goto(url(''));
        await fresh.locator('.inset-label.target').waitFor();
        assert.deepEqual(covers, [], '路标主题不应下载隐藏的校刊实景');
      } finally {
        await fresh.close();
      }
      await get('.inset-switch').click();
      await get('.inset-label.target[href$="#shungeng-library"]').waitFor();
      // 地图底图加载失败时仍可打开刚选中的校区，保留足够大的触区。
      await get('.map-inset > img').dispatchEvent('error');
      const fallback = get('.inset-fallback[href$="#shungeng-library"]');
      await fallback.waitFor();
      assert.match(await fallback.innerText(), /舜耕/);
      assert((await fallback.boundingBox()).height >= 44);
    }
    if (theme === 'journal') {
      await get('.edition-line button').last().click();
      await get('.edition-image[href$="#main-south-track"]').waitFor();
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
  }
  covers.length = 0;
  await page.reload();
  await get('.edition-line').waitFor();
  const selected = await get('.edition-image img').evaluate(async image => {
    await image.decode();
    return image.currentSrc;
  });
  assert.deepEqual(covers, [selected], '校刊首屏只下载一张适合当前宽度的照片');
  assert.equal(await get('[data-theme-pick=journal]').getAttribute('aria-pressed'), 'true');
  assert.equal(await get('[data-color-pick=light]').getAttribute('aria-pressed'), 'true');
  console.log(engine, '通过五主题、跨主题保留日期、校区与照片切换、持久化');
  await get('[data-open-settings]').click();
  await get('#ujn-settings a[href$="tools/offline/"]').click();
  await get('[data-campus-component=OfflinePanel]').waitFor();
  await get('[data-open-settings]').click();
  await get('#ujn-settings a[href$="tools/backup/"]').click();
  await get('[data-campus-component=BackupPanel]').waitFor();
  await get('[data-ujn-backup] input[value=appearance]').waitFor({ state: 'attached' });
  await get('[data-open-settings]').click();
  await get('[data-theme-pick=agenda]').click();
  await get('#ujn-settings header button').click();
  await get('[data-ujn-backup]').getByText(/清爽日程/).waitFor();
  await get('.ujn-dock a').first().click();
  await get('.library-mark').waitFor();
  await get('.ujn-dock a[href$="tools/"]').click();
  await get('.service-save').first().click();
  assert.equal(await get('.service-save').first().getAttribute('aria-pressed'), 'true');
  await get('.service-save').first().click();
  assert.equal(await get('.service-save').first().getAttribute('aria-pressed'), 'false');
  await get('.ujn-dock a').first().click();
  console.log(engine, '通过离线与备份入口、同页更新主题备份和收藏工具');
  await get('.ujn-agenda-actions a[href$="#lexsched"]').click();
  const dialog = get('[data-transfer-dialog][open]');
  await dialog.waitFor();
  assert.equal(await get('[data-method=lexsched]').getAttribute('aria-pressed'), 'true');
  assert.equal(await get('[data-lexsched-login] iframe').count(), 0);
  await get('[data-import-term]').selectOption('2027-07-05');
  assert(await get('[data-lexsched-consent]').isDisabled());
  await get('[data-import-term]').selectOption('2026-09-07');
  await get('[data-lexsched-consent]').click();
  const frame = page.frameLocator('[data-lexsched-login] iframe');
  const submit = async () => {
    await frame.locator('#account').fill(account);
    await frame.locator('#secret').fill(password);
    await frame.locator('#fetch').click();
  };
  await frame.locator('#account').waitFor().catch(error => { console.error(errors); throw error; });
  assert.equal(requests.length, 0);
  assert.equal(await frame.locator('body').evaluate(() => self.origin), 'null');
  assert(await frame.locator('body').evaluate(() => {
    try { void localStorage.length; return false; }
    catch (error) { return error.name === 'SecurityError'; }
  }));
  assert.equal(await get('[data-lexsched-login] iframe').getAttribute('sandbox'), 'allow-scripts');
  // 另一标签页更新偏好时，表单原地换色，不应重新加载或发送登录请求。
  await frame.locator('#account').fill(account);
  const settings = await context.newPage();
  try {
    await settings.goto(url(''));
    await settings.locator('[data-open-settings]').click();
    for (const theme of ['clock', 'agenda']) {
      await settings.locator('[data-theme-pick=' + theme + ']').click();
      await get('html[data-ujn-theme=' + theme + ']').waitFor({ state: 'attached' });
      const mode = theme === 'clock' ? 'dark' : 'light';
      await settings.locator('[data-color-pick=' + mode + ']').click();
      await frame.locator('body[style*="--mode: ' + mode + '"]').waitFor();
      const colors = await get('[data-lexsched-login]').evaluate(host => ['selected', 'on-selected', 'field']
        .map(name => getComputedStyle(host).getPropertyValue('--ujn-' + name).trim()));
      assert.deepEqual(await frame.locator('body').evaluate(body => ['brand', 'onBrand', 'radius']
        .map(name => body.style.getPropertyValue('--' + name).trim())), colors);
      assert.equal(await frame.locator('#account').inputValue(), account);
    }
  } finally {
    await settings.close();
  }
  assert.equal(requests.length, 0);
  // 切换网络状态后清除输入，不自动重连。网络恢复后无需关闭弹窗。
  await context.setOffline(true);
  await get('[data-lexsched-login] iframe').waitFor({ state: 'detached' });
  assert(await get('[data-lexsched-consent]').isDisabled());
  await context.setOffline(false);
  await get('[data-lexsched-consent]').click();
  assert.equal(await frame.locator('#account').inputValue(), '');
  assert.equal(requests.length, 0);
  answer = 'denied';
  await submit();
  await frame.locator('#error').filter({ hasText: '登录未成功' }).waitFor();
  assert.equal(await frame.locator('#secret').inputValue(), '');
  assert.equal(await frame.locator('#account').inputValue(), '');
  assert(!await frame.locator('body').textContent().then(t => t.includes('do-not-reflect')));
  answer = 'offline';
  await submit();
  await frame.locator('#error').filter({ hasText: '暂时不可用' }).waitFor();
  answer = 'success';
  await submit();
  await get('[data-import-rows] li').waitFor();
  assert.equal(requests.length, 4);
  const [login, schedule] = requests.slice(-2);
  assert.equal(login.url(), api + 'login');
  assert.equal(login.method(), 'POST');
  assert.deepEqual(login.postDataJSON(), { username: account, password });
  assert.equal(schedule.url(), api + 'schedule?xnm=2026&xqm=3');
  assert.equal(schedule.headers()['x-session'], session);
  for (const req of requests) {
    assert(!req.headers().cookie && !req.headers().referer && !req.url().includes(password));
  }
  assert.equal(await get('[data-lexsched-login] iframe').count(), 0);
  const saved = () => page.evaluate(() => localStorage.getItem('ujn:' + (window.UJN_SITE_ROOT || '/') + ':timetable-v1'));
  assert.equal(await saved(), null);
  assert.match(await get('[data-import-rows]').innerText(), /模拟教师/);
  assert.equal(await get('[data-import-rows] li').count(), 1);
  await get('[data-apply]').click();
  await dialog.waitFor({ state: 'hidden' });
  const [item] = JSON.parse(await saved());
  assert.equal(item.title, course.name);
  assert.equal(item.teacher, course.teacher);
  assert.equal(item.start, '10:15');
  assert.deepEqual(item.skip, [5, 9, 11, 13, 15]);
  const storage = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  assert(![password, session, account].some(value => storage.includes(value)));
  await get('[data-undo-import]').click();
  assert.equal(await saved(), null);
  await get('#lexsched').click();
  await get('[data-lexsched-consent]').click();
  await frame.locator('#account').waitFor();
  await get('[data-method=file]').click();
  assert.equal(await get('[data-lexsched-login] iframe').count(), 0);
  await get('[data-paste]').fill(JSON.stringify([course]));
  await get('[data-read]').click();
  await get('[data-import-rows] li').waitFor();
  await get('[data-transfer-close]').last().click();
  assert.equal(await saved(), null);
  assert.equal(requests.length, 4);
  assert.deepEqual(errors, []);
  console.log(engine, '通过模拟登录、失败恢复、隔离、预览去重、确认、撤销和离线 JSON');
  await context.close();
}
try { await run(); } finally { await browser.close(); }
