import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '../../docs/javascripts/calendar.js';

const text = readFileSync('docs/school-calendar/index.md', 'utf8');
const get = selector => document.querySelector(selector);
const summary = () => get('[role=status]').textContent;
function display(at, home = false) {
  vi.setSystemTime(new Date(at));
  document.body.innerHTML = text;
  const term = get('[data-term-start]');
  // 与已核对的校历配套的边界样例，不依赖测试机器的当前时区。
  Object.assign(term.dataset, { termStart: '2026-09-07', termWeeks: '20', termExams: '19' });
  if (home) term.dataset.ujnToday = '';
  mount(term);
  mount(term);
  return term;
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('教学周和校历', () => {
  it('按北京时间的周一零点换周，跨年持续计算，在本周高亮当天', () => {
    display('2026-12-27T15:59:59Z');
    expect(summary()).toContain('第 16 周 · 双周');
    expect(get('[aria-current]').dateTime).toBe('2026-12-27');
    vi.advanceTimersByTime(1000);
    expect(summary()).toContain('第 17 周 · 单周');
    expect(get('[aria-current]').dateTime).toBe('2026-12-28');
    expect(get('li:last-child time').dateTime).toBe('2027-01-03');
    expect(document.querySelectorAll('ol li')).toHaveLength(7);
  });
  it('可前后翻周、回到本周，首末周不可越界，集中考试范围准确', () => {
    display('2026-09-07T00:00:00+08:00');
    expect(get('[data-prev]').disabled).toBe(true);
    for (let n = 0; n < 17; ++n) get('[data-next]').click();
    expect(summary()).toContain('第 18 周 · 双周');
    expect(get('[aria-current]')).toBeNull();
    get('[data-next]').click();
    expect(summary()).toContain('第 19 周 · 集中考试周');
    expect(get('time').dateTime).toBe('2027-01-11');
    get('[data-next]').click();
    expect(get('li:last-child time').dateTime).toBe('2027-01-24');
    expect(get('[data-next]').disabled).toBe(true);
    get('[data-prev]').click();
    expect(summary()).toContain('第 19 周');
    get('[data-today]').click();
    expect(summary()).toContain('第 1 周 · 单周');
  });
  it.each([
    ['2026-09-06T23:59:59+08:00', '尚未开始'],
    ['2027-01-25T00:00:00+08:00', '已结束'],
  ])('学期外 %s 保留原图和浏览入口，不再声称是当前周', (at, message) => {
    display(at);
    expect(get('[data-today]').textContent).toContain(message);
    expect(get('[aria-current]')).toBeNull();
    expect(display(at, true).textContent).toContain('查看校历');
  });
  it('首页周次在午夜自动更新，回访页面只创建一个定时器', () => {
    const home = display('2026-12-15T23:59:59+08:00', true);
    expect(home.textContent).toBe('12 月 15 日 周二 · 第 15 周 单周');
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(home.textContent).toContain('12 月 16 日 周三');
    document.body.replaceChildren();
    vi.advanceTimersByTime(86400000);
    expect(vi.getTimerCount()).toBe(0);
  });
});
