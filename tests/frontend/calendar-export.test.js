import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { calendarReview } from '../../ui/src/calendar-review.js';
import { releaseDetached } from '../../ui/src/runtime.js';
import {
  DAY, WEEK, calendarSelection, iso, schedule, termsOf, toCalendar,
} from '../../docs/javascripts/schedule.js?v=20261226-6';
import { openSchool, openTimetable, schoolCalendar, schoolEvents } from '../../docs/javascripts/calendar-export.js';

const autumn = Date.parse('2026-09-07');
const sample = {
  id: 'linear', title: '线性代数', kind: 'course', place: '十教 302', start: '08:00', end: '09:45',
  term: '2026-09-07', weeks: 20, first: 1, last: 11, weekday: 0, repeat: 'odd', skip: [3, 7],
};
const exam = {
  id: 'exam', title: '模拟考试', kind: 'exam', place: '十一教', start: '09:00', end: '10:30',
  date: '2027-01-11', repeat: 'once',
};
const entries = [sample, exam];
const date = weeks => autumn + weeks * WEEK;
const raw = {
  school: readFileSync('docs/school-calendar/index.md', 'utf8'),
  timetable: readFileSync('docs/tools/timetable.md', 'utf8'),
};
const root = document.createElement('div');
root.innerHTML = raw.school;
const terms = termsOf(root.querySelector('.ujn-term'));
const panels = root.querySelectorAll('[data-term-summary]');
const events = (index, group = 'returning', weeks = false) =>
  schoolEvents(terms[index], panels[index], group, weeks);

describe('筛选课表并生成 iCalendar', () => {
  it('时间范围按实际到课日截取，起始日算入，下一天的零点为上界', () => {
    expect(calendarSelection(entries, { from: date(2), until: date(8) })[0].dates.map(iso)).toEqual(['2026-10-05']);
    expect(calendarSelection(entries, { from: date(6), until: date(7) })).toEqual([]);
    const all = calendarSelection(entries, { from: autumn, until: date(10) + DAY });
    expect(all).toEqual([{ item: sample, dates: [0, 4, 8, 10].map(date), partial: false }]);
    expect(calendarSelection([null, sample, exam], { kind: 'exam' })).toEqual([
      { item: exam, dates: [Date.parse(exam.date)], partial: false },
    ]);
    expect(calendarSelection(entries, { kind: 'task' })).toEqual([]);
  });

  it('截取的重复项以实际首尾为界，保留期间的停课，和整学期的 UID 分离', () => {
    const filtered = toCalendar(entries, autumn, { from: date(1), until: date(9) });
    expect(filtered).toContain('UID:linear.2026-10-05.2026-11-02@ujn-guide.local');
    expect(filtered).toContain('DTSTART:20261005T000000Z\r\nDTEND:20261005T014500Z');
    expect(filtered).toContain('RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3\r\nEXDATE:20261019T000000Z');
    expect(filtered).not.toContain('20260921');
    expect(filtered).not.toContain('模拟考试');
    expect(toCalendar(entries, autumn, { from: date(4), until: date(9) })).toBe(filtered);
    expect(toCalendar(entries, autumn)).toContain('UID:linear@ujn-guide.local');
    const week = toCalendar(entries, autumn, { from: date(4), until: date(5) });
    expect(week).not.toMatch(/RRULE|EXDATE|VALARM/);
    expect(week.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });

  it('地点默认保留，可关闭；提醒严格限定时间并按 UTF-8 字节数折行', () => {
    const item = { ...sample, title: '实验,报告;一\\二' + '📚复习'.repeat(12) };
    const output = toCalendar([item], autumn, { omitPlace: true, reminder: 15 });
    expect(output).not.toContain('LOCATION:');
    expect(output).toContain('BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT15M\r\n');
    const text = output.replaceAll('\r\n ', '');
    expect(text).toContain('DESCRIPTION:实验\\,报告\\;一\\\\二' + '📚复习'.repeat(12));
    expect(text).toContain('END:VALARM\r\nEND:VEVENT\r\n');
    for (const line of output.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(toCalendar([item], autumn)).toContain('LOCATION:十教 302');
    for (const bad of [16, -15, 1.5, '15', NaN]) {
      expect(() => toCalendar([item], autumn, { reminder: bad })).toThrow(RangeError);
    }
  });
});

describe('直接使用校历正文', () => {
  it('秋季按身份区分报到与上课时间，集中考试跨年且含最后一个周日', () => {
    const returning = schoolCalendar(terms[0], events(0), autumn);
    expect(returning).toContain('DTSTART;VALUE=DATE:20260905\r\nDTEND;VALUE=DATE:20260907');
    expect(returning).toContain('在校生开始上课');
    expect(returning).not.toContain('新生');
    const fresh = schoolCalendar(terms[0], events(0, 'freshman', true), autumn);
    expect(fresh).not.toContain('在校生');
    expect(fresh).toContain('新生开始上课\r\nDTSTART;VALUE=DATE:20260928');
    expect(fresh).toContain('DTSTART;VALUE=DATE:20270111\r\nDTEND;VALUE=DATE:20270125');
    expect(fresh).toContain('第 20 周（双周）');
    expect(fresh.match(/TRANSP:TRANSPARENT/g)).toHaveLength(23);
    expect(new Set(fresh.match(/^UID:.+$/gm)).size).toBe(23);
    expect(fresh).not.toMatch(/LOCATION|VALARM|RRULE/);
  });

  it('春季的第一周与考试周正确，短学期保留周五结束日', () => {
    const spring = events(1, 'returning', true);
    expect(spring).toHaveLength(22);
    expect(spring.find(e => e.id === 'week-1').start).toBe(Date.parse('2027-02-22'));
    expect(spring.find(e => e.id === 'exams').start).toBe(Date.parse('2027-06-21'));
    const summer = schoolCalendar(terms[2], events(2), autumn);
    expect(summer).toContain('DTSTART;VALUE=DATE:20270705\r\nDTEND;VALUE=DATE:20270724');
    expect(summer).not.toContain('考试');
    expect(summer.match(/BEGIN:VEVENT/g)).toHaveLength(1);
  });
});

describe('导出选项和提交确认', () => {
  let dialog, save;
  const get = selector => dialog.querySelector(selector);
  const field = name => get('form').elements.namedItem(name);
  const fill = (name, value) => {
    field(name).value = value;
    field(name).dispatchEvent(new Event('change', { bubbles: true }));
  };
  const submit = () => get('form').dispatchEvent(new Event('submit', { cancelable: true }));
  const count = () => get('[data-cal-count]').textContent;
  const blocked = () => get('[data-export-apply]').disabled;
  const display = (view = 'timetable') => {
    document.body.innerHTML = raw[view];
    dialog = document.querySelector('[data-export-dialog]');
    Object.assign(dialog, {
      showModal() { this.open = true; },
      close() { this.open = false; },
    });
    if (view === 'timetable') openTimetable(dialog, date(8), terms);
    else openSchool(dialog, terms[0], panels[0]);
  };
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-05T12:00:00+08:00'));
    localStorage.clear();
    schedule.write(entries);
    save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL() { return 'blob:preview'; }
      static revokeObjectURL() {}
    });
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    localStorage.clear();
    document.body.replaceChildren();
    releaseDetached();
  });

  it('Vue 预览显示实际开课日，切换范围仍排除未选日程，关闭后清空选项', async () => {
    display();
    dialog.close();
    const review = await calendarReview(dialog);
    await openTimetable(dialog, date(8), terms, review);
    get('[data-choose-events]').click();
    await nextTick();
    get('[data-cal-expand]').click();
    await nextTick();
    expect([...dialog.querySelectorAll('.cal-dates time')].map(el => el.dateTime))
      .toEqual(['2026-09-07', '2026-10-05', '2026-11-02', '2026-11-16']);
    get('.cal-choice:first-child input').click();
    expect(count()).toBe('1 项安排 · 共 1 次');
    fill('kind', 'course');
    expect(blocked()).toBe(true);
    expect(count()).toContain('尚未选择');
    fill('kind', '');
    field('location').click();
    await nextTick();
    expect(get('.cal-check-list').textContent).not.toContain('十教');
    expect(count()).toBe('1 项安排 · 共 1 次');
    submit();
    expect(save).toHaveBeenCalledOnce();
    dialog.dispatchEvent(new Event('close'));
    expect(get('[data-campus-component="CalendarReview"]')).toBeNull();
    await openTimetable(dialog, date(4), terms, await calendarReview(dialog));
    expect(count()).toBe('2 项安排 · 共 5 次');
  });

  it('校历导出可单独选校历标记，全不选时禁用下载，选新生后仅展示适用标记', async () => {
    display('school');
    dialog.close();
    await openSchool(dialog, terms[0], panels[0], await calendarReview(dialog));
    get('[data-cal-select]').click();
    expect(blocked()).toBe(true);
    submit();
    expect(save).not.toHaveBeenCalled();
    await nextTick();
    get('.cal-choice:last-child input').click();
    expect(count()).toContain('1 条全天标记');
    fill('audience', 'freshman');
    field('weeks').click();
    await nextTick();
    expect(count()).toContain('23 条全天标记');
    expect(get('.cal-check-list').textContent).not.toContain('在校生');
    expect(get('.cal-check-list').textContent).toContain('新生报到');
    expect(dialog.querySelectorAll('.cal-choice')).toHaveLength(12);
    get('.cal-more').click();
    await nextTick();
    expect(dialog.querySelectorAll('.cal-choice')).toHaveLength(23);
  });

  it('切换周、今天起、类型、学期和自选日期，预览按实际次数计数', () => {
    display();
    expect(count()).toBe('2 项安排 · 共 5 次');
    fill('range', 'future');
    expect(count()).toBe('2 项安排 · 共 4 次');
    fill('range', 'week');
    expect(count()).toBe('1 项安排 · 共 1 次');
    expect(get('[data-cal-span]').textContent).toBe('2026-11-02');
    fill('kind', 'exam');
    expect(blocked()).toBe(true);
    submit();
    expect(save).not.toHaveBeenCalled();
    fill('range', terms[1].term);
    expect(blocked()).toBe(true);
    fill('range', terms[0].term);
    expect(count()).toBe('1 项安排 · 共 1 次');
    fill('range', 'custom');
    expect(field('from').disabled).toBe(false);
    fill('from', exam.date);
    expect(count()).toContain('检查起止日期');
    expect(blocked()).toBe(true);
    fill('through', exam.date);
    expect(blocked()).toBe(false);
    expect(get('[data-cal-span]').textContent).toBe(exam.date);
    expect(submit()).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
    openTimetable(dialog, date(4), terms);
    expect(field('range').value).toBe('all');
    expect(field('kind').value).toBe('');
    expect(field('from').disabled).toBe(true);
    expect(get('[data-custom-dates]').hidden).toBe(true);
    get('[data-export-cancel]').click();
    expect(dialog.open).toBe(false);
  });

  it('另一标签修改课表后，先更新预览，再由本人确认', () => {
    display();
    schedule.write([sample]);
    submit();
    expect(save).not.toHaveBeenCalled();
    expect(get('[data-cal-alert]').hidden).toBe(false);
    expect(count()).toBe('1 项安排 · 共 4 次');
    submit();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('今天起的面板跨北京时间午夜时提醒核对更新后的日期', () => {
    display();
    fill('range', 'future');
    vi.setSystemTime(new Date('2026-10-05T16:00:01Z'));
    submit();
    expect(save).not.toHaveBeenCalled();
    expect(get('[data-cal-alert]').hidden).toBe(false);
    expect(count()).toBe('2 项安排 · 共 3 次');
    submit();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('校历切换人群后实时更新，重新打开时重置表单和适用选项', () => {
    display('school');
    expect(get('[data-cal-audience]').hidden).toBe(false);
    expect(count()).toContain('3 条全天标记');
    fill('audience', 'freshman');
    field('weeks').click();
    expect(count()).toContain('23 条全天标记');
    expect(get('[data-school-events]').textContent).toContain('新生开始上课9月28日');
    get('[data-export-cancel]').click();
    expect(save).not.toHaveBeenCalled();
    openSchool(dialog, terms[2], panels[2]);
    expect(get('[data-cal-audience]').hidden).toBe(true);
    expect(field('weeks').checked).toBe(false);
    expect(count()).toContain('1 条全天标记');
    submit();
    expect(save).toHaveBeenCalledTimes(1);
    expect(dialog.open).toBe(false);
  });
});
