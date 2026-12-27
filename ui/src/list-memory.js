import { onMounted, onUnmounted } from 'vue';
import { listen } from './runtime.js';

const entry = () => window.navigation?.currentEntry?.key || location.pathname;
const tabKey = 'ujn:' + (window.UJN_SITE_ROOT || '/') + ':return-list-v1';
const lifetime = 15 * 60 * 1000;
const latest = new Map();
let returning = '';
let leaving;

// 站内即时导航只需内存。浏览器整页跳转并丢弃原文档时，临时留一份在当前标签页。
// 只处理列表控件的值和滚动位置，不保存正文、个人日程、成绩或 AI 输入。
function rememberPage(event) {
  if (event.persisted || !leaving || leaving.key !== entry() || leaving.path !== location.pathname) return;
  try { sessionStorage.setItem(tabKey, JSON.stringify(leaving)); } catch { /* 禁用存储时仍可正常导航 */ }
}
function loadPage() {
  try {
    const value = sessionStorage.getItem(tabKey);
    if (!value) return;
    const record = JSON.parse(value);
    if (!Number.isFinite(record?.at) || Date.now() - record.at > lifetime || record.at > Date.now()) {
      sessionStorage.removeItem(tabKey);
      return;
    }
    if (record.path !== location.pathname) return;
    sessionStorage.removeItem(tabKey);
    if (performance.getEntriesByType?.('navigation')[0]?.type !== 'back_forward' ||
        record.key !== entry() || !Number.isFinite(record.y) || !record.data) return;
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
  if (!event.target.closest?.('a[href]')) return;
  returning = '';
  leaving = null;
}, true);

export function listMemory(root, name, read, forReload = data => data) {
  const key = entry();
  const id = () => entry() + '/' + name;
  const saved = returning === key ? latest.get(id()) : null;
  latest.delete(id());
  listen(root, 'click', event => {
    const target = event.target.closest?.('a[href]');
    if (!target || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        target.target && target.target !== '_self' || target.hasAttribute('download') ||
        target.origin !== location.origin || target.pathname === location.pathname) return;
    const data = read();
    const persistent = forReload(data);
    if (persistent) {
      leaving ??= { key: entry(), path: location.pathname, at: Date.now(), y: window.scrollY, data: {} };
      leaving.data[name] = persistent;
    }
    latest.set(id(), { data, y: window.scrollY });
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
