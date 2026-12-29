/* 课表之外的成绩单只在对话框内存在。带回试算页面的是汇总数值。 */
import { element } from './personal.js?v=20261226-1';
import { courseDetails, coursePoints, gradeSummary, parseGrades } from './grade-data.js?v=20261226-5';

const sample = [
  ['课程名称', '学分', '绩点', '学期', '考试性质'],
  ['线性代数', 3, 4.2, '2026 春'],
  ['大学英语', 2, 3.5, '2026 春'],
  ['大学物理', 3.5, 0, '2026 春'],
  ['程序设计基础', 4, 4.5, '2026 秋'],
  ['概率论与数理统计', 3, 3.8, '2026 秋'],
  ['大学物理', 3.5, 3.2, '2026 秋', '重修'],
].map(row => row.join('\t')).join('\n');
const normalize = text => text.normalize('NFKC').toLowerCase().replace(/\s/g, '');

function bind(dialog, renderReview) {
  const page = dialog.closest('.ujn-page');
  const calculator = page.querySelector('[data-zc-calculator]');
  const get = key => dialog.querySelector('[data-grade-' + key + ']');
  const file = get('file');
  const sheet = get('sheet');
  const paste = get('paste');
  const scope = get('scope');
  const filter = get('query');
  const confirm = get('confirm');
  const read = get('read');
  const apply = get('apply');
  const flag = get('flag');
  const list = get('rows');
  const name = get('name');
  const hint = name.textContent;
  let revision = 0, book, text, rows, groups;
  let view;
  apply.textContent = calculator ? '带入综测' : '带入目标 GPA';

  function error(message = '') {
    get('error').textContent = message;
    get('error').hidden = !message;
  }

  function forgetFile() {
    revision++;
    text = book = null;
    name.textContent = hint;
    file.value = '';
    sheet.replaceChildren();
    get('sheets').hidden = true;
    read.disabled = !paste.value.trim();
    error();
  }

  function source() {
    get('review').hidden = true;
    get('source').hidden = false;
    dialog.scrollTop = 0;
    rows = groups = null;
    if (view) {
      view.clear();
      return;
    }
    filter.value = '';
    flag.setAttribute('aria-pressed', 'false');
    confirm.checked = false;
    get('chart').open = false;
    get('bars').replaceChildren();
    list.replaceChildren();
    scope.replaceChildren();
    for (const key of ['count', 'gpa', 'credits', 'result', 'message', 'visible']) get(key).textContent = '';
  }

  function clear() {
    paste.value = '';
    forgetFile();
    source();
  }

  async function load(selected) {
    if (!selected) return;
    forgetFile();
    const version = revision;
    const xlsx = /\.xlsx$/i.test(selected.name);
    if (!xlsx && !/\.(?:csv|tsv|txt)$/i.test(selected.name)) {
      error('请使用 XLSX 或 UTF-8 文本文件，也可以直接粘贴明细。');
      return;
    }
    if (selected.size > (xlsx ? 8 : 2) * 1024 * 1024) {
      error('文件太大，请选择 8 MB 以内的 XLSX 或 2 MB 以内的文本。');
      return;
    }
    read.disabled = true;
    name.textContent = '正在本机读取…';
    try {
      if (xlsx) {
        const { openWorkbook } = await import('./workbook.js?v=20261226-1');
        if (revision !== version) return;
        const result = await openWorkbook(selected);
        if (revision !== version) return;
        book = result;
        sheet.replaceChildren(...book.names.map((label, i) => new Option(label, String(i))));
        get('sheets').hidden = book.names.length < 2;
      } else {
        const bytes = await selected.arrayBuffer();
        if (revision !== version) return;
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      }
      paste.value = '';
      name.textContent = selected.name;
      read.disabled = false;
    } catch (problem) {
      if (revision !== version) return;
      forgetFile();
      error(xlsx && !(problem instanceof TypeError) ? problem.message :
        '未能读取文件。请检查文件格式，或复制表格粘贴到下方。');
    }
  }

  function termRows() {
    return scope.value === '' ? rows : groups.get(scope.value);
  }

  function narrow() {
    const query = normalize(filter.value);
    const flaggedOnly = flag.getAttribute('aria-pressed') === 'true';
    let visible = 0;
    for (const item of rows) {
      const match = (scope.value === '' || scope.value === item.group) &&
        (!flaggedOnly || item.flagged) && (!query || item.search.includes(query));
      item.row.hidden = !match;
      if (match) visible++;
    }
    get('visible').textContent = query || flaggedOnly
      ? (visible ? '显示 ' + visible + ' 门，隐藏的勾选项仍参与计算。' : '没有匹配的课程。下方汇总未改变。')
      : '';
  }

  function chart() {
    if (!groups || !get('chart').open) return;
    const bars = [...groups].map(([term, items]) => {
      const summary = gradeSummary(items);
      const row = element('div', 'grade-bar');
      const track = element('span');
      const fill = element('i');
      fill.style.width = (summary.gpa || 0) * 20 + '%';
      track.append(fill);
      row.append(element('span', '', term), track,
        element('b', '', summary.display?.toFixed(2) || '—'));
      return row;
    });
    get('bars').replaceChildren(...bars);
  }

  function status(items, confirmed) {
    const stats = gradeSummary(items);
    const { count, flagged, credits } = stats;
    const overflow = !calculator && credits > 9999;
    const message = overflow ? '总学分超过成绩规划上限，请重新核对计入范围。' :
      flagged ? flagged + ' 门待核对，默认不计入。请检查重复、特殊记录和缺值。' : '';
    return { ...stats, message, disabled: !count || Boolean(flagged && !confirmed) || overflow };
  }

  function update() {
    const current = termRows();
    const stats = status(current, confirm.checked);
    const { count, flagged, credits, gpa, display } = stats;
    get('gpa').textContent = display?.toFixed(2) || '—';
    get('credits').textContent = String(credits);
    get('count').textContent = count + ' / ' + current.length;
    get('result').textContent = gpa?.toFixed(4) || '—';
    flag.hidden = confirm.parentElement.hidden = !flagged;
    get('warning').hidden = !stats.message;
    get('message').textContent = stats.message;
    apply.disabled = stats.disabled;
    chart();
    return stats;
  }

  function createRow(item) {
    const row = element('label', 'grade-course');
    const check = element('input');
    check.type = 'checkbox';
    check.checked = item.selected;
    check.disabled = Boolean(item.issue);
    check.addEventListener('change', () => {
      item.selected = check.checked;
      if (item.flagged) confirm.checked = false;
      update();
    });
    const copy = element('span');
    copy.append(element('strong', '', item.title));
    const detail = courseDetails(item);
    if (detail) copy.append(element('small', item.flagged ? 'grade-note' : '', detail));
    row.append(check, copy, element('b', '', coursePoints(item)));
    item.row = row;
    item.search = normalize(item.title + ' ' + item.code);
    return row;
  }

  function review() {
    error();
    try {
      const value = book ? book.text(sheet.selectedIndex, 'course') : text ?? paste.value;
      rows = parseGrades(value);
    } catch (problem) {
      error(problem.message);
      get('error').scrollIntoView?.({ block: 'nearest' });
      return;
    }
    groups = new Map();
    for (const item of rows) {
      item.group = item.term || '未标学期';
      if (!groups.has(item.group)) groups.set(item.group, []);
      groups.get(item.group).push(item);
    }
    get('source').hidden = true;
    get('review').hidden = false;
    dialog.scrollTop = 0;
    if (view) {
      view.show(rows, groups);
      return;
    }
    scope.replaceChildren(new Option('全部学期', ''), ...[...groups.keys()].map(term => new Option(term)));
    get('chart').hidden = groups.size < 2;
    list.replaceChildren(...rows.map(createRow));
    scope.focus({ preventScroll: true });
    update();
    narrow();
  }

  function accept(term, confirmed) {
    if (!rows || !dialog.open) return;
    const items = term ? groups.get(term) : rows;
    if (!items) return;
    // 只按完整学期重算。显示中的排序、搜索及核对筛选都不能改变带入范围。
    const { gpa, credits, disabled } = status(items, confirmed);
    if (disabled) return;
    if (!calculator) {
      // Vue 视图会在下个渲染周期创建目标 GPA 输入框。只传递经过确认的汇总数。
      const target = page.querySelector('[data-targets]');
      const event = new CustomEvent('ujn-grade-result', {
        cancelable: true, detail: { current: gpa.toFixed(4), earned: String(credits) },
      });
      if (target && !target.dispatchEvent(event)) {
        dialog.close();
        return;
      }
      page.querySelector('[data-mode=gpa]').click();
    }
    const input = page.querySelector(calculator ? '#zc-gpa' : '#target-current');
    if (!calculator) page.querySelector('#target-earned').value = String(credits);
    input.value = gpa.toFixed(4);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    dialog.close();
    // 综测表单已为固定页头和底部试算栏预留滚动边距。输入框可见时保持原位置。
    input.scrollIntoView?.({ block: calculator ? 'nearest' : 'center' });
  }

  get('pick').addEventListener('click', () => file.click());
  file.addEventListener('change', () => load(file.files[0]));
  sheet.addEventListener('change', () => error());
  paste.addEventListener('input', forgetFile);
  get('example').addEventListener('click', () => {
    paste.value = sample;
    forgetFile();
    read.focus();
  });
  function back() {
    source();
    read.focus({ preventScroll: true });
  }
  get('back').addEventListener('click', back);
  read.addEventListener('click', review);
  scope.addEventListener('change', () => {
    confirm.checked = false;
    filter.value = '';
    flag.setAttribute('aria-pressed', 'false');
    update();
    narrow();
  });
  get('chart').addEventListener('toggle', chart);
  confirm.addEventListener('change', update);
  flag.addEventListener('click', () => {
    flag.setAttribute('aria-pressed', String(flag.getAttribute('aria-pressed') !== 'true'));
    narrow();
  });
  filter.addEventListener('input', narrow);
  apply.addEventListener('click', () => accept(scope.value, confirm.checked));
  get('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => { if (!dialog.open) clear(); });
  dialog.addEventListener('grade-open', clear);
  view = renderReview?.(get('review'), {
    status, gradeSummary, courseDetails, coursePoints, normalize, accept, back,
    applyText: apply.textContent,
  });
  dialog.dataset.gradesReady = 'true';
}

export function openGrades(dialog, renderReview) {
  if (!dialog.dataset.gradesReady) bind(dialog, renderReview);
  dialog.dispatchEvent(new Event('grade-open'));
  dialog.showModal();
  dialog.scrollTop = 0;
}
