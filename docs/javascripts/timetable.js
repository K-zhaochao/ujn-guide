import { currentSlots, minuteClock, watchDay } from './schedule-clock.js?v=20261229-2';
import { element, icon, notice } from './personal.js?v=20261226-1';
import { roomQuery } from './room-index.js?v=20261226-1';
import {
  DAY, WEEK, weekdays, weekday, monday, termsOf, termFor, examWeek, termWeek, iso, shortDate, validDate,
  kinds, schedule, validEntry, datesOf, byDay, conflictIds, firstConflict, description, entryId,
  exceptDate, weekDate, weekNumbers,
} from './schedule.js?v=20261229-2';

function weekOptions(terms) {
  return terms.map(term => ({
    label: term.label, options: Array.from({ length: term.weeks }, (_, i) => ({
      label: (term.name + ' 第 ' + (i + 1) + ' 周' + (examWeek(term, i + 1) ? ' · 考试' : '')).trim(),
      value: term.start + i * WEEK,
    })),
  }));
}

async function locationsFor(items) {
  if (!items.some(item => item.place)) return new Map();
  const { mapPoints, venue } = await import('./campus-index.js?v=20261229-1');
  const points = await mapPoints();
  const links = new Map();
  for (const item of items) {
    if (!item.place) continue;
    const match = venue(points, item.place);
    if (!match) continue;
    const target = match.url.endsWith('#main-t10') && roomQuery(item.place);
    links.set(item.id, { ...match, room: target?.room ? target : null });
  }
  return links;
}

export function mount(root, createPanel) {
  if (!root?.isConnected || root.dataset.mounted) return;
  const terms = termsOf(root);
  const periods = JSON.parse(root.dataset.periods || '[]');
  if (!terms.length) return;
  root.dataset.mounted = 'true';

  const get = selector => root.querySelector(selector);
  const dialog = get('dialog');
  const form = get('form');
  const field = name => form.elements.namedItem(name);
  // 编辑、冲突检查和导入导出只维护一份状态。Vue 视图不可用时保留原生控件。
  const optionsByTerm = weekOptions(terms);
  const panel = createPanel?.({
    DAY, WEEK, weekdays, kinds, weekday, description, shortDate, iso, validDate, optionsByTerm,
    edit, openRoom, locationsFor, go, jumpWeek, periods, chooseRange, range: get('[data-lesson-range]'),
  });
  const jump = !panel && get('[data-plan-week]');
  if (jump) {
    const blank = new Option('选择学期和周次', '');
    blank.disabled = true;
    jump.add(blank);
    for (const { label, options } of optionsByTerm) {
      const group = element('optgroup');
      group.label = label;
      for (const item of options) group.append(new Option(item.label, item.value));
      jump.append(group);
    }
  }
  if (periods.length) {
    const lesson = field('lesson');
    const presets = [[1, 2], [3, 4], [5, 6], [7, 8], [9, 10], [9, 11], [1, 4], [5, 8]];
    for (const [from, to] of [...presets, ...periods.map((_, i) => [i + 1, i + 1])]) {
      if (to > periods.length) continue;
      const label = from === to ? from : from + '–' + to;
      const pair = periods[from - 1][0] + '–' + periods[to - 1][1];
      lesson.add(new Option('第 ' + label + ' 节 · ' + pair, pair));
    }
    get('[data-campus-periods]').hidden = false;
  }
  weekdays.forEach((name, i) => field('weekday').add(new Option('星期' + name, i)));
  const dateButtons = !panel && weekdays.map((day, i) => {
    const button = element('button');
    button.type = 'button';
    button.append(element('span', '', '周' + day), element('span', 'ujn-visually-hidden'),
      element('time'), element('span', 'ujn-visually-hidden', '日'), element('small'));
    button.addEventListener('click', () => show(monday(selected) + i * DAY));
    get('[data-week-days]').append(button);
    return button;
  });
  let today, selected, editing, editingTerm, editingWeeks, editingUntil, editingDate;
  let originalDate, onlyThis, seriesRepeat, newId;
  let skipped = new Set();
  let view = 'day';
  let pendingConflict = '';
  const liveRows = new Map();
  const refreshClock = minuteClock(root, now => {
    if (panel) return panel.tick(now, currentSlots);
    const live = currentSlots([...liveRows.keys()], today, now);
    for (const [item, { button, badge }] of liveRows) {
      const state = live.get(item);
      if (state) {
        button.dataset.phase = state.active ? 'active' : 'next';
        badge.textContent = state.active ? '进行中 · 还剩 ' + state.left : '下一项 · ' + state.left + '后开始';
      } else {
        delete button.dataset.phase;
        badge.textContent = '';
      }
      badge.hidden = !state;
    }
    return Boolean(live.size);
  });

  const roomDialog = get('.plan-room');
  roomDialog.addEventListener('keydown', event => event.stopPropagation());
  get('[data-close-room]').addEventListener('click', () => roomDialog.close());
  async function openRoom(target) {
    try {
      const { preview } = await import('./room-plan.js?v=20261229-1');
      if (root.isConnected && !roomDialog.open) preview(roomDialog, target);
    } catch {
      notice('无法载入楼层图，请刷新后重试。');
    }
  }

  function roomButton(target) {
    const button = element('button', 'plan-find-room', '教室');
    button.type = 'button';
    button.setAttribute('aria-label', '教室，查看十教 ' + target.title + ' 的位置');
    button.setAttribute('aria-haspopup', 'dialog');
    button.addEventListener('click', () => openRoom(target));
    return button;
  }

  async function connectMap(rows) {
    try {
      const links = await locationsFor(rows.map(([, item]) => item));
      for (const [entry, item] of rows) {
        if (!entry.isConnected) continue;
        const match = links.get(item.id);
        if (!match) continue;
        const link = element('a', 'plan-map', '地图');
        link.href = match.url;
        link.setAttribute('aria-label', '地图，查看' + match.label);
        link.prepend(icon('place'));
        const target = match.room;
        if (target?.room) {
          const actions = element('div', 'plan-locate');
          actions.append(roomButton(target), link);
          entry.append(actions);
        } else entry.append(link);
      }
    } catch {
      // 旧离线包或索引不可用时，课表和手填的地点仍能独立工作。
    }
  }

  function row(entry, conflict, stamp) {
    const button = element('button', 'plan-row');
    button.type = 'button';
    button.dataset.kind = entry.kind;
    button.setAttribute('aria-haspopup', 'dialog');
    const times = element('span', 'plan-time');
    times.append(element('strong', '', entry.start), element('small', '', entry.end));
    const body = element('span', 'plan-description');
    const name = element('strong', '', entry.title);
    const detail = [view === 'list' ? description(entry) : '', entry.place, entry.teacher].filter(Boolean).join(' · ');
    body.append(name);
    if (detail) body.append(element('small', '', detail));
    if (conflict) body.append(element('small', 'plan-conflict', '时间重叠'));
    if (view !== 'list' && (stamp ?? selected) === today) {
      const badge = element('small', 'plan-due');
      badge.hidden = true;
      body.append(badge);
      liveRows.set(entry, { button, badge });
    }
    button.append(times, body, element('span', 'plan-kind', kinds[entry.kind]), icon('chevron'));
    button.title = '编辑' + entry.title;
    button.addEventListener('click', () => edit(entry, stamp));
    return button;
  }

  function empty() {
    const card = element('div', 'plan-empty');
    card.append(icon('calendar'), element('strong', '', view === 'list' ? '还没有日程' : '这一天暂时没有安排'));
    const add = element('button', '', '添加课程、考试或事项');
    add.type = 'button';
    add.append(icon('arrow'));
    add.addEventListener('click', () => edit());
    card.append(add);
    return card;
  }

  // 按开始时刻分上午、下午和晚上三行。窄屏按天依次排列，避免横向滚动。
  function overview(list, first, days, conflicts) {
    const period = entry => entry.start < '12:00' ? 0 : entry.start < '18:00' ? 1 : 2;
    const blocks = new Set([...days.values()].flat().map(period));
    if (!blocks.size) blocks.add(0);
    list.style.setProperty('--plan-tracks', blocks.size + 1);
    weekdays.forEach((day, i) => {
      const date = first + i * DAY;
      const entries = days.get(date) || [];
      const column = element('section', 'plan-column');
      const heading = element('button', 'plan-day-heading');
      heading.type = 'button';
      heading.disabled = !validDate(iso(date));
      heading.title = '查看' + shortDate(date) + ' 周' + day + '，共 ' + entries.length + ' 项';
      heading.append(element('strong', '', '周' + day), element('small', '', shortDate(date)));
      if (date === today) heading.setAttribute('aria-current', 'date');
      if (!entries.length) heading.append(element('span', '', '暂无安排'));
      heading.addEventListener('click', () => {
        view = 'day';
        show(date);
        dateButtons[i].focus();
      });
      column.append(heading);
      for (const part of [0, 1, 2]) {
        if (!blocks.has(part)) continue;
        const cell = element('div', 'plan-cell');
        for (const item of entries) {
          if (period(item) === part) cell.append(row(item, conflicts.has(item.id), date));
        }
        column.append(cell);
      }
      list.append(column);
    });
  }

  function go(stamp, nextView = view) {
    if (!Number.isFinite(stamp) || !validDate(iso(stamp))) return;
    view = nextView;
    show(stamp);
  }

  function jumpWeek(first) {
    go(Math.min(first + weekday(selected) * DAY, termFor(terms, first).end));
  }

  function show(date = selected) {
    liveRows.clear();
    selected = date;
    const entries = schedule.read();
    const first = monday(selected);
    const term = termFor(terms, selected);
    const week = termWeek(first, term.start);
    const withinTerm = week >= 1 && week <= term.weeks && selected <= term.end;
    const days = view === 'list' ? byDay(entries) : byDay(entries, first, first + WEEK);
    const conflicts = conflictIds(days);
    // 从地图返回时还原正在看的那一天。地址里仅保存日期，切换日期不增加历史条目。
    if (view === 'day' && (!location.hash || location.hash.startsWith('#day-'))) {
      const hash = selected === today ? '' : '#day-' + iso(selected);
      if (location.hash !== hash) history.replaceState(history.state, '', location.pathname + location.search + hash);
    }
    const weekLabel = withinTerm
      ? '第 ' + week + ' 周 · ' + (examWeek(term, week) ? '集中考试周' : week % 2 ? '单周' : '双周')
      : '校历学期外';
    const weekDates = iso(first) + ' 至 ' + iso(first + 6 * DAY);
    get('[data-download]').disabled = !entries.length;
    if (view === 'list') entries.sort((a, b) => datesOf(a)[0] - datesOf(b)[0] || a.start.localeCompare(b.start));
    for (const button of root.querySelectorAll('[data-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.view === view));
    }
    if (panel) {
      panel.show({ today, selected, view, first, days, entries, conflicts, weekLabel, weekDates, withinTerm });
      refreshClock();
      return;
    }
    const list = get('[data-events]');
    const others = get('[data-other-days]');
    const label = get('[data-list-label]');
    const total = get('[data-total]');
    get('[data-week-panel]').hidden = view === 'list';
    get('[data-week-days]').hidden = view !== 'day';
    get('[data-print-week]').hidden = view !== 'week';
    list.classList.toggle('plan-matrix', view === 'week');
    others.replaceChildren();
    list.replaceChildren();
    if (view === 'list') {
      label.textContent = '全部安排';
      total.textContent = entries.length + ' 项 · 重复日程合并显示';
      for (const entry of entries) list.append(row(entry, conflicts.has(entry.id)));
      if (!entries.length) list.append(empty());
      refreshClock();
      return;
    }

    get('[data-week-label]').textContent = weekLabel;
    get('[data-week-dates]').textContent = weekDates;
    jump.value = withinTerm ? String(first) : '';
    get('[data-now]').disabled = selected === today;
    get('[data-earlier]').disabled = !validDate(iso(selected - WEEK));
    get('[data-later]').disabled = !validDate(iso(selected + WEEK));
    let count = 0;
    dateButtons.forEach((button, i) => {
      const stamp = first + i * DAY;
      const items = days.get(stamp) || [];
      const time = button.querySelector('time');
      time.dateTime = iso(stamp);
      time.textContent = new Date(stamp).getUTCDate();
      button.querySelector('small').textContent = items.length ? items.length + ' 项' : '';
      button.setAttribute('aria-pressed', String(selected === stamp));
      time.previousElementSibling.textContent = '，' + (new Date(stamp).getUTCMonth() + 1) + '月';
      button.disabled = !validDate(iso(stamp));
      if (stamp === today) time.setAttribute('aria-current', 'date');
      else time.removeAttribute('aria-current');
      count += items.length;
      if (view === 'week' || !items.length || selected === stamp) return;
      if (!others.childElementCount) others.append(element('h3', '', '同周其他安排'));
      const link = element('button', 'plan-day-link');
      link.type = 'button';
      link.append(element('strong', '', shortDate(stamp) + ' 周' + weekdays[i]),
        element('span', '', items[0].start + ' ' + items[0].title), element('small', '', items.length + ' 项'), icon('chevron'));
      link.addEventListener('click', () => {
        show(stamp);
        dateButtons[i].focus();
      });
      others.append(link);
    });
    total.textContent = '本周共 ' + count + ' 项';
    if (view === 'week') {
      label.textContent = '整周安排';
      overview(list, first, days, conflicts);
      refreshClock();
      return;
    }
    label.textContent = (selected === today ? '今天 · ' : '') + shortDate(selected) + ' 周' + weekdays[weekday(selected)];
    const items = days.get(selected) || [];
    const locations = [];
    for (const item of items) {
      const entry = element('div', 'plan-day-entry');
      entry.append(row(item, conflicts.has(item.id)));
      if (item.place) locations.push([entry, item]);
      list.append(entry);
    }
    if (locations.length) connectMap(locations);
    if (!items.length) list.append(empty());
    refreshClock();
  }

  // 常用时段按本学期实际录入频率排列，支持作息表以外的实验课与活动。
  function slots() {
    const panel = get('[data-slots]');
    const usage = new Map();
    for (const item of schedule.read()) {
      if (item.id === editing?.id || (item.term && item.term !== editingTerm)) continue;
      const time = item.start + '–' + item.end;
      usage.set(time, (usage.get(time) || 0) + 1);
    }
    panel.hidden = !usage.size;
    panel.replaceChildren();
    if (!usage.size) return;
    const common = [...usage.keys()].sort((a, b) => usage.get(b) - usage.get(a) || a.localeCompare(b)).slice(0, 3);
    panel.append(element('span', 'plan-meta', '常用时段'));
    for (const pair of common.sort()) {
      const button = element('button', '', pair);
      button.type = 'button';
      button.addEventListener('click', () => {
        [field('start').value, field('end').value] = pair.split('–');
        field('start').dispatchEvent(new Event('input', { bubbles: true }));
      });
      panel.append(button);
    }
  }

  const chooser = get('[data-choose-weeks]');
  const options = get('[data-week-options]');
  const choosePanel = get('#plan-selected-weeks');
  const scope = get('[data-edit-scope]');

  function recurrence() {
    const once = field('repeat').value === 'once';
    get('[data-single]').hidden = !once;
    get('[data-recurring]').hidden = once;
    field('date').disabled = !once;
    if (once) return;
    const rule = pattern();
    const weeks = weekNumbers(rule);
    const dates = datesOf(rule);
    get('[data-period]').textContent = dates.length
      ? iso(dates[0]) + ' 至 ' + iso(dates.at(-1)) + '，共 ' + dates.length + ' 次'
      : weeks.length ? '请至少保留一个教学周。' : '当前范围没有匹配的教学周';
    chooser.textContent = (rule.skip ? '已跳过第 ' + rule.skip.join('、') + ' 周' : '自选上课周') +
      (choosePanel.hidden ? ' · 展开' : ' · 收起');
    get('[data-week-picker]').hidden = !weeks.length;
    get('[data-restore-weeks]').disabled = !rule.skip;
    if (choosePanel.hidden) return;
    // 只在可选范围改变时替换按钮，键盘切换周次后仍留在原位置。
    const key = [editingTerm, rule.weekday, ...weeks].join('/');
    if (options.dataset.key !== key) {
      options.dataset.key = key;
      options.replaceChildren();
      for (const week of weeks) {
        const button = element('button');
        button.type = 'button';
        button.dataset.week = week;
        button.append(element('span', '', '第 ' + week + ' 周'),
          element('small', '', shortDate(weekDate(rule, week))));
        options.append(button);
      }
    }
    for (const button of options.children) {
      button.setAttribute('aria-pressed', String(!skipped.has(Number(button.dataset.week))));
    }
  }

  function pattern() {
    const rule = {
      term: editingTerm, weeks: editingWeeks, weekday: Number(field('weekday').value),
      first: Number(field('first').value), last: Number(field('last').value), repeat: field('repeat').value,
      ...(editingUntil ? { until: editingUntil } : {}),
    };
    const skip = weekNumbers(rule).filter(n => skipped.has(n));
    if (skip.length) rule.skip = skip;
    return rule;
  }

  function changed() {
    pendingConflict = '';
    warn();
    recurrence();
    preview();
  }
  chooser.addEventListener('click', () => {
    choosePanel.hidden = !choosePanel.hidden;
    chooser.setAttribute('aria-expanded', String(!choosePanel.hidden));
    recurrence();
  });
  options.addEventListener('click', event => {
    const week = Number(event.target.closest('[data-week]')?.dataset.week);
    if (!week) return;
    if (!skipped.delete(week)) skipped.add(week);
    changed();
  });
  get('[data-restore-weeks]').addEventListener('click', () => {
    weekNumbers(pattern()).forEach(n => skipped.delete(n));
    changed();
    chooser.focus();
  });

  function warn(text = '') {
    const box = get('[data-warning]');
    if (text && get('[data-plan-preview]')) get('[data-plan-preview]').hidden = true;
    box.textContent = text;
    box.hidden = !text;
    get('[type=submit]').textContent = pendingConflict ? '仍然保存' : onlyThis ? '保存本次' : '保存日程';
    if (text) box.scrollIntoView?.({ block: 'nearest' });
  }

  function chooseTerm(item) {
    if (item.term !== editingTerm) skipped.clear();
    editingTerm = item.term;
    editingWeeks = item.weeks;
    editingUntil = item.until;
    field('term').value = editingTerm;
    for (const name of ['first', 'last']) {
      const select = field(name);
      select.replaceChildren();
      for (let n = 1; n <= editingWeeks; n++) select.add(new Option('第 ' + n + ' 周', n));
    }
    field('last').value = String(editingWeeks);
  }

  function matchLesson() {
    const pair = field('start').value + '–' + field('end').value;
    const lesson = field('lesson');
    lesson.querySelector('[data-custom-range]')?.remove();
    if (![...lesson.options].some(option => option.value === pair)) {
      const first = periods.findIndex(times => times[0] === field('start').value);
      const last = periods.findIndex(times => times[1] === field('end').value);
      if (first >= 0 && last > first) {
        const option = new Option('第 ' + (first + 1) + '–' + (last + 1) + ' 节 · ' + pair, pair);
        option.dataset.customRange = '';
        lesson.add(option);
      }
    }
    lesson.value = [...lesson.options].some(option => option.value === pair) ? pair : '';
  }

  function chooseRange(first, last) {
    if (!periods[first] || !periods[last] || last < first) return;
    field('start').value = periods[first][0];
    field('end').value = periods[last][1];
    matchLesson();
    changed();
  }

  function editScope(one) {
    if (one && !onlyThis) seriesRepeat = field('repeat').value;
    if (!one && onlyThis) field('repeat').value = seriesRepeat;
    onlyThis = one;
    if (one) field('repeat').value = 'once';
    field('repeat').disabled = one;
    get('[data-rule]').hidden = one;
    for (const button of scope.querySelectorAll('[data-scope]')) {
      button.setAttribute('aria-pressed', String(one === (button.dataset.scope === 'one')));
    }
    get('[data-scope-help]').textContent = one
      ? '调课后本次将单独保存，其他周不变。' : '修改或删除将应用到这组重复日程。';
    get('[data-remove]').textContent = one ? '删除本次' : !scope.hidden ? '删除全部' : '删除';
    editingDate = one && validDate(field('date').value) ? Date.parse(field('date').value) : originalDate;
    changed();
  }
  for (const button of scope.querySelectorAll('[data-scope]')) {
    button.addEventListener('click', () => editScope(button.dataset.scope === 'one'));
  }

  function edit(entry, stamp = selected) {
    editing = entry;
    panel?.resetRange?.();
    onlyThis = false;
    newId = entryId();
    form.reset();
    get('#plan-dialog-title').textContent = entry ? '编辑日程' : '添加日程';
    get('[data-remove]').hidden = !entry;
    const dates = entry && datesOf(entry);
    const date = dates && !dates.includes(stamp) ? dates[0] : stamp;
    originalDate = date;
    field('date').value = iso(date);
    field('weekday').value = String(weekday(date));
    field('term').replaceChildren(...terms.map(item => new Option(item.label, item.term)));
    if (entry?.term && !terms.some(item => item.term === entry.term)) {
      field('term').add(new Option(entry.term + ' 起', entry.term));
    }
    chooseTerm(entry?.term ? entry : termFor(terms, date));
    skipped = new Set(entry?.skip);
    choosePanel.hidden = true;
    chooser.setAttribute('aria-expanded', 'false');
    if (entry) {
      for (const key of ['title', 'place', 'teacher', 'kind', 'repeat', 'weekday', 'first', 'last', 'start', 'end']) {
        if (entry[key] != null) field(key).value = entry[key];
      }
    }
    matchLesson();
    slots();
    scope.hidden = view === 'list' || !(dates?.length > 1);
    get('[data-scope=one]').textContent = '仅 ' + shortDate(date);
    editScope(!scope.hidden);
    dialog.showModal();
    dialog.scrollTop = 0;
    (scope.hidden ? field('title') : get('[data-scope=one]')).focus({ preventScroll: true });
  }

  form.addEventListener('input', event => {
    if (event.target === field('date') && validDate(field('date').value)) {
      editingDate = Date.parse(field('date').value);
      if (onlyThis) return changed();
      field('weekday').value = String(weekday(editingDate));
      const item = termFor(terms, editingDate);
      if (item.term !== editingTerm) {
        chooseTerm(item);
        slots();
      }
    } else if (event.target === field('term')) {
      const item = terms.find(term => term.term === event.target.value) || editing;
      chooseTerm(item);
      editingDate = Date.parse(item.term);
      slots();
    } else if (event.target === field('lesson') && event.target.value) {
      [field('start').value, field('end').value] = event.target.value.split('–');
    } else if (event.target === field('start') || event.target === field('end')) {
      matchLesson();
    }
    changed();
  });

  function omitOccurrence(entries) {
    const remainder = exceptDate(editing, originalDate);
    return entries.map(item => item.id === editing.id ? remainder : item).filter(Boolean);
  }

  function draftEntry() {
    const repeat = field('repeat').value;
    return {
      id: onlyThis || !editing ? newId : editing.id,
      title: field('title').value.trim(), place: field('place').value.trim(),
      ...(field('teacher')?.value.trim() && { teacher: field('teacher').value.trim() }),
      kind: field('kind').value, start: field('start').value, end: field('end').value,
      ...(repeat === 'once' ? { date: field('date').value, repeat } : pattern()),
    };
  }

  // 预览和提交按同一套调课、单双周和跳周规则排查。最终提交时重新读取，避免跨标签页修改遗漏。
  function preview() {
    const hint = get('[data-plan-preview]');
    if (!hint) return;
    const draft = draftEntry();
    panel?.updateRange?.(draft.start, draft.end);
    let message = '';
    if (draft.start && draft.end && draft.start >= draft.end) message = '结束时间须晚于开始时间。';
    else if (validEntry({ ...draft, title: draft.title || '新日程' })) {
      const entries = schedule.read();
      const clash = firstConflict(draft, onlyThis ? omitOccurrence(entries) : entries);
      if (clash) {
        const other = clash.other;
        message = shortDate(clash.stamp) + ' 与「' + other.title + '」' + other.start + '–' + other.end + ' 时间重叠。';
      }
    }
    if (hint.textContent !== message) hint.textContent = message;
    hint.hidden = !message;
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const entries = schedule.read();
    const draft = draftEntry();
    if (!draft.title) return warn('请填写名称。');
    if (draft.start >= draft.end) return warn('结束时间须晚于当天的开始时间。');
    if (draft.repeat !== 'once' && !datesOf(draft).length) {
      return warn(draft.skip ? '请在自选上课周中至少保留一周。' : '没有符合条件的教学周，请检查单双周和起止周。');
    }
    if (!validEntry(draft)) return warn('请检查名称、地点、日期和时间。');
    if (editing && !unchanged(entries)) return;
    if (onlyThis && draft.date === iso(originalDate) &&
        ['title', 'place', 'teacher', 'kind', 'start', 'end'].every(key => draft[key] === editing[key])) {
      dialog.close();
      return;
    }
    // 移动日期时先排除原来这一次，若撞上同一门课的其他周仍然要提示。
    const retained = onlyThis ? omitOccurrence(entries) : entries;
    const conflict = firstConflict(draft, retained);
    if (conflict && JSON.stringify([draft, conflict]) !== pendingConflict) {
      pendingConflict = JSON.stringify([draft, conflict]);
      return warn(shortDate(conflict.stamp) + ' 与「' + conflict.other.title + '」时间重叠。可以修改时间或仍然保存。');
    }
    const updated = editing && !onlyThis
      ? retained.map(item => item.id === draft.id ? draft : item) : [...retained, draft];
    schedule.write(updated, onlyThis ? '仅更新本次安排' : editing ? '日程已更新' : '日程已保存');
    const dates = datesOf(draft);
    dialog.close();
    if (view !== 'week') view = 'day';
    show(dates.find(date => date >= editingDate) ?? dates[0]);
  });

  function unchanged(entries) {
    const current = entries.find(item => item.id === editing.id);
    if (JSON.stringify(current) === JSON.stringify(editing)) return true;
    warn('此日程已在其他标签页更改，请关闭后重新打开。');
    return false;
  }

  get('[data-remove]').addEventListener('click', () => {
    if (!editing) return;
    const message = onlyThis ? '仅删除 ' + iso(originalDate) + ' 的安排'
      : editing.repeat === 'once' ? '删除这项日程' : '删除这项日程的全部重复安排';
    if (!window.confirm(message + '「' + editing.title + '」？')) return;
    const entries = schedule.read();
    if (!unchanged(entries)) return;
    if (onlyThis) schedule.write(omitOccurrence(entries), '仅删除本次安排，其他周已保留');
    else schedule.write(entries.filter(item => item.id !== editing.id), '已删除日程');
    dialog.close();
    show();
  });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  for (const button of form.querySelectorAll('[data-cancel]')) button.addEventListener('click', () => dialog.close());
  for (const button of root.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => {
      view = button.dataset.view;
      show();
    });
  }
  if (!panel) {
    get('[data-earlier]').addEventListener('click', () => show(selected - WEEK));
    get('[data-later]').addEventListener('click', () => show(selected + WEEK));
    get('[data-now]').addEventListener('click', () => show(today));
    get('[data-print-week]').addEventListener('click', () => window.print());
    jump.addEventListener('change', () => jumpWeek(Number(jump.value)));
  }
  get('[data-new]').addEventListener('click', () => edit());
  const download = get('[data-download]');
  download.addEventListener('click', async () => {
    if (!schedule.read().length) return notice('请先添加日程。');
    if (download.hasAttribute('aria-busy')) return;
    download.setAttribute('aria-busy', 'true');
    try {
      const target = get('[data-export-dialog]');
      const [module, review] = await Promise.all([
        import('./calendar-export.js?v=20261229-2'), panel?.calendarReview?.(target),
      ]);
      if (root.isConnected) await module.openTimetable(target, selected, terms, review);
    } catch {
      if (root.isConnected) notice('暂时无法打开导出选项，请刷新重试。');
    } finally {
      download.removeAttribute('aria-busy');
    }
  });
  const transfer = get('[data-transfer]');
  const direct = get('[data-lexsched]');
  const imported = get('[data-last-import]');
  let lastImport;
  get('[data-undo-import]').addEventListener('click', () => {
    if (!lastImport) return;
    const current = schedule.read();
    // 只撤销这一批中内容没有变过的记录。任何一条已编辑或删除时，不覆盖新的修改。
    const added = current.filter(item => lastImport.has(item.id));
    if (added.length !== lastImport.size || added.some(item => JSON.stringify(item) !== lastImport.get(item.id))) {
      notice('这批课程已有变更，未撤销。可在全部日程里逐项编辑。');
    } else {
      schedule.write(current.filter(item => !lastImport.has(item.id)), '已撤销上次导入');
      show();
    }
    lastImport = null;
    imported.hidden = true;
    direct.focus({ preventScroll: true });
  });
  async function openTransfer(method) {
    if (transfer.disabled || dialog.open || get('[data-transfer-dialog]').open) return;
    transfer.disabled = direct.disabled = true;
    try {
      const [module, createReview] = await Promise.all([
        import('./schedule-transfer.js?v=20261229-3'), panel?.loadReview?.(),
      ]);
      if (!root.isConnected) return;
      module.open(get('[data-transfer-dialog]'), { ...termFor(terms, selected), terms, periods, method }, items => {
        lastImport = new Map(items.map(item => [item.id, JSON.stringify(item)]));
        imported.querySelector('span').textContent = '已添加 ' + items.length + ' 项日程';
        imported.hidden = false;
        view = 'list';
        // 在学期中导入时，回到选中日期之后最近的一次安排。过往课表定位到最后一天。
        const dates = items.flatMap(datesOf).sort((a, b) => a - b);
        show(dates.find(date => date >= selected) ?? dates.at(-1));
      }, createReview);
    } catch {
      notice('无法载入导入工具，请刷新后重试。');
    } finally {
      transfer.disabled = direct.disabled = false;
    }
  }
  transfer.addEventListener('click', () => openTransfer('file'));
  direct.addEventListener('click', () => openTransfer('lexsched'));
  root.addEventListener('schedulechange', () => show());
  get('[data-schedule-loading]').hidden = true;
  get('[data-planner-ready]').hidden = false;

  const action = /^#(new|day)(?:-(\d{4}-\d\d-\d\d))?$/.exec(location.hash);
  if (validDate(action?.[2])) selected = Date.parse(action[2]);
  watchDay(root, date => {
    if ((selected == null || selected === today) && !dialog.open) selected = date;
    today = date;
    show();
  });
  if (location.hash === '#lexsched') {
    history.replaceState(history.state, '', location.pathname + location.search);
    openTransfer('lexsched');
  } else if (action?.[1] === 'new') {
    history.replaceState(history.state, '', location.pathname + location.search);
    edit();
  }
}
