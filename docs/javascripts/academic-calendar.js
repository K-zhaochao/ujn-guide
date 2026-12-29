/* 以 UTC 零点表示北京日期。周视图遵循学期边界，月视图也能查看报到日和学期间隔。 */
import {
  DAY, WEEK, beijingDay, byDay, examWeek, inTerm, iso, kinds, monday, schedule,
  shortDate, termFor, termsOf, termWeek, validDate, weekday, weekdays,
} from './schedule.js?v=20261229-2';
import { currentSlots, minuteClock, watchDay } from './schedule-clock.js?v=20261229-2';
import { openSchool, schoolEvents } from './calendar-export.js?v=20261229-2';

function monthStart(stamp, offset = 0) {
  const d = new Date(stamp);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1);
}

function monthLabel(first) {
  const d = new Date(first);
  return d.getUTCFullYear() + ' 年 ' + (d.getUTCMonth() + 1) + ' 月';
}

export function calendarSource(root) {
  const terms = termsOf(root);
  const panels = [...root.querySelectorAll('[data-term-summary]')];
  const dialog = root.querySelector('[data-export-dialog]');
  const timetable = root.querySelector('[data-open-week]')?.href;
  if (!terms.length || terms.length !== panels.length || !timetable || !dialog) return null;

  // 关键节点与 .ics 下载使用同一套区间，保留新生和在校生不同的报到日期。
  const events = terms.flatMap((term, i) => schoolEvents(term, panels[i], 'all', false))
    .map(item => ({ ...item, label: item.title.split(' · ').at(-1) }))
    .sort((a, b) => a.start - b.start);
  const min = monthStart(Math.min(terms[0].start, ...events.map(event => event.start)));
  const max = monthStart(terms.at(-1).end, 1) - DAY;
  const months = [];
  for (let stamp = min; stamp <= max; stamp = monthStart(stamp, 1)) {
    months.push({ stamp, label: monthLabel(stamp) });
  }
  const within = stamp => Number.isFinite(stamp) && stamp >= min && stamp <= max;
  const termAt = stamp => termFor(terms, stamp);
  const fit = (stamp, term = termAt(stamp)) => stamp < term.start ? term.start
    : stamp > term.end ? monday(term.end) : stamp;

  function weekTitle(term, week) {
    const type = examWeek(term, week) ? '集中考试周' : (week % 2 ? '单周' : '双周');
    return '第 ' + week + ' 周 · ' + type;
  }

  function teaching(stamp) {
    const term = termAt(stamp);
    if (!inTerm(term, stamp)) return { term, week: 0, exam: false, label: '教学周外' };
    const week = termWeek(stamp, term.start);
    return { term, week, exam: examWeek(term, week), label: weekTitle(term, week) };
  }

  function day(stamp, entries) {
    const info = teaching(stamp);
    const markers = events.filter(event => event.start <= stamp && stamp <= event.end);
    const items = entries.get(stamp) || [];
    const title = shortDate(stamp) + ' 星期' + weekdays[weekday(stamp)];
    const description = [title, info.label, ...markers.filter(marker => marker.id !== 'exams')
      .map(marker => marker.label), items.length + ' 项日程'].join('，');
    return {
      ...info, stamp, title, description, markers, items, date: iso(stamp),
      number: new Date(stamp).getUTCDate(),
    };
  }

  function moveMonth(stamp, start) {
    // 翻到天数更少的月份时留在月末，例如 1 月 31 日 → 2 月 28 日。
    return Math.min(start + stamp - monthStart(stamp), monthStart(start, 1) - DAY);
  }

  function period(stamp, monthly, entries) {
    const selected = day(stamp, entries);
    const { term } = selected;
    const first = monthly ? monthStart(stamp) : monday(stamp);
    const last = monthly ? monthStart(stamp, 1) - DAY : Math.min(first + WEEK - DAY, term.end);
    const previous = monthly ? (first > min ? moveMonth(stamp, monthStart(first, -1)) : null)
      : first > term.start ? stamp - WEEK : null;
    const next = monthly ? (last < max ? moveMonth(stamp, last + DAY) : null)
      : last < term.end ? Math.min(term.end, stamp + WEEK) : null;
    const rows = [];
    for (let start = monday(first); start <= last; start += WEEK) {
      const days = weekdays.map((_, index) => {
        const date = start + index * DAY;
        return date < first || date > last ? null : day(date, entries);
      });
      rows.push({ ...teaching(start), start, days });
    }
    return {
      selected, first, last, rows, previous, next,
      title: monthly ? monthLabel(first) : selected.label,
      subtitle: monthly ? selected.label : shortDate(first) + ' – ' + shortDate(last),
      milestones: events.filter(event => event.end >= first && event.start <= last),
      upcoming: events.find(event => event.start > stamp),
      hasItems: rows.some(row => row.days.some(cell => cell?.items.length)),
    };
  }
  return {
    terms, months, panels, dialog, timetable, weekdays, kinds, within, fit, termAt, period, moveMonth,
    iso, shortDate, today: beijingDay(), storageKey: schedule.name, currentSlots,
    read: () => byDay(schedule.read(), min, max + DAY),
    watchDate: callback => watchDay(root, callback),
    clock: paint => minuteClock(root, paint),
    fromHash(hash) {
      const raw = hash.startsWith('#date-') && hash.slice(6);
      const stamp = validDate(raw) && Date.parse(raw);
      return within(stamp) ? stamp : null;
    },
    jumpWeek: (term, n) => term.start + (n - 1) * WEEK,
    weekTitle,
    exportTerm: (term, review) => openSchool(dialog, term, panels[terms.indexOf(term)], review),
    move(stamp, key, monthly) {
      const start = monday(stamp);
      const target = {
        ArrowLeft: stamp - DAY, ArrowRight: stamp + DAY, ArrowUp: stamp - WEEK, ArrowDown: stamp + WEEK,
        Home: start, End: start + 6 * DAY,
      }[key];
      if (!Number.isFinite(target)) return null;
      const term = termAt(stamp);
      return monthly ? Math.max(min, Math.min(max, target)) : Math.max(term.start, Math.min(term.end, target));
    },
  };
}
