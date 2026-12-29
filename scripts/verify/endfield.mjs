/** 只操作本机已构建站点。真实执行点击、拖动、键盘和即时换页，不连接校外服务。 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright-core';
import { BASE_URL } from './cdp.mjs';

const base = new URL(BASE_URL.replace(/\/?$/, '/'));
assert(['127.0.0.1', 'localhost'].includes(base.hostname), '只在本机验收');
const engine = process.env.UJN_BROWSER || 'chromium';
const executablePath = engine === 'chromium'
  ? [process.env.UJN_CHROME_PATH, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(file => file && existsSync(file))
  : process.env.UJN_BROWSER_PATH;
const browser = await ({ chromium, webkit, firefox })[engine].launch({ executablePath, headless: true });

async function check(width, height, reduce, colorScheme) {
  const mobile = width <= 700;
  const page = await browser.newPage({
    viewport: { width, height }, hasTouch: mobile, isMobile: mobile && engine !== 'firefox',
    locale: 'zh-CN', timezoneId: 'Asia/Shanghai', serviceWorkers: 'block',
    reducedMotion: reduce ? 'reduce' : 'no-preference', colorScheme,
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    if (response.url().startsWith(base.href) && response.status() >= 400) errors.push(response.url());
  });
  await page.route('**/*', r => r.request().url().startsWith(base.href) && r.request().method() === 'GET'
    ? r.continue() : r.abort());
  // 构建产物的 sitemap 指向正式域名，Material 在本机原本会把每个链接当作整页刷新。
  await page.route(new URL('sitemap.xml', base).href, async route => {
    const response = await route.fetch();
    const xml = await response.text();
    await route.fulfill({ response, body: xml.replace(/<loc>https?:\/\/[^/]+\//g, '<loc>' + base.href) });
  });
  await page.clock.setFixedTime(new Date('2026-12-29T10:48:00+08:00'));
  page.setDefaultTimeout(20000);
  // 记录实际播放的动画，不依赖某一帧的像素或执行机器的速度。
  await page.addInitScript(key => {
    if (self !== top) return;
    if (!localStorage.getItem(key)) {
      const rows = [['第一节课', '08:00', '09:45'], ['第二节课', '10:15', '12:00']];
      localStorage.setItem(key, JSON.stringify(rows.map(([title, start, end], i) => ({
        title, start, end, id: 'sample' + i, place: '十教 302', kind: 'course', repeat: 'once', date: '2026-12-29',
      }))));
    }
    window.fieldMotion = [];
    document.addEventListener('animationstart', e => {
      if (e.animationName.startsWith('ujn-field-')) window.fieldMotion.push(e.animationName);
      if (e.target.matches('.ujn-dock') && e.animationName === 'ujn-field-slide') window.fieldMotion.push('dock');
    }, true);
  }, 'ujn:' + base.pathname + ':timetable-v1');
  const get = selector => page.locator(selector).first();
  const open = async (selector, expected) => {
    await get(selector).click();
    const dialog = get(expected + '[open]');
    await dialog.waitFor();
    await dialog.evaluate(d => Promise.all(d.getAnimations().map(a => a.finished.catch(() => {}))));
    await checkBounds(dialog);
    return dialog;
  };
  async function checkBounds(dialog) {
    const box = await dialog.boundingBox();
    assert(box.x >= -1 && box.y >= -1 && box.width <= width + 1 && box.height <= height + 1, '弹窗超出可视区');
    if (mobile) assert(Math.abs(box.y + box.height - height) <= 2, '未贴合屏幕底部');
    assert(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth + 1), '弹窗内容溢出');
    assert(await dialog.evaluate(d => d.contains(document.activeElement)), '打开弹窗后焦点不在窗口内');
  }
  // 无头浏览器没有系统软键盘。模拟可视区变矮，检查输入框和提交操作都在键盘上方。
  async function keyboard(editor) {
    await editor.evaluate(() => {
      const viewport = window.visualViewport;
      Object.defineProperty(viewport, 'height', { configurable: true, value: viewport.height * .6 });
      viewport.dispatchEvent(new Event('resize'));
    });
    try {
      const visible = await editor.evaluate(d => {
        const viewport = window.visualViewport;
        const edge = viewport.height + viewport.offsetTop;
        const box = d.getBoundingClientRect();
        const submit = d.querySelector('.plan-primary').getBoundingClientRect();
        const field = d.querySelector('[name=title]').getBoundingClientRect();
        return Math.abs(box.bottom - edge) < 2 && submit.bottom <= edge + 1 &&
          field.bottom < submit.top && field.top >= d.querySelector('header').getBoundingClientRect().bottom;
      });
      assert(visible, '屏幕键盘遮住了输入框或保存按钮');
    } finally {
      await editor.evaluate(() => {
        delete window.visualViewport.height;
        window.visualViewport.dispatchEvent(new Event('resize'));
      });
    }
    await checkBounds(editor);
    assert.equal(await editor.evaluate(d => d.style.getPropertyValue('--field-keyboard')), '');
  }
  const touch = mobile && engine === 'chromium' ? await page.context().newCDPSession(page) : null;
  async function touchDrag(x, y, dx, dy) {
    const send = (type, part) => touch.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx * part, y: y + dy * part, id: 1 }],
    });
    await send('touchStart', 0);
    for (let i = 1; i <= 5; i++) await send('touchMove', i / 5);
    await send('touchEnd');
  }
  async function pull(dialog, delta) {
    const box = await dialog.locator('header h2').boundingBox();
    const x = box.x + box.width / 2, y = box.y + 8;
    if (touch) return touchDrag(x, y, 0, delta);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + delta, { steps: 5 });
    await page.mouse.up();
  }
  async function route(path) {
    await page.goto(new URL(path,base).href, { waitUntil: 'domcontentloaded' });
    await get('.ujn-dock[data-campus-component=MobileDock]').waitFor({ state: 'attached' });
    assert.equal(await get('html').getAttribute('data-ujn-theme'), 'endfield');
  }
  async function fits() {
    if (mobile && width > height) {
      assert(await page.evaluate(() => {
        const dock = document.querySelector('.ujn-dock');
        const box = dock.getBoundingClientRect();
        const page = document.querySelector('.ujn-page').getBoundingClientRect();
        return box.right <= page.left && box.bottom <= innerHeight && [...dock.children].every(item => {
          const rect = item.getBoundingClientRect();
          return rect.height >= 44 && rect.width >= 44 && rect.bottom <= box.bottom;
        });
      }), '横屏导航遮住了页面或触控范围太小');
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),
      '窄屏下出现页面横向滚动');
  }
  try {
    await route('.');
    await fits();
    const settings = await open('[data-open-settings]', '#ujn-settings');
    if (!mobile) {
      const box = await settings.boundingBox();
      assert(box.width < 490 && box.x >= width - 495, '桌面设置没有靠右');
    } else {
      await pull(settings, 21);
      assert(await settings.isVisible(), '短拖动误关了设置');
      await pull(settings, 150);
      await settings.waitFor({ state: 'hidden' });
      const dismissed = await page.evaluate(() => window.fieldMotion.includes('ujn-field-dismiss'));
      assert.equal(dismissed, !reduce, '下拉收尾动画和系统动效偏好不一致');
      assert(await get('[data-open-settings]').evaluate(el => document.activeElement === el));
      await open('[data-open-settings]', '#ujn-settings');
      const reopened = await settings.evaluate(dialog => new Promise(resolve => {
        dialog.addEventListener('close', () => requestAnimationFrame(() => {
          resolve(dialog.open && dialog.hasAttribute('data-field-sheet') && !dialog.hasAttribute('data-field-leaving'));
        }), { once: true });
        dialog.close();
        dialog.showModal();
      }));
      assert(reopened, '快速重开后面板不能拖动');
    }
    for (const theme of ['clock', 'journal', 'agenda', 'sign', 'endfield']) {
      await get('[data-theme-pick=' + theme + ']').click();
      await page.waitForFunction(t => document.documentElement.dataset.ujnTheme === t, theme);
      const props = await page.evaluate(() => [
        getComputedStyle(document.body).getPropertyValue('--field-yellow').trim(),
        document.querySelectorAll('[data-field-sheet],[data-field-slide],[data-field-pulling],[data-field-leaving]').length,
      ]);
      if (theme !== 'endfield') assert.deepEqual(props, ['', 0], '切换到 ' + theme + ' 后有残留');
    }
    await get('#ujn-settings header button').click();
    await get('.ujn-agenda-strip button[aria-pressed=false]').click();
    if (!reduce) await page.waitForFunction(() => window.fieldMotion.includes('ujn-field-slide'));
    else assert.deepEqual(await page.evaluate(() => window.fieldMotion), []);
    await page.waitForFunction(() => !document.querySelector('[data-field-slide]'));
    if (mobile) {
      const saved = await open('.ujn-dock [data-open-saved]', '#ujn-saved');
      await pull(saved, 88);
      await saved.waitFor({ state: 'hidden' });
      await page.evaluate(() => { window.fieldMotion.length = 0; window.sameDocument = true; });
      await get('.ujn-dock a[href*="tools/timetable"]').click();
      await get('.ujn-planner [data-new]').waitFor();
      assert(await page.evaluate(() => window.sameDocument), '未触发即时导航');
      if (!reduce) await page.waitForFunction(() => window.fieldMotion.includes('dock'));
      await page.waitForFunction(() => !document.querySelector('[data-field-slide]'));
      if (reduce) assert.deepEqual(await page.evaluate(() => window.fieldMotion), []);
    } else await route('tools/timetable/');
    await get('[data-campus-component=PlannerPanel]').waitFor();
    await get('.plan-day-entry .field-elapsed span').waitFor();
    assert.equal(await get('.field-break').innerText(), '间隔 30 分钟');
    const fraction = await get('.field-elapsed span').evaluate(el => parseFloat(el.style.width));
    assert(fraction >= 31 && fraction <= 32, '进行中的日程未按起止时间计算');
    const day = get('.plan-dates [aria-pressed=true]');
    await day.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await get('.field-elapsed').waitFor();
    assert(await day.evaluate(el => el === document.activeElement), '键盘切换日期后焦点丢失');
    await page.waitForFunction(() => !document.querySelector('[data-field-slide]'));
    const editor = await open('[data-new]', '.plan-edit');
    const title = editor.locator('[name=title]');
    await title.fill('临时日程');
    if (mobile && height > 480) await keyboard(editor);
    if (mobile) await pull(editor, 130);
    assert.equal(await title.inputValue(), '临时日程');
    assert(await editor.isVisible(), '下拉误关了编辑中的表单');
    await get('[data-cancel]').click();
    const transfer = await open('[data-lexsched]', '.plan-transfer');
    await transfer.locator('[data-use-file]').click();
    await transfer.locator('[data-file-source]').waitFor();
    await transfer.locator('[data-transfer-close]').last().click();
    await transfer.waitFor({ state: 'hidden' });
    if (touch && height > 480) {
      await route('school-calendar/');
      const dates = get('.school-dates');
      await dates.waitFor();
      await dates.evaluate(d => d.scrollIntoView({ block: 'center', behavior: 'instant' }));
      const box = await dates.boundingBox();
      const selected = get('.date-cell[aria-pressed=true] time');
      const original = await selected.getAttribute('datetime');
      for (const dx of [-95, 95]) {
        await touchDrag(box.x + box.width / 2, box.y + box.height / 2, dx, 0);
        await page.waitForFunction(([date, back]) =>
          (document.querySelector('.date-cell[aria-pressed=true] time').dateTime === date) === back, [original, dx > 0]);
      }
    }
    await route('green-book/academic/score-rules/');
    const reader = await open('[data-open-reader]', '.reading-preferences');
    await reader.getByText('特大', { exact: true }).click();
    await reader.locator('.el-switch').click();
    await reader.getByText('应用设置', { exact: true }).click();
    await reader.waitFor({ state: 'hidden' });
    await get('.ujn-page[data-read-size=larger][data-read-loose]').waitFor();
    await fits();
    if (mobile) {
      const outline = await open('[data-open-outline]', '#page-outline');
      await pull(outline, 110);
      await outline.waitFor({ state: 'hidden' });
    }
    await route('green-book/');
    const heading = get('.ujn-topics h2[data-field-count]');
    await heading.waitFor();
    const topic = await heading.textContent();
    const total = await heading.getAttribute('data-field-count');
    await get('.topic-bar input').fill('绩点');
    await page.waitForFunction(text => {
      const node = document.querySelector('.ujn-topics h2[data-field-count]');
      return node.dataset.fieldCount !== text && node.nextElementSibling.querySelector('li:not([data-service-hidden])');
    }, total);
    assert.equal(await heading.textContent(), topic, '计数污染了目录标题');
    await get('.topic-bar input').press('Escape');
    assert.equal(await heading.getAttribute('data-field-count'), total);
    await route('site-guide/main-campus/teaching-2/');
    await get('details:has([data-ujn-map]) > summary').click();
    const scale = get('.place-tools .field-scale');
    await scale.waitFor();
    const initial = await scale.innerText();
    await get('.place-tools [aria-label="放大地图"]').click();
    assert.notEqual(await scale.innerText(), initial);
    await get('.place-tools [aria-label="地图复位"]').click();
    assert.equal(await scale.innerText(), initial);
    await fits();
    assert.deepEqual(errors, []);
    console.log(engine, width, colorScheme, reduce ? '减少动效' : '标准动效', '通过主题隔离、动效、焦点、手势、课表、目录、字号和地图交互');
  } finally { await page.close(); }
}

try {
  await check(390, 844, false, 'light');
  await check(320, 640, true, 'dark');
  await check(667, 375, true, 'light');
  await check(1440, 900, false, 'dark');
} finally { await browser.close(); }
