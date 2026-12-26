/* 用 UTC 零点表示“北京时间这一天”，只在取当前日期、导出日历时换算时区。
 * 每个重复项保留录入时的学期和周次，校历更新时旧课不会漂移到下一学期。 */
import { records } from './personal.js?v=20261226-1';

export const DAY = 86400000;
export const WEEK = 7 * DAY;
const zone = DAY / 3;
export const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
export const kinds = { course: '课程', exam: '考试', task: '事项' };
export const repeats = { once: '不重复', all: '每周', odd: '单周', even: '双周' };
export const beijingDay = (time = Date.now()) => Math.floor((time + zone) / DAY) * DAY;
export const beijingTime = (time = Date.now()) => new Date(time + zone).toISOString().slice(11, 16);
export const beijingInstant = (date, time) => Date.parse(date + 'T' + time + ':00+08:00');
export const iso = stamp => new Date(stamp).toISOString().slice(0, 10);
export const weekday = stamp => (new Date(stamp).getUTCDay() + 6) % 7;
export const monday = stamp => stamp - weekday(stamp) * DAY;
export const termWeek = (stamp, start) => Math.floor((stamp - start) / WEEK) + 1;
export const shortDate = stamp => (new Date(stamp).getUTCMonth() + 1) + '月' + new Date(stamp).getUTCDate() + '日';

// 校历页直接使用可阅读的分学期标记，首页和课表由同一份标记在构建时注入配置。
export function termsOf(root) {
  const raw = root.dataset.terms ? JSON.parse(root.dataset.terms) :
    [root, ...root.querySelectorAll('[data-term-start]')].map(({ dataset }) => ({
      term: dataset.termStart, weeks: Number(dataset.termWeeks), exams: Number(dataset.termExams),
      name: dataset.termName || '', until: dataset.termEnd,
    }));
  return raw.filter(item => validDate(item.term) && item.weeks).map(item => {
    const start = Date.parse(item.term);
    return { ...item, start, end: item.until ? Date.parse(item.until) : start + item.weeks * WEEK - DAY,
      label: item.term.slice(0, 4) + ' ' + (item.name || '学期') };
  });
}

// 学期间隔优先预览即将到来的学期；当前周始终另外判断是否处于起止日期内。
export const termFor = (terms, stamp) => terms.find(item => stamp <= item.end) || terms.at(-1);
export const inTerm = (term, stamp) => stamp >= term.start && stamp <= term.end;
export const examWeek = (term, week) => term.exams > 0 && week >= term.exams;

let midnight;
export function watchDay(root, callback) {
  clearTimeout(midnight);
  function refresh() {
    if (!root.isConnected) return;
    const now = Date.now();
    callback(beijingDay(now));
    midnight = setTimeout(refresh, DAY - (now + zone) % DAY);
  }
  refresh();
}

export function validDate(value) {
  return typeof value === 'string' && /^(19|20|21)\d\d-\d\d-\d\d$/.test(value)
    && Number.isFinite(Date.parse(value)) && iso(Date.parse(value)) === value;
}

const clockTime = value => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
const within = (value, min, max) => Number.isInteger(value) && min <= value && value <= max;
const plain = (value, max) => typeof value === 'string' && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);

export function validEntry(entry) {
  if (!entry || !plain(entry.id, 64) || !/^[\w-]+$/.test(entry.id) ||
      !plain(entry.title, 60) || !entry.title.trim() || !plain(entry.place, 80) ||
      !clockTime(entry.start) || !clockTime(entry.end) || entry.end <= entry.start ||
      typeof entry.kind !== 'string' || !Object.hasOwn(kinds, entry.kind) ||
      typeof entry.repeat !== 'string' || !Object.hasOwn(repeats, entry.repeat)) return false;
  if (entry.repeat === 'once') return validDate(entry.date) && entry.skip === undefined;
  if (!validDate(entry.term) || weekday(Date.parse(entry.term)) !== 0 ||
      !within(entry.weeks, 1, 52) || !within(entry.first, 1, entry.weeks) ||
      !within(entry.last, entry.first, entry.weeks) || !within(entry.weekday, 0, 6) ||
      (entry.until != null && (!validDate(entry.until) ||
        termWeek(Date.parse(entry.until), Date.parse(entry.term)) !== entry.weeks))) return false;
  const weeks = weekNumbers(entry);
  if (!weeks.length || !validDate(iso(weekDate(entry, weeks.at(-1))))) return false;
  const { skip = [] } = entry;
  return Array.isArray(skip) && skip.length < weeks.length &&
    skip.every((n, i) => weeks.includes(n) && (!i || n > skip[i - 1]));
}

export const schedule = records('timetable-v1', validEntry);

export function entryId() {
  return globalThis.crypto?.randomUUID?.() || Date.now() + '-' + Math.random().toString(36).slice(2);
}

export function description(entry) {
  if (entry.repeat === 'once') return entry.date;
  return entry.term + ' 起 · 第 ' + entry.first + '–' + entry.last + ' 周 · ' +
    repeats[entry.repeat] + ' · 周' + weekdays[entry.weekday] +
    (entry.skip?.length ? ' · 跳过第 ' + entry.skip.join('、') + ' 周' : '');
}

export function downloadFile(filename, data, type) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type: type + ';charset=utf-8' }));
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

// 只在可见页面上刷新，不长期持有被即时导航替换掉的正文。
window.addEventListener('storage', event => {
  if (event.key && event.key !== schedule.name) return;
  document.querySelector('[data-ujn-timetable], [data-home-agenda]')?.dispatchEvent(new Event('schedulechange'));
});

export function weekDate(entry, week) {
  return Date.parse(entry.term) + entry.weekday * DAY + (week - 1) * WEEK;
}

// 对应“学期、起止周、单双周、星期”的所有可选周次。临时停课仅改变 skip。
export function weekNumbers(entry) {
  const start = Date.parse(entry.term) + entry.weekday * DAY;
  const until = entry.until ? Date.parse(entry.until) : Infinity;
  const numbers = [];
  for (let week = entry.first; week <= entry.last; week++) {
    const stamp = start + (week - 1) * WEEK;
    if (stamp > until) break;
    if (entry.repeat === 'all' || (entry.repeat === 'odd') === (week % 2 === 1)) {
      numbers.push(week);
    }
  }
  return numbers;
}

export function datesOf(entry) {
  if (entry.repeat === 'once') return [Date.parse(entry.date)];
  return weekNumbers(entry).filter(week => !entry.skip?.includes(week)).map(week => weekDate(entry, week));
}

export function exceptDate(entry, stamp) {
  const dates = datesOf(entry);
  if (!dates.includes(stamp)) return entry;
  if (dates.length < 2) return null;
  const week = termWeek(stamp, Date.parse(entry.term));
  return { ...entry, skip: [...(entry.skip || []), week].sort((a, b) => a - b) };
}

export function byDay(entries, from = -Infinity, until = Infinity) {
  const days = new Map();
  for (const entry of entries) {
    for (const stamp of datesOf(entry)) {
      if (stamp < from || stamp >= until) continue;
      if (!days.has(stamp)) days.set(stamp, []);
      days.get(stamp).push(entry);
    }
  }
  for (const list of days.values()) list.sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  return days;
}

export function overlaps(a, b) {
  return a.id !== b.id && a.start < b.end && b.start < a.end;
}

// byDay 已按开始时刻排序，每天只需跟踪此前结束最晚的一项。
// 每个日期独立扫描，单双周错开、首尾相接的课程不会产生误报。
export function conflictIds(days) {
  const ids = new Set();
  for (const items of days.values()) {
    let latest;
    for (const item of items) {
      if (latest && overlaps(latest, item)) {
        ids.add(latest.id);
        ids.add(item.id);
      }
      if (!latest || item.end > latest.end) latest = item;
    }
  }
  return ids;
}

export function firstConflict(entry, entries) {
  const others = byDay(entries.filter(item => overlaps(entry, item)));
  for (const stamp of datesOf(entry)) {
    if (others.has(stamp)) return { stamp, other: others.get(stamp)[0] };
  }
  return null;
}

// RFC 5545：时刻统一写为 UTC；折行按 UTF-8 字节数计，续行起始空格占一字节。
function fold(line) {
  const encoder = new TextEncoder();
  let bytes = 0;
  let folded = '';
  for (const char of line) {
    const length = encoder.encode(char).byteLength;
    if (bytes + length > 75) {
      folded += '\r\n ';
      bytes = 1;
    }
    folded += char;
    bytes += length;
  }
  return folded;
}

const icsText = text => text.replace(/([\\,;])/g, '\\$1').replace(/\r\n?|\n/g, '\\n');
const utc = stamp => new Date(stamp).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const eventTime = (date, time) => utc(beijingInstant(date, time));

// 预览与导出使用同一份日期选择。区间包含起点、不含终点。
// 每个教学周各自判断停课和调课，截取某周时不会带出上一学期的课程。
export function calendarSelection(entries, { from = -Infinity, until = Infinity, kind } = {}) {
  return entries.filter(item => validEntry(item) && (!kind || item.kind === kind)).flatMap(item => {
    const dates = datesOf(item);
    const selected = dates.filter(stamp => stamp >= from && stamp < until);
    return selected.length ? [{ item, dates: selected, partial: selected.length < dates.length }] : [];
  });
}

export function calendarBody(events, now = Date.now()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UJN Guide//Campus Schedule//CN', 'CALSCALE:GREGORIAN'];
  for (const { id, title, fields } of events) {
    lines.push('BEGIN:VEVENT', 'UID:' + id + '@ujn-guide.local', 'DTSTAMP:' + utc(now),
      'SUMMARY:' + icsText(title), ...fields, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR', '');
  return lines.map(fold).join('\r\n');
}

export function toCalendar(entries, now = Date.now(), options = {}) {
  const reminder = options.reminder ?? 0;
  if (![0, 5, 10, 15, 30, 60].includes(reminder)) throw new RangeError('请检查提醒时间');
  const events = calendarSelection(entries, options).map(({ item, dates, partial }) => {
    const date = iso(dates[0]);
    const fields = ['DTSTART:' + eventTime(date, item.start), 'DTEND:' + eventTime(date, item.end)];
    if (item.place && !options.omitPlace) fields.push('LOCATION:' + icsText(item.place));
    if (dates.length > 1) {
      // COUNT 包含期间每一次原安排，停课再用 EXDATE 排除。首尾以实际到课日为准。
      const step = item.repeat === 'all' ? 1 : 2;
      const count = 1 + (dates.at(-1) - dates[0]) / (step * WEEK);
      fields.push('RRULE:FREQ=WEEKLY;INTERVAL=' + step + ';COUNT=' + count);
      const exclude = (item.skip || []).map(week => weekDate(item, week))
        .filter(stamp => stamp > dates[0] && stamp < dates.at(-1))
        .map(stamp => eventTime(iso(stamp), item.start));
      if (exclude.length) fields.push('EXDATE:' + exclude.join(','));
    }
    if (reminder) fields.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT' + reminder + 'M',
      'DESCRIPTION:' + icsText(item.title), 'END:VALARM');
    // 单独某周与整门课不能在日历应用中互相覆盖。
    const id = partial ? item.id + '.' + date + '.' + iso(dates.at(-1)) : item.id;
    return { id, title: item.title, fields };
  });
  return calendarBody(events, now);
}
