// 单独部署到 Cloudflare，无需用户身份或前端令牌。所有日期按北京时间自然日计。
import { ARTICLE_VIEWS, TOTAL_VIEWS, RANK_VIEWS, RANK_MIN, RANK_MAX, MIN_VOTES, TTL, DAY, dayAt } from './policy.mjs';
const isoDay = day => new Date(day * DAY).toISOString().slice(0, 10);
const HUBS = new Set(['home', 'places']);

const VIEW = `INSERT INTO reading_slots (page, slot, day, views, started, total)
  VALUES (?, ?, ?, 1, ?, 1)
  ON CONFLICT (page, slot) DO UPDATE SET
    views = CASE WHEN day = excluded.day THEN views + 1 WHEN day < excluded.day THEN 1 ELSE views END,
    day = MAX(day, excluded.day), total = total + 1`;
const VOTE = `INSERT INTO reading_votes (page, helpful, votes) VALUES (?, ?, 1)
  ON CONFLICT (page) DO UPDATE SET helpful = helpful + excluded.helpful, votes = votes + 1`;
const COUNTS = `SELECT page, MIN(started) AS started, SUM(total) AS total,
  SUM(CASE WHEN day BETWEEN ? AND ? THEN views ELSE 0 END) AS views
  FROM reading_slots GROUP BY page`;
const RATINGS = 'SELECT page, helpful, votes FROM reading_votes WHERE votes >= ?';

function summary(now, pages, counts, ratings) {
  const articles = {};
  let total = 0, first = dayAt(now);
  const ranked = [];
  for (const row of counts) {
    total += row.total;
    first = Math.min(first, row.started);
    if (!Object.hasOwn(pages, row.page)) continue;
    const { path, title, kind } = pages[row.page];
    if (row.views >= ARTICLE_VIEWS) articles[row.page] = { views: row.views };
    if (row.views >= RANK_VIEWS) ranked.push({ title, path, kind, views: row.views });
  }
  for (const { page, helpful, votes } of ratings) {
    if (votes < MIN_VOTES || !Object.hasOwn(pages, page)) continue;
    articles[page] = { ...articles[page], helpful, votes };
  }
  ranked.sort((a, b) => b.views - a.views || a.path.localeCompare(b.path));
  const top = list => list.length >= RANK_MIN ? list.slice(0, RANK_MAX) : [];
  return {
    version: 1, generatedAt: now, articles,
    home: top(ranked), places: top(ranked.filter(row => row.kind === 'place')),
    ...(total >= TOTAL_VIEWS && { total, since: isoDay(first) }),
  };
}

// 只取站点构建时生成的公开清单。新指南随 Pages 发布，无需重新部署 Worker。
let catalogue;
async function getPages(site, now) {
  if (catalogue?.site === site && catalogue.expires > now) return catalogue.pages;
  const response = await fetch(new URL('readership.json', site), {
    redirect: 'manual', signal: AbortSignal.timeout(4500),
    cf: { cacheEverything: true, cacheTtl: TTL / 1000 },
  });
  if (!response.ok) throw new Error('Catalogue unavailable ' + response.status);
  const pages = await response.json();
  if (!pages || !Object.keys(pages).length || !Object.entries(pages).every(([key, row]) =>
    /^[a-f0-9]{20}$/.test(key) && ['guide', 'place'].includes(row?.kind) &&
    typeof row.title === 'string' && typeof row.path === 'string')) throw new Error('Invalid catalogue');
  catalogue = { site, pages, expires: now + TTL };
  return pages;
}

async function snapshot(request, env, ctx, now) {
  const day = dayAt(now);
  // 每个边缘节点约五分钟汇总一次。跨天换键，不把昨天的榜单带到今天。
  const cache = globalThis.caches?.default;
  const key = new URL('/v1/snapshot/2/' + day, request.url).href;
  const cached = await cache?.match(key);
  if (cached) return cached;
  const pages = await getPages(env.SITE_URL, now);
  const [counts, ratings] = await env.DB.batch([
    env.DB.prepare(COUNTS).bind(day - 6, day),
    env.DB.prepare(RATINGS).bind(MIN_VOTES),
  ]);
  const result = Response.json(summary(now, pages, counts.results, ratings.results), {
    headers: { 'Cache-Control': 'public, max-age=' + TTL / 1000 },
  });
  if (cache) ctx.waitUntil(cache.put(key, result.clone()).catch(() => {}));
  return result;
}

const empty = status => new Response(null, { status });
async function record(request, env, now, address) {
  // 浏览器以 text/plain 发送极短的固定字段，无需跨域预检或 Cookie。
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'text/plain') return empty(415);
  if (Number(request.headers.get('Content-Length')) > 128) return empty(413);
  if (!request.body) return empty(400);
  let event;
  try {
    // 部分移动端请求没有 Content-Length。按实际字节数限制，避免影响这些浏览器的反馈。
    const body = new Uint8Array(128);
    let size = 0;
    for await (const chunk of request.body) {
      if (size + chunk.byteLength > body.length) return empty(413);
      body.set(chunk, size);
      size += chunk.byteLength;
    }
    event = JSON.parse(new TextDecoder().decode(body.subarray(0, size)));
  } catch { return empty(400); }
  if (!event || Object.keys(event).length !== 2 || typeof event.page !== 'string' ||
      !['view', 'helpful', 'unclear'].includes(event.action)) return empty(400);
  const { page, action } = event;
  const hub = HUBS.has(page);
  if (hub ? action !== 'view' : !/^[a-f0-9]{20}$/.test(page)) return empty(400);
  if (!hub && !Object.hasOwn(await getPages(env.SITE_URL, now), page)) return empty(404);
  if (action === 'view') {
    const day = dayAt(now);
    await env.DB.prepare(VIEW).bind(page, day % 7, day, day).run();
  } else {
    if (!(await env.VOTE_LIMIT.limit({ key: address + ':' + page })).success) return empty(429);
    await env.DB.prepare(VOTE).bind(page, Number(action === 'helpful')).run();
  }
  return empty(204);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = new URL(env.SITE_URL).origin;
    if (request.headers.get('Origin') !== origin) return empty(403);
    if (url.search || !['/v1/summary', '/v1/events'].includes(url.pathname)) return empty(404);
    const allowed = url.pathname === '/v1/summary' ? 'GET' : 'POST';
    let response;
    try {
      if (request.method === 'OPTIONS') {
        response = empty(204);
      } else if (request.method !== allowed) {
        response = empty(405);
      } else if (request.headers.get('DNT') === '1' || request.headers.get('Sec-GPC') === '1') {
        response = empty(204);
      } else {
        // 网络地址只用作 Cloudflare 边缘限流键，不写入 D1，不返回给客户端。
        const address = request.headers.get('CF-Connecting-IP') || 'local';
        if (!(await env.READ_LIMIT.limit({ key: address })).success) response = empty(429);
        else if (allowed === 'GET') response = await snapshot(request, env, ctx, Date.now());
        else response = await record(request, env, Date.now(), address);
      }
    } catch (error) {
      if (origin.startsWith('http://127.0.0.1:')) console.warn(error.message);
      response = empty(503);
    }
    const headers = {
      'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': allowed + ', OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '600',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin',
    };
    if (response.headers.has('Content-Type')) headers['Content-Type'] = response.headers.get('Content-Type');
    return new Response(response.body, { status: response.status, headers });
  },
};
