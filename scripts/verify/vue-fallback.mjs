// 直接访问、关闭脚本、按需组件加载失败都应能进入内容。只对本机产物发请求。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { BASE_URL } from './cdp.mjs';

const base = new URL(BASE_URL.replace(/\/?$/, '/'));
assert(['localhost', '127.0.0.1'].includes(base.hostname));
const executablePath = [process.env.UJN_CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(file => file && existsSync(file));
const browser = await chromium.launch({
  headless: true, ...(executablePath ? { executablePath } : { channel: 'chrome' }),
});
const checks = [
  ['', '.ujn-home-quick a, .ujn-home-services a'],
  ['tools/', '.ujn-browse a, .ujn-topics a'],
  ['tools/offline/', '.ujn-page a[href*="backup/"], [data-install-guide]'],
  ['changelog/', '[data-change-item] time, [data-change-item] p, .ujn-change__scope a[href]'],
  ['green-book/academic/score-rules/', '.ujn-page > p a, .ujn-page h2[id], .ujn-page table'],
  ['green-book/scholarship/honor-award/', '.ujn-page table, .ujn-page table a[href]'],
  ['green-book/academic/curriculum/', '.ujn-page a[href]:not(.ujn-context a)'],
  ['site-guide/', '[data-finder-browse] a, .ujn-map-entries a'],
  ['phone-book/', '[data-finder-browse] a, #urgent a[href^="tel:"]'],
  ['site-guide/main-campus/teaching-10/', '.ujn-page a.glightbox'],
  ['clubs/', '.ujn-page a[href*="societies/"]'],
  ['school-calendar/', '[data-term-summary] a, .ujn-periods p, .ujn-page details a.glightbox'],
];
const originals = new Map();
try {
  for (const mode of ['static', 'unavailable', 'normal']) {
    const session = await browser.newContext({ javaScriptEnabled: mode !== 'static', reducedMotion: 'reduce' });
    const errors = [];
    try {
      await session.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== base.origin || route.request().method() !== 'GET') return route.abort();
        if (mode === 'unavailable' && url.pathname.includes('/assets/campus-ui/')) return route.abort();
        return route.continue();
      });
      const page = await session.newPage();
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(15000);
      const get = selector => page.locator(selector);
      for (const [path, selector] of checks) {
        const response = await page.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded' });
        assert(response.ok(), path);
        if (mode === 'normal') await get('.md-tabs [data-campus-component=TopNavigation]').waitFor({ state: 'attached' });
        if (mode === 'normal' && selector.includes('.ujn-page table')) await get('.table-reader').first().waitFor();
        if (mode !== 'static' && !path) await get('.ujn-agenda-strip').waitFor();
        const links = await get(selector).evaluateAll(elements => elements.map(node =>
          node.href || node.id || node.textContent.replace(/\s/g, '')).sort());
        assert(links.length > 0, path + ' 原始链接或正文为空');
        if (mode === 'static') originals.set(path, links);
        else for (const original of originals.get(path)) {
          assert(links.includes(original), mode + ' 未保留 ' + original + ' in ' + path);
        }
        if (mode !== 'normal') assert.equal(await get('[data-campus-component]').count(), 0);
        if (path === 'changelog/') {
          const items = get('[data-change-item]');
          const total = await items.count();
          if (mode !== 'static' && total) {
            await get('#ujn-changelog[data-pagination-ready]').waitFor();
            assert.equal(await get('[data-campus-component=UpdateHistory]').count(), mode === 'normal' ? 1 : 0);
            if (await get('.ujn-change-filter').count()) await get('.ujn-change-filter button').last().click();
            const size = Number(await get('#ujn-changelog').getAttribute('data-page-size'));
            assert.equal(await get('[data-change-item]:visible').count(), Math.min(total, size));
            if (total > size) {
              await get('[data-change-pagination] button:has-text("下一页")').click();
              assert(await items.first().isHidden() && await items.nth(size).isVisible());
            }
          } else assert.equal(await get('[data-change-item]:visible').count(), total);
          assert.deepEqual(links, originals.get(path));
        }
        if (mode !== 'static' && path === 'tools/offline/') {
          await get('[data-pack-save]').waitFor();
          assert.equal(await get('[data-campus-component=OfflinePanel]').count(), mode === 'normal' ? 1 : 0);
          assert.match(await get('[data-pack-size]').textContent(), /MiB/);
          assert(await page.evaluate(async () => !(await navigator.serviceWorker.getRegistration())));
        }
        if (mode !== 'static' && selector.includes('data-finder-browse')) {
          const phone = path === 'phone-book/';
          await get('[data-ujn-finder] input').fill(phone ? '校内 66033' : '十教 302');
          const first = get('[data-ujn-finder] ' + (phone ? '.ujn-dial' : 'li a')).first();
          assert.match(await first.getAttribute('href'), phone ? /^tel:053189736033$/ : /teaching-10\/#room-302$/);
          assert.equal(await get('[data-campus-component=CampusFinder]').count(), mode === 'normal' ? 1 : 0);
        }
        if (path === 'school-calendar/') {
          assert.equal(await get('[data-export-dialog]').count(), 1);
          assert.equal(await get('[data-term-summary]').count(), 3);
          if (mode === 'static') assert.equal(await get('[data-term-summary]:visible').count(), 3);
          else {
            await get('[data-jump-week]').waitFor();
            await get('[data-term-switch] button').last().click();
            assert.equal(await get('[data-jump-week] option').count(), 3);
            assert.equal(await get('[data-calendar-mode=month]').count(), mode === 'normal' ? 1 : 0);
          }
        }
        if (mode === 'unavailable' && !path) {
          await get('.ujn-services-nav [aria-controls=ujn-study]').click();
          await get('#ujn-study').waitFor();
          await get('[data-quick-edit]').click();
          await get('.quick-editor[open]').waitFor();
          await page.keyboard.press('Escape');
        }
        if (mode === 'unavailable' && path === 'tools/') {
          await get('[data-save-page]').click();
          await get('[data-save-page][aria-pressed=true]').waitFor();
          await get('[data-open-saved]:visible').first().click();
          assert.match(await get('#ujn-saved li a').first().innerText(), /全部服务/);
          await page.keyboard.press('Escape');
          await page.keyboard.press('Control+k');
          await get('#pagefind-search-input').fill('绩点');
          await get('#pagefind-search-list article').first().waitFor();
        }
      }
      if (mode === 'normal') {
        // 从首页进入全部服务再原路返回。第二次进入时仍要保留组件的栅格和样式。
        await page.goto(base.href, { waitUntil: 'domcontentloaded' });
        for (let visit = 0; visit < 2; visit++) {
          await get('.ujn-home-quick [data-quick=all]').click();
          await get('.service-categories').waitFor();
          assert.equal(await get('.service-categories').evaluate(el => getComputedStyle(el).display),
            'grid', '回到全部服务时仍应加载 Vue 组件样式');
          await get('.ujn-context a').first().click();
          await get('[data-campus-component=DayAgenda]').waitFor();
        }
      }
      assert.deepEqual(errors, []);
      console.log('内容与入口通过', mode, checks.length, '页');
    } finally {
      await session.close();
    }
  }
} finally {
  await browser.close();
}
