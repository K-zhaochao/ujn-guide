import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { schedule } from '../../docs/javascripts/schedule.js?v=20261229-2';
import * as api from '../../docs/javascripts/timetable.js';
import { appearance } from '../../ui/src/appearance.js';
import { mountPlanner } from '../../ui/src/main.js';
import { loadReview } from '../../ui/src/planner.js';
import { open, parseSchedule } from '../../docs/javascripts/schedule-transfer.js';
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
  it('切换主题只改变间隔、进度和动效，保留选中日期和原始日程', async () => {
    const previous = appearance.value;
    const strip = get('.plan-dates');
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }));
    strip.animate = animate;
    const media = window.matchMedia;
    window.matchMedia = () => ({ matches: true });
    try {
      appearance.value = { ...previous, theme: 'endfield' };
      await nextTick();
      expect(get('[data-campus-component=PlannerPanel]')).toBeTruthy();
      expect(all('.field-break').map(node => node.textContent)).toEqual(['间隔 5 小时 55 分钟']);
      expect(all('.field-elapsed span').map(node => node.style.width)).toEqual(['33%', '4%']);
      await click('[data-later]');
      expect(animate).toHaveBeenCalledOnce();
      expect(selected()).toBe('2027-01-04');
      await click('[data-view=week]');
      const animateWeek = vi.fn(() => ({ cancel: vi.fn() }));
      get('.plan-matrix').animate = animateWeek;
      await click('[data-earlier]');
      expect(animateWeek).toHaveBeenCalledOnce();
      expect(animate).toHaveBeenCalledOnce();
      await click('[data-later]');
      await click('[data-view=day]');
      appearance.value = { ...previous, theme: 'agenda' };
      await nextTick();
      expect(cancel).toHaveBeenCalledOnce();
      expect(selected()).toBe('2027-01-04');
      await click('[data-earlier]');
      expect(animate).toHaveBeenCalledOnce();
      expect(all('.field-break,.field-elapsed')).toHaveLength(0);
      expect(all('.plan-row')).toHaveLength(entries.length);
      expect(schedule.read()).toEqual(entries);
    } finally {
      appearance.value = previous;
      if (media) window.matchMedia = media;
      else delete window.matchMedia;
    }
  });
  it('跨过重叠课程和课间后只更新当前倒计时，最后一项结束时清空进度', async () => {
    const previous = appearance.value;
    const status = () => all('.plan-due').map(node => node.textContent.trim());
    const advance = async time => {
      vi.setSystemTime(new Date('2026-12-28T' + time + ':00+08:00'));
      window.dispatchEvent(new Event('pageshow'));
      await nextTick();
    };
    try {
      appearance.value = { ...previous, theme: 'endfield' };
      await nextTick();
      expect(status()).toEqual(['进行中 · 还剩 70 分钟', '进行中 · 还剩 1 小时 40 分']);
      const row = get('.plan-day-entry .plan-row');
      row.focus();
      await advance('09:45');
      expect(status()).toEqual(['进行中 · 还剩 30 分钟']);
      expect(get('.field-elapsed span').style.width).toBe('71%');
      await advance('10:15');
      expect(status()).toEqual(['下一项 · 5 小时 55 分后开始']);
      expect(get('.field-elapsed')).toBeNull();
      await advance('16:10');
      expect(status()).toEqual(['进行中 · 还剩 50 分钟']);
      const number = get('.plan-due .field-number > span');
      expect(number.textContent).toBe('50');
      await vi.advanceTimersByTimeAsync(60000);
      expect(status()).toEqual(['进行中 · 还剩 49 分钟']);
      expect(number.isConnected).toBe(false);
      expect(get('.field-elapsed span').style.width).toBe('2%');
      await advance('17:00');
      expect(all('.field-elapsed,.plan-due')).toHaveLength(0);
      expect(document.activeElement).toBe(row);
      expect(schedule.read()).toEqual(entries);
    } finally {
      appearance.value = previous;
    }
  });
  it('选择导入时处理重复、冲突、其他标签页更新和撤销，关闭后释放预览', async () => {
    const dialog = get('[data-transfer-dialog]');
    const after = vi.fn();
    const term = { term: '2026-09-07', weeks: 20 };
    Object.assign(dialog, {
      showModal() { this.open = true; },
      close() { this.open = false; this.dispatchEvent(new Event('close')); },
    });
    open(dialog, term, after, await loadReview());
    get('[data-paste]').value = [
      '实验,周二,08:00,09:00,1-4',
      '早读,周二,08:30,09:15,1-4',
      '实训,周二,09:00,10:00,1-4',
      '实训,周二,09:00,10:00,1-4',
      '<img src=x>,周五,09:00,10:00,1',
    ].join('\n');
    await click('[data-read]');
    expect(get('[data-import-rows] img')).toBeNull();
    expect(get('.import-summary').textContent).toContain('1 项重复记录');
    expect(get('[data-apply]').textContent).toContain('仍导入 4');
    expect(schedule.read()).toEqual(entries);
    const selected = () => all('[data-import-rows] input').map(n => n.checked);
    await click('[data-skip-overlaps]');
    expect(selected()).toEqual([true, false, true, true]);
    await click('[data-import-undo]');
    expect(selected()).toEqual([true, true, true, true]);
    await click('[data-import-conflicts]');
    expect(selected()).toEqual([true, true]);
    await click('[data-skip-overlaps]');
    await click('[data-import-rows] li:last-child input');
    const other = parseSchedule('新增日程,周二,08:05,08:20,2', term);
    schedule.write([...entries, ...other]);
    await click('.plan-transfer [data-apply]');
    expect(after).not.toHaveBeenCalled();
    expect(get('[data-transfer-error]').textContent).toContain('本机日程已更改');
    expect(selected()).toEqual([true, false, true, false]);
    await click('[data-skip-overlaps]');
    expect(selected()).toEqual([false, false, true, false]);
    await click('[data-apply]');
    expect(after).toHaveBeenCalledOnce();
    expect(schedule.read().map(item => item.title)).toEqual(['高等数学', '冲突考试', '小组讨论', '新增日程', '实训']);
    expect(get('[data-paste]').value).toBe('');
    expect(get('.import-review')).toBeNull();
  });

  it('批量勾选处理所有匹配项，保留不匹配的课程，未选时无法提交', async () => {
    const dialog = get('[data-transfer-dialog]');
    dialog.showModal = () => { dialog.open = true; };
    open(dialog, { term: '2026-09-07', weeks: 20 }, vi.fn(), await loadReview());
    get('[data-paste]').value = Array.from({ length: 500 }, (_, i) =>
      '试验' + i + ',周二,08:00,08:45,1-4,单周,' + (i === 499 ? '十教' : '西校区')).join('\n');
    await click('[data-read]');
    expect(all('[data-import-rows] li')).toHaveLength(24);
    await click('[data-import-more]');
    expect(all('[data-import-rows] li')).toHaveLength(48);
    const input = get('.import-review input[type=text]');
    input.value = '周二 西校';
    input.dispatchEvent(new Event('input'));
    await nextTick();
    await click('[data-import-select]');
    expect(get('[data-apply]').textContent).toBe('确认导入 1 项');
    await click('[data-import-reset]');
    await click('[data-import-select]');
    await click('[data-import-select]');
    expect(get('[data-apply]').disabled).toBe(true);
    await click('[data-return]');
    expect(get('.import-review')).toBeNull();
    expect(get('[data-paste]').value).toContain('试验499');
    expect(schedule.read()).toEqual(entries);
  });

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
