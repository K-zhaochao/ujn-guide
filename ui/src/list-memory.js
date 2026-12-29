import { onMounted, onUnmounted } from 'vue';
import { listen } from './runtime.js';

const entry = () => window.navigation?.currentEntry?.key || location.pathname;
const tabKey = 'ujn:' + (window.UJN_SITE_ROOT || '/') + ':return-list-v1';
const lifetime = 15 * 60 * 1000;
const latest = new Map();
let returning = '';
let leaving;
let parents = [];
let routes = [];

// 缺少 Navigation API 的内嵌浏览器只记录本次站内点击的路径。
// 这些路径只用于匹配已有栏目链接，不能据此推算浏览器应后退多少步。
export function recentPaths() {
  const index = routes.indexOf(location.pathname);
  if (index !== -1) return routes.slice(index + 1);
  return parents[0]?.destination === location.pathname ? parents.map(item => item.path) : [];
}

export function listOffset() {
  // 手机全站搜索会固定正文，真实滚动位置暂时在 body 的负偏移量里。
  const body = document.body;
  const locked = body.hasAttribute('data-md-scrolllock') && -parseFloat(body.style.top);
  return locked > 0 ? locked : window.scrollY;
}

// 只有在该条历史记录的列表中实际选中过目标，才把它当作跨栏目的返回入口。
export function openedFrom(key, destination) {
  if (parents.some(item => item.key === key && item.destination === destination)) return true;
  for (const [id, item] of latest) {
    if (id.startsWith(key + '/') && item.destination === destination) return true;
  }
  return false;
}

// 站内即时导航只需内存。整页跳转时只接续直接来源，避免「清单 → 地点 → 实拍」覆盖清单状态。
// 只处理列表控件的值和滚动位置，不保存正文、个人日程、成绩或 AI 输入。
function saveTrail(records) {
  if (!records.length) return sessionStorage.removeItem(tabKey);
  const [first, ...older] = records;
  sessionStorage.setItem(tabKey, JSON.stringify({ ...first, older: older.slice(0, 3) }));
}
function rememberPage(event) {
  if (event.persisted || !leaving || leaving.key !== entry() || leaving.path !== location.pathname) return;
  try {
    saveTrail(parents[0]?.destination === leaving.path ? [leaving, ...parents] : [leaving]);
  } catch { /* 禁用存储时仍可正常导航 */ }
}
function loadPage() {
  try {
    const value = sessionStorage.getItem(tabKey);
    if (!value) return;
    const { older, ...first } = JSON.parse(value);
    const now = Date.now();
    const records = [first, ...Array.isArray(older) ? older.slice(0, 3) : []]
      .filter(record => Number.isFinite(record?.at) && now - record.at <= lifetime && record.at <= now);
    const index = records.findIndex(item => item.key === entry() && item.path === location.pathname);
    if (index === -1) {
      if (records[0]?.destination === location.pathname) parents = records;
      if (!records.length) sessionStorage.removeItem(tabKey);
      return;
    }
    const record = records[index];
    parents = records.slice(index + 1);
    saveTrail(parents);
    if (performance.getEntriesByType?.('navigation')[0]?.type !== 'back_forward' ||
        !Number.isFinite(record.y) || !record.data) return;
    returning = record.key;
    for (const [name, data] of Object.entries(record.data).slice(0, 12)) {
      if (data && Object.values(data).every(field => typeof field === 'boolean' || Number.isFinite(field) ||
          (typeof field === 'string' && field.length <= 150)) &&
          (data.query === undefined || typeof data.query === 'string')) {
        latest.set(returning + '/' + name, { data, y: record.y });
      }
    }
  } catch { /* 浏览器可能阻止访问或清理了标签页存储 */ }
}

loadPage();
window.addEventListener('pagehide', rememberPage);
window.addEventListener('popstate', () => { leaving = null; returning = entry(); });
document.addEventListener('click', event => {
  const link = event.target.closest?.('a[href]');
  if (!link || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
      link.target && link.target !== '_self' || link.hasAttribute('download')) return;
  returning = '';
  leaving = null;
  if (window.navigation?.currentEntry || link.origin !== location.origin || link.pathname === location.pathname) return;
  const previous = recentPaths();
  const index = link.hasAttribute('data-list-return') ? previous.indexOf(link.pathname) : -1;
  if (index !== -1) {
    routes = previous.slice(index);
    returning = link.pathname;
  } else {
    routes = [link.pathname, location.pathname, ...previous.slice(0, 4)];
  }
}, true);

export function listMemory(root, name, read, forReload = data => data) {
  const key = entry();
  const id = () => entry() + '/' + name;
  const saved = returning === key ? latest.get(id()) : null;
  latest.delete(id());
  listen(document, 'click', event => {
    const target = event.target.closest?.('a[href]');
    if (!target || !root.isConnected || (!root.contains(target) && !target.closest('#ujn-search, #ujn-saved')) ||
        event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        target.target && target.target !== '_self' || target.hasAttribute('download') || target.closest('.ujn-context') ||
        target.origin !== location.origin || target.pathname === location.pathname) return;
    const data = read();
    const persistent = forReload(data);
    const y = listOffset();
    if (persistent) {
      leaving ??= { key: entry(), path: location.pathname, destination: target.pathname, at: Date.now(), y, data: {} };
      leaving.data[name] = persistent;
    }
    latest.set(id(), { data, y, destination: target.pathname });
    if (latest.size > 12) latest.delete(latest.keys().next().value);
  }, true);
  if (saved) {
    let frame;
    // 异步组件可能在主题尝试恢复滚动位置后才挂载，此时列表已恢复原来的高度。
    onMounted(() => {
      frame = requestAnimationFrame(() => {
        if (root.isConnected && entry() === key) window.scrollTo(0, saved.y);
      });
    });
    onUnmounted(() => cancelAnimationFrame(frame));
  }
  return saved?.data;
}
