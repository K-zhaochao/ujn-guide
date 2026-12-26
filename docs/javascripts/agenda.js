/* 首页周条以选中的日期为准。没有私人安排时，展示校历中真正存在的节点。 */
import { element, icon } from './personal.js?v=20261226-1';
import { beijingInstant, beijingTime, byDay, DAY, WEEK, iso, monday, schedule, shortDate, termFor, termWeek, weekdays } from './schedule.js?v=20261226-4';

let transitionTimer;

function milestone(stamp, terms) {
  const { start, end, exams, name } = termFor(terms, stamp);
  const exam = start + (exams - 1) * WEEK;
  if (stamp < start) return ['距开学还有 ' + (start - stamp) / DAY + ' 天', name + ' ' + shortDate(start) + ' 开始第 1 周'];
  if (stamp > end) return ['本学期已结束', '新学期日期请关注学校通知'];
  if (!exams) return [name + '学期 · 第 ' + termWeek(stamp, start) + ' 周', shortDate(end) + ' 学期结束'];
  if (stamp < exam) return ['距集中考试还有 ' + (exam - stamp) / DAY + ' 天', shortDate(exam) + ' 进入考试周'];
  return ['集中考试周', '具体场次以考试通知为准'];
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

  function select(date) {
    clearTimeout(transitionTimer);
    selected = date;
    buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(first + i * DAY === selected)));
    const items = days.get(date) || [];
    let item = items[0];
    let status = '';
    if (item && date === today) {
      const now = Date.now();
      const clock = beijingTime(now);
      const next = items.find(entry => entry.end > clock);
      if (next) {
        item = next;
        const active = item.start <= clock;
        status = active ? '进行中 · ' : '下一项 · ';
        const transition = beijingInstant(iso(date), active ? item.end : item.start);
        if (transition > now) {
          transitionTimer = setTimeout(() => {
            if (root.isConnected) select(date);
          }, transition - now);
        }
      } else {
        item = items.reduce((last, entry) => entry.end >= last.end ? entry : last);
        status = '今日已结束 · ';
      }
    }
    const [title, detail] = item
      ? [item.title, status + item.start + '–' + item.end + (item.place ? ' · ' + item.place : '')]
      : milestone(date, terms);
    const copy = element('span');
    copy.append(element('strong', '', title), element('small', '', detail));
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
