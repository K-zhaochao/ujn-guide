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
  // JSDOM 的 eval 不能加载相对模块。让测试单独控制导航索引的解析时间。
  win.eval(search.replace(/import\('\.\/campus-index\.js[^']*'\)/, 'window.loadCampusIndex()'));
  input = win.document.getElementById('pagefind-search-input');
  list = win.document.getElementById('pagefind-search-list');
  meta = win.document.getElementById('pagefind-search-meta');
});

afterEach(() => {
  win.close();
  vi.useRealTimers();
});

describe('Pagefind 本地搜索', () => {
  const shortcut = { url: '/guide/dormitories/#12', title: '学12', label: '主校区', exact: '学12' };
  function withCampusIndex(shortcuts) {
    win.UJNDirectory = {};
    win.loadCampusIndex = async () => ({ shortcuts });
  }

  it('先收到直达入口时可立即使用，精确词只查一次，全文到达后不重复入口', async () => {
    const pages = Promise.withResolvers();
    lookup.mockReturnValueOnce(pages.promise);
    withCampusIndex(async () => [shortcut]);
    type('宿舍12');
    await tick(250);
    expect(list.querySelector('a').hash).toBe('#12');
    expect(lookup).toHaveBeenCalledWith('"学12"', {});
    pages.resolve({ results: [hit('学生公寓')] });
    await tick(500);
    expect(lookup).toHaveBeenCalledOnce();
    expect(list.querySelectorAll('.ujn-search-direct')).toHaveLength(1);
    expect(titles()).toEqual(['学生公寓']);
  });

  it.each([true, false])('导航索引较慢且全文有结果为 %s 时，先展示全文，再补充入口', async hasPages => {
    const slow = Promise.withResolvers();
    withCampusIndex(() => slow.promise);
    const hot = win.document.getElementById('pagefind-hot');
    win.UJNHotSearch = { suggest: () => { hot.hidden = false; } };
    lookup.mockResolvedValueOnce({ results: hasPages ? [hit('学生公寓')] : [] });
    type('宿舍12');
    await tick(900);
    expect(lookup).toHaveBeenCalledWith('宿舍12', {});
    expect(titles()).toEqual(hasPages ? ['学生公寓'] : []);
    expect(hot.hidden).toBe(hasPages);
    slow.resolve([shortcut]);
    await tick();
    expect(list.querySelector('a').hash).toBe('#12');
    expect(hot.hidden).toBe(true);
    expect(meta.textContent).toContain(hasPages ? '1 条结果' : '1 个快捷入口');
    expect(titles()).toEqual(hasPages ? ['学生公寓'] : []);
  });

  it('换词后丢弃迟到的入口，导航索引加载失败时仍保留全文结果', async () => {
    const slow = Promise.withResolvers();
    withCampusIndex(vi.fn().mockReturnValueOnce(slow.promise).mockRejectedValueOnce(Error('断网')));
    type('学12');
    await tick(900);
    type('图书馆');
    await tick(300);
    slow.resolve([shortcut]);
    await tick();
    expect(titles()).toEqual(['图书馆']);
    expect(list.querySelector('.ujn-search-direct')).toBeNull();
  });

  it('标题与分区相同时不重复朗读', async () => {
    lookup.mockResolvedValueOnce({ results: [{ data: async () => ({
      url: '/guide/changelog/', meta: { title: '最近更新', section: '最近更新' },
    }) }] });
    type('更新');
    await tick(250);
    expect(list.textContent).toBe('最近更新');
  });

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
