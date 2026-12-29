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
  win = new JSDOM('<input type="checkbox" id="__search">' + template,
    { runScripts: 'outside-only', url: 'https://example.test/guide/' }).window;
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

  it('即时跳转后立即打开的搜索不被主题延迟关闭，退出键、关闭按钮和再次跳转有效', () => {
    const toggle = win.document.getElementById('__search');
    const open = () => win.document.body.dispatchEvent(
      new win.KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
    win.history.replaceState({}, '', '/guide/tools/study/#main');
    open();
    type('TP312.8');
    toggle.click();
    expect(toggle.checked).toBe(true);
    expect(win.document.activeElement).toBe(input);
    expect(input.value).toBe('TP312.8');
    key(input, 'Escape');
    expect(toggle.checked).toBe(false);
    open();
    win.document.querySelector('[data-close-search]').click();
    expect(toggle.checked).toBe(false);
    open();
    win.history.replaceState({}, '', '/guide/');
    toggle.click();
    expect(toggle.checked).toBe(false);
  });

  it('当前专业列表直接接收新检索词，避免重新加载打断已有的对比', async () => {
    win.document.body.insertAdjacentHTML('beforeend', '<div data-transfer-controls></div>');
    win.history.replaceState({}, '', '/guide/?view=compact');
    withCampusIndex(async () => [{ label: '转专业', title: '计科转专业', url: '/guide/#find=CS' }]);
    const receive = vi.fn();
    win.addEventListener('ujn-fragment', receive);
    type('计科转专业');
    await tick(350);
    const click = new win.MouseEvent('click', { bubbles: true, cancelable: true });
    list.querySelector('.ujn-search-direct a').dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(receive).toHaveBeenCalledOnce();
    expect(win.location.href).toBe('https://example.test/guide/?view=compact#find=CS');
  });

  it('站内跳转前释放窄屏滚动锁，防止原位置覆盖章节；新标签页操作保留滚动锁', async () => {
    withCampusIndex(async () => [shortcut]);
    type('学12');
    await tick(350);
    const body = win.document.body;
    const link = list.querySelector('.ujn-search-direct a');
    body.style.top = '-684px';
    body.setAttribute('data-md-scrolllock', '');
    win.scrollTo = vi.fn();
    link.addEventListener('click', event => event.preventDefault());
    link.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }));
    expect(body.hasAttribute('data-md-scrolllock')).toBe(true);
    link.click();
    expect(body.hasAttribute('data-md-scrolllock')).toBe(false);
    expect(body.style.top).toBe('');
    expect(win.scrollTo).toHaveBeenCalledWith({ top: 684, behavior: 'instant' });
  });

  it('3D 站外入口标明新标签页，普通站内结果在当前页打开', async () => {
    withCampusIndex(async () => [{
      label: '主校区', title: '3D 视角走济大', url: 'https://3d.济大资料.cc/', external: true,
    }]);
    lookup.mockResolvedValueOnce({ results: [hit('地点通')] });
    type('3D');
    await tick(350);
    const link = list.querySelector('.ujn-search-direct a');
    expect(link.href).toBe(new URL('https://3d.济大资料.cc/').href);
    expect(link.target).toBe('_blank');
    expect(link.rel).toBe('noopener noreferrer');
    expect(link.getAttribute('aria-label')).toContain('新标签页');
    expect(link.textContent).toContain('↗');
    expect(list.querySelector('a:not([target]) h1').textContent).toBe('地点通');
  });

  it('站外服务按对应栏目筛选，学业入口不会出现在地点搜索里', async () => {
    withCampusIndex(async () => [{
      label: '校方网站', title: '图书馆约座', url: 'https://seat.ujn.edu.cn/', area: '学业', external: true,
    }]);
    type('约座');
    await tick(300);
    const direct = () => list.querySelector('.ujn-search-direct a');
    expect(direct().hostname).toBe('seat.ujn.edu.cn');
    win.document.querySelector('[data-area="地点"]').click();
    await tick(300);
    expect(direct()).toBeNull();
    win.document.querySelector('[data-area="学业"]').click();
    await tick(300);
    expect(direct().href).toBe('https://seat.ujn.edu.cn/');
  });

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
    slow.resolve([{ ...shortcut, exact: undefined }]);
    await tick();
    expect(list.querySelector('a').hash).toBe('#12');
    expect(hot.hidden).toBe(true);
    expect(meta.textContent).toContain(hasPages ? '1 条结果' : '1 个快捷入口');
    expect(titles()).toEqual(hasPages ? ['学生公寓'] : []);
  });

  it('门牌确认较晚时只收窄一次，旧摘要不能混入门牌精确结果', async () => {
    const delayed = Promise.withResolvers();
    const old = Promise.withResolvers();
    const find = vi.fn(() => delayed.promise);
    withCampusIndex(find);
    lookup.mockResolvedValueOnce({ results: [{ data: () => old.promise }] })
      .mockResolvedValueOnce({ results: [hit('学生公寓')] });
    type('宿舍12');
    await tick(1500);
    expect(lookup).toHaveBeenCalledWith('宿舍12', {});
    delayed.resolve([shortcut]);
    await tick();
    old.resolve(item('第12教学楼'));
    await tick(1000);
    expect(find).toHaveBeenCalledOnce();
    expect(lookup.mock.calls.map(([q]) => q)).toEqual(['宿舍12', '"学12"']);
    expect(titles()).toEqual(['学生公寓']);
    expect(list.querySelectorAll('.ujn-search-direct')).toHaveLength(1);
    expect(list.querySelector('a').hash).toBe('#12');
    expect(meta.textContent).toBe('共 1 条结果');
  });

  it('读者已进入某项结果时，补上门牌入口但不替换当前焦点', async () => {
    const slow = Promise.withResolvers();
    withCampusIndex(() => slow.promise);
    type('宿舍12');
    await tick(950);
    const selected = list.querySelector('a');
    selected.focus();
    slow.resolve([shortcut]);
    await tick();
    expect(lookup).toHaveBeenCalledOnce();
    expect(win.document.activeElement).toBe(selected);
    expect(list.querySelector('a').hash).toBe('#12');
  });

  it('完整匹配的标题排在前面，其他来源的相对次序不变', async () => {
    lookup.mockResolvedValueOnce({ results: ['新生指南', '校园生活', '📅 校历'].map(hit) });
    type('校历');
    await tick(250);
    expect(titles()).toEqual(['📅 校历', '新生指南', '校园生活']);
    expect(list.querySelector('h1 .ujn-ornament[aria-hidden=true]')?.textContent).toBe('📅 ');
  });

  it('按简称找楼时，楼宇正文优先于同样包含楼名的校区总览', async () => {
    const title = '第1教学楼（信息楼）';
    withCampusIndex(async () => [{
      url: 'https://example.test/guide/main/teaching-1/', title, label: '主校区', exact: '第1教学楼',
    }]);
    lookup.mockResolvedValueOnce({ results: [hit('主校区'), {
      data: async () => ({ url: '/guide/main/teaching-1/', meta: { title } }),
    }] });
    type('一教');
    await tick(250);
    expect(titles()).toEqual([title, '主校区']);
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

  it('Vue 章节只指向同一篇文章，最多两个去重锚点，换词释放旧列表', async () => {
    const append = vi.fn();
    let signal;
    list.addEventListener('ujn-results', event => {
      signal = event.detail.signal;
      event.detail.view = { append, pending: vi.fn(), direct: vi.fn() };
    }, { once: true });
    const anchor = { element: 'h2' };
    lookup.mockResolvedValueOnce({ results: [
      { data: async () => ({ ...item('不安全链接'), url: 'javascript:void(0)' }) },
      { data: async () => ({
        url: '/guide/rules/', meta: { title: '规章' }, excerpt: '<mark>校规</mark>&lt;内容&gt;',
        sub_results: [
          { title: '规章', url: '#page-title', anchor }, { title: '站外', url: 'https://example.org/guide/rules/#xx', anchor },
          { title: '跨页', url: '/guide/other/#other', anchor }, { title: '查询', url: '?query=1#other', anchor },
          { title: '摘要', url: '#bad' }, { title: '课程', url: '/guide/rules/#course', anchor },
          { title: '同处', url: '#course', anchor }, { title: '宿舍', url: '#room', anchor },
          { title: '更多', url: '#more', anchor },
        ],
      }) },
    ] });
    type('校规');
    await tick(250);
    const [batch] = append.mock.calls[0];
    expect(batch).toHaveLength(1);
    expect(batch[0].parts).toEqual([
      { title: '课程', url: 'https://example.test/guide/rules/#course' },
      { title: '宿舍', url: 'https://example.test/guide/rules/#room' },
    ]);
    expect(batch[0].pieces.map(piece => piece.text).join('')).toBe('校规<内容>');
    expect(signal.aborted).toBe(false);
    type('电话');
    expect(signal.aborted).toBe(true);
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

  it('回车立即执行一次，结果展示后回车只打开第一条', async () => {
    type('电话');
    expect(key(input, 'Enter')).toBe(false);
    await tick(500);
    expect(lookup).toHaveBeenCalledOnce();
    expect(titles()).toEqual(['电话']);
    const open = vi.spyOn(list.querySelector('a'), 'click').mockImplementation(() => {});
    expect(key(input, 'Enter')).toBe(false);
    expect(open).toHaveBeenCalledOnce();
    expect(lookup).toHaveBeenCalledOnce();
  });

  it('切换范围通过 Pagefind 过滤全量结果，同时排除其他分类的直达链接', async () => {
    withCampusIndex(async () => [
      { title: '教务处', label: '电话', url: '/guide/phone-book/organizations/#_2' },
      { title: '图书馆', label: '主校区', url: '/guide/site-guide/main-campus/library/' },
    ]);
    type('图书馆');
    await tick(260);
    const buttons = win.document.getElementById('ujn-search-filters');
    expect(buttons.hidden).toBe(false);
    buttons.querySelector('[data-area="地点"]').click();
    await tick();
    expect(lookup).toHaveBeenLastCalledWith('图书馆', { filters: { area: '地点' } });
    expect(list.querySelector('.ujn-search-direct').textContent).toBe('主校区图书馆');
    lookup.mockResolvedValueOnce({ results: [] });
    buttons.querySelector('[data-area="学业"]').click();
    await tick();
    expect(meta.textContent).toContain('切换到全部');
    expect(list.querySelectorAll('a')).toHaveLength(0);
    type('');
    expect(buttons.hidden).toBe(true);
    expect(buttons.querySelector('[data-area=""]').getAttribute('aria-pressed')).toBe('true');
  });

  it('输入法组词期间不发起搜索，方向键在输入框与结果中循环', async () => {
    input.value = '课';
    input.dispatchEvent(new win.InputEvent('input', { isComposing: true, bubbles: true }));
    await tick(300);
    expect(lookup).not.toHaveBeenCalled();
    input.dispatchEvent(new win.Event('compositionend'));
    await tick(300);
    expect(lookup).toHaveBeenCalledOnce();
    input.focus();
    key(input, 'ArrowDown');
    expect(win.document.activeElement).toBe(list.querySelector('a'));
    key(win.document.activeElement, 'ArrowUp');
    expect(win.document.activeElement).toBe(input);
  });

  it('摘要中的标记和文字可以显示，其他 HTML 不创建节点', async () => {
    lookup.mockResolvedValueOnce({ results: [
      { data: async () => ({ ...item('校历'), excerpt: '<mark>校历</mark>&amp;活动 <img src="bad">' }) },
    ] });
    type('校历');
    await tick(260);
    expect(list.querySelector('mark').textContent).toBe('校历');
    expect(list.textContent).toContain('&活动');
    expect(list.querySelector('img')).toBeNull();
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
