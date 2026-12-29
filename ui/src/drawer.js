import { enhance, normalize, siteURL } from './runtime.js';
import { destinations } from './navigation.js';
import MobileMenu from './components/MobileMenu.vue';

// 使用当前页面的导航树，包含只有标题没有栏目页的分组和本页章节。
function readList(list, trail = [], id = 'menu') {
  if (!list) return [];
  return Array.from(list.children, (item, index) => {
    const anchor = item.querySelector(':scope > a, :scope > .md-nav__container > a');
    const label = anchor || item.querySelector(':scope > label');
    const text = label?.querySelector('.md-ellipsis') || label;
    const title = text?.textContent.replace(text.querySelector('.ujn-ornament')?.textContent || '', '').trim();
    if (!title) return null;
    const key = id + '-' + index;
    const nested = item.querySelector(':scope > nav > ul, :scope > ul');
    const children = readList(nested, [...trail, title], key);
    if (!anchor && !children.length) return null;
    const path = trail.filter((part, i) => !trail[i + 1]?.startsWith(part + ' · '));
    return { key, title, children, href: anchor?.href, target: anchor?.target || undefined,
      path: path.join(' / '), current: anchor?.classList.contains('md-nav__link--active'),
      active: item.classList.contains('md-nav__item--active') };
  }).filter(Boolean);
}

export function menuData(root) {
  const entries = readList(root.querySelector(':scope > ul.md-nav__list'));
  const index = new Map();
  function visit(rows) {
    for (const item of rows) {
      if (item.href && !index.has(item.href)) index.set(item.href, { ...item, terms: [item.title] });
      visit(item.children);
    }
  }
  visit(entries);
  for (const [group, links] of Object.entries(destinations)) {
    for (const [title, url] of links) {
      const href = siteURL(url);
      const label = group === '首页' ? '校园工具' : group;
      const extra = { key: 'extra-' + url, href, title, path: label, terms: [title], children: [] };
      if (index.has(href)) index.get(href).terms.push(title);
      else index.set(href, extra);
      if (url === 'tools/' && !entries.some(item => item.href === href)) {
        entries.push({ ...extra, current: href === location.href.split('#')[0] });
      }
    }
  }
  const all = Array.from(index.values(), item => ({ ...item,
    label: normalize(item.title), keywords: normalize([item.path, ...item.terms].join(' ')) }));
  return { entries, all };
}

export function attach(root, drawer) {
  if (!root.isConnected || root.querySelector('[data-menu-body]')) return;
  if (drawer.checked) {
    // 首次加载慢且用户已打开原菜单时，等关闭后再增强，保留当前位置和焦点。
    drawer.addEventListener('change', () => attach(root, drawer), { once: true });
    return;
  }
  const model = menuData(root);
  const brand = root.querySelector(':scope > label a.md-logo');
  if (!brand || !model.entries.length) return;
  const logo = { href: brand.href, title: brand.title || '济南大学校园通',
    src: brand.querySelector('img')?.currentSrc || siteURL('assets/images/app-ujn-128.webp') };
  const host = document.createElement('div');
  host.dataset.menuBody = '';
  root.prepend(host);
  if (!enhance(host, MobileMenu, { model, logo, drawer })) host.remove();
}
