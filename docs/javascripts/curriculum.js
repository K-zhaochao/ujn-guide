/* 摘要来自学院页，离线包只含文字，附件留到用户点开原件时再加载。 */
import { bindQuery, compact, terms, includes, inSchool } from './major-names.js?v=20261226-1';
import { element, notice } from './personal.js?v=20261226-1';

const base = new URL('green-book/academic/curriculum/', new URL('../', import.meta.url));
const fields = [['school', '学院'], ['code', '代码'], ['length', '学制'], ['degree', '学位'],
  ['credits', '学分'], ['edition', '版本'], ['courses', '核心课程']];
let loading;
// 即时导航后退时保留这次查找和对比。关掉标签页即清空。
let draft;

function index() {
  return loading ??= fetch(new URL('programs.json', base)).then(async response => {
    if (!response.ok) throw new Error();
    const programs = await response.json();
    if (!Array.isArray(programs) || !programs.length || !programs.every(item =>
      item && typeof item.name === 'string' && typeof item.school === 'string' &&
      /^[a-z0-9-]+\/#[a-z0-9_-]+$/.test(item.url) && Array.isArray(item.files))) throw new Error();
    return programs;
  }).catch(error => {
    loading = undefined;
    throw error;
  });
}

export function findPrograms(programs, query, filter = '') {
  const keywords = terms(query);
  const hits = [];
  for (const item of programs) {
    if (filter === '合集' ? !item.collection : filter && !includes(item.name, filter)) continue;
    const name = compact(item.name);
    const code = compact(item.code);
    const school = compact(item.school);
    const courses = compact(item.courses);
    let rank = 0;
    let matchedCourse = '';
    let found = true;
    for (const word of keywords) {
      if (word === name || word === code) continue;
      if (includes(name, word) || code.includes(word)) rank += 1;
      else if (inSchool(school, word) || compact(item.edition).includes(word) ||
        compact(item.degree).includes(word)) rank += 2;
      else if (courses.includes(word)) {
        rank += 4;
        matchedCourse = item.courses.split(/[、，。]/).find(s => compact(s).includes(word)) || '';
      } else {
        found = false;
        break;
      }
    }
    if (found) hits.push({ item, rank, matchedCourse });
  }
  return hits.sort((a, b) => a.rank - b.rank);
}

export async function programShortcuts(query) {
  const term = query.replace(/培养方案|核心课程|毕业学分|专业代码/g, ' ').trim();
  if (!term) return [];
  const hits = findPrograms(await index(), term);
  if (!hits.length) return [];
  if (hits.length > 3) {
    return [{ label: '培养方案', title: '查看“' + term + '”的 ' + hits.length + ' 条结果',
      url: new URL('#find=' + encodeURIComponent(term), base).href }];
  }
  return hits.map(({ item }) => ({ label: '培养方案', title: item.name, url: new URL(item.url, base).href }));
}

function button(text, label) {
  const node = element('button', '', text);
  node.type = 'button';
  node.setAttribute('aria-label', label);
  return node;
}

function titleLink(item) {
  const link = element('a', '', item.name);
  link.href = new URL(item.url, base).href;
  return link;
}

function comparison(node, selected, remove) {
  node.replaceChildren();
  node.hidden = !selected.length;
  if (!selected.length) return;
  const pair = selected.length === 2;
  const heading = element('h2', '', pair ? '专业对比' : '再选一个专业进行对比');
  heading.tabIndex = -1;
  node.append(heading);
  function undo(item) {
    const control = button('移除', '移除' + item.name);
    control.addEventListener('click', () => remove(item));
    return control;
  }
  if (!pair) {
    const row = element('div', 'ujn-program-first');
    row.append(titleLink(selected[0]), undo(selected[0]));
    node.append(row);
    return;
  }
  const table = element('table', 'ujn-program-table');
  table.setAttribute('aria-label', '两份培养方案摘要对比');
  const header = table.createTHead().insertRow();
  header.append(element('th', '', '专业'));
  for (const item of selected) {
    const cell = element('th');
    cell.scope = 'col';
    cell.append(titleLink(item), undo(item));
    header.append(cell);
  }
  const body = table.createTBody();
  for (const [key, title] of fields) {
    const row = body.insertRow();
    const th = element('th', '', title);
    th.scope = 'row';
    row.append(th);
    for (const item of selected) row.insertCell().textContent = item[key] || '见原件';
  }
  node.append(table, element('p', '', '仅对比已收录的附件。不同版本可能有变化，请核对适用年级。'));
}

function summaryText(item) {
  return item.collection ? item.files.join(' · ') :
    [item.length, item.degree, item.credits, item.edition].filter(Boolean).join(' · ');
}

function result(hit, selected, toggle) {
  const { item, matchedCourse } = hit;
  const row = element('div', 'ujn-program-result');
  const link = titleLink(item);
  link.prepend(element('small', '', item.school + (item.code ? ' · ' + item.code : '')));
  const text = summaryText(item);
  if (text) link.append(element('small', '', text));
  if (matchedCourse) link.append(element('span', '', '核心课程含“' + matchedCourse + '”'));
  row.append(link);
  if (!item.collection) {
    const picked = selected.includes(item);
    const control = button(picked ? '已选' : '对比', (picked ? '已选，取消对比' : '对比') + item.name);
    control.setAttribute('aria-pressed', String(picked));
    control.disabled = !picked && selected.length === 2;
    control.addEventListener('click', () => toggle(item, control));
    row.append(control);
  }
  return row;
}

export async function mount(node, createView) {
  if (node.dataset.mounted) return;
  node.dataset.mounted = 'true';
  const browse = node.parentElement.querySelector('[data-program-browse]');
  const controls = node.querySelector('[data-program-controls]');
  const status = node.querySelector('[role="status"]');
  const retry = node.querySelector('[data-program-retry]');
  const results = node.querySelector('[data-program-results]');
  const panel = node.querySelector('[data-program-compare]');
  const reset = node.querySelector('[data-program-reset]');
  const input = node.querySelector('input');
  const clear = node.querySelector('[data-program-clear]');
  const chips = node.querySelectorAll('[aria-pressed]');
  retry.hidden = true;
  let programs;
  try {
    programs = await index();
  } catch {
    delete node.dataset.mounted;
    status.textContent = '暂时无法搜索，可以按学院浏览。';
    retry.hidden = false;
    retry.onclick = () => mount(node, createView);
    return;
  }
  if (!node.isConnected) return;
  const schools = browse.querySelectorAll('a[href]');
  const collections = programs.filter(item => item.collection).length;
  for (const link of schools) {
    const count = programs.filter(item => !item.collection && item.school === link.querySelector('strong').textContent).length;
    if (count) link.append(element('small', '', count + ' 个专业与方向'));
  }

  const state = draft || { query: '', filter: '', selected: [] };
  if (createView?.({
    programs, fields, root: node.parentElement, browse, collections, state, findPrograms, summaryText, notice,
    schoolCount: schools.length, link: item => new URL(item.url, base).href,
    bind: receive => bindQuery(node, () => receive(node.querySelector('input').value)),
    remember: value => { draft = value; },
  })) return;
  input.value = state.query;

  function toggle(item, control) {
    const selected = state.selected;
    const first = !selected.length;
    const top = control?.getBoundingClientRect().top;
    if (selected.includes(item)) selected.splice(selected.indexOf(item), 1);
    else if (selected.length < 2) selected.push(item);
    render();
    if (first && control) {
      // 从长列表中开始对比时，保留点击位置和键盘焦点，方便接着选旁边的方向。
      const picked = results.querySelector('button[aria-pressed=true]');
      picked?.focus({ preventScroll: true });
      if (picked && panel.getBoundingClientRect().top < 0) {
        const delta = picked.getBoundingClientRect().top - top;
        if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
        notice('已选择' + item.name + '，再选一个专业进行对比。');
      }
    } else if (!selected.length) input.focus();
    else {
      panel.querySelector('h2').focus({ preventScroll: true });
      panel.scrollIntoView({ block: selected.length === 2 ? 'start' : 'nearest' });
    }
  }
  function render() {
    state.query = input.value;
    draft = state;
    clear.hidden = !input.value;
    for (const chip of chips) chip.setAttribute('aria-pressed', String(state.filter === chip.textContent));
    const searching = Boolean(input.value.trim() || state.filter || state.all);
    browse.hidden = searching;
    results.hidden = !searching;
    reset.hidden = false;
    reset.textContent = searching ? '全部学院' : '全部专业';
    comparison(panel, state.selected, toggle);
    if (!searching) {
      status.textContent = schools.length + ' 个学院 · ' + (programs.length - collections) +
        ' 个专业与方向 · ' + collections + ' 份合集';
      results.replaceChildren();
      return;
    }
    const hits = findPrograms(programs, input.value, state.filter);
    status.textContent = hits.length ? '找到 ' + hits.length + ' 份方案' : '没有匹配的方案';
    results.replaceChildren(...hits.map(hit => result(hit, state.selected, toggle)));
    if (!hits.length) results.append(element('p', '', '可以换用专业全称、专业代码或核心课程名，也可以返回全部学院浏览原件。'));
  }

  input.addEventListener('input', event => { if (!event.isComposing) render(); });
  input.addEventListener('compositionend', render);
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Enter' && !results.hidden) {
      event.preventDefault();
      results.querySelector('a')?.focus();
    }
  });
  clear.onclick = reset.onclick = event => {
    if (event.currentTarget === reset) {
      state.all = results.hidden;
      state.filter = '';
    }
    input.value = '';
    render();
    if (event.currentTarget === clear) input.focus();
  };
  for (const chip of chips) chip.onclick = () => {
    state.filter = state.filter === chip.textContent ? '' : chip.textContent;
    render();
  };
  controls.hidden = false;
  // 全站检索会替换筛选条件，保留已选专业以便跨查询对比。
  if (!bindQuery(node, () => {
    state.all = false;
    state.filter = '';
    render();
  })) render();
}
