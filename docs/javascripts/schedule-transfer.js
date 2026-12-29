/* 课程表格与校园通备份都只在浏览器内读取。预览阶段不改动日程。 */
import { lexCourses, lexTerm, loginFrame } from './lexsched.js?v=20261229-2';
import { cells } from './course-text.js?v=20261226-5';
import { element } from './personal.js?v=20261226-1';
import {
  datesOf, description, downloadFile, entryId, iso, kinds, overlaps, schedule, validEntry, weekdays, byDay, weekNumbers,
} from './schedule.js?v=20261229-2';

const columns = ['课程名', '星期', '开始时间', '结束时间', '周次', '重复', '地点'];
const headings = {
  课程名: ['课程名称', '课程', '科目'],
  星期: ['星期几', '上课星期', '周几'],
  开始时间: ['起始时间', '开始节次', '起始节次', '开始节', '起始节'],
  结束时间: ['下课时间', '结束节次', '终止节次', '结束节', '终止节'],
  节次: ['上课节次', '上课时间', '时间段', '时间'],
  周次: ['上课周次', '教学周', '上课周', '教学周次'],
  重复: ['单双周', '重复规则', '周类型'],
  地点: ['上课地点', '教室', '教室名称', '上课教室'],
};
const names = new Map(Object.entries(headings).flatMap(([key, aliases]) =>
  [key, ...aliases].map(name => [name, key])));

// 有表头才按名称取列，避免在无表头时把学分、课程号等数字当成周次或节次。
function tableLayout(header) {
  const keys = header.map(label => label.normalize('NFKC').replace(/[\s*]/g, '').replace(/\((?:选填|必填)\)$/, ''));
  const fields = keys.map(name => name === '上课时间' && keys.includes('下课时间') ? '开始时间' : names.get(name));
  if (!fields.includes('课程名') || fields.filter(Boolean).length < 2) return;
  for (const key of fields) {
    if (key && fields.indexOf(key) !== fields.lastIndexOf(key)) throw new Error('有多列“' + key + '”，请只保留一列。');
  }
  for (const key of ['星期', '周次']) {
    if (!fields.includes(key)) throw new Error('缺少“' + key + '”列，请参照模板补充。');
  }
  const separate = fields.includes('开始时间') && fields.includes('结束时间');
  if (!separate && !fields.includes('节次')) throw new Error('请填写“开始时间”和“结束时间”，或用一列“节次”。');
  return row => {
    if (row.slice(header.length).some(Boolean)) throw new Error('列数多于表头，请检查逗号和分隔符。');
    const values = columns.map(key => row[fields.indexOf(key)] ?? '');
    if (!separate) {
      const range = (row[fields.indexOf('节次')] || '').normalize('NFKC').replace(/\s/g, '');
      const [first, last, extra] = range.split(/[-–—~至]/);
      if (!first || last === '' || extra != null || (last == null && first.includes(':'))) {
        throw new Error('节次请填第1-2节、单节数字或 08:00-09:45。');
      }
      values[2] = first;
      values[3] = last ?? first;
    }
    return values;
  };
}

function examples(weeks) {
  const last = Math.min(16, weeks);
  const rows = [columns, ['高等数学', '周一', '08:00', '09:45', '第1-' + last + '周', '每周', '十教']];
  if (last >= 2) rows.push(['大学英语', '周三', '10:15', '12:00', '第2-' + last + '周', '双周', '十一教']);
  return rows;
}
const maxBytes = 8 * 1024 * 1024;

export function pickFields(item) {
  const { id, title, place, start, end, kind, repeat, date, term, weeks, weekday, first, last, until } = item;
  const period = repeat === 'once' ? { date } : {
    term, weeks, weekday, first, last, ...(until ? { until } : {}), ...(item.skip?.length ? { skip: item.skip } : {}),
  };
  return { id, title, place, ...(item.teacher && { teacher: item.teacher }), start, end, kind, repeat, ...period };
}

export function backup(entries) {
  // 旧版不认识跳过的教学周，拒绝有缺口的新版备份比错误还原已停的课更安全。
  const version = entries.some(item => item.skip?.length) ? 2 : 1;
  return JSON.stringify({ format: 'ujn-timetable', version, entries: entries.map(pickFields) });
}

function restore(data) {
  if (data?.format !== 'ujn-timetable' || ![1, 2].includes(data.version) || !Array.isArray(data.entries)) {
    throw new Error('请选择由校园通导出的 JSON 课表备份。');
  }
  const ids = new Set();
  return data.entries.map((entry, i) => {
    if (!validEntry(entry) || ids.has(entry.id)) throw new Error('备份第 ' + (i + 1) + ' 项数据无效，未导入。');
    ids.add(entry.id);
    return pickFields(entry);
  });
}

function clock(value) {
  // Excel 以天为单位。只在识别出时间列后转换，不能把学分、成绩等小数当作时间。
  if (/^0\.\d+$/.test(value)) {
    const minutes = Number(value) * 1440;
    const whole = Math.round(minutes);
    if (Math.abs(minutes - whole) > .0001 || whole === 1440) throw new Error('请将上课时间精确到分钟。');
    return String(Math.floor(whole / 60)).padStart(2, '0') + ':' + String(whole % 60).padStart(2, '0');
  }
  const time = /^([01]?\d|2[0-3]):([0-5]\d)(?::00(?:\.0+)?)?$/.exec(value.normalize('NFKC'));
  if (!time) throw new Error('时间请按 08:30 这样的 24 小时格式填写。');
  return time[1].padStart(2, '0') + ':' + time[2];
}

function interval(from, to, periods) {
  const number = value => Number(/^第?(\d{1,2})节?$/.exec(value.normalize('NFKC'))?.[1]);
  const first = number(from), last = number(to);
  if (periods.length && (Number.isFinite(first) || Number.isFinite(last))) {
    if (!(first >= 1 && first <= last && last <= periods.length)) {
      throw new Error('使用节次时，开始和结束都要填 1–' + periods.length + ' 的节次，结束不能早于开始。');
    }
    return [periods[first - 1][0], periods[last - 1][1]];
  }
  return [clock(from), clock(to)];
}

function course(row, { term, weeks, until, periods = [] }) {
  if (row.length < 5 || row.length > 7) throw new Error('请按模板粘贴，列间用制表符或英文逗号分隔。');
  const [title, day, from, to, span, rule = '', place = ''] = row;
  if (!title || title.length > 60 || place.length > 80) throw new Error('课程名需 1–60 字，地点最多 80 字。');
  const name = day.normalize('NFKC').replace(/\s/g, '').replace(/^(?:星期|周|礼拜)/, '').replace(/^天$/, '日');
  const weekday = /^[1-7]$/.test(name) ? Number(name) - 1 : weekdays.indexOf(name);
  if (weekday < 0) throw new Error('星期请填写周一到周日，或数字 1 到 7。');
  const [start, end] = interval(from, to, periods);
  if (start >= end) throw new Error('结束时间须晚于开始时间。');
  const requested = new Set();
  const normalized = span.normalize('NFKC').replace(/\s/g, '');
  const suffix = /(?:\(([单双每])周?\)周?|([单双每])周?)$/.exec(normalized);
  const embedded = suffix && (suffix[1] || suffix[2]);
  const explicit = /^([单双每])周?$/.exec(rule)?.[1];
  if (rule && !explicit) throw new Error('重复请填每周、单周或双周。');
  if (embedded && explicit && embedded !== explicit) throw new Error('周次与重复列的单双周不一致。');
  const repeat = { 每: 'all', 单: 'odd', 双: 'even' }[explicit || embedded || '每'];
  for (const part of normalized.slice(0, suffix?.index).split(/[,、/;]/)) {
    const range = /^第?(\d{1,2})(?:周?[-–—~至]第?(\d{1,2}))?周?$/.exec(part);
    const from = Number(range?.[1]), to = Number(range?.[2] || range?.[1]);
    if (!(from >= 1 && from <= to && to <= weeks)) {
      throw new Error('请填写第 1–' + weeks + ' 周以内的范围，如 1-' + Math.min(16, weeks) + '。');
    }
    for (let n = from; n <= to; n++) requested.add(n);
  }
  const first = Math.min(...requested), last = Math.max(...requested);
  const item = { id: entryId(), title, kind: 'course', place, start, end, repeat, term, weeks, weekday, first, last,
    ...(until ? { until } : {}) };
  const skip = weekNumbers(item).filter(week => !requested.has(week));
  if (skip.length) item.skip = skip;
  if (!validEntry(item)) throw new Error('没有符合条件的教学周，或文字中含有换行等无效字符。');
  return item;
}

export function parseSchedule(text, term) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('请先粘贴课程表或选择文件。');
  if (text.includes('\uFFFD')) throw new Error('文件编码无法识别。请另存为 UTF-8，或直接复制表格。');
  if (/^\s*[{\[]/.test(text)) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('无法读取 JSON，请选择完整的校园通备份或 LexSched 课程数据。'); }
    if (term && !data?.format && (Array.isArray(data) || Array.isArray(data?.courses) || Array.isArray(data?.courseList))) {
      return lexCourses(data, term);
    }
    const entries = restore(data);
    if (!entries.length) throw new Error('这份备份没有日程。');
    return entries;
  }
  const entries = [];
  let layout;
  for (const [i, raw] of text.split(/\r\n?|\n/).entries()) {
    if (!raw.trim()) continue;
    if (entries.length >= 500) throw new Error('表格一次最多导入 500 行，请分批导入。');
    try {
      const row = cells(raw.replace(/^\uFEFF/, ''));
      if (!entries.length && !layout) {
        layout = tableLayout(row);
        if (layout) continue;
      }
      entries.push(course(layout ? layout(row) : row, term));
    } catch (error) {
      throw new Error('第 ' + (i + 1) + ' 行 · ' + error.message);
    }
  }
  if (!entries.length) throw new Error('表格只有标题，请添加课程。');
  return entries;
}

function signature(item) {
  return JSON.stringify([item.title, item.place, item.kind, item.start, item.end, datesOf(item)]);
}

export function prepareImport(entries, existing, { skipOverlaps = false } = {}) {
  const keys = new Set(existing.map(signature));
  const ids = new Set(existing.map(item => item.id));
  const slots = byDay(existing);
  const rows = [];
  let skipped = 0;
  for (const item of entries) {
    const key = signature(item);
    if (keys.has(key) || ids.has(item.id)) {
      skipped++;
      continue;
    }
    keys.add(key);
    ids.add(item.id);
    const dates = datesOf(item);
    let conflict;
    for (const stamp of dates) {
      const other = slots.get(stamp)?.find(old => overlaps(item, old));
      if (other) {
        conflict = iso(stamp) + ' 与「' + other.title + '」重叠';
        break;
      }
    }
    // 跳过的课程不占用任何一天的时段。后面的课仍逐条和实际入选项比对。
    if (skipOverlaps && conflict) continue;
    for (const stamp of dates) {
      if (!slots.has(stamp)) slots.set(stamp, []);
      slots.get(stamp).push(item);
    }
    rows.push({ item, conflict });
  }
  return { rows, skipped, conflicts: rows.filter(row => row.conflict).length };
}

// 只通知仍在页面上的导入窗口，不让全局监听器持有即时导航之前的课表。
function networkChanged() {
  document.querySelector('[data-transfer-dialog][open]')?.dispatchEvent(new Event('transfernetwork'));
}
window.addEventListener('online', networkChanged);
window.addEventListener('offline', networkChanged);

export function open(dialog, term, afterImport, createReview) {
  if (!dialog.dataset.ready) {
    bind(dialog, afterImport, createReview);
    dialog.dataset.ready = 'true';
  }
  dialog.dispatchEvent(new CustomEvent('transferstart', { detail: term }));
  dialog.showModal();
  dialog.scrollTop = 0;
}

function bind(dialog, afterImport, createReview) {
  const get = name => dialog.querySelector('[data-' + name + ']');
  const paste = get('paste'), file = get('file');
  const tip = get('file-info'), original = tip.textContent;
  const alert = get('transfer-error');
  const read = get('read'), apply = get('apply');
  const termSelect = get('import-term');
  const sheet = get('import-sheet');
  const review = createReview?.(get('transfer-preview'));
  let snapshot, pending, selected, sourceFile, book, term, terms, periods, revision = 0;

  const methods = dialog.querySelectorAll('[data-method]');
  const consent = get('lexsched-consent');
  let method = 'file', disposeLogin;

  function cancelLogin() {
    disposeLogin?.();
    disposeLogin = null;
    consent.hidden = false;
  }
  function availability() {
    const semester = lexTerm(term);
    const unavailable = !semester ? 'LexSched 只支持秋季和春季学期。请选择其他学期，或使用本地表格。'
      : !window.isSecureContext || !window.MessageChannel ? '在线导入需要 HTTPS 和支持安全窗口的浏览器。'
      : navigator.onLine === false ? '当前离线，请联网后重试或选择本地文件。' : '';
    consent.disabled = !!unavailable;
    get('lexsched-term').textContent = unavailable ||
      semester.xnm + '–' + (Number(semester.xnm) + 1) + ' 学年 · 第 ' + (semester.xqm === '3' ? 1 : 2) + ' 学期 · 共 ' + term.weeks + ' 周';
  }
  dialog.addEventListener('transfernetwork', () => {
    if (method !== 'lexsched') return;
    if (navigator.onLine === false && disposeLogin) {
      revision++;
      cancelLogin();
    }
    availability();
  });
  function useMethod(next) {
    cancelLogin();
    method = next;
    revision++;
    warn('');
    const online = method === 'lexsched';
    for (const button of methods) button.setAttribute('aria-pressed', String(button.dataset.method === next));
    get('lexsched-source').hidden = !online;
    get('file-source').hidden = read.hidden = online;
    read.disabled = Boolean(sourceFile && /\.xlsx$/i.test(sourceFile.name) && !book);
    if (online) availability();
    dialog.scrollTop = 0;
  }
  methods.forEach(button => button.addEventListener('click', () => {
    if (button.dataset.method !== method) useMethod(button.dataset.method);
  }));
  get('use-file').addEventListener('click', () => {
    useMethod('file');
    get('pick').focus({ preventScroll: true });
  });
  consent.addEventListener('click', () => {
    availability();
    if (consent.disabled || method !== 'lexsched' || disposeLogin) return;
    warn('');
    const token = ++revision;
    consent.hidden = true;
    function failed(message) {
      if (token !== revision || !dialog.open) return;
      cancelLogin();
      warn(message);
    }
    try {
      disposeLogin = loginFrame(get('lexsched-login'), lexTerm(term), {
        success(courses) {
          if (token !== revision || !dialog.open || !dialog.isConnected) return;
          cancelLogin();
          try { preview(lexCourses(courses, term)); }
          catch (error) { failed(error.message); }
        },
        close: () => dialog.close(),
        failed,
      });
    } catch {
      failed('无法打开登录窗口，可改用本地文件。');
    }
  });

  function source() {
    get('transfer-source').hidden = false;
    read.hidden = method === 'lexsched';
    get('transfer-preview').hidden = apply.hidden = get('return').hidden = true;
    if (review) review.clear();
    else get('import-rows').replaceChildren();
    alert.hidden = true;
    pending = null;
    selected = null;
    apply.disabled = true;
    read.disabled = false;
    dialog.scrollTop = 0;
  }
  function warn(text) {
    alert.hidden = !text;
    alert.textContent = text;
  }
  function resetFile() {
    revision++;
    file.value = '';
    sourceFile = null;
    book = null;
    sheet.replaceChildren();
    get('choose-sheet').hidden = true;
    tip.textContent = original;
    get('example').hidden = Boolean(paste.value);
    warn('');
    read.disabled = false;
  }

  function preview(entries, previous) {
    const current = schedule.read();
    const { rows, skipped, conflicts } = prepareImport(entries, current);
    if (!rows.length) {
      source();
      warn('这些日程已在课表中，保留了本机版本。');
      return;
    }
    snapshot = JSON.stringify(current);
    pending = entries;
    if (review) {
      function choose(items, skipOverlaps = false) {
        const next = prepareImport(items, current, { skipOverlaps });
        selected = next.rows.map(row => row.item);
        apply.disabled = !selected.length;
        apply.textContent = (next.conflicts ? '仍导入 ' : '确认导入 ') + selected.length + ' 项';
        return next.rows;
      }
      // 其他标签页改动后保留原有选择。已经主动取消或刚由重复变为可导入的项目不自动勾选。
      const options = rows.map(({ item }) => ({
        item, kind: kinds[item.kind], when: description(item),
      }));
      const initial = choose(rows.map(row => row.item).filter(item => !previous || previous.has(item.id)));
      review.show({ options, skipped, initial, choose });
    } else {
      selected = rows.map(row => row.item);
      apply.disabled = false;
      listRows(rows, conflicts, skipped);
    }
    get('transfer-source').hidden = read.hidden = true;
    get('transfer-preview').hidden = apply.hidden = get('return').hidden = false;
    dialog.scrollTop = 0;
    get('return').focus({ preventScroll: true });
  }

  function listRows(rows, conflicts, skipped) {
    get('import-count').textContent = '准备添加 ' + rows.length + ' 项' + (skipped ? ' · 已跳过 ' + skipped + ' 项重复记录' : '');
    get('import-info').textContent = (conflicts ? conflicts + ' 项有时间重叠，请核对后再导入。' : '未发现时间冲突。') +
      '已存在的日程保留本机版本。';
    get('import-rows').replaceChildren(...rows.map(({ item, conflict }) => {
      const line = element('li');
      const summary = [item.start + '–' + item.end, item.place, item.teacher].filter(Boolean).join(' · ');
      line.append(element('strong', '', item.title), element('span', '', kinds[item.kind] + ' · ' + summary),
        element('span', '', description(item)));
      if (conflict) line.append(element('span', 'plan-conflict', conflict));
      return line;
    }));
    apply.textContent = conflicts ? '仍导入 ' + rows.length + ' 项' : '确认导入 ' + rows.length + ' 项';
  }

  function setTerm(item) {
    term = { ...item, periods };
    termSelect.value = term.term;
    const last = Math.min(16, term.weeks);
    paste.placeholder = '例如  高等数学,周一,' + (periods.length >= 2 ? '1,2' : '08:00,09:45') + ',1-' + last + ',单周,十教';
    get('transfer-term').textContent = '第 1 周从 ' + term.term + ' 开始，共 ' + term.weeks + ' 周。' +
      (term.until ? '末周到 ' + term.until + '。' : '') +
      (periods.length >= 2 ? '起止时间可填 08:00、09:45 或 1、2。' : '') +
      (term.weeks >= 16 ? '周次可分段，如 1-6、8-16。' : '') +
      '重复可填每周、单周或双周。';
  }
  termSelect.addEventListener('change', () => {
    cancelLogin();
    revision++;
    read.disabled = Boolean(sourceFile && /\.xlsx$/i.test(sourceFile.name) && !book);
    warn('');
    setTerm(terms.find(item => item.term === termSelect.value));
    if (method === 'lexsched') availability();
  });
  dialog.addEventListener('transferstart', ({ detail }) => {
    source();
    terms = detail.terms || [detail];
    periods = detail.periods || [];
    termSelect.replaceChildren(...terms.map(item => new Option(item.label || item.term, item.term)));
    get('choose-term').hidden = terms.length < 2;
    setTerm(detail);
    useMethod(detail.method === 'lexsched' ? 'lexsched' : 'file');
    const entries = schedule.read();
    get('backup').disabled = !entries.length;
    get('backup').textContent = entries.length ? '下载备份（' + entries.length + ' 项）' : '暂无日程可备份';
  });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => {
    cancelLogin();
    paste.value = '';
    resetFile();
    source();
    snapshot = null;
  });
  dialog.querySelectorAll('[data-transfer-close]').forEach(button => button.addEventListener('click', () => dialog.close()));
  get('return').addEventListener('click', () => {
    source();
    (method === 'lexsched' ? get('use-file') : read).focus({ preventScroll: true });
  });
  get('template').addEventListener('click', () => {
    downloadFile('校园通课程模板.csv', '\uFEFF' + examples(term.weeks).map(row => row.join(',')).join('\r\n'), 'text/csv');
  });
  get('example').addEventListener('click', () => {
    paste.value = examples(term.weeks).map(row => row.join('\t')).join('\n');
    resetFile();
    read.focus();
  });
  paste.addEventListener('input', resetFile);
  get('pick').addEventListener('click', () => file.click());
  sheet.addEventListener('change', () => { revision++; warn(''); });
  file.addEventListener('change', async () => {
    if (!file.files.length) return;
    const selected = file.files[0];
    resetFile();
    if (selected.size > maxBytes) return warn('文件过大，请选择 8 MB 以内的课表文件。');
    if (!/\.(xlsx|csv|txt|tsv|json)$/i.test(selected.name)) return warn('请使用 XLSX、CSV、TXT、TSV 或课表 JSON 文件。');
    sourceFile = selected;
    paste.value = '';
    get('example').hidden = true;
    tip.textContent = '已选择 ' + selected.name + '。也可以重新粘贴课程。';
    if (!/\.xlsx$/i.test(selected.name)) return;
    read.disabled = true;
    tip.textContent = '正在本机读取工作簿…';
    try {
      const module = await import('./workbook.js?v=20261226-1');
      const result = await module.openWorkbook(selected);
      if (sourceFile !== selected || !dialog.open) return;
      book = result;
      sheet.replaceChildren(...book.names.map((name, i) => new Option(name, i)));
      get('choose-sheet').hidden = book.names.length < 2;
      tip.textContent = '已读取 ' + selected.name + '，共 ' + book.names.length + ' 张可见工作表。预览无误后再导入。';
    } catch (error) {
      if (sourceFile !== selected) return;
      resetFile();
      warn(error.message || '工作簿读取失败，请直接复制表格。');
    } finally {
      if (sourceFile === selected) read.disabled = false;
    }
  });
  read.addEventListener('click', async () => {
    const token = revision;
    read.disabled = true;
    warn('');
    let text = paste.value;
    if (sourceFile) {
      try { text = book ? book.text(sheet.selectedIndex, 'course') : await sourceFile.text(); }
      catch (error) { if (revision === token) warn(error.message || '无法读取文件，请重新选择。'); return; }
      finally { if (revision === token) read.disabled = false; }
    }
    if (revision !== token || !dialog.open || method !== 'file') return;
    try { preview(parseSchedule(text, term)); }
    catch (error) { warn(error.message); }
    finally { read.disabled = false; }
  });
  apply.addEventListener('click', () => {
    if (!pending || !selected?.length) return;
    const current = schedule.read();
    if (snapshot !== JSON.stringify(current)) {
      preview(pending, new Set(selected.map(item => item.id)));
      if (pending) warn('本机日程已更改，请核对新的预览。');
      return;
    }
    const added = prepareImport(selected, current).rows.map(row => row.item);
    pending = null;
    schedule.write([...current, ...added], '已导入 ' + added.length + ' 项日程');
    dialog.close();
    afterImport(added);
  });
  get('backup').addEventListener('click', () => {
    const entries = schedule.read();
    if (!entries.length) return warn('没有可备份的日程。');
    downloadFile('济大课表备份.json', backup(entries), 'application/json');
  });
}
