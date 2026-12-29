import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mount, visibleLabels } from '../../docs/javascripts/campus-map.js';
import { records } from '../../docs/javascripts/personal.js?v=20261226-1';

const map = readFileSync('docs/site-guide/map.md', 'utf8');
const dialog = readFileSync('overrides/partials/saved.html', 'utf8');
const get = selector => document.querySelector(selector);
const current = () => get('[data-map-current]').textContent;
const entries = [
  { campus: '主校区', url: 'main-campus/teaching-10/', name: '第10教学楼', note: '', sections: [],
    points: [{ id: 'main-t10', name: '第10教学楼', group: '教学', x: .1, y: .4 }] },
  { campus: '舜耕校区', url: 'shungeng-campus/teaching-buildings/', name: '其他教学楼',
    note: '', sections: [['文史楼 · 继续教育学院', '_2']],
    points: [{ id: 'shungeng-arts', name: '文史楼', section: '_2', group: '教学', x: .4, y: .5 }] },
];

let isBookmark;
beforeAll(async () => {
  history.replaceState({}, '', '/guide/site-guide/map/#shungeng-arts');
  document.body.innerHTML = dialog + '<button data-open-saved></button><div class="ujn-page ujn-page--place">' +
    '<div class="ujn-page-actions"><button data-save-page></button></div><h1>校区地图</h1>' +
    map.slice(map.indexOf('<div')) + '</div>';
  vi.stubGlobal('UJN_SITE_ROOT', '/guide/');
  Object.assign(get('#ujn-saved'), {
    showModal() { this.open = true; },
    close() { this.open = false; },
  });
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => entries })));
  ({ isBookmark } = await import('../../docs/javascripts/saved.js'));
  await mount(get('[data-campus-map]'));
});
afterAll(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/');
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('校区地图与我的收藏', () => {
  it('碰撞优先保留已选地点，允许离得足够远的标记', () => {
    const points = [{ id: 'active', left: 0, top: 0, right: 100, bottom: 34 },
      { id: 'below', left: 70, top: 37, right: 135, bottom: 75 },
      { id: 'far', left: 108, top: 4, right: 165, bottom: 36 }];
    expect([...visibleLabels(points)]).toEqual(['active', 'far']);
    expect(visibleLabels(points, 0).size).toBe(3);
  });

  it('仅接受站内目录和片段，拒绝路径穿越、可执行协议与带查询的链接', () => {
    expect(isBookmark({ path: 'site-guide/map/#shungeng-arts', title: '舜耕文史楼' })).toBe(true);
    for (const path of ['/site-guide/', 'a/../../', 'https://example.org/', '//example.org/', 'javascript:alert(1)',
      'tools/?token=123', 'image.png', 'bad folder/', 'aa/%2e%2e/']) {
      expect(isBookmark({ path, title: '页面' })).toBe(false);
    }
    expect(isBookmark({ path: 'tools/', title: ' ' })).toBe(false);
  });

  it('按真实片段加载、收藏，在同一页切换收藏也会重画地图', async () => {
    expect(current()).toBe('舜耕校区 · 文史楼');
    expect(get('[data-map-detail]').href).toContain('shungeng-campus/teaching-buildings/#_2');
    expect(get('[data-map-detail] span').textContent).toBe('看详情');
    expect(get('[data-map-detail]').getAttribute('aria-label')).toBe('看详情，舜耕校区文史楼');
    get('[data-save-page]').click();
    expect(get('[data-save-page]').getAttribute('aria-pressed')).toBe('true');
    get('[data-campus=main]').click();
    const input = get('[data-campus-map] input');
    input.value = 'J10';
    input.dispatchEvent(new Event('input'));
    expect(current()).toBe('主校区 · 第10教学楼');
    expect(get('[data-map-detail] span').textContent).toBe('找教室');
    expect(location.hash).toBe('#main-t10');
    expect(get('[data-save-page]').getAttribute('aria-pressed')).toBe('false');
    get('[data-save-page]').click();
    get('[data-open-saved]').click();
    expect(get('[data-saved-list] a').textContent).toContain('第10教学楼 · 主校区');
    expect(document.querySelectorAll('[data-saved-list] li')).toHaveLength(2);
    get('#ujn-saved input').value = '文史';
    get('#ujn-saved input').dispatchEvent(new Event('input'));
    expect(document.querySelectorAll('[data-saved-list] li')).toHaveLength(1);
    const result = get('[data-saved-list] a');
    expect(result.href).toContain('/guide/site-guide/map/#shungeng-arts');
    get('#ujn-saved input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(get('#ujn-saved').open).toBe(false);
    get('[data-open-saved]').click();
    get('[data-saved-list] a[href$="#shungeng-arts"]').click();
    expect(get('#ujn-saved').open).toBe(false);
    expect(location.hash).toBe('#shungeng-arts');
    expect(current()).toBe('舜耕校区 · 文史楼');
    expect(input.value).toBe('');
    expect(get('[data-save-page]').getAttribute('aria-pressed')).toBe('true');
    get('[data-save-page]').click();
    get('[data-open-saved]').click();
    get('[data-saved-list] button').click();
    expect(get('[data-saved-list]').childElementCount).toBe(0);
    get('#ujn-saved').close();
    await mount(get('[data-campus-map]'));
    expect(get('.map-groups').childElementCount).toBe(6);
  });

  it('存储损坏或已满时提示并临时保留更改，不影响站点其他数据', () => {
    const custom = records('limited', item => typeof item === 'string');
    localStorage.setItem(custom.name, 'invalid');
    expect(custom.read()).toEqual([]);
    localStorage.setItem(custom.name, '[1, "ok"]');
    expect(custom.read()).toEqual(['ok']);
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('quota'); });
    expect(custom.write(['temporary'])).toBe(false);
    expect(custom.read()).toEqual(['temporary']);
    expect(get('.ujn-notice').textContent).toContain('仅在当前标签页');
    spy.mockRestore();
    expect(custom.write(['restored'])).toBe(true);
    expect(custom.read()).toEqual(['restored']);
  });
});
