import { isCampusTour, lookup } from './campus-index.js?v=20261215-4';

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
  return row;
}

function phone(hit) {
  const row = element('li');
  const group = element('a', hit.detail, 'ujn-finder__group');
  group.href = hit.url;
  group.setAttribute('aria-label', '查看分组 ' + hit.detail);
  row.append(group, element('strong', hit.title));
  if (hit.title.includes('、') && hit.lines.length > 1) {
    row.append(element('small', '原表合列了多个部门和号码，请先确认对应业务。'));
  }
  for (const line of hit.lines) row.append(element('div', line, 'ujn-finder__number'));
  window.UJNDirectory.dialLinks(row);
  for (const tel of row.querySelectorAll('a[href^="tel:"]')) {
    const copy = element('button', '复制');
    copy.type = 'button';
    copy.setAttribute('aria-label', '复制 ' + tel.textContent);
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(tel.textContent);
        copy.textContent = '已复制';
      } catch {
        window.getSelection()?.selectAllChildren(tel);
        copy.textContent = '请手动复制';
      }
      copy.setAttribute('aria-label', copy.textContent + ' ' + tel.textContent);
      setTimeout(() => {
        copy.textContent = '复制';
        copy.setAttribute('aria-label', '复制 ' + tel.textContent);
      }, 2400);
    });
    tel.parentElement.append(copy);
  }
  return row;
}

export function mount(root) {
  if (!root?.isConnected || root.dataset.ready) return;
  root.dataset.ready = 'true';
  const kind = root.dataset.ujnFinder;
  const isPhone = kind === 'phone';
  const tour = !isPhone && root.parentElement.querySelector('a.ujn-tour');
  const input = root.querySelector('input');
  const clear = root.querySelector('[data-clear]');
  const picks = root.querySelectorAll('.ujn-finder__picks button');
  const status = root.querySelector('[role=status]');
  const list = root.querySelector('ul');
  const more = root.querySelector('[data-more]');
  let version = 0;
  let hits = [];

  function append(count = batch) {
    const offset = list.childElementCount;
    const next = hits.slice(offset, offset + count).map(isPhone ? phone : place);
    list.append(...next);
    if (document.activeElement === more) next[0]?.querySelector('a')?.focus();
    const left = hits.length - list.childElementCount;
    more.hidden = !left;
    more.textContent = '显示更多（剩余 ' + left + ' 条）';
  }

  async function search(restore) {
    const query = input.value.trim();
    const current = ++version;
    clear.hidden = !input.value;
    for (const button of picks) button.setAttribute('aria-pressed', String(button.textContent === query));
    more.hidden = true;
    list.replaceChildren();
    if (!query) {
      status.textContent = isPhone ? '可组合搜索，如「文学院 教学」。点击号码拨号。' : '两个校区一起查，也可以搜「舜耕 食堂」。';
      return;
    }
    // 漫游卡片紧接搜索框，不重复插入结果，也无需等待地点索引。
    if (tour && isCampusTour(query)) {
      status.textContent = '下方可进入主校区 3D 漫游。';
      return;
    }
    status.textContent = '查找中…';
    try {
      const results = await lookup(kind, query);
      if (current !== version || !root.isConnected) return;
      hits = results;
      status.textContent = hits.length
        ? '找到 ' + hits.length + ' 条' + (isPhone ? ' · 点击号码拨号' : ' · 点击查看照片和位置')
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
      if (tour && isCampusTour(input.value)) tour.focus();
      else list.querySelector('a[href^="tel:"], li > a:not(.ujn-finder__group)')?.focus();
    }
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
      previous.set(kind, { query: input.value, count: list.childElementCount, offset: window.scrollY });
    }
  });
  root.setAttribute('role', 'search');
  root.setAttribute('aria-label', input.getAttribute('aria-label'));
  root.hidden = false;
  const restore = returning === location.pathname && previous.get(kind);
  returning = null;
  previous.delete(kind);
  if (restore) input.value = restore.query;
  search(restore);
}
