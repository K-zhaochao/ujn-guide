// @vitest-environment node
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';


const origin = 'https://guide.example';
const api = 'https://read.example/v1/';
const hour = 3600_000;
const start = Date.parse('2026-10-01T23:59:59+08:00');
const page = 'a'.repeat(20), place = 'b'.repeat(20), second = 'c'.repeat(20), quiet = 'd'.repeat(20);
const catalogue = {
  [page]: { title: '成绩规则', kind: 'guide', path: 'green-book/rules/' },
  [place]: { title: '快递站', kind: 'place', path: 'site-guide/express/' },
  [second]: { title: '图书馆', kind: 'place', path: 'site-guide/library/' },
  [quiet]: { title: '食堂', kind: 'place', path: 'site-guide/canteen/' },
};
let db, env, worker;
const allow = () => ({ success: true });
const schema = readFileSync(new URL('../../workers/readership/schema.sql', import.meta.url), 'utf8');

function request(path, method, value, headers = {}) {
  const body = value && JSON.stringify(value);
  const req = new Request(api + path, { method, body, headers: {
    Origin: origin, 'Content-Length': String(Buffer.byteLength(body || '')),
    'CF-Connecting-IP': '192.0.2.1', ...headers,
  } });
  return worker.fetch(req, env, { waitUntil() {} });
}
const event = (page, action = 'view') => request('events', 'POST', { page, action });
const read = () => request('summary', 'GET').then(res => res.json());
const send = async (id, n, action) => {
  for (let i = 0; i < n; i++) expect((await event(id, action)).status).toBe(204);
};

beforeEach(async () => {
  vi.resetModules();
  worker = (await import('../../workers/readership/worker.mjs')).default;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(start);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(catalogue)));
  db = new DatabaseSync(':memory:');
  db.exec(schema);
  env = {
    SITE_URL: origin + '/campus/',
    VOTE_LIMIT: { limit: vi.fn(allow) },
    READ_LIMIT: { limit: vi.fn(allow) },
    DB: {
      prepare(sql) {
        return { bind(...args) {
          const statement = db.prepare(sql);
          return { run: () => statement.run(...args), all: () => statement.all(...args) };
        } };
      },
      batch: statements => statements.map(s => ({ results: s.all() })),
    },
  };
});
afterEach(() => { db.close(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('校园通阅读统计 Worker', () => {
  it('按北京时间换日，每个页面只占七行，跨周和重复建表保留累计浏览量', async () => {
    await send(page, 20);
    vi.setSystemTime(start + 1000);
    await send(page, 10);
    vi.setSystemTime(start + 6 * 24 * hour);
    expect((await read()).articles[page].views).toBe(30);
    vi.setSystemTime(start + 6 * 24 * hour + 1000);
    expect((await read()).articles[page].views).toBe(10);
    await send(page, 2);
    db.exec(schema);
    expect(await read()).toMatchObject({ since: '2026-10-01', total: 32, articles: { [page]: { views: 12 } } });
    for (let i = 1; i <= 25; i++) {
      vi.setSystemTime(start + (7 + i) * 24 * hour);
      await send(page, 2);
    }
    expect(await read()).toMatchObject({ total: 82, articles: { [page]: { views: 14 } } });
    expect(db.prepare('SELECT count(*) AS n FROM reading_slots').get().n).toBe(7);
    expect(db.prepare('SELECT * FROM reading_slots LIMIT 1').get()).not.toHaveProperty('ip');
  });

  it('零次隐藏，一次公开浏览，至少两个页面各达三次才上榜', async () => {
    expect(await read()).toEqual({ version: 1, generatedAt: start, home: [], places: [], articles: {} });
    await send(page, 1);
    expect(await read()).toMatchObject({ total: 1, since: '2026-10-01', articles: { [page]: { views: 1 } }, home: [] });
    await send(page, 1);
    await send(place, 3);
    expect(await read()).toMatchObject({ articles: { [page]: { views: 2 } }, home: [], places: [] });
    await send(page, 1);
    const summary = await read();
    expect(summary.home.map(r => r.views)).toEqual([3, 3]);
    expect(summary.places).toEqual([]);
    await send(second, 3);
    expect((await read()).places.map(r => r.views)).toEqual([3, 3]);
    vi.setSystemTime(start + 6 * 24 * hour + 1000);
    expect(await read()).toMatchObject({ articles: {}, total: 9, home: [], places: [] });
    expect(Object.keys((await read()).articles)).toHaveLength(0);
  });

  it('首页最多三项，地点只排地图条目，入口自身不参与排行', async () => {
    await send(quiet, 2);
    await send(place, 12);
    expect(await read()).toMatchObject({ total: 14, home: [], places: [], articles: { [place]: { views: 12 }, [quiet]: { views: 2 } } });
    await send(page, 20);
    await send('home', 22);
    await send('places', 1);
    expect((await read()).places).toEqual([]);
    await send(second, 19);
    await send(quiet, 1);
    const stats = await read();
    expect(stats.home.map(r => r.title)).toEqual(['成绩规则', '图书馆', '快递站']);
    expect(stats.places.map(r => r.title)).toEqual(['图书馆', '快递站', '食堂']);
    expect(stats.total).toBe(77);
  });

  it('达到五条才公开反馈，正负两项分别计数，失败和限流不计入', async () => {
    await send(page, 4, 'helpful');
    expect((await read()).articles).toEqual({});
    await send(page, 1, 'unclear');
    env.VOTE_LIMIT.limit.mockReturnValue({ success: false });
    expect((await event(page, 'helpful')).status).toBe(429);
    expect((await read()).articles[page]).toEqual({ helpful: 4, votes: 5 });
    env.READ_LIMIT.limit.mockReturnValue({ success: false });
    expect((await event(page)).status).toBe(429);
    expect(db.prepare('SELECT * FROM reading_slots').all()).toHaveLength(0);
  });

  it('拒绝未知页面、额外字段、来源不符或无效动作，尊重 DNT 与 GPC', async () => {
    const valid = { page, action: 'view' };
    expect((await request('events', 'POST', valid, { Origin: 'https://example.com' })).status).toBe(403);
    expect((await request('events', 'POST', valid, { DNT: '1' })).status).toBe(204);
    expect((await request('events', 'POST', valid, { 'Sec-GPC': '1' })).status).toBe(204);
    expect((await request('events?x=1', 'POST', valid)).status).toBe(404);
    expect((await request('events', 'POST', { ...valid, search: '课程' })).status).toBe(400);
    expect((await event('home', 'helpful')).status).toBe(400);
    expect((await event('tools/timetable/')).status).toBe(400);
    expect((await event('0'.repeat(20))).status).toBe(404);
    expect((await event(page, 'other')).status).toBe(400);
    expect((await request('events', 'POST', valid, { 'Content-Length': '257' })).status).toBe(413);
    expect((await request('events', 'POST', valid, { 'Content-Type': 'application/json' })).status).toBe(415);
    expect((await request('events', 'GET')).status).toBe(405);
    expect((await request('events', 'OPTIONS')).headers.get('access-control-allow-origin')).toBe(origin);
    expect(db.prepare('SELECT * FROM reading_slots').all()).toEqual([]);
    expect(fetch).toHaveBeenCalledWith(new URL('readership.json', env.SITE_URL), expect.any(Object));
  });

  it('清单和数据库不可用时不返回伪造的统计值或内部错误', async () => {
    env.SITE_URL = origin + '/other/';
    fetch.mockRejectedValueOnce(new Error('private'));
    const response = await request('summary', 'GET');
    expect(response.status).toBe(503);
    expect(await response.text()).toBe('');
    env.DB = null;
    expect((await event('home')).status).toBe(503);
  });

  it('允许无长度标头的浏览器提交，按实际字节数限制请求', async () => {
    const post = body => worker.fetch(new Request(api + 'events', {
      method: 'POST', body, headers: { Origin: origin },
    }), env, {});
    expect((await post(JSON.stringify({ page, action: 'view' }))).status).toBe(204);
    expect((await post('中'.repeat(50))).status).toBe(413);
    expect((await post('{')).status).toBe(400);
    expect(db.prepare('SELECT sum(total) AS n FROM reading_slots').get().n).toBe(1);
  });
});
