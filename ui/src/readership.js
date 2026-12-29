import { rootURL } from './runtime.js';
import { blocked, cooldownKey, endpoint, readingEnabled } from './reading-preference.js';

const DAY = 86_400_000;
const TTL = 300_000;
const pending = new Set();
let cached;

export const available = () => endpoint && readingEnabled.value && !blocked() && navigator.onLine !== false;
const numeric = value => Number.isSafeInteger(value) && value >= 0;
const dayAt = time => Math.floor((time + 8 * 3_600_000) / DAY);

// 页面地址来自站点构建清单。即使统计域名返回了错误的条目，也不能跳出本站或带上参数。
export function ranking(rows, places) {
  if (!Array.isArray(rows)) return [];
  const root = rootURL();
  const seen = new Set();
  const list = [];
  for (const row of rows.slice(0, 3)) {
    if (!row || typeof row.path !== 'string' || typeof row.title !== 'string' || !row.title.trim() ||
        !/^(green-book|site-guide|rules|clubs|campus-life)\/[^?#\\]+\/$/.test(row.path) ||
        /(?:^|\/)\.{1,2}\//.test(row.path) || /%(?:2e|2f|5c)/i.test(row.path) ||
        places && !row.path.startsWith('site-guide/') || !numeric(row.views) || row.views < 10) continue;
    const url = new URL(row.path, root);
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname) || seen.has(url.href)) continue;
    seen.add(url.href);
    list.push({ href: url.href, title: row.title.trim(), views: row.views });
  }
  return list.length >= 2 ? list : [];
}

export function articleInfo(snapshot, id) {
  const row = snapshot?.articles?.[id];
  const votes = numeric(row?.votes) && row.votes >= 5 && numeric(row.helpful) && row.helpful <= row.votes;
  return {
    views: numeric(row?.views) && row.views >= 10 ? row.views : null,
    percent: votes ? Math.round(100 * row.helpful / row.votes) : null,
    votes: votes ? row.votes : 0,
  };
}

export function fresh(data, now) {
  return data?.version === 1 && numeric(data.generatedAt) &&
    now - data.generatedAt < TTL * 2 && data.generatedAt <= now + TTL &&
    dayAt(data.generatedAt) === dayAt(now);
}

async function request(route, signal, body) {
  if (!available() || signal.aborted) return null;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 5500);
  signal.addEventListener('abort', abort, { once: true });
  try {
    const response = await fetch(endpoint + '/v1/' + route, {
      method: body ? 'POST' : 'GET', body, signal: controller.signal, mode: 'cors', credentials: 'omit',
      referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error',
    });
    if (body) return response.status === 204;
    return response.status === 200 ? await response.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

export async function snapshot(signal) {
  if (!available() || signal.aborted) return null;
  if (fresh(cached, Date.now()) && Date.now() - cached.generatedAt < TTL) return cached;
  const data = await request('summary', signal);
  if (!available() || signal.aborted || !fresh(data, Date.now())) return null;
  cached = data;
  return data;
}

// 限制本设备的短时间重复计数。仅保存过期时间，不生成用户 ID 或保留投票选项。
function recent() {
  try {
    const values = JSON.parse(localStorage.getItem(cooldownKey) || '{}');
    return Object.fromEntries(Object.entries(values).filter(([, until]) => numeric(until) && until > Date.now()));
  } catch { return {}; }
}
export const voted = id => Boolean(recent()['vote:' + id]);
export function clearHistory() {
  cached = null;
  try { localStorage.removeItem(cooldownKey); } catch { /* 禁用存储时无须清理 */ }
}

export async function record(page, action, signal) {
  const view = action === 'view';
  const key = (view ? 'view:' : 'vote:') + page;
  if (!available() || signal.aborted || pending.has(key)) return false;
  if (recent()[key]) return true;
  pending.add(key);
  try {
    const ok = await request('events', signal, JSON.stringify({ page, action }));
    if (!ok || signal.aborted || !available()) return false;
    const until = Date.now() + (view ? 30 * 60_000 : 30 * DAY);
    try {
      localStorage.setItem(cooldownKey, JSON.stringify({ ...recent(), [key]: until }));
    } catch { /* 存储配额不足不影响已收到的反馈 */ }
    return true;
  } finally { pending.delete(key); }
}
