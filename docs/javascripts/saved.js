import { element, icon, notice, records } from './personal.js?v=20261226-1';

const base = new URL(window.UJN_SITE_ROOT || '/', location.origin);
const dialog = document.getElementById('ujn-saved');
export const collection = records('saved-v1', isBookmark);
const links = new Map();

export function isBookmark(item) {
  if (typeof item?.path !== 'string' || typeof item.title !== 'string' ||
      !item.title.trim() || item.title.length > 240 || item.path.length > 1500 ||
      /[\x00-\x1f\x7f]/.test(item.title + item.path)) return false;
  try {
    // 限定为同部署下的目录页面及片段，不保存查询参数、凭据或外站地址。
    const url = new URL(item.path, base);
    return url.href === base.href + item.path && url.pathname.endsWith('/') && !url.search;
  } catch {
    return false;
  }
}

function titleOf(node) {
  return node?.textContent.replace(/^[^\p{L}\p{N}]+/u, '').trim().slice(0, 110) || '';
}

function refresh() {
  const saved = new Set(collection.read().map(item => item.path));
  for (const [button, item] of links) {
    if (button.closest('[data-campus-component]')) continue;
    const active = saved.has(item.path);
    button.setAttribute('aria-pressed', String(active));
    button.title = (active ? '取消收藏' : '收藏') + ' ' + item.title;
    button.setAttribute('aria-label', active ? '已收藏 ' + item.title + '，点击取消收藏' : button.title);
    const label = button.querySelector('span');
    if (label) label.textContent = active ? '已收藏' : '收藏';
  }
  for (const opener of document.querySelectorAll('[data-open-saved]')) {
    opener.hidden = false;
    opener.classList.toggle('has-saved', saved.size > 0);
  }
  document.dispatchEvent(new Event('ujn-bookmarks'));
  if (dialog?.open) render();
}

export function toggle(item) {
  if (!isBookmark(item)) return;
  const all = collection.read();
  const exists = all.some(saved => saved.path === item.path);
  const next = exists ? all.filter(saved => saved.path !== item.path) : [item, ...all];
  collection.write(next, exists ? '已取消收藏' : '已加入我的收藏');
  document.querySelector('[data-ujn-backup]')?.dispatchEvent(new Event('recordschange'));
  refresh();
}

export function restore(item, index) {
  const all = collection.read();
  if (!isBookmark(item) || all.some(saved => saved.path === item.path)) return;
  all.splice(index, 0, item);
  collection.write(all, '已恢复收藏');
  document.querySelector('[data-ujn-backup]')?.dispatchEvent(new Event('recordschange'));
  refresh();
}

function render() {
  if (dialog.querySelector('.ujn-saved__body[data-campus-component]')) return;
  const search = dialog.querySelector('input');
  const list = dialog.querySelector('ul');
  const saved = collection.read();
  const query = search.value.normalize('NFKC').trim().toLowerCase();
  const hits = saved.filter(item => item.title.normalize('NFKC').toLowerCase().includes(query));
  dialog.querySelector('[data-saved-hint]').textContent = saved.length
    ? '共 ' + saved.length + ' 条 · 只保存在此浏览器'
    : '还没有收藏。打开一篇指南或一个地点，轻触书签即可保存。';
  search.hidden = !saved.length;
  dialog.querySelector('[role=status]').textContent = saved.length && !hits.length ? '没有匹配的收藏，换个关键词试试。' : '';
  const rows = hits.map((item, index) => {
    const row = element('li');
    const link = element('a', '', item.title);
    link.href = new URL(item.path, base).href;
    link.prepend(icon('bookmark'));
    const remove = element('button', 'ujn-icon-button');
    remove.type = 'button';
    remove.title = '移除 ' + item.title;
    remove.setAttribute('aria-label', remove.title);
    remove.append(icon('close'));
    remove.addEventListener('click', () => {
      toggle(item);
      const buttons = list.querySelectorAll('button');
      (buttons[index] || buttons[index - 1] || (search.hidden ? dialog.querySelector('[data-saved-close]') : search)).focus();
    });
    row.append(link, remove);
    return row;
  });
  list.replaceChildren(...rows);
}

async function share() {
  const url = new URL(location.href);
  url.search = '';
  if (navigator.share) {
    try {
      await navigator.share({ title: document.title, url: url.href });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(url.href);
    notice('本页链接已复制');
  } catch {
    window.prompt('复制本页链接', url.href);
  }
}

function useMapLocation(map) {
  const save = map.closest('.ujn-page')?.querySelector('[data-save-page]');
  const page = links.get(save);
  if (!page) return;
  const fragment = map.dataset.bookmark;
  const path = page.path.split('#')[0];
  const title = map.hasAttribute('data-room-plan') ? '第10教学楼' : '校区地图';
  const item = fragment
    ? { path: path + '#' + encodeURIComponent(fragment), title: map.dataset.bookmarkTitle + ' · ' + title }
    : { path, title };
  if (isBookmark(item)) links.set(save, item);
}

export function pageItem() {
  return links.get(document.querySelector('[data-save-page]'));
}

export function bindPage() {
  links.clear();
  const page = document.querySelector('.ujn-page');
  const actions = page?.querySelector('.ujn-page-actions');
  if (actions && location.pathname.startsWith(base.pathname)) {
    const path = location.pathname.slice(base.pathname.length);
    const title = titleOf(page.querySelector('h1')) || document.title;
    const item = { path, title };
    const save = actions.querySelector('[data-save-page]');
    if (isBookmark(item)) {
      links.set(save, item);
      const map = page.querySelector('[data-campus-map], [data-room-plan]');
      if (map) useMapLocation(map);
      actions.hidden = false;
    }
    // 宿舍、校门、专业与办公电话常在长列表中，允许单独收藏真实的章节锚点。
    const sections = page.matches('.ujn-page--place, .ujn-page--directory') || page.querySelector('[data-program]');
    if (sections || page.querySelector('[data-history-major]')) {
      page.querySelectorAll(sections ? 'h2[id]:not([data-finder-ignore])' : 'h3[id][data-history-major]').forEach(heading => {
        const section = titleOf(heading);
        if (!section) return;
        let button = heading.querySelector('[data-save-section]');
        if (!button) {
          button = element('button', 'ujn-icon-button');
          button.type = 'button';
          button.dataset.saveSection = '';
          button.append(icon('bookmark'));
          heading.append(button);
        }
        const parent = heading.dataset.historyMajor ? heading.dataset.historyMajor + ' 春转专业方案' : title;
        links.set(button, { title: section + ' · ' + parent, path: path + '#' + encodeURIComponent(heading.id) });
      });
    }
  }
  refresh();
}

function mount() {
  if (dialog.open) dialog.close();
  bindPage();
}

if (dialog) {
  document.addEventListener('ujn-restored', refresh);
  document.addEventListener('ujn-mapselect', event => {
    useMapLocation(event.target);
    refresh();
  });
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      dialog.close();
    }
  });
  dialog.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (event.target === dialog || link || event.target.closest('[data-saved-close]')) dialog.close();
    // 地图、门牌与阅览室通过 replaceState 更新，主题记录的旧片段可能与当前片段不同。
    // 本页选另一个位置时复用当前页面，避免触发主题的重复导航和历史回退。
    if (link && link.origin === location.origin && link.pathname === location.pathname &&
        !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !event.button &&
        document.querySelector('[data-room-plan], [data-campus-map], [data-ujn-shelves]')) {
      event.preventDefault();
      event.stopPropagation();
      history.replaceState(history.state, '', link.href);
      window.dispatchEvent(new Event('ujn-fragment'));
    }
  });
  dialog.querySelector('input').addEventListener('input', render);
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (links.has(button)) toggle(links.get(button));
    else if (button?.matches('[data-share-page]')) share();
    else if (button?.matches('[data-open-saved]')) {
      if (dialog.querySelector('.ujn-saved__body[data-campus-component]')) {
        dialog.dispatchEvent(new Event('ujn-open-bookmarks'));
      } else dialog.querySelector('input').value = '';
      render();
      dialog.showModal();
    }
  });
  window.addEventListener('storage', event => {
    if (!event.key || event.key === collection.name) refresh();
  });
  if (typeof document$ !== 'undefined') document$.subscribe(mount);
  else mount();
}
