import { watch } from 'vue';
import { rootURL } from './runtime.js';
import { blocked, cooldownKey, endpoint, readingEnabled } from './reading-preference.js';
import { ARTICLE_VIEWS, RANK_VIEWS, RANK_MIN, RANK_MAX, MIN_VOTES, TTL, DAY, dayAt } from '../../workers/readership/policy.mjs';

const pending = new Set();
let cached;
let writes = new AbortController();
export const writeSignal = () => writes.signal;

// 切页不撤回已达标的事件。即使当前没有统计组件，退出也须取消上页在途请求。
watch(readingEnabled, enabled => {
  if (!enabled) clearHistory();
}, { flush: 'sync' });

export const available = () => endpoint && readingEnabled.value && !blocked() && navigator.onLine !== false;
const numeric = value => Number.isSafeInteger(value) && value >= 0;

// 页面地址来自站点构建清单。即使统计域名返回了错误的条目，也不能跳出本站或带上参数。
export function ranking(rows, places) {
  if (!Array.isArray(rows)) return [];
  const root = rootURL();
  const seen = new Set();
  const list = [];
  for (const row of rows) {
    if (!row || typeof row.path !== 'string' || typeof row.title !== 'string' || !row.title.trim() ||
        !/^(green-book|site-guide|rules|clubs|campus-life)\/[^?#\\]+\/$/.test(row.path) ||
        /(?:^|\/)\.{1,2}\//.test(row.path) || /%(?:2e|2f|5c)/i.test(row.path) ||
        (places && (row.kind !== 'place' || !/^site-guide\/(main-campus|shungeng-campus)\/.+\/$/.test(row.path))) ||
        !numeric(row.views) || row.views < RANK_VIEWS) continue;
    const url = new URL(row.path, root);
    if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname) || seen.has(url.href)) continue;
    seen.add(url.href);
    list.push({ href: url.href, title: row.title.trim(), views: row.views });
  }
  return list.length >= RANK_MIN ? list.sort((a, b) => b.views - a.views).slice(0, RANK_MAX) : [];
}

export function articleInfo(snapshot, id) {
  const row = snapshot?.articles?.[id];
  const votes = numeric(row?.votes) && row.votes >= MIN_VOTES && numeric(row.helpful) && row.helpful <= row.votes;
  return {
    views: numeric(row?.views) && row.views >= ARTICLE_VIEWS ? row.views : null,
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
      method: body ? 'POST' : 'GET', body, keepalive: Boolean(body), signal: controller.signal, mode: 'cors', credentials: 'omit',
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
  writes.abort();
  writes = new AbortController();
  cached = null;
  try { localStorage.removeItem(cooldownKey); } catch { /* 禁用存储时无须清理 */ }
}

export async function record(page, action, signal) {
  const view = action === 'view';
  const key = (view ? 'view:' : 'vote:') + page;
  if (!available() || signal.aborted || pending.has(key)) return false;
  // 支持 Web Locks 时，其他标签页等待首次写入结果，再检查同一个本地冷却时间。
  const send = async () => {
    if (!available() || signal.aborted) return false;
    if (recent()[key]) return true;
    const ok = await request('events', signal, JSON.stringify({ page, action }));
    if (!ok || signal.aborted || !available()) return false;
    const until = Date.now() + (view ? 30 * 60_000 : 30 * DAY);
    try {
      localStorage.setItem(cooldownKey, JSON.stringify({ ...recent(), [key]: until }));
    } catch { /* 存储配额不足不影响已收到的反馈 */ }
    return true;
  };
  pending.add(key);
  try {
    return await (navigator.locks?.request ? navigator.locks.request(cooldownKey + ':' + key, send) : send());
  } catch {
    return false;
  } finally { pending.delete(key); }
}
