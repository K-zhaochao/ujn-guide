import { isCampusTour, lookup } from './campus-index.js?v=20261226-8';
import { contacts } from './contacts.js?v=20261226-8';

const batch = 10;
// 只在本标签的即时导航中暂存。搜索词不进入网址、日志或持久存储。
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

export function mount(root) {
  if (!root?.isConnected || root.dataset.ready) return;
  root.dataset.ready = 'true';
  const kind = root.dataset.ujnFinder;
  const isPhone = kind === 'phone';
  const panel = isPhone && root.parentElement.querySelector('[data-contacts]');
  const shelf = panel ? contacts(root, panel) : null;
  const tour = !isPhone && root.parentElement.querySelector('a.ujn-tour');
  const map = !isPhone && root.parentElement.querySelector('.ujn-map-card');
  const input = root.querySelector('input');
  const clear = root.querySelector('[data-clear]');
  const picks = root.querySelectorAll('.ujn-finder__picks button');
  const scopes = root.querySelectorAll('[data-scope]');
  const status = root.querySelector('[role=status]');
  const list = root.querySelector('ul');
  const more = root.querySelector('[data-more]');
  let version = 0;
  let hits = [];
  let scope = '';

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
    if (map) {
      map.hash = scope === '舜耕校区' ? 'shungeng' : scope === '主校区' ? 'main' : '';
      const badge = map.querySelector('.ujn-tour__title span');
      if (badge) badge.textContent = label || '双校区';
    }
    input.setAttribute('aria-label', isPhone ? '查找' + label + '电话' : '查找' + (label || '两个校区') + '的地点');
    clear.hidden = !input.value;
    for (const button of picks) button.setAttribute('aria-pressed', String(button.textContent === query));
    more.hidden = true;
    list.replaceChildren();
    if (!query) {
      status.textContent = label ? '已选' + label + '，输入关键词或点选常用' + (isPhone ? '业务。' : '地点。')
        : isPhone ? '试试「文学院 教学」或校内短号「69000」。' : '两个校区一起查，也可以搜「舜耕 食堂」。';
      return;
    }
    // 漫游卡片紧接搜索框，不重复插入结果，也无需等待地点索引。
    if (tour && isCampusTour(query)) {
      status.textContent = scope === '舜耕校区' ? '3D 漫游仅覆盖主校区，舜耕校区可使用下方校区地图。' : '下方可进入主校区 3D 漫游。';
      return;
    }
    status.textContent = '查找中…';
    try {
      const results = await lookup(kind, query);
      if (current !== version || !root.isConnected) return;
      hits = scope ? results.filter(hit => isPhone
        ? new URL(hit.url).pathname.endsWith('/phone-book/' + scope + '/') : hit.campus === scope) : results;
      status.textContent = hits.length
        ? label + '找到 ' + hits.length + ' 条' + (isPhone ? ' · 点击号码拨号' : ' · 点击查看照片和位置')
        : results.length ? '其他' + (isPhone ? '类别' : '校区') + '有 ' + results.length + ' 条结果，可切换到全部查看。'
          : (isPhone ? '没有找到。试试部门简称或号码后四位，也可按类别查看。' : '没有找到。试试楼号或设施名称，也可按校区查看。');
      if (hits.length) append(restore?.count || batch);
      if (restore) window.scrollTo(0, restore.offset);
    } catch {
      if (current !== version) return;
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
  const restore = returning === location.pathname && previous.get(kind);
  returning = null;
  previous.delete(kind);
  if (restore) {
    input.value = restore.query;
    scope = restore.scope;
  }
  search(restore);
}
