import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { schedule } from '../../docs/javascripts/schedule.js?v=20261226-6';
import * as api from '../../docs/javascripts/timetable.js';
import { mountPlanner } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';

const markup = readFileSync('docs/tools/timetable.md', 'utf8');
const get = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const click = async selector => { get(selector).click(); await nextTick(); };
const selected = () => get('[data-week-days] [aria-pressed=true] time').dateTime;
const entries = ['高等数学', '冲突考试', '小组讨论'].map((title, i) => ({
  title, id: 'entry-' + i, repeat: 'once', place: '', date: '2026-12-28',
  kind: ['course', 'exam', 'task'][i], start: ['08:00', '08:30', '16:10'][i], end: ['09:45', '10:15', '17:00'][i],
}));
async function swipe(from, to, y = 225) {
  for (const [type, point] of [['touchstart', from], ['touchend', to]]) {
    const points = [{ clientX: point, clientY: type === 'touchstart' ? 225 : y }];
    get('.plan-week').dispatchEvent(Object.assign(new Event(type, { bubbles: true }), {
      touches: type === 'touchstart' ? points : [], changedTouches: points,
    }));
  }
  await nextTick();
}
beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-28T08:35:00+08:00'));
  history.replaceState({}, '', '/tools/timetable/');
  document.body.innerHTML = markup;
  const root = get('[data-ujn-timetable]');
  root.dataset.periods = JSON.stringify([['08:00', '08:50'], ['08:55', '09:45'], ['10:15', '11:05'], ['11:10', '12:00']]);
  Object.assign(root.dataset, { termStart: '2026-09-07', termWeeks: '20', termExams: '19' });
  schedule.write(entries);
  expect(await mountPlanner(document.body, root, api)).toBe(true);
  await nextTick();
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  document.dispatchEvent(new Event('visibilitychange'));
  history.replaceState({}, '', '/');
  localStorage.clear();
  vi.clearAllTimers();
  vi.useRealTimers();
});
describe('Vue 课表视图', () => {
  it('按校历选择连续节次，提前提示冲突，未提交时课表不变', async () => {
    const dialog = get('.plan-edit');
    dialog.showModal = () => { dialog.open = true; };
    await click('[data-new]');
    await click('[data-select-range]');
    await click('[data-slot-number="2"]');
    await click('[data-slot-number="4"]');
    expect(get('[name=start]').value).toBe('08:55');
    expect(get('[name=end]').value).toBe('12:00');
    expect(get('[name=lesson]').value).toBe('08:55–12:00');
    expect(get('[data-plan-preview]').textContent).toContain('高等数学');
    expect(get('[data-warning]').hidden).toBe(true);
    await click('[data-select-range]');
    await click('[data-slot-number="3"]');
    await click('[data-slot-number="4"]');
    expect(get('[data-plan-preview]').hidden).toBe(true);
    expect(schedule.read()).toEqual(entries);
  });
  it('横滑跨周、键盘跨年、指定日期和周视图共用一个选中日', async () => {
    expect(selected()).toBe('2026-12-28');
    await swipe(82, 210);
    expect(selected()).toBe('2026-12-27');
    await swipe(118, 290, 407);
    await swipe(9, 211);
    expect(selected()).toBe('2026-12-27');
    get('[data-week-days] [aria-pressed=true]').dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
    await nextTick();
    expect(selected()).toBe('2027-01-03');
    expect(location.hash).toBe('#day-2027-01-03');
    await click('[data-view=week]');
    await swipe(200, 53);
    expect(get('[data-week-dates]').textContent).toBe('2027-01-04 至 2027-01-10');
    expect(all('.plan-column')).toHaveLength(7);
    await click('.plan-day-heading');
    const input = get('.plan-pick-date input');
    input.value = '2026-12-28';
    input.dispatchEvent(new Event('change'));
    await nextTick();
    expect(selected()).toBe('2026-12-28');
    expect(location.hash).toBe('');
    expect(all('.plan-row')).toHaveLength(3);
  });

  it('只有当天显示倒计时，按类型和关键词组合筛选不会改动日程或导出范围', async () => {
    expect(all('.plan-row[data-phase=active]')).toHaveLength(2);
    await click('[data-view=week]');
    expect(all('.plan-column .plan-row[data-phase=active]')).toHaveLength(2);
    await click('[data-view=list]');
    expect(get('.plan-due')).toBeNull();
    await click('[data-filter-kind=conflict]');
    expect(all('.plan-row')).toHaveLength(2);
    const input = get('.plan-filters input');
    input.value = '数学 ０８';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextTick();
    expect(all('.plan-row')).toHaveLength(1);
    expect(get('.plan-description strong').textContent).toBe('高等数学');
    await click('[data-filter-kind=task]');
    expect(get('.plan-empty').textContent).toContain('清除筛选');
    await click('.plan-empty button');
    expect(all('.plan-row')).toHaveLength(3);
    expect(schedule.read()).toEqual(entries);
    expect(JSON.stringify(localStorage)).not.toContain('数学 ０８');
  });
});
