/* 学期校历和本机日程共用 .ics 下载。日期范围按北京时间筛选，全天校历使用 DATE。 */
import { element, notice } from './personal.js?v=20261226-1';
import {
  DAY, WEEK, beijingDay, calendarBody, calendarSelection, downloadFile, iso, monday, schedule,
  shortDate, toCalendar, validDate,
} from './schedule.js?v=20261226-6';

const stamp = date => iso(date).replaceAll('-', '');
const label = (start, end) => start === end ? iso(start) : iso(start) + ' 至 ' + iso(end);

export function schoolEvents(term, panel, audience, includeWeeks) {
  const records = [];
  const name = term.name + '学期';
  for (const node of panel.querySelectorAll('time[data-milestone]')) {
    const group = node.dataset.audience;
    if (group && audience !== 'all' && group !== audience) continue;
    const from = node.dateTime;
    const through = node.dataset.through || from;
    if (!validDate(from) || !validDate(through) || through < from) throw new Error('校历日期有误');
    records.push({
      id: node.dataset.milestone, title: name + ' · ' + node.dataset.label,
      start: Date.parse(from), end: Date.parse(through),
    });
  }
  if (term.exams > 0) records.push({
    id: 'exams', title: name + ' · 集中考试', start: term.start + (term.exams - 1) * WEEK, end: term.end,
  });
  if (includeWeeks) {
    for (let i = 1; i <= term.weeks; i++) {
      const date = term.start + (i - 1) * WEEK;
      records.push({
        id: 'week-' + i, title: name + ' · 第 ' + i + ' 周（' + (i % 2 ? '单' : '双') + '周）',
        start: date, end: date, week: true,
      });
    }
  }
  return records;
}

export function schoolCalendar(term, events, now = Date.now()) {
  return calendarBody(events.map(({ id, title, start, end }) => ({
    id: 'term.' + iso(term.start) + '.' + id, title: '济大 ' + title,
    // iCalendar 的全天事件用次日作为排他结束日期。透明事件不会把一整天标记为忙碌。
    fields: ['DTSTART;VALUE=DATE:' + stamp(start), 'DTEND;VALUE=DATE:' + stamp(end + DAY), 'TRANSP:TRANSPARENT'],
  })), now);
}

function setup(dialog) {
  if (!dialog.dataset.initialized) {
    dialog.addEventListener('keydown', event => event.stopPropagation());
    for (const button of dialog.querySelectorAll('[data-export-cancel]')) {
      button.addEventListener('click', () => dialog.close());
    }
    dialog.dataset.initialized = 'true';
  }
  const form = dialog.querySelector('form');
  form.reset();
  return {
    form, get: key => dialog.querySelector('[data-' + key + ']'),
    field: name => form.elements.namedItem(name),
    async show() {
      // 弹层可见后不再替换选择框，避免选择过程中控件失焦。
      if (window.UJNSelects) await window.UJNSelects(dialog);
      if (!dialog.isConnected) return;
      dialog.showModal();
      dialog.scrollTop = 0;
    },
  };
}

export function openSchool(dialog, term, panel, review) {
  const { form, field, get, show } = setup(dialog);
  get('cal-audience').hidden = !panel.querySelector('[data-audience]');
  let events;
  function refresh() {
    events = schoolEvents(term, panel, field('audience').value, field('weeks').checked);
    if (review) {
      const keep = review(events.map(({ id, title, start, end }) => ({
        id, title: title.split(' · ').at(-1), when: label(start, end),
      })), refresh);
      events = events.filter(event => keep.has(event.id));
    }
    get('cal-count').textContent = term.label + ' · ' + events.length + ' 条全天标记';
    get('export-apply').disabled = !events.length;
    if (review) return;
    const dates = events.filter(event => !event.week);
    const rows = dates.map(({ start, end, title }) => {
      const range = start === end ? shortDate(start) : shortDate(start) + '至' + shortDate(end);
      const row = element('div', 'cal-row');
      row.append(element('span', '', title.split(' · ').at(-1)), element('span', '', range));
      return row;
    });
    if (field('weeks').checked) rows.push(element('div', 'cal-row', '另含 ' + term.weeks + ' 个周一的教学周次'));
    get('school-events').replaceChildren(...rows);
  }
  form.onchange = refresh;
  form.onsubmit = event => {
    event.preventDefault();
    if (!events.length) return;
    downloadFile('济大校历-' + iso(term.start) + '.ics', schoolCalendar(term, events), 'text/calendar');
    dialog.close();
    notice('已生成校历文件，请在日历应用中打开。');
  };
  refresh();
  return show();
}

export function openTimetable(dialog, selected, terms, review) {
  const { form, field, get, show } = setup(dialog);
  const first = monday(selected);
  const range = field('range');
  range.replaceChildren(new Option('全部日程', 'all'), new Option('今天起（含今天）', 'future'),
    new Option('所选周 · ' + shortDate(first) + ' 起', 'week'),
    ...terms.map(item => new Option(item.label + '学期', item.term)), new Option('自选日期', 'custom'));
  field('from').value = iso(first);
  field('through').value = iso(first + 6 * DAY);
  let previous;
  function refresh() {
    const options = { kind: field('kind').value, reminder: +field('reminder').value, omitPlace: !field('location').checked };
    const custom = range.value === 'custom';
    get('custom-dates').hidden = !custom;
    field('from').disabled = !custom;
    field('through').disabled = !custom;
    get('cal-alert').hidden = true;
    if (range.value === 'future') options.from = beijingDay();
    else if (range.value === 'week') Object.assign(options, { from: first, until: first + WEEK });
    else if (custom) {
      const start = field('from').value;
      const end = field('through').value;
      if (!validDate(start) || !validDate(end) || start > end) {
        review?.([], refresh);
        get('cal-count').textContent = '请检查起止日期';
        get('cal-span').textContent = '结束日期应为起始日当天或之后。';
        get('export-apply').disabled = true;
        return null;
      }
      Object.assign(options, { from: Date.parse(start), until: Date.parse(end) + DAY });
    } else {
      const term = terms.find(item => item.term === range.value);
      if (term) Object.assign(options, { from: term.start, until: term.end + DAY });
    }
    const entries = schedule.read();
    previous = JSON.stringify([entries, options.from]);
    let rows = calendarSelection(entries, options);
    const possible = rows.length;
    if (review) {
      const keep = review(rows.map(({ item, dates }) => ({
        id: item.id,
        title: item.title,
        when: item.start + '–' + item.end + (item.place && !options.omitPlace ? ' · ' + item.place : ''),
        dates: dates.map(iso),
      })), refresh);
      rows = rows.filter(row => keep.has(row.item.id));
    }
    const count = rows.reduce((n, row) => n + row.dates.length, 0);
    let start = Infinity, end = -Infinity;
    for (const row of rows) {
      start = Math.min(start, row.dates[0]);
      end = Math.max(end, row.dates.at(-1));
    }
    get('cal-count').textContent = count ? rows.length + ' 项安排 · 共 ' + count + ' 次' :
      possible ? '尚未选择日程' : '没有符合条件的日程';
    get('cal-span').textContent = count ? label(start, end) : possible ? '请至少勾选一项。' : '换个范围或日程类型再试。';
    get('export-apply').disabled = !count;
    return count ? { entries: rows.map(row => row.item), options } : null;
  }
  form.oninput = form.onchange = refresh;
  form.onsubmit = event => {
    event.preventDefault();
    const snapshot = previous;
    const result = refresh();
    if (snapshot !== previous) {
      get('cal-alert').textContent = '课表或日期已变化，请核对更新后的数量再下载。';
      get('cal-alert').hidden = false;
      return;
    }
    if (!result) return;
    downloadFile('济大课表.ics', toCalendar(result.entries, Date.now(), result.options), 'text/calendar');
    dialog.close();
    notice('已生成课表文件，请在日历应用中打开。');
  };
  refresh();
  return show();
}
