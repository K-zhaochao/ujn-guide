import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const source = readFileSync(require.resolve('../../docs/javascripts/library.js'), 'utf8');
const page = readFileSync(require.resolve('../../docs/tools/library.md'), 'utf8');
const index = 'https://济大资料.cc/data/campus.json';
const course = { id: 'os', name: '操作系统', category: '信息科学与工程学院', aliases: ['计算机操作系统', 'OS'], papers: 8, questions: 213, files: 2 };
const data = { version: 1, courses: [course, { ...course, id: 'math-1', name: '高等数学', aliases: ['高数'] }] };
const response = (body = data) => ({ ok: true, json: async () => body });
const select = selector => document.querySelector(selector);
const cards = () => document.querySelectorAll('.ujn-library__course');
const status = () => select('[role=status]').textContent;
function search(value) {
  const input = select('input');
  input.value = value;
  input.dispatchEvent(new Event('input'));
}
function catalogue(size) {
  const courses = Array.from({ length: size }, (_, i) => ({
    ...course, id: 'course-' + i, name: '课程 ' + i, aliases: i % 2 ? ['OS'] : ['数学'],
  }));
  return { version: 1, courses };
}
const run = async () => {
  window.eval(source);
  await vi.waitFor(() => expect(status()).not.toContain('正在加载'), { interval: 1 });
};

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()));
  document.body.innerHTML = page;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('济大资料库', () => {
  it('无脚本可加群，其他页面不请求目录', () => {
    expect(select('[role=search]').hidden).toBe(true);
    expect(select('.ujn-library__more').hidden).toBe(true);
    expect(select('a').href).toBe('https://qm.qq.com/q/ur1KpvaqT6');
    expect(document.body.textContent).toContain('1135593460');
    expect(cards()).toHaveLength(0);
    document.body.replaceChildren();
    window.eval(source);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('按课程名和别名本地匹配，只把校验后的编号放入固定网址', async () => {
    await run();
    expect(status()).toContain('2 门课程');
    const input = select('input');
    expect(select('.ujn-library__more').hidden).toBe(true);
    search('高等');
    expect(cards()[0].textContent).toContain('高等数学');
    for (const query of ['计算机操作系统', 'oS', ' Ｏ Ｓ ', '操作 系统']) {
      search(query);
      expect(cards()).toHaveLength(1);
      const link = cards()[0];
      expect(link.href).toBe(new URL('https://济大资料.cc/#/?course=os').href);
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
      expect(link.textContent).toContain('8 套试卷 · 213 道题 · 2 个文件');
    }
    search('私人搜索词');
    expect(status()).toContain('没有匹配');
    expect(cards()).toHaveLength(0);
    select('[role=search] button').click();
    expect(document.activeElement).toBe(input);
    expect(cards()).toHaveLength(2);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(index, expect.objectContaining({
      credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    }));
  });

  it('分批创建卡片，加载后从新增的第一门课程继续键盘浏览', async () => {
    const catalogueData = catalogue(51);
    fetch.mockResolvedValueOnce(response(catalogueData));
    const create = vi.spyOn(document, 'createElement');
    await run();
    const more = select('.ujn-library__more');
    expect(more.type).toBe('button');
    expect(more.getAttribute('aria-controls')).toBe(select('.ujn-library__results').id);
    expect(more.hidden).toBe(false);
    expect(status()).toContain('共收录 51 门课程，已显示 24 门');
    expect(cards()).toHaveLength(24);
    expect(create.mock.calls.filter(([tag]) => tag === 'a')).toHaveLength(24);
    const first = cards()[0];
    more.focus();
    more.click();
    expect(cards()[0]).toBe(first);
    expect(cards()).toHaveLength(48);
    expect(document.activeElement).toBe(cards()[24]);
    expect(status()).toContain('已显示 48 门');
    expect(more.textContent).toContain('3 门');
    more.focus();
    more.click();
    expect(document.activeElement).toBe(cards()[48]);
    expect(more.hidden).toBe(true);
    expect([...cards()].map(link => link.querySelector('strong').textContent))
      .toEqual(catalogueData.courses.map(item => item.name));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('筛选整个目录，等价输入不重绘或折叠已展开的结果，切换查询复用卡片', async () => {
    fetch.mockResolvedValueOnce(response(catalogue(102)));
    await run();
    const more = select('.ujn-library__more');
    const firstOS = cards()[1];
    search('OS');
    expect(status()).toContain('找到 51 门课程，已显示 24 门');
    expect(cards()[0]).toBe(firstOS);
    more.click();
    const list = select('.ujn-library__results');
    const replace = vi.spyOn(list, 'replaceChildren');
    const append = vi.spyOn(list, 'append');
    search(' Ｏ ｓ ');
    expect(replace).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
    expect(cards()).toHaveLength(48);
    search('课程 101');
    expect(cards()).toHaveLength(1);
    expect(cards()[0].href).toContain('course=course-101');
    expect(more.hidden).toBe(true);
    search('无结果');
    expect(cards()).toHaveLength(0);
    expect(more.hidden).toBe(true);
    select('[role=search] button').click();
    expect(document.activeElement).toBe(select('input'));
    expect(cards()).toHaveLength(24);
    expect(cards()[1]).toBe(firstOS);
    expect(more.hidden).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    { version: 2, courses: [course] },
    { version: 1, courses: [] },
    { version: 1, courses: [course, course] },
    { version: 1, courses: [course, { ...course, id: 'a#b&course=other' }] },
    { version: 1, courses: [{ ...course, aliases: 'OS' }] },
    { version: 1, courses: [{ ...course, questions: -1 }] },
  ])('目录结构异常时隐藏数量与外链，允许重试', async invalid => {
    fetch.mockResolvedValueOnce(response(invalid));
    await run();
    expect(status()).toContain('暂时无法');
    expect(cards()).toHaveLength(0);
    expect(select('.ujn-library__retry').hidden).toBe(false);
    expect(select('.ujn-library__more').hidden).toBe(true);
    select('.ujn-library__retry').focus();
    select('.ujn-library__retry').click();
    await vi.waitFor(() => expect(cards()).toHaveLength(2), { interval: 1 });
    expect(document.activeElement).toBe(select('input'));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('导航重新进入时忽略过期响应，不重复挂载，目录字符串只显示为文本', async () => {
    let resolve;
    fetch.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    window.eval(source);
    window.eval(source);
    expect(fetch).toHaveBeenCalledTimes(1);
    document.body.innerHTML = page;
    const hostile = { ...course, name: '<img src=x>', url: 'https://example.test/' };
    fetch.mockResolvedValueOnce(response({ version: 1, courses: [hostile] }));
    await run();
    resolve(response());
    await new Promise(done => setTimeout(done, 0));
    expect(cards()).toHaveLength(1);
    expect(cards()[0].querySelector('img')).toBeNull();
    expect(cards()[0].textContent).toContain(hostile.name);
    expect(cards()[0].href).toBe(new URL('https://济大资料.cc/#/?course=os').href);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('HTTP 失败时不展示返回的目录或课程链接', async () => {
    fetch.mockResolvedValueOnce({ ...response(), ok: false, status: 503 });
    await run();
    expect(cards()).toHaveLength(0);
    expect(select('[role=search]').hidden).toBe(true);
    expect(status()).toContain('暂时无法');
    expect(select('.ujn-library__retry').hidden).toBe(false);
  });

  it('超时中止后保留可用的加群入口', async () => {
    vi.useFakeTimers();
    fetch.mockImplementationOnce((url, { signal }) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('timeout')));
    }));
    window.eval(source);
    await vi.advanceTimersByTimeAsync(6000);
    expect(status()).toContain('暂时无法');
    expect(select('.ujn-library__retry').hidden).toBe(false);
    expect(select('a').href).toBe('https://qm.qq.com/q/ur1KpvaqT6');
    expect(cards()).toHaveLength(0);
  });
});
