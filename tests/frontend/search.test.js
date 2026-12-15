import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const read = path => readFileSync(require.resolve(path), 'utf8');
const template = read('../../overrides/partials/search.html');
const search = read('../../docs/javascripts/search.js');
const tick = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
let win, input, list, meta, lookup;
const more = () => win.document.getElementById('pagefind-search-more');
const titles = () => Array.from(list.querySelectorAll('h1'), title => title.textContent);
const item = title => ({ url: '/guide/' + title, meta: { title }, content: '校园指南' });
const hit = title => ({ data: vi.fn(async () => item(title)) });

function type(query) {
  input.value = query;
  input.dispatchEvent(new win.Event('input', { bubbles: true }));
}

function key(target, key) {
  return target.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

beforeEach(() => {
  vi.useFakeTimers();
  win = new JSDOM(template, { runScripts: 'outside-only', url: 'https://example.test/guide/' }).window;
  Object.assign(win, { setTimeout, clearTimeout });
  lookup = vi.fn(async query => ({ results: [hit(query)] }));
  win.__pagefindReady = true;
  win.__pagefindMod = { search: lookup };
  win.eval(search);
  input = win.document.getElementById('pagefind-search-input');
  list = win.document.getElementById('pagefind-search-list');
  meta = win.document.getElementById('pagefind-search-meta');
});

afterEach(() => {
  win.close();
  vi.useRealTimers();
});

describe('Pagefind 本地搜索', () => {
  it('同名页面通过校区区分，元数据只按文字展示', async () => {
    lookup.mockResolvedValueOnce({ results: ['主校区', '舜耕校区'].map(name => ({
      data: async () => ({ url: '/guide/' + name + '/', meta: { title: '新生入馆指南', section: name + ' · <地点通>' } }),
    })) });
    type('图书馆');
    await tick(250);
    expect(titles()).toEqual(['新生入馆指南', '新生入馆指南']);
    expect(Array.from(list.querySelectorAll('.ujn-search-section'), el => el.textContent))
      .toEqual(['主校区 · <地点通>', '舜耕校区 · <地点通>']);
    expect(list.querySelectorAll('.ujn-search-section > *')).toHaveLength(0);
  });
  it('摘要乱序返回时按排名显示，一次最多读取 10 条，连续点击不会重复取数', async () => {
    const results = Array.from({ length: 21 }, (_, index) => hit(String(index)));
    const slow = Promise.withResolvers();
    results[0].data.mockReturnValueOnce(slow.promise);
    lookup.mockResolvedValueOnce({ results });
    type('项目');
    await tick(250);
    expect(results[9].data).toHaveBeenCalledOnce();
    expect(results[10].data).not.toHaveBeenCalled();
    slow.resolve(item('0'));
    await tick();
    expect(titles()).toEqual(Array.from({ length: 10 }, (_, index) => String(index)));
    expect(meta.textContent).toContain('21');
    const last = list.querySelectorAll('a')[9];
    last.focus();
    key(last, 'ArrowDown');
    expect(win.document.activeElement).toBe(more());
    more().click();
    more().click();
    await tick();
    expect(titles()).toHaveLength(20);
    expect(win.document.activeElement.textContent).toContain('10');
    expect(results[20].data).not.toHaveBeenCalled();
    more().click();
    await tick();
    expect(titles()).toEqual(Array.from({ length: 21 }, (_, index) => String(index)));
    expect(more()).toBeNull();
    for (const result of results) expect(result.data).toHaveBeenCalledOnce();
  });

  it('换词后，即便还在防抖期间，也不能写入旧检索结果', async () => {
    const slow = Promise.withResolvers();
    lookup.mockReturnValueOnce(slow.promise);
    type('快递');
    await tick(250);
    type('校历');
    const stale = hit('快递');
    slow.resolve({ results: [stale] });
    await tick(100);
    expect(stale.data).not.toHaveBeenCalled();
    expect(titles()).toEqual([]);
    await tick(150);
    expect(titles()).toEqual(['校历']);
  });

  it.each(['换词', '清空输入', '重置表单'])('%s 后旧摘要不能混入新结果', async action => {
    const slow = Promise.withResolvers();
    lookup.mockResolvedValueOnce({ results: [{ data: () => slow.promise }] });
    type('快递');
    await tick(250);
    if (action === '重置表单') input.form.reset();
    else type(action === '换词' ? '校历' : '');
    await tick(250);
    slow.resolve(item('快递'));
    await tick();
    expect(titles()).toEqual(action === '换词' ? ['校历'] : []);
    expect(meta.textContent).toContain(action === '换词' ? '共 1 条' : '输入关键词');
  });

  it('加载下一批期间重新输入，不追加旧条目或恢复旧的加载按钮', async () => {
    const slow = Promise.withResolvers();
    const results = Array.from({ length: 21 }, (_, index) => hit(String(index)));
    results[10].data.mockReturnValueOnce(slow.promise);
    lookup.mockResolvedValueOnce({ results });
    type('服务');
    await tick(250);
    more().click();
    type('食堂');
    await tick(250);
    slow.resolve(item('旧结果'));
    await tick();
    expect(titles()).toEqual(['食堂']);
    expect(more()).toBeNull();
  });

  it('回车立即执行一次，结果展示后回车仍交给 Material 打开第一条', async () => {
    type('电话');
    expect(key(input, 'Enter')).toBe(false);
    await tick(500);
    expect(lookup).toHaveBeenCalledOnce();
    expect(titles()).toEqual(['电话']);
    expect(key(input, 'Enter')).toBe(true);
  });

  it('单个分片加载失败不妨碍其余命中，摘要保留高亮', async () => {
    lookup.mockResolvedValueOnce({ results: [
      { data: async () => { throw Error('分片不可用'); } },
      { data: async () => ({ ...item('校园'), excerpt: '<mark>校园</mark>指南' }) },
    ] });
    type('校园');
    await tick(250);
    expect(titles()).toEqual(['校园']);
    expect(list.querySelector('mark').textContent).toBe('校园');
    expect(meta.textContent).toContain('1 条加载失败');
  });

  it('无匹配项时仍能推荐热搜词', async () => {
    win.UJNHotSearch = { suggest: vi.fn() };
    lookup.mockResolvedValueOnce({ results: [] });
    type('没有这个词');
    await tick(250);
    expect(win.UJNHotSearch.suggest).toHaveBeenCalledOnce();
    expect(meta.textContent).toContain('未找到');
  });
});
