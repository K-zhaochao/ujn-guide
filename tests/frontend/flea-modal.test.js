import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const source = readFileSync(require.resolve('../../docs/javascripts/ujn-ui.js'), 'utf8');
let dom, doc, win, subscribers, navigate;
const open = () => {
  doc.querySelector('#market').focus();
  doc.querySelector('#market').click();
};
const key = (selector, value, shiftKey = false) => {
  const node = doc.querySelector(selector);
  node.focus();
  node.dispatchEvent(new win.KeyboardEvent('keydown', { key: value, shiftKey, bubbles: true, cancelable: true }));
};
const isOpen = () => doc.querySelector('#flea-modal-overlay').classList.contains('flea-overlay--open');

beforeEach(async () => {
  subscribers = [];
  dom = new JSDOM('<!doctype html><body><button id="market" data-ujn-modal="flea">Market</button><button id="donate" data-ujn-modal="donate">Donate</button></body>', {
    runScripts: 'outside-only', url: 'https://example.test/ujn-guide/',
  });
  win = dom.window;
  doc = win.document;
  win.document$ = { subscribe: callback => subscribers.push(callback) };
  win.location$ = { subscribe: callback => { navigate = callback; } };
  Object.defineProperty(doc, 'currentScript', { value: { src: 'https://example.test/ujn-guide/javascripts/ujn-ui.js' } });
  const ready = new Promise(resolve => doc.addEventListener('DOMContentLoaded', resolve, { once: true }));
  win.eval(source);
  await ready;
});
afterEach(() => dom.window.close());

describe('即时导航定位', () => {
  it('手机切页时在滚动解锁前传递用户选择的电话分类，不读取途中出现的标题', () => {
    const finder = doc.createElement('div');
    finder.dataset.ujnFinder = 'phone';
    doc.body.append(finder);
    doc.body.setAttribute('data-md-scrolllock', '');
    win.history.pushState(null, '', '/ujn-guide/phone-book/#colleges');
    navigate(new win.URL(win.location.href));
    win.history.replaceState({}, '', '#_3');
    subscribers[0]();
    expect(finder.dataset.finderFragment).toBe('#colleges');
    expect(win.history.length).toBe(2);
  });
  it('无锚点的即时导航不继承上页的目录，保留子路径和查询参数', async () => {
    win.scrollTo = vi.fn();
    const target = '/ujn-guide/tools/?lang=zh';
    win.history.pushState(null, '', target);
    navigate(new win.URL(win.location.href));
    win.history.replaceState({}, '', target + '#_2');
    subscribers[0]();
    await new Promise(resolve => win.setTimeout(resolve, 1));
    expect(win.location.href).toBe('https://example.test' + target);
    expect(win.scrollTo).toHaveBeenCalledWith(0, 0);
    expect(win.history.length).toBe(2);
  });
  it('页面替换前旧目录改写网址，仍能回到校园卡业务部且不新增历史条目', async () => {
    const target = '/ujn-guide/site-guide/main-campus/other/';
    win.history.pushState(null, '', target + '#campus-card-service');
    win.dispatchEvent(new win.PopStateEvent('popstate'));
    win.history.replaceState({ y: 0 }, '', target);
    const anchor = doc.createElement('a');
    anchor.id = 'campus-card-service';
    anchor.scrollIntoView = vi.fn();
    doc.body.append(anchor);
    subscribers[0]();
    await new Promise(resolve => win.setTimeout(resolve, 1));
    expect(win.location.hash).toBe('#campus-card-service');
    expect(win.history.length).toBe(2);
    expect(anchor.scrollIntoView).toHaveBeenCalledOnce();
  });
  it('手机搜索解锁后才定位到宿舍，其他属性变更不重复滚动', async () => {
    win.history.pushState(null, '', '/ujn-guide/site-guide/main-campus/dormitories/#12');
    const heading = doc.createElement('h2');
    heading.id = '12';
    heading.scrollIntoView = vi.fn();
    doc.body.append(heading);
    doc.body.setAttribute('data-md-scrolllock', '');
    subscribers[0]();
    expect(heading.scrollIntoView).not.toHaveBeenCalled();
    doc.body.removeAttribute('data-md-scrolllock');
    await Promise.resolve();
    expect(heading.scrollIntoView).toHaveBeenCalledOnce();
    doc.body.setAttribute('data-md-scrolllock', '');
    doc.body.removeAttribute('data-md-scrolllock');
    await Promise.resolve();
    expect(heading.scrollIntoView).toHaveBeenCalledOnce();
  });
  it('返回长页面保留原位置，即使加载期间旧页面截短了历史坐标', async () => {
    win.scrollTo = vi.fn();
    win.history.replaceState({}, '', '/ujn-guide/site-guide/main-campus/#_4');
    win.dispatchEvent(new win.PopStateEvent('popstate', { state: { y: 2200 } }));
    navigate(new win.URL(win.location.href));
    win.history.replaceState({ y: 850 }, '');
    subscribers[0]();
    await new Promise(resolve => win.setTimeout(resolve, 1));
    expect(win.scrollTo).toHaveBeenCalledWith(0, 2200);
  });
  it.each(['shift', 'rounded', 'anchored', 'scrolled', 'replaced'])('长文异步换字体只修正仍在阅读的锚点 %s', async mode => {
    const heading = doc.createElement('h3');
    heading.id = 'cs';
    heading.scrollIntoView = vi.fn();
    let top = 68;
    heading.getBoundingClientRect = () => ({ top });
    doc.body.append(heading);
    let loaded;
    doc.fonts = { status: 'loading', ready: new Promise(resolve => { loaded = resolve; }) };
    win.history.replaceState({}, '', '/ujn-guide/transfer/#cs');
    subscribers[0]();
    await new Promise(resolve => win.setTimeout(resolve, 1));
    expect(heading.scrollIntoView).toHaveBeenCalledOnce();
    if (mode !== 'anchored') top += 1100;
    if (mode === 'rounded') win.scrollY = 1;
    if (mode === 'scrolled') win.scrollY = 320;
    if (mode === 'replaced') heading.remove();
    loaded();
    await doc.fonts.ready;
    expect(heading.scrollIntoView).toHaveBeenCalledTimes(['shift', 'rounded'].includes(mode) ? 2 : 1);
  });
  it('专业检索处理过的片段不会被延时定位覆盖', async () => {
    doc.body.innerHTML = '<div data-transfer-finder></div>';
    win.scrollTo = vi.fn();
    win.history.replaceState({}, '', '/ujn-guide/guide/#find=CS');
    subscribers[0]();
    win.history.replaceState({}, '', '#plans');
    await new Promise(resolve => win.setTimeout(resolve, 1));
    expect(win.location.hash).toBe('#plans');
    expect(win.scrollTo).not.toHaveBeenCalled();
  });
});

describe('responsive flea-market dialog', () => {
  it('only requests each QR when its panel is opened', () => {
    expect(doc.querySelector('.ujn-overlay')).toBeNull();
    open();
    expect(doc.querySelector('#flea-panel-wechat img').hasAttribute('src')).toBe(true);
    expect(doc.querySelector('#flea-panel-qq img').hasAttribute('src')).toBe(false);
    expect(doc.querySelector('.donate-qrcode').hasAttribute('src')).toBe(false);
    doc.querySelector('.flea-close').click();
    doc.querySelector('#donate').click();
    expect(decodeURI(doc.querySelector('.donate-qrcode').src)).toContain('/ujn-guide/assets/images/收款码/收款码.webp');
    expect(doc.querySelector('#flea-panel-qq img').hasAttribute('src')).toBe(false);
  });

  it('opens an accessible dialog with only the default platform visible', () => {
    open();
    const dialog = doc.querySelector('[role="dialog"]');
    expect(isOpen()).toBe(true);
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(doc.getElementById(dialog.getAttribute('aria-labelledby')).textContent).toBe('校园跳蚤市场');
    expect(doc.querySelector('#flea-panel-wechat').hidden).toBe(false);
    expect(doc.querySelector('#flea-panel-qq').hidden).toBe(true);
    expect(doc.querySelector('#flea-tab-wechat').getAttribute('aria-selected')).toBe('true');
    expect(doc.activeElement).toBe(doc.querySelector('.flea-close'));
  });

  it('switches one panel at a time and preserves assets on project subpaths', () => {
    open();
    doc.querySelector('#flea-tab-qq').click();
    expect(doc.querySelector('#flea-panel-wechat').hidden).toBe(true);
    expect(doc.querySelector('#flea-panel-qq').hidden).toBe(false);
    expect(doc.querySelector('#flea-tab-wechat').tabIndex).toBe(-1);
    expect(doc.querySelector('#flea-tab-qq').tabIndex).toBe(0);
    for (const img of doc.querySelectorAll('.flea-qr-frame img')) {
      expect(decodeURI(img.src)).toMatch(/^https:\/\/example.test\/ujn-guide\/assets\/images\/跳蚤市场\//);
    }
    const link = doc.querySelector('.flea-join');
    expect(link.href).toBe('https://pd.qq.com/s/a41e8nsi6?b=5');
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });

  it('supports arrow, Home and End keys with roving focus', () => {
    open();
    key('#flea-tab-wechat', 'ArrowRight');
    expect(doc.activeElement.id).toBe('flea-tab-qq');
    key('#flea-tab-qq', 'ArrowLeft');
    expect(doc.activeElement.id).toBe('flea-tab-wechat');
    key('#flea-tab-wechat', 'End');
    expect(doc.activeElement.id).toBe('flea-tab-qq');
    key('#flea-tab-qq', 'Home');
    expect(doc.activeElement.id).toBe('flea-tab-wechat');
  });

  it('restores the existing scroll state and opener focus on close', () => {
    doc.body.style.overflow = 'auto';
    open();
    expect(doc.body.style.overflow).toBe('hidden');
    doc.querySelector('.flea-close').click();
    expect(isOpen()).toBe(false);
    expect(doc.body.style.overflow).toBe('auto');
    expect(doc.activeElement.id).toBe('market');
  });

  it('closes with Escape', () => {
    open();
    key('#flea-tab-wechat', 'Escape');
    expect(isOpen()).toBe(false);
    expect(doc.body.style.overflow).toBe('');
    expect(doc.activeElement.id).toBe('market');
  });

  it('closes on the backdrop, but not on clicks inside the dialog', () => {
    open();
    doc.querySelector('.flea-caption').click();
    expect(isOpen()).toBe(true);
    doc.querySelector('#flea-modal-overlay').click();
    expect(isOpen()).toBe(false);
  });

  it('wraps keyboard focus without including hidden panels', () => {
    open();
    key('.flea-close', 'Tab', true);
    expect(doc.activeElement.id).toBe('flea-panel-wechat');
    key('#flea-panel-wechat', 'Tab');
    expect(doc.activeElement.className).toBe('flea-close');
    doc.querySelector('#flea-tab-qq').click();
    key('.flea-close', 'Tab', true);
    expect(doc.activeElement.className).toBe('flea-join');
    key('.flea-join', 'Tab');
    expect(doc.activeElement.className).toBe('flea-close');
  });

  it('resets the platform on reopening and does not overwrite the original overflow', () => {
    doc.body.style.overflow = 'scroll';
    open();
    doc.querySelector('#flea-tab-qq').click();
    doc.querySelector('#market').click();
    doc.querySelector('.flea-close').click();
    expect(doc.body.style.overflow).toBe('scroll');
    open();
    expect(doc.querySelector('#flea-panel-wechat').hidden).toBe(false);
    expect(doc.querySelector('#flea-panel-qq').hidden).toBe(true);
  });

  it('allows native QR long-press interactions', () => {
    open();
    const img = doc.querySelector('#flea-panel-wechat img');
    for (const type of ['pointerdown', 'touchstart', 'contextmenu']) {
      const event = new win.Event(type, { bubbles: true, cancelable: true });
      img.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    }
    expect(img.draggable).toBe(false);
  });

  it('keeps the donation trigger independent and closes on instant navigation', () => {
    doc.querySelector('#donate').click();
    expect(doc.querySelector('#donate-modal-overlay').classList.contains('donate-overlay--open')).toBe(true);
    expect(isOpen()).toBe(false);
    open();
    // The final subscription cleans up the dialog on Material instant navigation.
    subscribers.at(-1)();
    expect(isOpen()).toBe(false);
    expect(doc.body.style.overflow).toBe('');
  });
});
