import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = 'https://reading.example.org';
const page = 'a'.repeat(20);
const fixture = { version: 1, generatedAt: Date.parse('2026-12-01T23:59:30+08:00'), articles: {} };
let stats, preferences, controller, reply;

async function init(site = location.origin + '/campus/') {
  vi.resetModules();
  document.head.innerHTML = '<meta name="ujn-readership" content="' + api + '" data-site="' + site + '">';
  preferences = await import('../../ui/src/reading-preference.js');
  stats = await import('../../ui/src/readership.js');
}
beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(fixture.generatedAt);
  vi.stubGlobal('UJN_SITE_ROOT', '/campus/');
  localStorage.clear();
  controller = new AbortController();
  reply = vi.fn(async (url, options) => options.method === 'POST'
    ? new Response(null, { status: 204 }) : Response.json(fixture));
  vi.stubGlobal('fetch', reply);
  await init();
});
afterEach(() => {
  controller.abort();
  document.head.innerHTML = '';
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('公开阅读统计', () => {
  it('镜像和子路径不一致时不访问统计服务', async () => {
    for (const site of ['https://mirror.example/campus/', location.origin + '/']) {
      await init(site);
      expect(preferences.endpoint).toBe('');
      await stats.snapshot(controller.signal);
      await stats.record(page, 'view', controller.signal);
    }
    expect(reply).not.toHaveBeenCalled();
  });

  it('隐私信号、手动退出及网络断开均禁止读写，重新进入也保留选择', async () => {
    vi.stubGlobal('doNotTrack', '1');
    await stats.snapshot(controller.signal);
    vi.stubGlobal('doNotTrack', '0');
    vi.stubGlobal('navigator', { globalPrivacyControl: true });
    await stats.record(page, 'view', controller.signal);
    vi.stubGlobal('navigator', { onLine: false });
    await stats.snapshot(controller.signal);
    vi.stubGlobal('navigator', { onLine: true });
    preferences.setReading(false);
    await init();
    expect(preferences.readingEnabled.value).toBe(false);
    await stats.snapshot(controller.signal);
    await stats.record(page, 'unclear', controller.signal);
    expect(reply).not.toHaveBeenCalled();
  });

  it('同浏览器半小时去重，并发、刷新和重复反馈只写入一次，不携带来源和个人数据', async () => {
    await Promise.all([1, 2].map(() => stats.record(page, 'view', controller.signal)));
    await init();
    await stats.record(page, 'view', controller.signal);
    expect(reply).toHaveBeenCalledTimes(1);
    expect(reply).toHaveBeenCalledWith(api + '/v1/events', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ page, action: 'view' }), credentials: 'omit',
      referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error',
    }));
    await stats.record(page, 'unclear', controller.signal);
    await stats.record(page, 'helpful', controller.signal);
    expect(reply).toHaveBeenCalledTimes(2);
    expect(stats.voted(page)).toBe(true);
    expect(JSON.stringify(localStorage)).not.toMatch(/helpful|unclear/);
    vi.advanceTimersByTime(30 * 60_000);
    await stats.record(page, 'view', controller.signal);
    expect(reply).toHaveBeenCalledTimes(3);
    stats.clearHistory();
    expect(stats.voted(page)).toBe(false);
  });

  it('过期、跨日或获取失败时不展示数字，写入失败允许重试', async () => {
    const { signal } = controller;
    expect(await stats.snapshot(signal)).toEqual(fixture);
    await stats.snapshot(signal);
    expect(reply).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(31_000);
    expect(await stats.snapshot(signal)).toBeNull();
    expect(stats.fresh({ ...fixture, generatedAt: Date.now() - 600_000 }, Date.now())).toBe(false);
    reply.mockRejectedValueOnce(new Error('offline'));
    expect(await stats.snapshot(signal)).toBeNull();
    reply.mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect(await stats.record(page, 'helpful', signal)).toBe(false);
    expect(stats.voted(page)).toBe(false);
    expect(await stats.record(page, 'helpful', signal)).toBe(true);
    controller.abort();
    expect(await stats.snapshot(signal)).toBeNull();
  });

  it('榜单仅链接到站内公开内容，忽略重复或异常记录，反馈与浏览量独立判断', () => {
    const place = { path: 'site-guide/main-campus/library/', kind: 'place', views: 43, title: '图书馆' };
    const guide = { path: 'green-book/example/', views: 25, title: '指南' };
    const [a, b] = stats.ranking([place, guide], false);
    expect(a.href).toBe(location.origin + '/campus/' + place.path);
    expect(b.title).toBe('指南');
    expect(stats.ranking([place, guide], true)).toEqual([]);
    for (const path of ['//other.example/', 'green-book/../../', 'tools/planner/', 'green-book/%2e%2e/', place.path]) {
      expect(stats.ranking([place, { ...guide, path }], false)).toEqual([]);
    }
    const info = row => stats.articleInfo({ articles: { [page]: row } }, page);
    expect(info({ views: 0 })).toEqual({ views: null, percent: null, votes: 0 });
    expect(info({ views: 1, helpful: 3, votes: 4 })).toEqual({ views: 1, percent: null, votes: 0 });
    expect(info({ views: 10, helpful: 6, votes: 5 })).toEqual({ views: 10, percent: null, votes: 0 });
    expect(info({ helpful: 4, votes: 5 })).toEqual({ views: null, percent: 80, votes: 5 });
    const other = { ...place, title: '教学楼', path: 'site-guide/main-campus/teaching/' };
    expect(stats.ranking([place, { ...other, kind: 'guide' }], true)).toEqual([]);
    expect(stats.ranking([place, { ...guide, views: 2 }], false)).toEqual([]);
    expect(stats.ranking([{ ...other, views: 3 }, place], true).map(r => r.views)).toEqual([43, 3]);
    expect(stats.ranking([place, { ...guide, views: 3 }], false)).toHaveLength(2);
  });

  it('两个标签页同时打开一篇指南时，共享浏览与反馈冷却', async () => {
    const tab = stats;
    await init();
    let queue = Promise.resolve();
    vi.stubGlobal('navigator', { onLine: true, locks: {
      request: (_key, callback) => (queue = queue.then(callback)),
    } });
    for (const action of ['view', 'helpful']) {
      await Promise.all([tab, stats].map(client => client.record(page, action, controller.signal)));
    }
    expect(reply).toHaveBeenCalledTimes(2);
  });

  it('同一页面三十天内只反馈一次，期满后可重新提交', async () => {
    await stats.record(page, 'helpful', controller.signal);
    vi.advanceTimersByTime(30 * 86400000 - 1);
    await stats.record(page, 'unclear', controller.signal);
    expect(reply).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    await stats.record(page, 'unclear', controller.signal);
    expect(reply).toHaveBeenCalledTimes(2);
  });
});
