import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beijingDay, byDay, conflictIds, datesOf, exceptDate, firstConflict, iso, monday, schedule, toCalendar,
  validDate, validEntry, WEEK, weekNumbers,
} from '../../docs/javascripts/schedule.js?v=20261229-2';
import { mount } from '../../docs/javascripts/timetable.js';
import { mount as calendar } from '../../docs/javascripts/calendar.js';

const single = {
  id: 'sample_1', title: '英语', place: '第十教学楼', kind: 'course', start: '08:00', end: '09:00',
  repeat: 'once', date: '2026-12-28',
};
const { date, ...withoutDate } = single;
const recurring = {
  ...withoutDate, id: 'repeated', repeat: 'odd', term: '2026-09-07', weeks: 20,
  first: 16, last: 20, weekday: 0,
};

describe('个人课表数据', () => {
  it('按北京时间换日，周末不提前换周，校历单周从第 1 周开始', () => {
    expect(iso(beijingDay(Date.parse('2026-12-27T15:59:59Z')))).toBe('2026-12-27');
    expect(iso(beijingDay(Date.parse('2026-12-27T16:00:00Z')))).toBe(date);
    expect(iso(monday(Date.parse('2027-01-03')))).toBe(date);
    expect(datesOf(recurring).map(iso)).toEqual(['2026-12-28', '2027-01-11']);
    const even = { ...recurring, repeat: 'even', weekday: 6 };
    expect(datesOf(even).map(iso)).toEqual(['2026-12-27', '2027-01-10', '2027-01-24']);
    expect(datesOf({ ...even, repeat: 'all' })).toHaveLength(5);
    const start = Date.parse(date);
    expect(byDay([single, recurring, even], start, start + WEEK).get(start)).toHaveLength(2);
  });

  it('相邻时段、交错单双周与自身不算冲突，只报告第一个实际重叠的日期', () => {
    expect(firstConflict(recurring, [recurring, { ...single, start: '09:00', end: '09:40' }])).toBeNull();
    expect(firstConflict(recurring, [{ ...recurring, id: 'other', repeat: 'even' }])).toBeNull();
    expect(firstConflict(recurring, [single])).toEqual({ stamp: Date.parse(date), other: single });
  });

  it('批量检测包含关系与链式重叠，只在实际相交的那周提示', () => {
    const entries = [recurring,
      { ...single, id: 'long', start: '07:30', end: '10:10' },
      { ...single, id: 'short', start: '09:30', end: '09:35' },
      { ...single, id: 'edge', start: '10:09', end: '11:00' },
      { ...single, id: 'adjacent', start: '11:00', end: '11:20' },
      { ...recurring, id: 'even', repeat: 'even' }];
    expect(conflictIds(byDay(entries))).toEqual(new Set(['repeated', 'long', 'short', 'edge']));
    expect(conflictIds(byDay(entries, Date.parse('2027-01-01'))).size).toBe(0);
  });

  it('过滤损坏或超界的记录，拒绝日历属性注入', () => {
    expect(validDate('2028-02-29')).toBe(true);
    expect(validDate('2027-02-29')).toBe(false);
    expect(validEntry(single)).toBe(true);
    expect(validEntry(recurring)).toBe(true);
    for (const part of [null, { ...single, kind: 'constructor' }, { ...single, id: '1\r\nBEGIN:VEVENT' },
      { ...single, title: '\n' }, { ...single, time: '', start: '00:70' }, { ...single, end: '08:00' },
      { ...recurring, term: '2026-09-08' }, { ...recurring, weeks: 101 }, { ...recurring, last: 16 },
      { ...recurring, first: 22 }, { ...recurring, weekday: -1 }]) {
      expect(validEntry(part)).toBe(false);
    }
  });

  it('导出真实 UTC 时刻、有限重复、特殊字符和不切断中文的折行', () => {
    const title = '中文课🎒'.repeat(10);
    const ics = toCalendar([recurring, { ...single, title, start: '07:30', place: 'A,B;C\\D' }], 0);
    const joined = ics.replace(/\r\n /g, '');
    expect(joined).toContain('DTSTAMP:19700101T000000Z');
    expect(joined).toContain('DTSTART:20261227T233000Z\r\nDTEND:20261228T010000Z');
    expect(joined).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=2');
    expect(joined).toContain('LOCATION:A\\,B\\;C\\\\D');
    expect(joined).toContain('SUMMARY:' + title);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it('导出分段课程时计算首尾、单双周，排除中间的停课日', () => {
    const item = { ...recurring, first: 9, skip: [9, 13, 15, 19] };
    expect(validEntry(item)).toBe(true);
    expect(weekNumbers(item)).toEqual([9, 11, 13, 15, 17, 19]);
    expect(datesOf(item).map(iso)).toEqual(['2026-11-16', '2026-12-28']);
    const exported = toCalendar([item]);
    expect(exported).toContain('DTSTART:20261116T000000Z');
    expect(exported).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=4');
    expect(exported).toContain('EXDATE:20261130T000000Z,20261214T000000Z\r\n');
    const one = exceptDate(item, Date.parse(date));
    expect(one.skip).toEqual([9, 13, 15, 17, 19]);
    expect(toCalendar([one])).not.toMatch(/EXDATE|RRULE/);
    expect(exceptDate(one, Date.parse('2026-11-16'))).toBeNull();
    expect(exceptDate(one, Date.parse(date))).toBe(one);
    expect(firstConflict(one, [single])).toBeNull();
    for (const skip of [[16], [17, 17], [17, 19], [-1], [21], null, true, '17', [17.1], ['17']]) {
      expect(validEntry({ ...recurring, skip })).toBe(false);
    }
    expect(validEntry({ ...single, skip: [17] })).toBe(false);
  });
});

const text = readFileSync('docs/tools/timetable.md', 'utf8');
const get = selector => document.querySelector(selector);
const field = name => get('[name="' + name + '"]');
const fill = (name, value) => {
  field(name).value = value;
  field(name).dispatchEvent(new Event('input', { bubbles: true }));
};
const submit = () => get('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
const term = { termStart: recurring.term, termWeeks: '20', termExams: '19' };
function display(hash = '', extra = {}) {
  history.replaceState({}, '', '/tools/timetable/' + hash);
  document.body.innerHTML = text;
  const root = get('[data-ujn-timetable]');
  const dialog = get('dialog');
  Object.assign(dialog, {
    showModal() { this.open = true; },
    close() { this.open = false; },
  });
  Object.assign(root.dataset, term, extra);
  mount(root);
  mount(root);
}
describe('个人课表页面及首页联动', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T17:00:00+08:00'));
    localStorage.clear();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    document.body.replaceChildren();
    history.replaceState({}, '', '/');
    localStorage.clear();
  });

  it('手动录入可按作息节次填充，预览和修改其他学期时不把原课程移到新学期', () => {
    display('#new-2026-12-28', {
      terms: JSON.stringify([
        { term: '2026-09-07', weeks: 20, exams: 19, name: '秋季' },
        { term: '2027-02-22', weeks: 19, exams: 18, name: '春季' },
        { term: '2027-07-05', weeks: 3, exams: 0, name: '夏季', until: '2027-07-23' },
      ]),
      periods: JSON.stringify([['08:00', '08:50'], ['08:55', '09:45']]),
    });
    expect(get('[data-campus-periods]').hidden).toBe(false);
    expect(get('[data-plan-week]').options).toHaveLength(43);
    fill('title', '大学物理');
    fill('repeat', 'all');
    expect(field('term').value).toBe('2026-09-07');
    fill('term', '2027-02-22');
    expect(field('last').value).toBe('19');
    fill('lesson', '08:00–09:45');
    expect(field('start').value).toBe('08:00');
    expect(field('end').value).toBe('09:45');
    fill('end', '09:50');
    expect(field('lesson').value).toBe('');
    fill('end', '09:45');
    expect(field('lesson').value).toBe('08:00–09:45');
    submit();
    expect(schedule.read()[0]).toMatchObject({ term: '2027-02-22', weeks: 19, first: 1, last: 19 });
    expect(location.hash).toBe('#day-2027-02-22');
    const jump = get('[data-plan-week]');
    jump.value = String(Date.parse('2027-07-19'));
    jump.dispatchEvent(new Event('change'));
    expect(get('[data-week-label]').textContent).toContain('第 3 周 · 单周');
    expect(get('.plan-row')).toBeNull();
    get('[data-week-days] button:last-child').click();
    expect(get('[data-week-label]').textContent).toBe('校历学期外');
    get('[data-view=list]').click();
    get('.plan-row').click();
    expect(field('term').value).toBe('2027-02-22');
    expect(field('lesson').value).toBe('08:00–09:45');
  });

  it('从指定日期进入，可新增、重访、编辑和确认删除，重复初始化不会叠加事件', () => {
    display('#new-' + date);
    expect(get('dialog').open).toBe(true);
    expect(field('date').value).toBe(date);
    expect(location.hash).toBe('');
    expect(document.querySelectorAll('[data-week-days] button')).toHaveLength(7);
    fill('title', '<img src=x>');
    fill('start', '10:00');
    fill('end', '09:00');
    submit();
    expect(get('[data-warning]').textContent).toContain('结束时间');
    expect(schedule.read()).toHaveLength(0);
    fill('end', '11:00');
    submit();
    expect(get('.plan-row').textContent).toContain('<img src=x>');
    expect(get('.plan-row img')).toBeNull();
    expect(schedule.read()).toHaveLength(1);
    display('#day-' + date);
    expect(get('[data-week-label]').textContent).toBe('第 17 周 · 单周');
    get('.plan-row').click();
    fill('title', '英语');
    fill('repeat', 'even');
    fill('first', '17');
    fill('last', '17');
    submit();
    expect(get('[data-warning]').textContent).toContain('教学周');
    fill('last', '20');
    submit();
    expect(schedule.read()[0]).toMatchObject({ title: '英语', repeat: 'even', first: 17, last: 20 });
    expect(get('[data-week-label]').textContent).toBe('第 18 周 · 双周');
    get('[data-now]').click();
    expect(get('[data-week-label]').textContent).toBe('第 16 周 · 双周');
    get('[data-view=list]').click();
    get('.plan-row').click();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    get('[data-remove]').click();
    expect(schedule.read()).toHaveLength(1);
    get('[data-remove]').click();
    expect(schedule.read()).toEqual([]);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('全部重复安排'));
  });

  it('重复冲突需再次确认，修改输入后会重新检查，更新时不会覆盖跨标签页更改', () => {
    schedule.write([recurring]);
    display('#new-' + date);
    fill('title', '会议');
    fill('start', '08:10');
    fill('end', '09:10');
    submit();
    expect(get('[data-warning]').textContent).toContain('英语');
    fill('start', '08:11');
    submit();
    expect(schedule.read()).toHaveLength(1);
    submit();
    expect(schedule.read()).toHaveLength(2);
    expect(document.querySelectorAll('.plan-conflict')).toHaveLength(2);
    get('.plan-row').click();
    schedule.write([single]);
    window.dispatchEvent(new StorageEvent('storage', { key: schedule.name }));
    submit();
    expect(get('[data-warning]').textContent).toContain('其他标签页');
    expect(schedule.read()).toEqual([single]);
  });

  it('从整周课表修改本周较早的重复课程，留在原周并能打印、切回单日', () => {
    schedule.write([{ ...recurring, repeat: 'all' }]);
    display();
    get('[data-view=week]').click();
    expect(document.querySelectorAll('.plan-column')).toHaveLength(7);
    expect(get('[data-print-week]').hidden).toBe(false);
    expect(get('[data-total]').textContent).toContain('1 项');
    const print = vi.spyOn(window, 'print').mockImplementation(() => {});
    get('[data-print-week]').click();
    expect(print).toHaveBeenCalledTimes(1);
    get('.plan-column .plan-row').click();
    fill('place', '图书馆');
    submit();
    expect(get('[data-week-label]').textContent).toContain('16 周');
    expect(get('.plan-column .plan-row').textContent).toContain('图书馆');
    get('.plan-day-heading').click();
    expect(get('[data-print-week]').hidden).toBe(true);
    expect(get('[data-list-label]').textContent).toContain('12月21日');
    expect(get('[data-view=day]').getAttribute('aria-pressed')).toBe('true');
  });

  it('临时调课默认只改这一天，原样保存不拆分，移动时仍检查与其他周的冲突', () => {
    const series = { ...recurring, repeat: 'all' };
    schedule.write([series]);
    display('#day-' + date);
    get('.plan-row').click();
    expect(get('[data-edit-scope]').hidden).toBe(false);
    expect(get('[data-scope=one]').textContent).toContain('12月28日');
    expect(field('repeat').disabled).toBe(true);
    submit();
    expect(schedule.read()).toEqual([series]);
    get('.plan-row').click();
    fill('date', '2027-01-04');
    fill('place', '十一教');
    submit();
    expect(get('[data-warning]').textContent).toContain('重叠');
    expect(schedule.read()).toEqual([series]);
    fill('date', '2027-01-05');
    submit();
    const [original, replacement] = schedule.read();
    expect(original).toEqual({ ...series, skip: [17] });
    expect(replacement).toMatchObject({ repeat: 'once', date: '2027-01-05', title: '英语', place: '十一教' });
    expect(replacement.id).not.toBe(original.id);
    expect(location.hash).toBe('#day-2027-01-05');
    expect(datesOf(original).map(iso)).toEqual(['2026-12-21', '2027-01-04', '2027-01-11', '2027-01-18']);
    const ics = toCalendar([original, replacement]);
    expect(ics).toContain('EXDATE:20261228T000000Z');
    expect(ics).toContain('DTSTART:20270105T000000Z');
  });

  it('可以单独停课，从全部安排恢复该周，或重新指定需要上课的周次', () => {
    const series = { ...recurring, repeat: 'all' };
    schedule.write([series]);
    display('#day-' + date);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    get('.plan-row').click();
    get('[data-remove]').click();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('仅删除 2026-12-28'));
    expect(schedule.read()).toEqual([series]);
    get('[data-remove]').click();
    expect(schedule.read()).toEqual([{ ...series, skip: [17] }]);
    expect(get('.plan-row')).toBeNull();
    get('[data-view=list]').click();
    expect(get('.plan-row').textContent).toContain('跳过第 17 周');
    get('.plan-row').click();
    expect(get('[data-edit-scope]').hidden).toBe(true);
    get('[data-choose-weeks]').click();
    expect(get('[data-week="17"]').getAttribute('aria-pressed')).toBe('false');
    get('[data-restore-weeks]').click();
    get('[data-week="18"] small').click();
    get('[data-week="19"]').click();
    fill('title', '听力');
    submit();
    expect(schedule.read()).toEqual([{ ...series, title: '听力', skip: [18, 19] }]);
    get('.plan-row').click();
    get('[data-scope=all]').click();
    expect(field('repeat').disabled).toBe(false);
    expect(field('repeat').value).toBe('all');
    get('[data-choose-weeks]').click();
    for (const week of [16, 17, 20]) get('[data-week="' + week + '"]').click();
    submit();
    expect(get('[data-warning]').textContent).toContain('至少保留一周');
    get('[data-restore-weeks]').click();
    submit();
    expect(schedule.read()).toEqual([{ ...series, title: '听力' }]);
  });

  it('切回全程时保留单双周，临时调课和删除也不覆盖其他标签页的改动', () => {
    schedule.write([recurring]);
    display('#day-' + date);
    get('.plan-row').click();
    fill('date', '2027-03-22');
    get('[data-scope=all]').click();
    expect(field('repeat').value).toBe('odd');
    expect(field('term').value).toBe(recurring.term);
    get('[data-scope=one]').click();
    schedule.write([single]);
    submit();
    expect(get('[data-warning]').textContent).toContain('其他标签页');
    vi.spyOn(window, 'confirm').mockReturnValueOnce(true);
    get('[data-remove]').click();
    expect(schedule.read()).toEqual([single]);
  });

  it('可以复用本人录过的时段，日期写回地址但不带课程内容', () => {
    schedule.write([single, { ...single, id: 'more', title: '助教', date: '2026-12-29' }]);
    display();
    get('[data-later]').click();
    expect(location.hash).toBe('#day-2027-01-02');
    get('[data-new]').click();
    expect(document.querySelectorAll('[data-slots] button')).toHaveLength(1);
    get('[data-slots] button').click();
    expect(field('start').value).toBe('08:00');
    expect(field('end').value).toBe('09:00');
    fill('title', 'personal');
    fill('place', 'private-venue');
    submit();
    expect(location.hash).toBe('#day-2027-01-02');
    get('[data-now]').click();
    expect(location.hash).toBe('');
  });

  it('在北京时间的开始和结束时刻自动切换日程预览，切换日期后不跳回', () => {
    vi.setSystemTime(new Date('2026-12-28T07:59:30+08:00'));
    schedule.write([single, { ...single, id: 'second', title: '程序设计', start: '13:00', end: '15:00' }]);
    document.body.innerHTML = '<div class="ujn-page">' + readFileSync('docs/index.md', 'utf8') + '</div>';
    const root = get('[data-ujn-today]');
    Object.assign(root.dataset, term);
    calendar(root);
    const summary = get('.ujn-agenda-summary');
    const countdown = get('.ujn-agenda-countdown');
    expect(summary.textContent).toContain('英语下一项');
    expect(countdown.textContent).toBe('1 分钟后');
    vi.advanceTimersByTime(30_000);
    expect(summary.textContent).toContain('英语进行中');
    const title = summary.querySelector('strong');
    vi.advanceTimersByTime(1800_000);
    expect(countdown.textContent).toBe('还剩 30 分钟');
    expect(summary.style.getPropertyValue('--agenda-progress')).toBe('50%');
    expect(summary.querySelector('strong')).toBe(title);
    vi.advanceTimersByTime(1800_000);
    expect(summary.textContent).toContain('程序设计下一项');
    get('.ujn-agenda-strip button:nth-child(2)').click();
    expect(countdown.hidden).toBe(true);
    vi.advanceTimersByTime(4 * 3600_000);
    expect(summary.textContent).not.toContain('程序设计');
    get('.ujn-agenda-strip button:first-child').click();
    expect(summary.textContent).toContain('程序设计进行中');
    vi.advanceTimersByTime(2 * 3600_000);
    expect(summary.textContent).toContain('程序设计今日已结束');
    expect(countdown.hidden).toBe(true);
    expect(summary.textContent).toContain('另有 1 项日程');
    schedule.write([single, { ...single, id: 'long', title: '全天实验', start: '07:00', end: '14:00' }]);
    window.dispatchEvent(new StorageEvent('storage', { key: schedule.name }));
    expect(summary.textContent).toContain('全天实验今日已结束');
  });

  it('整周视图仅标记今天的重复项，切换日期和清空后停止倒计时', () => {
    vi.setSystemTime(new Date('2026-12-28T07:59:30+08:00'));
    schedule.write([recurring, single, { ...single, id: 'later', date: '2026-12-29' }]);
    display();
    expect(document.querySelectorAll('[data-phase=next]')).toHaveLength(2);
    const button = get('[data-phase=next]');
    button.focus();
    vi.advanceTimersByTime(30000);
    expect(document.activeElement).toBe(button);
    expect(button.querySelector('.plan-due').textContent).toContain('还剩 60 分钟');
    get('[data-week-days] button:nth-child(2)').click();
    expect(get('.plan-due')).toBeNull();
    get('[data-view=week]').click();
    expect(document.querySelectorAll('.plan-column [data-phase=active]')).toHaveLength(2);
    get('[data-view=list]').click();
    expect(get('.plan-due')).toBeNull();
    get('[data-view=week]').click();
    schedule.write([]);
    window.dispatchEvent(new StorageEvent('storage', { key: schedule.name }));
    vi.advanceTimersByTime(0); // 先执行 jsdom 为 localStorage 排队的通知
    expect(get('.plan-due')).toBeNull();
    expect(vi.getTimerCount()).toBe(1); // 只剩午夜换日
  });

  it('首页初始展示真实校历，选择日期与新增链接联动，跨年午夜刷新', () => {
    document.body.innerHTML = '<div class="ujn-page">' + readFileSync('docs/index.md', 'utf8') + '</div>';
    const root = get('[data-ujn-today]');
    Object.assign(root.dataset, term);
    calendar(root);
    expect(get('.ujn-agenda-summary').textContent).toContain('16 天');
    get('.ujn-agenda-strip button:last-child').click();
    expect(get('[data-add-event]').hash).toBe('#new-2026-12-27');
    schedule.write([{ ...single, date: '2026-12-27' }]);
    window.dispatchEvent(new StorageEvent('storage', { key: schedule.name }));
    expect(get('.ujn-agenda-summary').textContent).toContain('英语');
    expect(get('.ujn-agenda-summary').hash).toBe('#day-2026-12-27');
    vi.advanceTimersByTime(6 * 86400000);
    expect(get('[data-add-event]').hash).toBe('#new-2027-01-01');
    expect(get('.ujn-agenda-summary').textContent).toContain('10 天');
  });
});
