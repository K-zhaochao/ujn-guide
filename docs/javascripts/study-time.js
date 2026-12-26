/* 以北京时间的整分钟为边界。合并已占用、赶路和闭馆区间后再判断剩余时长。 */
import { DAY, beijingInstant, byDay, iso, weekday } from './schedule.js?v=20261226-1';

export const opens = 7 * 60;
export const closes = 22 * 60;
const step = 15;
const minutes = clock => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const two = value => String(value).padStart(2, '0');
export const clock = value => two(Math.floor(value / 60)) + ':' + two(value % 60);
export const durationLabel = value => {
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return [hours && hours + ' 小时', rest && rest + ' 分钟'].filter(Boolean).join(' ') || '0 分钟';
};

export function availableDay(date, entries, { now, duration, walk }) {
  if (!Number.isInteger(duration) || duration < 30 || duration > closes - opens ||
      !Number.isInteger(walk) || walk < 0 || walk > 60 || !Number.isFinite(now)) {
    throw new RangeError('请检查时长和预留时间');
  }
  const blocked = [];
  function block(start, end) {
    start = Math.max(opens, start);
    end = Math.min(closes, end);
    if (start < end) blocked.push([start, end]);
  }
  const elapsed = (now - beijingInstant(iso(date), '00:00')) / 60000;
  // 今天也预留从现在出发的时间，起点向后对齐到 5 分钟。明天不受当前时分影响。
  block(opens, Math.ceil((elapsed + walk) / 5) * 5);
  if (weekday(date) === 1) block(12 * 60, 16 * 60);
  for (const entry of entries) block(minutes(entry.start) - walk, minutes(entry.end) + walk);
  blocked.sort((a, b) => a[0] - b[0]);

  const gaps = [];
  const starts = [];
  function gap(start, end) {
    if (end - start < duration) return;
    gaps.push([start, end]);
    // 保留课后精确的首末时刻，避免丢掉恰好能容下自习的整段空档。
    const last = end - duration;
    starts.push(start);
    for (let value = (Math.floor(start / step) + 1) * step; value < last; value += step) starts.push(value);
    if (last !== start) starts.push(last);
  }
  let cursor = opens;
  for (const [start, end] of blocked) {
    gap(cursor, start);
    cursor = Math.max(cursor, end);
  }
  gap(cursor, closes);
  return { date, gaps, starts, count: entries.length };
}

export function availableWeek(today, entries, options) {
  const days = byDay(entries, today, today + 7 * DAY);
  return Array.from({ length: 7 }, (_, i) => {
    const date = today + i * DAY;
    return availableDay(date, days.get(date) || [], options);
  });
}

export const periods = [
  { label: '上午', from: opens, until: 12 * 60, preferred: 9 * 60 },
  { label: '下午', from: 12 * 60, until: 18 * 60, preferred: 14 * 60 },
  { label: '晚上', from: 18 * 60, until: closes, preferred: 19 * 60 },
];

export function choicesFor(starts, period) {
  const items = starts.filter(value => value >= period.from && value < period.until);
  const suggested = items.find(value => value >= period.preferred) ?? items.at(-1);
  return { items, suggested };
}
