import { preference } from './arrival.js?v=20261229-1';
import { element } from './personal.js?v=20261226-1';
import {
  DAY, beijingDay, entryId, inTerm, iso, schedule, shortDate, termFor, termsOf, weekday, weekdays,
} from './schedule.js?v=20261229-2';
import { availableWeek, choicesFor, clock, closes, durationLabel, opens, periods } from './study-time.js?v=20261229-2';

const campuses = { main: '主校区', shungeng: '舜耕校区' };
const campusInURL = () => Object.hasOwn(campuses, location.hash.slice(1)) ? location.hash.slice(1) : '';
const percent = length => 100 * length / (closes - opens) + '%';
const fits = (day, start, duration) =>
  day?.gaps.some(([from, until]) => start >= from && start + duration <= until);
const range = (start, end) => clock(start) + '–' + clock(end);
const button = (label, callback) => {
  const item = element('button', '', label);
  item.type = 'button';
  item.addEventListener('click', callback);
  return item;
};

// 即时导航会更换整页正文。事件与时钟只通知当前工具，不保留离开前的实例。
const signal = type => document.querySelector('[data-ujn-study]')?.dispatchEvent(new Event(type));
window.addEventListener('storage', event => {
  if (!event.key || event.key === schedule.name) signal('studychange');
});
for (const event of ['hashchange', 'ujn-fragment']) {
  window.addEventListener(event, () => signal('studylocation'));
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) signal('studychange');
});

let timer;
function tick() {
  clearTimeout(timer);
  if (document.hidden || !document.querySelector('[data-ujn-study]')) return;
  // 过了整五分钟的界线，预留路程后的首个可选时刻也会变化。
  const interval = 5 * 60000;
  timer = setTimeout(() => signal('studychange'), interval - Date.now() % interval + 1);
}

const currentCampus = () => campusInURL() || preference.read()[0] || 'main';
const dayLink = stamp => '../timetable/#day-' + iso(stamp);
const placeName = campus => campuses[campus] + '图书馆';
const reservedAt = (selected, today, start) =>
  (selected > today + DAY ? shortDate(selected - DAY) + ' 起可约座。' : '可前往学校约座。') +
  '已约座请在 ' + clock(start + 15) + ' 前签到，可提前 45 分钟。';

function agenda(terms, query, campus, selected, start) {
  const entries = schedule.read();
  const today = beijingDay(query.now);
  const week = availableWeek(today, entries, query);
  const day = week.find(item => item.date === selected) || week.find(item => item.starts.length) || week[0];
  const date = day.date;
  const term = termFor(terms, date);
  const info = [];
  if (weekday(date) === 1) info.push('周二 12:00–16:00 闭馆。');
  if (!term || !inTerm(term, date)) info.push('不在已录入的学期内，请核对假期开放安排。');
  if (campus === 'shungeng') info.push('舜耕各阅览室请以馆内通知为准。');
  const summary = !entries.length ? '还没有本机课表，暂按常规开放时间估算。' :
    !day.count ? '当天没有录入日程，按常规开放时间估算。' :
    '已避开 ' + day.count + ' 项日程' + (query.walk ? '，前后各留 ' + query.walk + ' 分钟。' : '，未预留路程时间。');
  const suggested = periods.map(period => choicesFor(day.starts, period).suggested);
  // 改时长或新日程释放空间后，原来恰好贴边的非整刻时间仍可能有效。
  const choice = fits(day, start, query.duration) ? start : suggested.find(value => value != null);
  const times = choice == null || day.starts.includes(choice) ?
    day.starts : [...day.starts, choice].sort((a, b) => a - b);
  const next = week.find(item => item.date > date && item.starts.length) || week.find(item => item.starts.length);
  return { today, week, day, date, summary, special: info.join(''), suggested, choice, times, next };
}

// 保存时重新读取课表和北京时间。预览期间其他标签页可能修改过日程。
function addStudy(query, selected, start, campus) {
  const entries = schedule.read();
  const current = availableWeek(beijingDay(query.now), entries, query).find(item => item.date === selected);
  if (!fits(current, start, query.duration)) return { conflict: true };
  const entry = {
    id: entryId(), title: '图书馆自习', kind: 'task', date: iso(selected), place: placeName(campus),
    start: clock(start), end: clock(start + query.duration), repeat: 'once',
  };
  if (!schedule.valid(entry)) return { error: '无法安排，请检查日期和时段。' };
  return { entry, saved: schedule.write([...entries, entry]) };
}

function unchangedIndex(receipt, entries) {
  // 只允许撤销这次添加的原始记录。其他标签页编辑或导入后不要删掉新内容。
  return entries.findIndex(entry => Object.keys(entry).length === Object.keys(receipt.entry).length &&
    Object.entries(receipt.entry).every(([key, value]) => entry[key] === value));
}

function removeStudy(receipt) {
  const entries = schedule.read();
  const i = unchangedIndex(receipt, entries);
  if (i === -1) return '这项自习已被修改或删除，没有更改课表。';
  entries.splice(i, 1);
  return schedule.write(entries) ? '已撤销添加。' : '仅在当前标签页撤销了添加。';
}

export function mount(root, createView) {
  if (!root?.isConnected || root.dataset.studyMounted) return;
  const get = key => root.querySelector('[data-study-' + key + ']');
  const terms = termsOf(root);
  if (createView?.({
    root, campuses, currentCampus, dayLink, placeName, reservedAt, addStudy, removeStudy,
    periods, range, percent, opens, clock, durationLabel, shortDate, iso, tick,
    weekdayText: stamp => '周' + weekdays[weekday(stamp)],
    agenda: (...args) => agenda(terms, ...args),
    changed: (receipt, date) => unchangedIndex(receipt, schedule.read()) === -1 || date < beijingDay(),
  })) {
    get('loading').hidden = true;
    get('ready').hidden = false;
    root.dataset.studyMounted = 'true';
    return;
  }
  const campusButtons = [...root.querySelectorAll('[data-study-campus]')];
  const startInput = get('start');
  const options = () => ({ duration: +get('duration').value, walk: +get('walk').value, now: Date.now() });
  const status = get('status');
  let campus = currentCampus();
  let today, week, day, selected, start, duration, receipt, plan;
  const place = () => placeName(campus);
  const reserved = () => reservedAt(selected, today, start);

  const dayButtons = Array.from({ length: 7 }, (_, i) => {
    const item = button('', () => changeDay(week[i]));
    item.append(element('span'), element('strong'), element('i'));
    return item;
  });
  get('days').replaceChildren(...dayButtons);

  function changeDay(next) {
    selected = next.date;
    start = undefined;
    edit();
  }

  function drawDays() {
    for (const [i, { date, gaps }] of week.entries()) {
      const item = dayButtons[i];
      const label = (['今天', '明天'][i] || '周' + weekdays[weekday(date)]);
      const parts = iso(date).split('-');
      item.firstChild.textContent = label;
      item.children[1].textContent = +parts[1] + '/' + +parts[2];
      item.classList.toggle('has-time', gaps.length > 0);
      item.setAttribute('aria-label', item.textContent + '，' + parts[0] + '年' + shortDate(date) + '，' +
        gaps.length + ' 段可用空档');
      item.setAttribute('aria-pressed', String(selected === date));
    }
  }

  function selectStart(value) {
    if (receipt) {
      receipt = undefined;
      start = value;
      render();
      focusChoice();
      return;
    }
    get('add').disabled = false;
    if (startInput.options[0]?.value === '') startInput.options[0].remove();
    start = value;
    startInput.value = String(start);
    status.textContent = '';
    get('target').textContent = shortDate(selected) + ' · ' + place();
    get('clock').textContent = range(start, start + duration);
    get('arrive').textContent = reserved();
    for (const [i, item] of [...get('gaps').children].entries()) {
      const [from, until] = day.gaps[i];
      item.setAttribute('aria-pressed', String(start >= from && start < until));
    }
    for (const [i, item] of [...get('parts').children].entries()) {
      item.setAttribute('aria-pressed', String(start >= periods[i].from && start < periods[i].until));
    }
    window.UJNSelects?.(root);
  }

  function reveal(block) {
    const box = block.getBoundingClientRect();
    if (box.top < 65 || box.bottom > window.innerHeight - 70) {
      block.scrollIntoView({ block: 'center' });
    }
  }

  function preview(value) {
    selectStart(value);
    // 窄屏上筛选区在前，点空档或时段后把选中的时间和确认按钮一起带到可见区域。
    reveal(get('choice'));
  }

  function drawGaps() {
    get('date').textContent = shortDate(selected) + ' 周' + weekdays[weekday(selected)];
    get('amount').textContent = day.gaps.length + ' 段空档';
    get('track').replaceChildren(...day.gaps.map(([from, until]) => {
      const bar = element('span');
      bar.style.left = percent(from - opens);
      bar.style.width = percent(until - from);
      return bar;
    }));
    get('gaps').replaceChildren(...day.gaps.map(([from, until]) => {
      const item = button('', () => preview(from));
      item.append(element('strong', '', range(from, until)), element('span', '', durationLabel(until - from)));
      item.setAttribute('aria-label', item.textContent + '，选择 ' + clock(from) + ' 开始');
      return item;
    }));
    get('summary').textContent = plan.summary;
    get('special').textContent = plan.special;
    get('special').hidden = !plan.special;
    get('plan').href = dayLink(selected);
  }

  function edit() {
    status.textContent = '';
    receipt = undefined;
    render();
  }

  function drawChoice() {
    const available = day.starts.length > 0;
    get('add').disabled = !available;
    get('choice').hidden = !!receipt || !available;
    get('result').hidden = !receipt;
    get('empty').hidden = !!receipt || available;
    if (receipt) {
      get('result-heading').textContent = receipt.saved ? '已加入课表' : '已临时加入当前标签页';
      get('result-time').textContent = shortDate(selected) + ' · ' + receipt.entry.place + ' · ' +
        receipt.entry.start + '–' + receipt.entry.end;
      get('result-tip').textContent = '尚未预约座位。' + reserved();
      get('open').href = dayLink(selected);
    } else if (available) {
      const { suggested: suggestions, choice, times } = plan;
      start = choice;
      startInput.replaceChildren(...times.map(time => new Option(clock(time), String(time))));
      for (const [i, item] of [...get('parts').children].entries()) item.disabled = suggestions[i] == null;
      selectStart(start);
    } else {
      start = undefined;
      const { next } = plan;
      get('reason').textContent = '当天没有连续 ' + durationLabel(duration) + ' 的可用时间。可以缩短时长或换一天。';
      get('next').hidden = !next;
      if (next) {
        get('next').textContent = '查看 ' + shortDate(next.date) + ' 的空档';
        get('next').onclick = () => {
          changeDay(next);
          get('add').focus();
        };
      }
    }
    window.UJNSelects?.(root);
  }

  function render() {
    const query = options();
    duration = query.duration;
    plan = agenda(terms, query, campus, selected, start);
    ({ today, week, day, date: selected } = plan);
    for (const item of campusButtons) item.setAttribute('aria-pressed', String(campus === item.dataset.studyCampus));
    get('map').href = '../../site-guide/map/#' + campus + '-library';
    drawDays();
    drawGaps();
    drawChoice();
    tick();
  }

  function moved() {
    status.textContent = '课表或当前时间有变化，原时段已不可用。请重新选择开始时间。';
    if (!day.starts.length) return;
    get('add').disabled = true;
    startInput.prepend(new Option('请重新选择', ''));
    startInput.value = '';
    startInput.options[0].disabled = true;
    get('clock').textContent = '选择新时间';
    get('arrive').textContent = '';
    for (const item of root.querySelectorAll('.study-parts button, .study-gaps button')) {
      item.setAttribute('aria-pressed', 'false');
    }
    window.UJNSelects?.(root);
  }

  function save() {
    if (receipt || !startInput.value || get('add').disabled || !day.starts.length) return;
    const query = options();
    const result = duration === query.duration ? addStudy(query, selected, start, campus) : { conflict: true };
    if (result.conflict) {
      edit();
      moved();
      return;
    }
    if (result.error) {
      status.textContent = result.error;
      return;
    }
    receipt = result;
    status.textContent = '';
    render();
    get('result-heading').focus({ preventScroll: true });
    reveal(get('result'));
  }

  function undo() {
    if (!receipt) return;
    const message = removeStudy(receipt);
    edit();
    status.textContent = message;
    focusChoice();
  }

  function focusChoice() {
    const target = day.starts.length ? startInput.hidden ? get('choice').querySelector('.ujn-select-trigger') :
      startInput : dayButtons[week.indexOf(day)];
    target?.focus();
  }

  function changeCampus(value) {
    if (campus === value) return;
    campus = value;
    edit();
  }
  for (const item of campusButtons) {
    item.addEventListener('click', () => {
      const value = item.dataset.studyCampus;
      changeCampus(value);
      history.replaceState(history.state, '', '#' + value);
    });
  }
  root.addEventListener('studylocation', () => changeCampus(currentCampus()));
  root.addEventListener('studychange', () => {
    if (receipt && (unchangedIndex(receipt, schedule.read()) === -1 || selected < beijingDay())) {
      edit();
      status.textContent = '日程已更新，请在课表中核对。';
      return;
    }
    const previous = { selected, start, pending: day.starts.length && get('add').disabled };
    const activeGap = [...get('gaps').children].indexOf(document.activeElement);
    render();
    if (!receipt && (previous.pending || (previous.start != null &&
        (start !== previous.start || selected !== previous.selected)))) moved();
    if (activeGap !== -1) (get('gaps').children[activeGap] || dayButtons[week.indexOf(day)]).focus({ preventScroll: true });
  });
  get('parts').replaceChildren(...periods.map(period => button(period.label, () =>
    preview(choicesFor(day.starts, period).suggested))));
  for (const name of ['duration', 'walk']) get(name).addEventListener('change', edit);
  startInput.addEventListener('change', () => selectStart(+startInput.value));
  get('add').addEventListener('click', save);
  get('undo').addEventListener('click', undo);
  get('again').addEventListener('click', () => {
    edit();
    focusChoice();
  });
  render();
  get('loading').hidden = true;
  get('ready').hidden = false;
  root.dataset.studyMounted = 'true';
}
