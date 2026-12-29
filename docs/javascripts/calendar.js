/* 教学周和课表都按北京时间计算。学期之间可以预览下个学期，不把寒假算入周次。 */
import { watchDay } from './schedule-clock.js?v=20261229-2';
import { DAY, WEEK, examWeek, inTerm, iso, termFor, termsOf, termWeek, weekday, weekdays } from './schedule.js?v=20261229-2';
import { agenda, agendaSource } from './agenda.js?v=20261229-2';

function dateLabel(stamp) {
  const d = new Date(stamp);
  return (d.getUTCMonth() + 1) + ' 月 ' + d.getUTCDate() + ' 日';
}

function homeCalendar(root, terms, renderAgenda) {
  const panel = root.closest('.ujn-page')?.querySelector('[data-home-agenda]');
  const updateAgenda = panel && (renderAgenda?.(panel, agendaSource(panel, terms)) || agenda(panel, terms));
  watchDay(root, today => {
    const term = termFor(terms, today);
    const week = termWeek(today, term.start);
    const active = inTerm(term, today);
    const stamp = document.createElement('time');
    stamp.dateTime = iso(today);
    // 保持日期的完整读法，主题可以单独排版数字和「月」「日」。
    const date = new Date(today);
    const unit = label => {
      const span = document.createElement('span');
      span.textContent = label;
      return span;
    };
    stamp.append(String(date.getUTCMonth() + 1), unit(' 月 '), String(date.getUTCDate()), unit(' 日'));
    const day = document.createElement('span');
    day.className = 'home-weekday';
    day.textContent = '星期' + weekdays[weekday(today)];
    const summary = document.createElement('span');
    summary.className = 'home-term';
    summary.textContent = active ? '第 ' + week + ' 周' : '查看校历';
    if (active) {
      const kind = document.createElement('span');
      const exam = examWeek(term, week);
      kind.className = 'ujn-week-kind' + (exam ? ' is-exam' : '');
      kind.textContent = exam ? ' 集中考试周' : week % 2 ? ' 单周' : ' 双周';
      summary.append(kind);
    }
    root.replaceChildren(stamp, ' ', day, ' ', summary);
    if (updateAgenda) updateAgenda(today);
  });
}

export function mount(root, renderAgenda) {
  if (!root?.isConnected || root.dataset.weekReady) return;
  const terms = termsOf(root);
  const home = root.hasAttribute('data-ujn-today');
  const viewer = root.querySelector('[data-week-view]');
  if (!terms.length || (!home && !viewer)) return;
  root.dataset.weekReady = 'true';
  if (home) return homeCalendar(root, terms, renderAgenda);

  const get = selector => viewer.querySelector(selector);
  const prev = get('[data-prev]');
  const next = get('[data-next]');
  const reset = get('[data-today]');
  const jump = get('[data-jump-week]');
  const open = get('[data-open-week]');
  const switches = root.querySelector('[data-term-switch]');
  const summaries = root.querySelectorAll('[data-term-summary]');
  const tabs = [];
  const dates = get('[data-open-dates]');
  dates?.addEventListener('click', async () => {
    if (dates.hasAttribute('aria-busy')) return;
    dates.setAttribute('aria-busy', 'true');
    try {
      const module = await import('./calendar-export.js?v=20261229-2');
      if (root.isConnected) await module.openSchool(get('[data-export-dialog]'), term, summaries[terms.indexOf(term)]);
    } catch {
      if (root.isConnected) dates.querySelector('span').textContent = '加载失败，点击重试';
    } finally {
      dates.removeAttribute('aria-busy');
    }
  });
  let today, current, selected, term;
  if (switches && terms.length > 1) {
    for (const item of terms) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = item.label;
      button.addEventListener('click', () => choose(item));
      tabs.push(button);
      switches.append(button);
    }
    switches.hidden = false;
  }

  function choose(item) {
    term = item;
    const index = terms.indexOf(term);
    if (dates) dates.querySelector('span').textContent = '导出 ' + term.label + '校历';
    summaries.forEach((panel, i) => { panel.hidden = index !== i; });
    tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String(index === i)));
    if (jump) {
      jump.replaceChildren();
      for (let n = 1; n <= term.weeks; n++) {
        jump.add(new Option('第 ' + n + ' 周' + (examWeek(term, n) ? ' · 考试' : ''), n));
      }
    }
    show(termWeek(today, term.start));
  }

  function show(week) {
    selected = Math.max(1, Math.min(term.weeks, week));
    if (jump) jump.value = String(selected);
    const monday = term.start + (selected - 1) * WEEK;
    const type = examWeek(term, selected) ? '集中考试周' : (selected % 2 ? '单周' : '双周');
    const status = get('[role=status]');
    status.querySelector('strong').textContent = '第 ' + selected + ' 周 · ' + type;
    status.querySelector('span').textContent = dateLabel(monday) + ' — ' + dateLabel(Math.min(term.end, monday + 6 * DAY));
    get('ol').replaceChildren(...weekdays.map((name, i) => {
      const stamp = monday + i * DAY;
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.textContent = name;
      li.append(text);
      if (stamp > term.end) {
        li.append('—');
        return li;
      }
      const date = document.createElement('time');
      date.dateTime = iso(stamp);
      date.textContent = new Date(stamp).getUTCDate();
      date.setAttribute('aria-label', dateLabel(stamp) + ' 星期' + name);
      if (stamp === today) date.setAttribute('aria-current', 'date');
      li.append(date);
      return li;
    }));
    prev.disabled = selected === 1;
    next.disabled = selected === term.weeks;
    const inCurrentWeek = current === term && selected === termWeek(today, term.start);
    reset.disabled = current === term && (!inTerm(term, today) || inCurrentWeek);
    reset.textContent = inCurrentWeek && inTerm(term, today) ? '本周 · 共 ' + term.weeks + ' 周'
      : current !== term ? (inTerm(current, today) ? '回到本周' : '回到' + current.name)
      : today < term.start ? '此学期尚未开始' : today > term.end ? '此学期已结束' : '回到本周';
    if (open) open.hash = 'day-' + iso(inCurrentWeek && inTerm(term, today) ? today : monday);
    viewer.hidden = false;
  }

  jump?.addEventListener('change', () => show(Number(jump.value)));
  prev.addEventListener('click', () => show(selected - 1));
  next.addEventListener('click', () => show(selected + 1));
  reset.addEventListener('click', () => choose(current));
  watchDay(root, stamp => {
    const follow = !term || (term === current &&
      selected === Math.max(1, Math.min(term.weeks, termWeek(today, term.start))));
    today = stamp;
    current = termFor(terms, today);
    if (follow) choose(current);
    else show(selected);
  });
}
