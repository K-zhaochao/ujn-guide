import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { appearance } from '../../ui/src/appearance.js';
import { mountCalendar } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';
import * as dates from '../../docs/javascripts/academic-calendar.js';
import { DAY, iso, monday, schedule } from '../../docs/javascripts/schedule.js?v=20261229-2';

const markdown = readFileSync('docs/school-calendar/index.md', 'utf8');
const get = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const cell = day => '.date-cell:has(time[datetime="' + day + '"])';
const click = async selector => { get(selector).click(); await nextTick(); };
const chosen = () => get('.date-cell[aria-pressed=true] time').dateTime;
const source = () => dates.calendarSource(get('.ujn-term'));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-27T23:59:59+08:00'));
  history.replaceState({}, '', '/school-calendar/');
  document.body.innerHTML = '<div class="ujn-page">' + markdown + '</div>';
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  document.dispatchEvent(new Event('visibilitychange'));
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllTimers();
  vi.useRealTimers();
  history.replaceState({}, '', '/');
});
async function display(hash = '') {
  if (hash) history.replaceState({}, '', hash);
  const dialog = get('[data-export-dialog]');
  const root = get('.ujn-term');
  expect(await mountCalendar(get('.ujn-page'), root, () => dates)).toBe(true);
  await nextTick();
  expect(get('[data-export-dialog]')).toBe(dialog);
  expect(all('[data-export-dialog]')).toHaveLength(1);
  return root;
}

describe('Vue 学期校历', () => {
  it('逐月检查周一到周日排列、每个日期唯一、无跨月错位、寒假不算教学周', () => {
    const api = source();
    expect(api.months).toHaveLength(11);
    const seen = [];
    for (const { stamp } of api.months) {
      const { rows } = api.period(stamp, true, new Map());
      for (const row of rows) {
        expect(monday(row.start)).toBe(row.start);
        row.days.forEach((cell, i) => {
          if (!cell) return;
          expect(cell.stamp).toBe(row.start + i * DAY);
          expect(cell.date.slice(0, 7)).toBe(iso(stamp).slice(0, 7));
          seen.push(cell.stamp);
        });
      }
    }
    expect(seen.at(0)).toBe(Date.parse('2026-09-01'));
    expect(seen.at(-1)).toBe(Date.parse('2027-07-31'));
    expect(seen.every((date, i) => date === seen[0] + i * DAY)).toBe(true);
    const date = api.period(Date.parse('2027-01-31'), true, new Map());
    expect(date.selected.week).toBe(0);
    expect(date.selected.exam).toBe(false);
    expect(iso(date.next)).toBe('2027-02-28');
    for (const hash of ['#date-2027-02-29', '#date-2027-08-01', '#periods', '#date-2027-07-05?']) {
      expect(api.fromHash(hash)).toBeNull();
    }
  });
  it('保留在校生和新生标记，周历、月历和导出使用同一份原始校历', async () => {
    const panels = all('[data-term-summary]');
    const root = await display('#date-2026-09-05');
    expect(get('[data-prev]').disabled).toBe(true);
    expect(get('.school-event').textContent).toContain('在校生报到注册');
    await click(cell('2026-09-06'));
    expect(get('.school-event').textContent).toContain('在校生报到注册');
    await click(cell('2026-09-08'));
    expect(get('.school-event').textContent).toContain('新生报到注册');
    expect(get('[data-open-week]').hash).toBe('#day-2026-09-08');
    expect(get('.school-add a').hash).toBe('#new-2026-09-08');
    await click(cell('2026-09-28'));
    expect(get('.school-event').textContent).toContain('新生开始上课');
    await click('[data-calendar-mode=week]');
    expect(get('[data-jump-week]').value).toBe('4');
    expect(await mountCalendar(get('.ujn-page'), root, () => dates)).toBe(false);
    expect(all('[data-term-switch] button')).toHaveLength(3);
    panels.forEach((panel, index) => expect(all('[data-term-summary]')[index]).toBe(panel));
  });
  it('七月春季考试接暑期学校，周末不能多出两天，月历仍能查看私人安排', async () => {
    await display('#date-2027-07-04');
    expect(chosen()).toBe('2027-07-04');
    expect(get('[data-next]').disabled).toBe(true);
    expect(all('.date-cell.is-exam')).toHaveLength(4);
    expect(get('[data-term-switch] [aria-pressed=true]').textContent).toBe('2027 春季');
    await click(cell('2027-07-05'));
    expect(get('[data-term-switch] [aria-pressed=true]').textContent).toBe('2027 夏季');
    expect(get('.school-event').textContent).toContain('暑期学校');
    await click(cell('2027-07-24'));
    expect(get('.school-event')).toBeNull();
    expect(get('.school-switch').textContent).toContain('教学周外');
    await click('[data-calendar-mode=week]');
    expect(get('[data-next]').disabled).toBe(true);
    expect(get('[data-jump-week]').options).toHaveLength(3);
    expect(all('.date-cell')).toHaveLength(5);
    expect(all('.date-cell time').at(-1).dateTime).toBe('2027-07-23');
  });
  it('按校历依次跳往下一个关键日期，处理跨学期和同月交接', async () => {
    await display('#date-2026-09-06');
    for (const date of ['2026-09-07', '2026-09-08', '2026-09-28', '2027-01-11',
      '2027-02-20', '2027-02-22', '2027-06-21', '2027-07-05']) {
      await click('.school-upcoming');
      expect(chosen()).toBe(date);
      expect(get('.school-event')).toBeTruthy();
    }
    expect(get('.school-upcoming')).toBeNull();
    expect(get('.school-event').textContent).toContain('暑期学校');
  });
  it('即时导航回到同一页时重新定位日期，不必卸载组件', async () => {
    await display();
    const tabs = get('[data-term-switch]');
    tabs.scrollIntoView = vi.fn();
    history.replaceState({}, '', '#date-2027-07-03');
    window.dispatchEvent(new Event('ujn-fragment'));
    await nextTick();
    expect(chosen()).toBe('2027-07-03');
    expect(tabs.scrollIntoView).toHaveBeenCalledOnce();
    await click('[data-prev]');
    expect(location.hash).toBe('');
  });
  it('终末地校历左右滑动翻周和翻月，不接管边缘、纵向滚动或其他主题', async () => {
    const previous = appearance.value;
    async function swipe(x, dx, dy = 0, duration = 250, began = 30, held = 20) {
      const moves = Array.from({ length: 6 }, (_, i) =>
        ['touchmove', (i + 1) / 6, began + (duration - held - began) * i / 5]);
      for (const [type, distance, at] of [['touchstart', 0, 0], ...moves, ['touchend', 1, duration]]) {
        const event = new Event(type);
        const points = [{ clientX: x + dx * distance, clientY: 210 + dy * distance }];
        Object.defineProperty(event, 'timeStamp', { value: at });
        Object.assign(event, { touches: type === 'touchend' ? [] : points, changedTouches: points });
        get('.school-dates').dispatchEvent(event);
      }
      await nextTick();
    }
    try {
      appearance.value = { ...previous, theme: 'endfield' };
      await display();
      await swipe(10, 150);
      await swipe(260, -141, 45);
      await swipe(150, 21);
      await swipe(260, -122, 0, 1100, 910);
      await swipe(260, -122, 0, 1100, 90, 780);
      await swipe(260, -60, 0, 1100);
      expect(chosen()).toBe('2026-12-27');
      await swipe(280, -140, 0, 2050);
      expect(chosen()).toBe('2027-01-03');
      await swipe(128, 110);
      await click('[data-calendar-mode=month]');
      await click(cell('2026-12-31'));
      await swipe(250, -117);
      expect(chosen()).toBe('2027-01-31');
      await swipe(250, -111);
      expect(chosen()).toBe('2027-02-28');
      appearance.value = { ...previous, theme: 'clock' };
      await nextTick();
      await swipe(150, 125);
      expect(chosen()).toBe('2027-02-28');
      appearance.value = { ...previous, theme: 'endfield' };
      await nextTick();
      for (const [date, dx] of [['2026-09-01', 125], ['2027-07-31', -125]]) {
        history.replaceState({}, '', '#date-' + date);
        window.dispatchEvent(new Event('ujn-fragment'));
        await nextTick();
        await swipe(210, dx);
        expect(chosen()).toBe(date);
      }
    } finally { appearance.value = previous; }
  });
  it('北京时间午夜自动换周，手动选日期后不抢回焦点，键盘可跨月', async () => {
    await display();
    expect(chosen()).toBe('2026-12-27');
    vi.advanceTimersByTime(1000);
    await nextTick();
    expect(chosen()).toBe('2026-12-28');
    expect(get('.school-switch strong').textContent).toContain('第 17 周');
    await click('[data-calendar-mode=month]');
    await click(cell('2026-12-31'));
    get('.date-cell[aria-pressed=true]').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    await nextTick();
    await nextTick();
    expect(document.activeElement).toBe(get(cell('2027-01-01')));
    expect(all('.date-cell[tabindex="0"]')).toHaveLength(1);
    vi.advanceTimersByTime(DAY);
    await nextTick();
    expect(chosen()).toBe('2027-01-01');
    expect(all('.date-cell.is-exam')).toHaveLength(14);
    await click('[data-today]');
    expect(chosen()).toBe('2026-12-29');
  });
  it('跨标签页更新、单双周和停课与课表一致，个人安排作为纯文本显示', async () => {
    await display('#date-2026-09-07');
    const course = {
      id: 'sample', title: '<em>高等数学</em>', kind: 'course', place: '十教 302', start: '08:00', end: '09:45',
      term: '2026-09-07', weeks: 20, first: 1, last: 11, weekday: 0, repeat: 'odd', skip: [3, 7],
    };
    schedule.write([course]);
    window.dispatchEvent(new StorageEvent('storage', { key: schedule.name }));
    await nextTick();
    expect(get('.school-day ul').textContent).toContain(course.title);
    expect(get('.school-day em')).toBeNull();
    expect(all('.school-dates .date-saved')).toHaveLength(1);
    await click(cell('2026-09-21'));
    expect(get('.school-day ul')).toBeNull();
    await click(cell('2026-09-14'));
    expect(get('.school-day ul')).toBeNull();
    await click(cell('2026-09-07'));
    schedule.write([]);
    document.dispatchEvent(new Event('ujn-restored'));
    await nextTick();
    expect(get('.school-day ul')).toBeNull();
    expect(location.href).not.toContain('302');
  });
  it('切换日期后折叠长列表，周末、月末和跨月快捷键保留一个键盘焦点', async () => {
    schedule.write(Array.from({ length: 5 }, (_, i) => ({
      id: 'item' + i, kind: 'task', title: '事项' + i, place: '', date: '2027-01-31',
      start: '1' + i + ':00', end: '1' + i + ':30', repeat: 'once',
    })));
    await display('#date-2027-01-31');
    expect(all('.school-day li')).toHaveLength(3);
    await click('.school-more');
    expect(all('.school-day li')).toHaveLength(5);
    for (const [key, expected] of [['PageDown', '2027-02-28'], ['ArrowUp', '2027-02-21'],
      ['Home', '2027-02-15'], ['PageUp', '2027-01-15'], ['End', '2027-01-17']]) {
      get('.date-cell[aria-pressed=true]').dispatchEvent(new KeyboardEvent('keydown', { key }));
      await nextTick();
      await nextTick();
      expect(chosen()).toBe(expected);
      expect(document.activeElement).toBe(get(cell(expected)));
    }
    await click(cell('2027-01-31'));
    expect(all('.school-day li')).toHaveLength(3);
  });
  it('缺少导出表单时不替换原控件，也不隐藏原文', async () => {
    const root = get('.ujn-term');
    get('[data-export-dialog]').remove();
    const original = root.innerHTML;
    expect(await mountCalendar(get('.ujn-page'), root, () => dates)).toBe(false);
    expect(root.innerHTML).toBe(original);
    expect(all('[data-term-summary]:not([hidden])')).toHaveLength(3);
  });
});
