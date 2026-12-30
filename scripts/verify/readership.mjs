/**
 * 本机预览 + 内存 SQLite + 真实 Worker。拦截站外请求，浏览器没有生产写入通路。
 * 在构建后启动本机静态站，按 scripts/verify/README.md 指定 UJN_BASE_URL。
 */
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { chromium } from 'playwright-core';
import worker from '../../workers/readership/worker.mjs';
import { dayAt } from '../../workers/readership/policy.mjs';
import { BASE_URL } from './cdp.mjs';

const base = new URL(BASE_URL.replace(/\/?$/, '/'));
assert(['localhost', '127.0.0.1'].includes(base.hostname));
const url = path => new URL(path, base).href;
const api = 'https://readership.test';
const catalogue = await (await fetch(url('readership.json'), { redirect: 'error' })).json();
const guide = 'green-book/academic/student-id/';
const key = Object.keys(catalogue).find(id => catalogue[id].path === guide);
const places = Object.keys(catalogue).filter(id => catalogue[id].kind === 'place').slice(0, 2);
assert(key && places.length === 2);
// 先读取待测页面，避免即时导航与地点缩略图并发挤满本机静态服务器的连接队列。
const fixtures = new Map();
for (const path of ['', guide, 'site-guide/', catalogue[places[0]].path, 'sitemap.xml']) {
  const href = url(path);
  assert(href.startsWith(base.href));
  const response = await fetch(href, { redirect: 'error' });
  assert(response.ok, path);
  const text = await response.text();
  const body = path === 'sitemap.xml'
    ? text.replace(/<loc>https?:\/\/[^/]+\//g, '<loc>' + base.origin + '/')
    : text.replace(/<meta name="ujn-readership"[^>]*>/,
      '<meta name="ujn-readership" content="' + api + '" data-site="' + base.href + '">');
  fixtures.set(href, { body, contentType: response.headers.get('content-type') });
}
const db = new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../../workers/readership/schema.sql', import.meta.url), 'utf8'));
const limit = () => ({ success: true });
const env = {
  SITE_URL: base.href, READ_LIMIT: { limit }, VOTE_LIMIT: { limit },
  DB: {
    prepare(sql) {
      const query = db.prepare(sql);
      return { bind: (...values) => ({ run: () => query.run(...values), all: () => query.all(...values) }) };
    },
    batch: batch => batch.map(query => ({ results: query.all() })),
  },
};
const views = id => db.prepare('SELECT SUM(total) AS n FROM reading_slots WHERE page=?').get(id).n || 0;
const errors = [];
const browser = await chromium.launch({ executablePath: process.env.UJN_CHROME_PATH });
const out = 'reports/readership';
mkdirSync(out, { recursive: true });
async function open(mobile) {
  const context = await browser.newContext({ isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce',
    locale: 'zh-CN', timezoneId: 'Asia/Shanghai', serviceWorkers: 'block', viewport: { width: mobile ? 390 : 1440, height: 900 } });
  context.setDefaultTimeout(15000);
  await context.route('**/*', async route => {
    const req = route.request();
    const href = req.url();
    if (href.startsWith(api + '/v1/')) {
      const response = await worker.fetch(new Request(href, {
        method: req.method(), body: req.postData(), headers: req.headers(),
      }), env, {});
      if (!response.ok) errors.push([req.method(), href, response.status]);
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers),
        body: await response.text() });
    }
    if (!href.startsWith(base.href) || req.method() !== 'GET') return route.abort();
    return fixtures.has(href) ? route.fulfill(fixtures.get(href)) : route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  return page;
}

async function journey() {
  const page = await open(true);
  await page.goto(url(guide));
  await page.locator('.reading-vote').waitFor();
  assert.equal(await page.locator('[data-reading-count]').textContent(), '');
  await page.waitForTimeout(1800);
  assert.equal(views(key), 1, '浏览器 POST 应写入本地数据库');
  await page.getByRole('button', { name: '有帮助', exact: true }).click();
  await page.getByText('感谢你的反馈', { exact: true }).waitFor();
  assert.equal(db.prepare('SELECT helpful FROM reading_votes WHERE page=?').get(key).helpful, 1);
  await page.reload();
  await page.locator('[data-reading-count] span').waitFor();
  assert.match(await page.locator('[data-reading-count]').textContent(), /1 次/);
  await page.getByText('已提交反馈', { exact: true }).waitFor();
  await page.waitForTimeout(1650);
  assert.equal(views(key), 1);
  await page.goto(base.href);
  await page.locator('.reading-sum').waitFor();
  assert.match(await page.locator('.reading-sum').textContent(), /1 次/);
  assert.equal(await page.locator('[data-reading-top]').isVisible(), false);
  await page.locator('[data-open-settings]').click();
  const toggle = page.locator('.reading-choice button');
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  await toggle.click();
  await page.locator('.reading-sum').waitFor({ state: 'detached' });
  const before = views('home');
  await page.waitForTimeout(1700);
  assert.equal(views('home'), before);
  await page.context().close();
  console.log('本地浏览、反馈写入、重复加载、零值、默认开启和退出通过');
}

async function layouts(mobile) {
  const page = await open(mobile);
  for (const [path, selector] of [['', '.reading-top'], ['site-guide/', '.reading-top'], [guide, '.reading-vote']]) {
    await page.goto(url(path));
    await page.locator(selector).waitFor();
    if (path !== guide) {
      assert.equal(await page.locator('.reading-ranks a').count(), path ? 2 : 3);
      const expected = path ? catalogue[places[0]].path : guide;
      assert.equal(await page.locator('.reading-ranks a').first().getAttribute('href'), url(expected));
    }
    for (const theme of ['endfield', 'agenda', 'journal', 'sign', 'clock']) {
      for (const mode of ['light', 'dark']) {
        await page.evaluate(({ theme, mode, key }) => {
          localStorage.setItem(key, JSON.stringify([{ theme, mode, clockMode: mode }]));
          window.dispatchEvent(new StorageEvent('storage', { key }));
        }, { theme, mode, key: 'ujn:' + base.pathname + ':appearance-v1' });
        await page.locator('html[data-ujn-theme=' + theme + '] body[data-md-color-scheme=' +
          (mode === 'dark' ? 'slate' : 'default') + ']').waitFor();
        for (const width of mobile ? [320, 360, 375, 390, 414, 430, 768] : [1440]) {
          await page.setViewportSize({ width, height: 900 });
          const issues = await page.evaluate(async () => {
            await document.fonts.ready;
            await new Promise(requestAnimationFrame);
            const issues = [];
            if (document.documentElement.scrollWidth > innerWidth + 1) issues.push('横向滚动');
            for (const node of document.querySelectorAll('.reading-ranks a, .reading-hits, .ujn-reading-meta span, .ujn-reading-meta time, .reading-options button, .reading-vote, .reading-sum, .reading-since')) {
              const box = node.getBoundingClientRect();
              if (!box.width || box.left < -1 || box.right > innerWidth + 1 || node.scrollWidth > node.clientWidth + 1 ||
                (node.matches('button,a') && box.height < 44)) issues.push(node.outerHTML.slice(0, 90));
            }
            return issues;
          });
          assert.deepEqual(issues, [], [theme, mode, width, path, ...issues].join(' '));
          if (theme === 'endfield' && [320, 390, 1440].includes(width)) {
            const shots = path === guide ? ['.ujn-reading-meta', '.reading-vote'] : path ? [] : ['.reading-top', '.ujn-site-history'];
            for (const part of shots) await page.locator(part).screenshot({ path: out + '/' + width + '-' + mode + part + '.png' });
          }
        }
      }
    }
    console.log(mobile ? '手机' : '桌面', path || '/', '五套主题和明暗模式通过');
    if (path === 'site-guide/') {
      await page.evaluate(() => { window.readingJourney = true; });
      await page.locator('.reading-ranks a').first().click();
      await page.waitForURL(url(catalogue[places[0]].path));
      await page.locator('.reading-vote').waitFor();
      assert(await page.evaluate(() => window.readingJourney), '应经站内即时导航打开地点');
      const before = views(places[0]);
      await page.waitForTimeout(1750);
      assert.equal(views(places[0]), before + 1);
      await page.goBack();
      await page.locator('.reading-top').waitFor();
    }
  }
  await page.context().close();
}

try {
  await journey();
  const day = dayAt(Date.now());
  for (const [id, views] of [[key, 1286], [places[0], 9], [places[1], 3]]) {
    db.prepare('INSERT OR REPLACE INTO reading_slots VALUES(?,?,?,?,?,?)').run(id, day % 7, day, views, day, views);
  }
  await layouts(true);
  await layouts(false);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  db.close();
}
