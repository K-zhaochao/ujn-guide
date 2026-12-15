/* 校历按北京时间计算。在其他时区打开也应得到同一教学周。 */
const day = 86400000;
const zone = 8 * 3600000;
const days = ['一', '二', '三', '四', '五', '六', '日'];
let midnight;

function dateLabel(stamp) {
  const d = new Date(stamp);
  return (d.getUTCMonth() + 1) + ' 月 ' + d.getUTCDate() + ' 日';
}

export function mount(root) {
  if (!root?.isConnected || root.dataset.weekReady) return;
  const start = Date.parse(root.dataset.termStart);
  const weeks = Number(root.dataset.termWeeks);
  const exams = Number(root.dataset.termExams);
  const home = root.hasAttribute('data-ujn-today');
  const viewer = root.querySelector('[data-week-view]');
  if (!Number.isFinite(start) || !weeks || (!home && !viewer)) return;
  root.dataset.weekReady = 'true';
  let today, current, selected;
  const prev = viewer?.querySelector('[data-prev]');
  const next = viewer?.querySelector('[data-next]');
  const reset = viewer?.querySelector('[data-today]');

  function show(week) {
    const active = current >= 1 && current <= weeks;
    const label = '第 ' + week + ' 周';
    const type = week >= exams ? '集中考试周' : (week % 2 ? '单周' : '双周');
    if (home) {
      const weekday = days[(new Date(today).getUTCDay() + 6) % 7];
      root.textContent = dateLabel(today) + ' 周' + weekday + ' · ' + (active ? label + ' ' + type : '查看校历');
      return;
    }
    selected = Math.max(1, Math.min(weeks, week));
    const monday = start + (selected - 1) * 7 * day;
    const status = viewer.querySelector('[role=status]');
    status.querySelector('strong').textContent = label + ' · ' + type;
    status.querySelector('span').textContent = dateLabel(monday) + ' — ' + dateLabel(monday + 6 * day);
    const list = viewer.querySelector('ol');
    list.replaceChildren(...days.map((name, i) => {
      const stamp = monday + i * day;
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = name;
      const date = document.createElement('time');
      date.dateTime = new Date(stamp).toISOString().slice(0, 10);
      date.textContent = new Date(stamp).getUTCDate();
      date.setAttribute('aria-label', dateLabel(stamp) + ' 星期' + name);
      if (stamp === today) date.setAttribute('aria-current', 'date');
      li.append(text, date);
      return li;
    }));
    prev.disabled = selected === 1;
    next.disabled = selected === weeks;
    reset.disabled = !active || selected === current;
    reset.textContent = !active ? (current < 1 ? '此学期尚未开始' : '此学期已结束')
      : selected === current ? '本周 · 共 ' + weeks + ' 周' : '回到本周';
    viewer.hidden = false;
  }

  function update() {
    if (!root.isConnected) return;
    const now = Date.now() + zone;
    today = Math.floor(now / day) * day;
    const follow = !selected || selected === current;
    current = Math.floor((today - start) / (7 * day)) + 1;
    show(follow ? Math.max(1, Math.min(weeks, current)) : selected);
    midnight = setTimeout(update, day - now % day);
  }
  prev?.addEventListener('click', () => show(selected - 1));
  next?.addEventListener('click', () => show(selected + 1));
  reset?.addEventListener('click', () => show(current));
  clearTimeout(midnight);
  update();
}
