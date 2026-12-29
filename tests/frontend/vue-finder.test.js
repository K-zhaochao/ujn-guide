import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { mountFinder } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';
let finder;

const pages = [
  ...Array.from({ length: 12 }, (_, i) => ({
    campus: '主校区', url: 'main-campus/teaching-' + (i + 1) + '/', name: '第' + (i + 1) + '教学楼',
    note: '教学', sections: [], photos: { '': 'a'.repeat(32) },
    points: [{ name: '第' + (i + 1) + '教学楼', id: 'main-t' + (i + 1), group: '教学' }],
  })),
  { campus: '主校区', name: '校门', url: 'main-campus/gates/', note: '', sections: [['东门', 'east'], ['西门', 'west']],
    photos: { '': 'b'.repeat(32), east: 'c'.repeat(32), west: '../west.webp' },
    points: ['east', 'west'].map((section, i) => ({ id: 'main-' + section, section, group: '生活', name: i ? '西门' : '东门' })) },
  { campus: '舜耕校区', name: '食堂', url: 'shungeng-campus/food/', note: '', sections: [],
    points: [{ name: '第六食堂', id: 'shungeng-food', group: '餐饮' }] },
];
const groups = [
  { name: '文学院', url: 'colleges/#_1', rows: [
    ['教学管理办公室', ['0531-88881111'], 'office-012345abcdef'], ['副院长室', ['0531-88882222']],
    ['副院长室', ['0531-88883333']], ['短号', ['66666']], ['待核对', ['0531-1234567']],
    ['科研、学工', ['0531-88885555', '0531-88886666']],
  ] },
  { name: '教务处', url: 'organizations/#_2', rows: [
    ['学籍管理科', ['0531-88880000']], ['教学运行科', ['0531-88884444'], 'office-123456abcdef'],
  ] },
  { name: '信息管理处', url: 'organizations/#_3', rows: [
    ['校园卡', ['0531-89736033（东）', '0531-89736009（西）'], 'office-aabbccddeeff'],
  ] },
];
const get = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const input = () => get('.campus-finder input');
const update = async () => { await nextTick(); await new Promise(resolve => setTimeout(resolve, 0)); };
const click = async selector => { get(selector).click(); await update(); };
async function type(value) {
  input().focus();
  input().value = value;
  input().dispatchEvent(new Event('input', { bubbles: true }));
  await update();
}
function press(key, isComposing = false) {
  return input().dispatchEvent(new KeyboardEvent('keydown', { key, isComposing, cancelable: true, bubbles: true }));
}
function article(path) {
  document.body.innerHTML = '<article class="ujn-page">' + readFileSync('docs/' + path + '/index.md', 'utf8') + '</article>';
  return get('.ujn-page');
}
async function open(path = 'site-guide', overrides = {}) {
  const page = article(path);
  const host = get('[data-ujn-finder]');
  const source = { ...finder.finderSource(host), ...overrides };
  expect(await mountFinder(page, host, { finderSource: () => source })).toBe(true);
  await update();
  expect(host.hidden).toBe(false);
  expect(host.dataset.campusComponent).toBe('CampusFinder');
  expect(host.getAttribute('role')).toBe('search');
  expect(await mountFinder(page, host, finder)).toBe(false);
  return { host, source };
}

beforeAll(() => window.eval(readFileSync('docs/javascripts/directory.js', 'utf8')));
beforeEach(async () => {
  // 每种进入方式都有自己的首次索引请求，避免测试顺序复用缓存。
  vi.resetModules();
  finder = await import('../../docs/javascripts/finder.js');
  vi.stubGlobal('scrollBy', vi.fn());
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn(async url => ({ ok: true, json: async () => url.includes('/phone-book/') ? groups : pages })));
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('Vue 地点通', () => {
  it('全部直接显示两个校区，检索或切换校区时只保留当前结果，清除和断网能还原卡片', async () => {
    const page = article('site-guide');
    const cards = get('[data-place-directory]');
    cards.innerHTML = '<a class="place-open" href="main-campus/teaching-1/">主校区</a>' +
      '<a class="place-open" href="shungeng-campus/library/">舜耕校区</a>';
    const first = get('.place-open');
    expect(await mountFinder(page, get('[data-ujn-finder]'), finder)).toBe(true);
    await update();
    expect(cards.hidden).toBe(false);
    expect(get('.finder-info').textContent).toContain('共 2 处地点');
    expect(fetch).not.toHaveBeenCalled();
    input().focus();
    press('Enter');
    expect(document.activeElement).toBe(first);
    fetch.mockRejectedValueOnce(new Error('offline'));
    await click('[data-scope="舜耕校区"]');
    expect(cards.hidden).toBe(false);
    expect(get('.finder-retry')).toBeTruthy();
    await click('.finder-retry button');
    expect(cards.hidden).toBe(true);
    expect(get('.finder-place')).toBeTruthy();
    await click('[data-scope=""]');
    expect(cards.hidden).toBe(false);
    await type('十教');
    expect(cards.hidden).toBe(true);
    await click('[data-clear]');
    expect(cards.hidden).toBe(false);
    expect(get('.place-open')).toBe(first);
    expect(get('.finder-place')).toBeNull();
    expect(get('[data-finder-browse]').hidden).toBe(true);
  });

  it('横滑、按方向键和点击共用校区选项，不拦截纵向、捏合和边缘手势', async () => {
    await open();
    const selected = () => get('.finder-scopes [aria-pressed=true]');
    const bar = get('.finder-scopes');
    const initial = history.length;
    async function swipe(from, to, y = 100, fingers = 1) {
      const point = { clientX: from, clientY: 100 };
      bar.dispatchEvent(Object.assign(new Event('touchstart'), { touches: Array(fingers).fill(point) }));
      bar.dispatchEvent(Object.assign(new Event('touchend'), {
        changedTouches: [{ clientX: to, clientY: y }], touches: [],
      }));
      await update();
    }
    await swipe(210, 65);
    expect(selected().textContent).toBe('主校区');
    await swipe(10, 180);
    await swipe(170, 80, 224);
    await swipe(170, 80, 100, 2);
    expect(selected().textContent).toBe('主校区');
    selected().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await update();
    expect(selected().textContent).toBe('舜耕校区');
    expect(document.activeElement).toBe(selected());
    await swipe(220, 100);
    expect(selected().textContent).toBe('舜耕校区');
    expect(history.length).toBe(initial);
  });

  it('从手机菜单打开校区及原地切换时保留直达网址，不生成多余的历史条目', async () => {
    const url = location.href;
    try {
      history.replaceState({}, '', '#shungeng-campus');
      await open();
      expect(get('.finder-scopes [aria-pressed=true]').textContent).toBe('舜耕校区');
      await click('[data-scope="主校区"]');
      expect(location.hash).toBe('#main-campus');
      history.replaceState({}, '', '#shungeng-campus');
      window.dispatchEvent(new Event('ujn-fragment'));
      await update();
      expect(get('.finder-place strong').textContent).toBe('第六食堂');
      await click('[data-scope=""]');
      expect(location.hash).toBe('');
    } finally {
      history.replaceState({}, '', url);
    }
  });

  it('切页期间优先使用新生清单选中的学院，挂载后仍响应当页的新选择', async () => {
    const url = location.href;
    try {
      history.replaceState({}, '', '#_3');
      const page = article('phone-book');
      const host = get('[data-ujn-finder]');
      host.dataset.finderFragment = '#colleges';
      expect(await mountFinder(page, host, finder)).toBe(true);
      await update();
      expect(get('.finder-units strong').textContent).toBe('文学院');
      history.replaceState({}, '', '#organizations');
      window.dispatchEvent(new Event('ujn-fragment'));
      await update();
      expect(get('.finder-units strong').textContent).toBe('教务处');
    } finally {
      history.replaceState({}, '', url);
    }
  });

  it('直接浏览校区、继续加载、按类型过滤，实拍和示意图与当前地点对应', async () => {
    await open();
    expect(get('.finder-results')).toBeNull();
    expect(get('[data-finder-browse]').hidden).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
    expect(all('.finder-choices button')).toHaveLength(5);
    await click('[data-scope="主校区"]');
    expect(input().getAttribute('aria-label')).toContain('主校区');
    expect(get('.finder-info').textContent).toContain('14 处地点');
    expect(get('.finder-map-all').hash).toBe('#main');
    expect(all('.finder-place')).toHaveLength(10);
    expect(get('.finder-place img').src).toContain('/assets/place-thumbs/' + 'a'.repeat(32) + '.webp');
    expect(get('.ujn-finder__map').hash).toBe('#main-t1');
    await click('[data-more]');
    expect(all('.finder-place')).toHaveLength(14);
    expect(document.activeElement).toBe(all('.finder-primary')[10]);
    await click('.finder-types button:last-child');
    expect(all('.finder-place')).toHaveLength(2);
    expect(get('.finder-primary').hash).toBe('#east');
    expect(all('.finder-place img')).toHaveLength(1);
    const photo = get('.finder-photo img');
    expect(photo.src).toContain('c'.repeat(32));
    photo.dispatchEvent(new Event('error'));
    expect(photo.hidden).toBe(true);
    await click('.finder-types button:first-child');
    expect(all('.finder-place')).toHaveLength(14);
    await click('[data-scope="舜耕校区"]');
    expect(get('.finder-primary').textContent).toContain('第六食堂');
    expect(get('.ujn-map-card').hash).toBe('#shungeng');
    expect(get('.finder-place img')).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('跨校区搜索、输入法确认、定位门牌、清除和 3D 漫游可以连续完成', async () => {
    await open();
    await click('[data-scope="舜耕校区"]');
    await type('Ｊ１０－３０２');
    expect(get('.finder-info').textContent).toContain('其他校区');
    await click('.finder-retry button');
    expect(get('.finder-primary').hash).toBe('#room-302');
    expect(get('.ujn-finder__map').hash).toBe('#main-t10');
    input().focus();
    expect(press('Enter', true)).toBe(true);
    expect(document.activeElement).toBe(input());
    expect(press('Enter')).toBe(false);
    expect(document.activeElement).toBe(get('.finder-primary'));
    await click('[data-clear]');
    expect(get('.finder-results')).toBeNull();
    await type('3D 视角走济大');
    press('ArrowDown');
    expect(document.activeElement).toBe(get('.ujn-tour'));
    await click('[data-scope="舜耕校区"]');
    input().focus();
    press('Enter');
    expect(document.activeElement).toBe(get('.ujn-map-card'));
    expect(get('.finder-info').textContent).toContain('仅覆盖主校区');
    input().focus();
    press('Escape');
    await update();
    expect(input().value).toBe('');
    expect(get('.finder-place')).not.toBeNull();
    press('Escape');
    await update();
    expect(get('.finder-results')).toBeNull();
  });

  it('忽略迟到的响应，断网后保留搜索词重试，等待结果时按回车也能定位', async () => {
    const old = Promise.withResolvers();
    const fresh = Promise.withResolvers();
    const find = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ items: [], total: 0 });
    await open('site-guide', { find });
    await type('旧');
    await type('新的地点');
    press('Enter');
    fresh.resolve({ items: [{ title: '<img>快递站', campus: '主校区', url: '/site-guide/main-campus/' }], total: 1 });
    await update();
    old.reject(new Error('late'));
    await update();
    expect(document.activeElement).toBe(get('.finder-primary'));
    expect(get('.finder-results img')).toBeNull();
    expect(get('.finder-primary strong').textContent).toBe('<img>快递站');
    await type('未收录的地点');
    expect(get('.finder-retry button').textContent).toBe('重新加载');
    expect(get('[data-finder-browse]').hidden).toBe(false);
    await click('.finder-retry button');
    expect(get('[data-finder-browse]').hidden).toBe(true);
    expect(input().value).toBe('未收录的地点');
    expect(get('.finder-info').textContent).toContain('没有找到');
    expect(find).toHaveBeenCalledTimes(4);
  });

  it('即时导航后恢复原搜索和位置，查询词不进入网址或存储', async () => {
    await open();
    await type('教学楼');
    await click('[data-more]');
    const link = get('.finder-primary');
    link.href = '/site-guide/main-campus/teaching-1/';
    link.addEventListener('click', event => event.preventDefault());
    link.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true, cancelable: true }));
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    expect(sessionStorage.length).toBe(0);
    link.click();
    expect(JSON.stringify([sessionStorage, localStorage, location.href])).not.toContain('教学楼');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await open();
    expect(input().value).toBe('教学楼');
    expect(all('.finder-place')).toHaveLength(12);
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    await open();
    expect(input().value).toBe('');
  });

  it('整页跳转只存公开门牌，未命中的输入不保存', async () => {
    await open();
    await type('Ｊ１０－３０２');
    const link = get('.finder-primary');
    link.href = '/site-guide/main-campus/teaching-10/#room-302';
    link.addEventListener('click', event => event.preventDefault());
    link.click();
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    expect(JSON.stringify(sessionStorage)).toContain('十教 302');
    expect(JSON.stringify(sessionStorage)).not.toContain('Ｊ１０');
    sessionStorage.clear();
    await type('未经核实的词');
    const map = get('.ujn-map-card');
    map.addEventListener('click', event => event.preventDefault());
    map.click();
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    expect(sessionStorage.length).toBe(0);
  });
});

describe('Vue 电话大全', () => {
  it('首次索引断网后重试，恢复常用电话与去重后的置顶按钮', async () => {
    const panel = article('phone-book');
    const root = get('[data-ujn-finder]');
    fetch.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
    expect(await mountFinder(panel, root, finder)).toBe(true);
    await update();
    expect(get('[data-contacts]').hidden).toBe(true);
    await type('学籍管理科');
    await click('.finder-retry button');
    expect(get('.finder-phone [data-pin]')).not.toBeNull();
    await click('[data-clear]');
    expect(get('[data-contacts]').hidden).toBe(false);
    expect(get('.ujn-contact-title').textContent).toContain('学籍管理科');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('按单位查看原始分组，短号和异常号码不会误拨，同名科室不合并', async () => {
    await open('phone-book');
    const emergency = all('#urgent a[href^="tel:"]');
    expect(emergency).toHaveLength(5);
    await click('[data-scope="colleges"]');
    expect(get('.finder-info').textContent).toContain('学院 · 1 个分组 · 6 条记录');
    expect(get('.finder-urgent').hash).toBe('#urgent');
    const title = get('.finder-units .finder-primary');
    await click('.finder-units .finder-primary');
    expect(document.activeElement).toBe(title);
    expect(title.getAttribute('aria-expanded')).toBe('true');
    expect(document.getElementById(title.getAttribute('aria-controls')).hidden).toBe(false);
    const hits = all('.finder-phone');
    expect(hits).toHaveLength(6);
    expect(all('.finder-phone [data-pin]')).toHaveLength(1);
    expect(get('.finder-original').hash).toBe('#office-012345abcdef');
    expect(hits[3].textContent).toContain('66666');
    expect(hits[3].querySelector('.ujn-dial')).toBeNull();
    expect(hits[4].querySelector('.ujn-unverified').textContent).toContain('核实');
    expect(hits[5].textContent).toContain('请先确认');
    await click('.finder-units .finder-primary');
    expect(title.getAttribute('aria-expanded')).toBe('false');
    expect(get('.finder-phone')).toBeNull();
    expect(document.activeElement).toBe(title);
    expect(all('#urgent a[href^="tel:"]')).toEqual(emergency);
  });

  it('短号和校区注释正确，回车只聚焦，置顶内容不包含电话号码', async () => {
    await open('phone-book');
    await click('[data-scope="colleges"]');
    await type('校内 ６６０３３');
    expect(get('.finder-info').textContent).toContain('其他类别');
    await click('.finder-retry button');
    const dial = get('.finder-phone .ujn-dial');
    expect(dial.href).toBe('tel:053189736033');
    expect(dial.textContent).toMatch(/舜耕校区.*66033/);
    expect(get('.finder-phone .ujn-copy-phone').getAttribute('aria-label')).toContain('0531-89736033');
    const listener = vi.fn();
    dial.addEventListener('click', listener);
    input().focus();
    press('Enter');
    expect(document.activeElement).toBe(dial);
    expect(listener).not.toHaveBeenCalled();
    const original = get('.finder-original');
    original.href = '/phone-book/organizations/#office-aabbccddeeff';
    original.addEventListener('click', event => event.preventDefault());
    original.click();
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    expect(sessionStorage.length).toBe(0);
    await type('教学运行科');
    await click('.finder-phone [data-pin]');
    expect(get('.finder-phone [data-pin]').getAttribute('aria-pressed')).toBe('true');
    await click('[data-clear]');
    expect(get('.ujn-contact-title a').hash).toBe('#office-123456abcdef');
    expect(JSON.stringify(localStorage)).toContain('教学运行科');
    expect(JSON.stringify([sessionStorage, localStorage, location.href])).not.toMatch(/66033|0531/);
    await click('.ujn-contact-title [data-pin]');
    expect(get('.ujn-contact-title a').textContent).toBe('学籍管理科');
  });

  it('缺少依赖时保留原控件和原文', async () => {
    const page = article('phone-book');
    const host = get('[data-ujn-finder]');
    const initial = host.innerHTML;
    vi.stubGlobal('UJNDirectory', undefined);
    expect(await mountFinder(page, host, finder)).toBe(false);
    expect(host.innerHTML).toBe(initial);
    expect(get('[data-finder-browse]')).not.toBeNull();
    expect(get('#urgent [data-office="舜耕校区校园110报警电话"]').href).toBe('tel:053182769110');
  });
});
