/* 首页周条以选中的日期为准。没有私人安排时，展示校历中真正存在的节点。 */
import { currentSlots, minuteClock } from './schedule-clock.js?v=20261229-2';
import { element, icon } from './personal.js?v=20261226-1';
import { beijingDay, beijingTime, byDay, DAY, WEEK, iso, monday, schedule, shortDate, termFor, termWeek, weekdays } from './schedule.js?v=20261229-2';

function milestone(stamp, terms) {
  const { start, end, exams, name } = termFor(terms, stamp);
  const exam = start + (exams - 1) * WEEK;
  if (stamp < start) return ['距开学还有 ' + (start - stamp) / DAY + ' 天', name + ' ' + shortDate(start) + ' 开始第 1 周'];
  if (stamp > end) return ['本学期已结束', '新学期日期请关注学校通知'];
  if (!exams) return [name + '学期 · 第 ' + termWeek(stamp, start) + ' 周', shortDate(end) + ' 学期结束'];
  if (stamp < exam) return ['距集中考试还有 ' + (exam - stamp) / DAY + ' 天', shortDate(exam) + ' 进入考试周'];
  return ['集中考试周', '具体场次以考试通知为准'];
}

function focusItem(items, date, today, now) {
  const live = currentSlots(items, date, now);
  let item = live.keys().next().value || items[0];
  const state = live.get(item);
  let status = '';
  if (state) status = state.active ? '进行中 · ' : '下一项 · ';
  else if (item && date === today) {
    item = items.reduce((last, entry) => entry.end >= last.end ? entry : last);
    status = '今日已结束 · ';
  }
  return { item, state, status };
}

async function lookup(place) {
  const { mapPoints, venue } = await import('./campus-index.js?v=20261229-1');
  return venue(await mapPoints(), place);
}

// 同一份日程与时钟同时支持 Vue 界面和静态页的基础操作。
export function agendaSource(root, terms) {
  return {
    today: beijingDay(), beijingTime, shortDate, iso, lookup,
    points: async () => (await import('./campus-index.js?v=20261229-1')).mapPoints(),
    clock: paint => minuteClock(root, paint),
    week(stamp) {
      const first = monday(stamp);
      const days = byDay(schedule.read(), first, first + WEEK);
      return weekdays.map((name, i) => {
        const date = first + i * DAY;
        const stamp = new Date(date);
        return { name, date, month: stamp.getUTCMonth() + 1, day: stamp.getUTCDate(), items: days.get(date) || [] };
      });
    },
    describe({ items, date }, today, now) {
      const { item, state, status } = focusItem(items, date, today, now);
      const [title, detail] = item ? [item.title, status + item.start + '–' + item.end] : milestone(date, terms);
      const countdown = state ? (state.active ? '还剩 ' + state.left : state.left + '后') : '';
      return { title, detail, item, status, state, countdown };
    },
  };
}

export function agenda(root, terms) {
  const preview = root.querySelector('[data-agenda-preview]');
  const calendar = preview.querySelector('a').href;
  const timetable = root.querySelector('.ujn-home-heading a').href;
  const add = root.querySelector('[data-add-event]');
  const strip = element('div', 'ujn-agenda-strip');
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', '选择本周日期');
  const summary = element('a', 'ujn-agenda-summary');
  summary.setAttribute('aria-live', 'polite');
  preview.replaceChildren(strip, summary);
  let selected, today, first, days;
  const buttons = weekdays.map((name, i) => {
    const button = element('button');
    button.type = 'button';
    button.append(element('span', '', name), element('span', 'ujn-visually-hidden'), element('time'),
      element('span', 'ujn-visually-hidden'));
    button.addEventListener('click', () => select(first + i * DAY));
    strip.append(button);
    return button;
  });

  const countdown = element('span', 'ujn-agenda-countdown');
  countdown.setAttribute('role', 'timer');
  root.querySelector('.ujn-home-heading a').before(countdown);
  const actions = element('div', 'ujn-agenda-actions');
  const route = element('a', 'ujn-agenda-route', '看地图');
  route.prepend(icon('place'));
  route.hidden = true;
  add.replaceWith(actions);
  actions.append(add, route);
  let lastPlace = '';
  async function linkMap(place = '') {
    if (place === lastPlace) return;
    lastPlace = place;
    if (document.activeElement === route) summary.focus({ preventScroll: true });
    route.hidden = true;
    route.removeAttribute('href');
    if (!place) return;
    try {
      const match = await lookup(place);
      if (!root.isConnected || lastPlace !== place || !match) return;
      route.href = match.url;
      route.setAttribute('aria-label', '看地图，查看' + match.label);
      route.hidden = false;
    } catch {
      // 离线索引尚未就绪时仍然显示手填地点，只略过跳转按钮。
      if (lastPlace === place) lastPlace = '';
    }
  }

  let displayed;
  const refresh = minuteClock(root, now => {
    const items = days.get(selected) || [];
    const { item, state, status } = focusItem(items, selected, today, now);
    if (state) {
      countdown.textContent = state.active ? '还剩 ' + state.left : state.left + '后';
    }
    countdown.hidden = !state;
    summary.classList.toggle('is-active', Boolean(state?.active));
    summary.style.setProperty('--agenda-progress', (state?.progress || 0) + '%');
    // 只在状态或日程变化时重建摘要，避免倒计时每分钟都触发读屏播报。
    if (!displayed || displayed.item !== item || displayed.status !== status) {
      displayed = { item, status };
      showSummary(selected, items, item, status);
      linkMap(item?.place);
    }
    return Boolean(state);
  });

  function select(date) {
    selected = date;
    displayed = null;
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(first + i * DAY === selected)));
    refresh();
  }

  function showSummary(date, items, item, status) {
    const [title, detail] = item
      ? [item.title, status + item.start + '–' + item.end]
      : milestone(date, terms);
    const copy = element('span');
    const info = element('small', '', detail);
    if (item?.place) info.append(' ', element('span', 'ujn-agenda-place', item.place));
    copy.append(element('strong', '', title), info);
    summary.href = item ? timetable + '#day-' + iso(date) : calendar;
    summary.replaceChildren(icon(item ? 'clock' : 'calendar'), copy);
    if (items.length > 1) {
      const more = element('b', '', '+' + (items.length - 1));
      more.setAttribute('aria-hidden', 'true');
      summary.append(more, element('span', 'ujn-visually-hidden', '，另有 ' + (items.length - 1) + ' 项日程'));
    }
    summary.append(icon('chevron'));
    add.hash = 'new-' + iso(date);
    add.setAttribute('aria-label', '为' + shortDate(date) + '添加日程');
  }

  function update(date) {
    const follow = today !== date;
    today = date;
    first = monday(date);
    days = byDay(schedule.read(), first, first + WEEK);
    buttons.forEach((button, i) => {
      const stamp = first + i * DAY;
      const count = days.get(stamp)?.length || 0;
      const time = button.querySelector('time');
      time.dateTime = iso(stamp);
      time.textContent = new Date(stamp).getUTCDate();
      if (stamp === today) time.setAttribute('aria-current', 'date');
      else time.removeAttribute('aria-current');
      button.classList.toggle('has-items', count > 0);
      const day = new Date(stamp);
      time.previousElementSibling.textContent = '，' + (day.getUTCMonth() + 1) + '月';
      time.nextElementSibling.textContent = '日，' + count + ' 项日程';
    });
    select(follow ? today : selected);
  }
  root.addEventListener('schedulechange', () => update(today));
  return update;
}
