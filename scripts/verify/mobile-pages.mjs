/**
 * 检查每个发布地址的手机首屏。用新会话，只允许本机站点的 GET 请求。
 * 需要先构建并启动本机静态服务。UJN_BASE_URL 的路径必须与 SITE_URL 一致，含 404。
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { sep } from 'node:path';
import { chromium } from 'playwright-core';
import { BASE_URL } from './cdp.mjs';
import { seedTheme, theme } from './test-theme.mjs';

const base = new URL(BASE_URL.replace(/\/?$/, '/'));
assert(['localhost', '127.0.0.1'].includes(base.hostname), '只允许本机静态站点');
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const executablePath = [process.env.UJN_CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find(file => file && existsSync(file));
const pages = readdirSync(process.env.UJN_SITE_DIR || 'site', { recursive: true })
  .map(file => file.split(sep).join('/')).filter(file => /(^|\/)index\.html$|^404\.html$/.test(file))
  .map(file => file.replace(/index\.html$/, '')).sort();
assert(pages.includes('') && pages.includes('404.html'), '请先运行 npm run build');

async function inspect() {
  await document.fonts.ready;
  const problems = [];
  const body = document.querySelector('.ujn-page');
  if (!body) return ['未渲染正文'];
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) problems.push('整页横向溢出');
  const ids = new Set();
  for (const node of body.querySelectorAll('[id]')) {
    if (ids.has(node.id)) problems.push('重复锚点 #' + node.id);
    ids.add(node.id);
  }
  for (const img of body.querySelectorAll('img')) {
    const source = img.currentSrc || img.src;
    if (img.complete && source.startsWith(location.origin + '/') && !img.naturalWidth) problems.push('图片未加载 ' + source);
    if (img.clientWidth && img.matches('a.glightbox img[width][height]')) {
      const tile = img.closest('.pet-photos > :not(:only-child)');
      const ratio = tile ? 4 / 3 : Number(img.getAttribute('width')) / Number(img.getAttribute('height'));
      if (Math.abs(img.clientWidth / ratio - img.clientHeight) > 4) problems.push('照片比例错误 ' + img.alt);
    }
  }
  for (const item of body.querySelectorAll('button,input[placeholder],select')) {
    if (item.clientWidth && item.scrollWidth > item.clientWidth + 3) {
      problems.push('文字截断 ' + (item.id || item.placeholder || item.textContent.trim().slice(0, 30)));
    }
  }
  // axe 的文字检查不衡量选中块与页面底色的区分程度。日期与楼层还需有清晰的状态。
  const { Color, getContrast } = window.axe.commons.color;
  function color(value) {
    const result = new Color();
    result.parseString(value);
    return result;
  }
  for (const active of body.querySelectorAll(
    '.ujn-agenda-strip [aria-pressed=true] time, .plan-dates [aria-pressed=true], .date-cell[aria-pressed=true], ' +
    '.room-floors [aria-pressed=true], .study-days [aria-pressed=true]'
  )) {
    if (!active.clientWidth) continue;
    const style = getComputedStyle(active);
    const fill = color(style.backgroundColor);
    const paper = color(style.getPropertyValue('--ujn-surface').trim());
    if (fill.alpha !== 1 || getContrast(paper, fill) < 3 || getContrast(fill, color(style.color)) < 4.5) {
      problems.push('选中状态对比度不足 ' + active.textContent.trim().slice(0, 30));
    }
  }
  const result = await window.axe.run(document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
    resultTypes: ['violations'],
  });
  for (const rule of result.violations) {
    for (const node of rule.nodes.slice(0, 3)) problems.push(rule.id + ' ' + node.target.join(' ') + ' ' + node.failureSummary);
  }
  return problems;
}

const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : { channel: 'chrome' }) });
let failures = 0;
try {
  for (const [width, colorScheme] of [[320, 'light'], [390, 'dark']]) {
    const context = await browser.newContext({
      viewport: { width, height: 800 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
      colorScheme, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', serviceWorkers: 'block',
    });
    await seedTheme(context, base);
    await context.route('**/*', route =>
      route.request().url().startsWith(base.href) && route.request().method() === 'GET' ? route.continue() : route.abort());
    const queue = [...pages];
    let checked = 0;
    async function visit() {
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      let problems = [];
      page.on('pageerror', error => problems.push(error.message));
      page.on('response', response => {
        if (response.status() >= 400 && response.url().startsWith(base.href)) {
          problems.push(response.status() + ' ' + response.url());
        }
      });
      while (queue.length) {
        const path = queue.shift();
        problems = [];
        try {
          const response = await page.goto(new URL(path, base).href, { waitUntil: 'domcontentloaded' });
          assert(response.ok(), '读取页面失败');
          await page.locator('.ujn-dock[data-campus-component=MobileDock]').waitFor({ state: 'attached' });
          assert.equal(await page.locator('html').getAttribute('data-ujn-theme'), theme || 'endfield', '实际主题不符');
          const scheme = await page.locator('body').getAttribute('data-md-color-scheme');
          assert.equal(scheme, colorScheme === 'dark' ? 'slate' : 'default', '实际明暗不符');
          await page.addScriptTag({ path: axe });
          problems.push(...await page.evaluate(inspect));
        } catch (error) {
          problems.push(error.message);
        }
        if (problems.length) {
          failures++;
          console.error(width, colorScheme, path || '/', ...problems);
        }
        if (++checked % 25 === 0 || checked === pages.length) console.log(width, colorScheme, checked + '/' + pages.length);
      }
      await page.close();
    }
    await Promise.all(Array.from({ length: 3 }, visit));
    await context.close();
  }
} finally {
  await browser.close();
}
assert.equal(failures, 0, failures + ' 个页面与配色组合存在问题');
console.log('通过 ' + (theme || 'endfield') + ' 主题 ' + pages.length + ' 个页面的浅色、深色手机检查');
