import { rootURL } from './runtime.js';
import { openedFrom, recentPaths } from './list-memory.js';

// 跨栏目也能从正文回到来源列表，例如「全部服务 → 规章制度」。
// 只识别本站的目录页和正文已经声明的上级，绝不依据 referrer 或任意查询参数后退。
const lists = new Map(Object.entries({
  'site-guide/': '地点通', 'phone-book/': '电话大全', 'green-book/': '绿皮书',
  'green-book/academic/curriculum/': '培养方案', 'green-book/major-transfer/guide/': '转专业',
  'tools/': '全部服务', 'rules/': '规章制度', 'campus-life/': '校园生活', 'campus-life/getting-started/': '新生指南',
  'clubs/': '社团与组织', 'pets/': '宠物收集录', 'school-calendar/': '校历', 'changelog/': '最近更新',
}));

const campuses = /^site-guide\/(main-campus|shungeng-campus)\/$/;
const phones = /^phone-book\/(colleges|organizations|research-platforms)\/$/;

// 手机菜单、直达详情页的返回入口共用一个目的地。校区总览和电话原表的网址仍可独立访问。
export function directoryURL(href) {
  const root = rootURL();
  if (!href?.startsWith(root.href)) return href;
  const route = href.slice(root.href.length);
  return new URL(route.replace(campuses, 'site-guide/#$1').replace(phones, 'phone-book/#$1'), root).href;
}

export function returnLink(links, nav = window.navigation) {
  const root = rootURL();
  const current = location.pathname.slice(root.pathname.length);
  const trail = links.slice(1);
  const nearest = trail.at(-1);
  let fallback;
  if (nearest) {
    const base = trail.find(link => link.href === new URL('site-guide/', root).href);
    const campus = campuses.test(nearest.href.slice(root.href.length));
    const href = campus ? directoryURL(nearest.href) : phones.test(current) ? directoryURL(location.href.split('#')[0]) : nearest.href;
    fallback = { href, text: campus && base ? base.text : nearest.text };
  }
  const canTraverse = nav?.currentEntry && nav.entries && nav.traverseTo;
  const entries = canTraverse ? nav.entries() : recentPaths().reverse().map(path => ({ url: location.origin + path }));
  // 正文内的目录锚点和地点与地图之间的往返不应增加回到筛选列表的步数。
  for (let n = (canTraverse ? nav.currentEntry.index : entries.length) - 1; n >= 0; n--) {
    const previous = entries[n];
    if (!previous?.url || !previous.url.startsWith(root.href)) break;
    const pathname = new URL(previous.url).pathname;
    const path = pathname.slice(root.pathname.length);
    if (path === current) continue;
    const href = new URL(path, root).href;
    const label = lists.get(path);
    const text = trail.find(link => link.href === href)?.text ||
      (label && openedFrom(previous.key || pathname, location.pathname) && label);
    if (text && !campuses.test(path)) return { href, text, key: previous.key };
    if (!current.startsWith('site-guide/') || current === 'site-guide/' || !path.startsWith('site-guide/')) break;
    if (!fallback?.key && path === 'site-guide/map/') fallback = { href, text: '校区地图', key: previous.key };
  }
  return fallback;
}

export function followReturn(event, target) {
  if (!target?.key || event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey ||
      event.metaKey || event.shiftKey || event.currentTarget.href !== target.href) return;
  event.preventDefault();
  event.stopPropagation();
  const link = event.currentTarget;
  window.navigation.traverseTo(target.key).committed.catch(() => {
    if (link.isConnected) location.assign(link.href);
  });
}
