import { browseLocations, isCampusTour, lookup, phoneRows } from './campus-index.js?v=20261229-1';
import { contacts } from './contacts.js?v=20261229-1';

const batch = 10;
const shortcuts = new Map([['#main-campus-food', '食堂'], ['#main-campus-teaching', '教学楼']]);
// 不加载 Vue 时，基础检索只在本标签的即时导航中暂存。
const previous = new Map();
let returning;
window.addEventListener('popstate', () => { returning = location.pathname; });
document.addEventListener('click', event => {
  if (event.target.closest?.('a[href]')) returning = null;
}, true);

function element(tag, text, cls) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

function place(hit) {
  const row = element('li');
  const a = element('a');
  a.href = hit.url;
  a.append(element('span', hit.campus), element('strong', hit.title));
  if (hit.detail && hit.detail !== hit.title) a.append(element('small', hit.detail));
  row.append(a);
  if (hit.map) {
    const map = element('a', '地图', 'ujn-finder__map');
    map.href = hit.map;
    map.setAttribute('aria-label', '在地图上查看' + hit.campus + hit.title);
    row.append(map);
  }
  return row;
}

function phone(hit, shelf) {
  const row = element('li');
  const group = element('a', hit.detail, 'ujn-finder__group');
  group.href = hit.url;
  group.setAttribute('aria-label', '查看分组 ' + hit.detail);
  const pin = shelf?.pinButton(hit);
  if (pin) row.append(pin);
  row.append(group, element('strong', hit.title));
  if (hit.title.includes('、') && hit.lines.length > 1) {
    row.append(element('small', '原表合列了多个部门和号码，请先确认对应业务。'));
  }
  for (const line of hit.lines) row.append(element('div', line, 'ujn-finder__number'));
  window.UJNDirectory.dialLinks(row);
  return row;
}

function restoreList(kind) {
  const record = returning === location.pathname && previous.get(kind);
  returning = null;
  previous.delete(kind);
  return record;
}

function constrain(results, scope, isPhone) {
  return scope ? results.filter(hit => isPhone
    ? new URL(hit.url).pathname.endsWith('/phone-book/' + scope + '/') : hit.campus === scope) : results;
}

function showCampus(map, scope, label) {
  if (!map) return;
  map.hash = scope === '舜耕校区' ? 'shungeng' : scope === '主校区' ? 'main' : '';
  const badge = map.querySelector('.ujn-tour__title span');
  if (badge) badge.textContent = label || '双校区';
}

// Vue 与基础检索共用原文里的预设词、筛选类别、地图入口、校内短号规则和置顶记录。
export function finderSource(root) {
  const kind = root.dataset.ujnFinder;
  const isPhone = kind === 'phone';
  const panel = root.parentElement.querySelector('[data-contacts]');
  const tour = root.parentElement.querySelector('a.ujn-tour');
  const map = root.parentElement.querySelector('.ujn-map-card');
  // 保留静态链接供无脚本访问、索引生成和断网回退。地址沿用原文，避免维护两份。
  const fallback = root.parentElement.querySelector('[data-finder-browse]');
  const directory = root.parentElement.querySelector('[data-place-directory]');
  const count = directory?.querySelectorAll('.place-open').length;
  const overviewLabel = count ? '共 ' + count + ' 处地点' : '两个校区一起查';
  const campuses = isPhone ? [] : [...fallback?.querySelectorAll('a[href]') || []];
  const input = root.querySelector('input');
  const scopes = [...root.querySelectorAll('[data-scope]')].map(node => {
    const value = node.dataset.scope;
    const campus = campuses.find(a => value && a.querySelector('strong')?.textContent.startsWith(value));
    return { value, key: node.dataset.scopeKey || value, title: node.textContent.trim(),
      address: campus?.querySelector('small')?.textContent };
  });
  const picks = [...root.querySelectorAll('.ujn-finder__picks button')].map(node => node.textContent.trim());
  if (!input || !scopes.length || (isPhone && (!panel || !window.UJNDirectory))) return null;
  return {
    kind, isPhone, batch, tour, map, scopes, picks, fallback, directory, overviewLabel,
    linkedFilter(hash = location.hash) {
      const query = !isPhone && shortcuts.get(hash);
      const key = query ? 'main-campus' : hash.slice(1);
      const option = scopes.find(item => item.key && item.key === key);
      return option && { scope: option.value, query: query || '' };
    },
    placeholder: input.placeholder, label: input.getAttribute('aria-label'),
    clearLabel: root.querySelector('[data-clear]')?.getAttribute('aria-label'),
    filterLabel: root.querySelector('.ujn-switch')?.getAttribute('aria-label'),
    picksLabel: root.querySelector('.ujn-finder__picks')?.getAttribute('aria-label'),
    showCampus: (scope, label) => showCampus(map, scope, label),
    connect: () => isPhone ? contacts(root, panel) : null,
    numbers: node => window.UJNDirectory.dialLinks(node),
    isTour: query => Boolean(tour && isCampusTour(query)),
    async find(query, scope) {
      const all = query ? await lookup(kind, query) : await (isPhone ? phoneRows() : browseLocations());
      return { items: constrain(all, scope, isPhone), total: all.length };
    },
  };
}

export function mount(root) {
  if (!root?.isConnected || root.dataset.ready) return;
  const source = finderSource(root);
  if (!source) return;
  root.dataset.ready = 'true';
  const { kind, isPhone, tour, map, fallback, directory } = source;
  const shelf = source.connect();
  const input = root.querySelector('input');
  const clear = root.querySelector('[data-clear]');
  const picks = root.querySelectorAll('.ujn-finder__picks button');
  const scopes = root.querySelectorAll('[data-scope]');
  const status = root.querySelector('[role=status]');
  const list = root.querySelector('ul');
  const more = root.querySelector('[data-more]');
  let version = 0;
  let hits = [];
  const initial = source.linkedFilter(root.dataset.finderFragment);
  let scope = initial?.scope || '';
  if (initial) input.value = initial.query;

  function append(count = batch) {
    const offset = list.childElementCount;
    const next = hits.slice(offset, offset + count).map(isPhone ? hit => phone(hit, shelf) : place);
    list.append(...next);
    if (document.activeElement === more) next[0]?.querySelector('a')?.focus();
    const left = hits.length - list.childElementCount;
    more.hidden = !left;
    more.textContent = '显示更多（剩余 ' + left + ' 条）';
  }

  async function search(restore) {
    const query = input.value.trim();
    shelf?.visible(!query && !scope);
    const current = ++version;
    const active = [...scopes].find(item => item.dataset.scope === scope);
    for (const item of scopes) item.setAttribute('aria-pressed', String(item === active));
    const label = scope ? active.textContent : '';
    showCampus(map, scope, label);
    input.setAttribute('aria-label', isPhone ? '查找' + label + '电话' : '查找' + (label || '两个校区') + '的地点');
    clear.hidden = !input.value;
    for (const button of picks) button.setAttribute('aria-pressed', String(button.textContent === query));
    more.hidden = true;
    list.replaceChildren();
    if (fallback) fallback.hidden = true;
    if (directory) directory.hidden = Boolean(query || scope);
    if (!query && !scope) {
      status.textContent = isPhone ? '试试「文学院 教学」或校内短号「69000」。' : source.overviewLabel;
      return;
    }
    // 漫游卡片紧接搜索框，不重复插入结果，也无需等待地点索引。
    if (tour && isCampusTour(query)) {
      status.textContent = scope === '舜耕校区' ? '3D 漫游仅覆盖主校区，舜耕校区可使用下方校区地图。' : '下方可进入主校区 3D 漫游。';
      return;
    }
    status.textContent = '查找中…';
    try {
      const { items, total } = await source.find(query, scope);
      if (current !== version || !root.isConnected) return;
      hits = items;
      status.textContent = hits.length
        ? label + '找到 ' + hits.length + ' 条' + (isPhone ? ' · 点击号码拨号' : ' · 点击查看照片和位置')
        : total ? '其他' + (isPhone ? '类别' : '校区') + '有 ' + total + ' 条结果，可切换到全部查看。'
          : (isPhone ? '没有找到。试试部门简称或号码后四位。' : '没有找到。试试楼号或设施名称。');
      if (hits.length) append(restore?.count || batch);
      if (restore) window.scrollTo(0, restore.offset);
    } catch {
      if (current !== version) return;
      if (fallback) fallback.hidden = false;
      if (directory) directory.hidden = false;
      status.textContent = '暂时无法查找，请重新输入或使用下方分类。';
    }
  }

  input.addEventListener('input', event => { if (!event.isComposing) search(); });
  input.addEventListener('compositionend', () => search());
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      if (tour && isCampusTour(input.value)) {
        if (scope === '舜耕校区') map?.focus();
        else tour.focus();
      }
      else if (directory && !directory.hidden) directory.querySelector('.place-open')?.focus();
      else list.querySelector('a[href^="tel:"], li > a:not(.ujn-finder__group)')?.focus();
    }
  });
  for (const item of scopes) item.addEventListener('click', () => {
    scope = item.dataset.scope;
    search();
  });
  for (const button of picks) button.addEventListener('click', () => {
    input.value = input.value === button.textContent ? '' : button.textContent;
    search();
  });
  clear.addEventListener('click', () => {
    input.value = '';
    search();
    input.focus();
  });
  more.addEventListener('click', () => append());
  list.addEventListener('click', event => {
    if (event.target.closest('a[href]:not([href^="tel:"])')) {
      previous.set(kind, { query: input.value, scope, count: list.childElementCount, offset: window.scrollY });
    }
  });
  root.setAttribute('role', 'search');
  root.setAttribute('aria-label', input.getAttribute('aria-label'));
  root.hidden = false;
  const restore = restoreList(kind);
  if (restore) {
    input.value = restore.query;
    scope = restore.scope;
  }
  search(restore);
}
