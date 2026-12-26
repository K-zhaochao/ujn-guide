/* 首页与课表使用同一时钟。按北京时间在整分钟更新，离开页面、没有下一项时停止。 */
import { beijingDay, beijingInstant, beijingTime, iso, DAY } from './schedule.js?v=20261226-6';

const minute = 60000;
function duration(minutes) {
  if (minutes <= 90) return minutes + ' 分钟';
  const rest = minutes % 60;
  return Math.floor(minutes / 60) + ' 小时' + (rest ? ' ' + rest + ' 分' : '');
}

// 多门重叠的课都要标明进行中。没有进行中的课时才标出最近的开始时刻。
export function currentSlots(items, day, now = Date.now()) {
  const live = new Map();
  if (!items.length || beijingDay(now) !== day) return live;
  const clock = beijingTime(now);
  const candidates = items.filter(item => item.end > clock);
  if (!candidates.length) return live;
  const first = candidates.reduce((t, item) => item.start < t ? item.start : t, candidates[0].start);
  const active = first <= clock;
  const date = iso(day);
  for (const item of candidates) {
    if (active ? item.start > clock : item.start !== first) continue;
    const start = beijingInstant(date, item.start);
    const end = beijingInstant(date, item.end);
    const minutes = Math.ceil(((active ? end : start) - now) / minute);
    const left = duration(minutes);
    const progress = active ? Math.floor((now - start) * 100 / (end - start)) : 0;
    live.set(item, { active, minutes, left, progress });
  }
  return live;
}

// 暂停后台计时，返回时直接读系统时钟。即时换页时清理旧页的倒计时和午夜任务。
const clocks = new Map();
function syncClocks() {
  for (const [refresh, clock] of [...clocks]) {
    if (!clock.root.isConnected || !document.hidden) refresh();
    else clearTimeout(clock.timer);
  }
}
document.addEventListener('visibilitychange', syncClocks);
window.addEventListener('pageshow', syncClocks);
if (typeof document$ !== 'undefined') document$.subscribe(syncClocks);

function pageClock(root, next) {
  function refresh() {
    clearTimeout(clocks.get(refresh)?.timer);
    clocks.delete(refresh);
    if (!root.isConnected) return;
    const delay = next(Date.now());
    if (delay > 0) {
      const timer = document.hidden ? null : setTimeout(refresh, delay);
      clocks.set(refresh, { root, timer });
    }
  }
  return refresh;
}

export function minuteClock(root, paint) {
  return pageClock(root, now => paint(now) ? minute - now % minute : 0);
}

export function watchDay(root, callback) {
  let current;
  const refresh = pageClock(root, now => {
    const today = beijingDay(now);
    if (today !== current) {
      current = today;
      callback(today);
    }
    return beijingInstant(iso(today + DAY), '00:00') - now;
  });
  refresh();
}
