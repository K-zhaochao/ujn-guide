// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';

const source = readFileSync(new URL('../../docs/campus-sw.js', import.meta.url), 'utf8');
const scope = 'https://example.org/%E6%B5%8E%E5%A4%A7/';
const pack = 'f'.repeat(64) + '-123456';
const name = 'ujn-offline:' + scope + ':' + pack;

// 实际执行生产脚本，所有网络与存储均为本地替身。
function setup(version = pack) {
  const events = {};
  const client = { postMessage: vi.fn() };
  const self = {
    registration: { scope }, location: { href: scope + 'campus-sw.js?pack=' + version },
    navigator: { onLine: true },
    addEventListener(type, fn) { events[type] = fn; },
    clients: { claim: vi.fn(), matchAll: vi.fn(async () => [client]) },
    skipWaiting: vi.fn(),
  };
  const caches = { match: vi.fn(async () => new Response('copy')) };
  const fetch = vi.fn(async () => new Response('network'));
  new Function('self', 'caches', 'fetch', source)(self, caches, fetch);
  function request(path, options = {}) {
    const request = {
      method: 'GET', url: new URL(path, scope).href, mode: 'cors', headers: new Headers(), ...options,
    };
    let result;
    events.fetch({ request, respondWith(value) { result = value; } });
    return result;
  }
  function lifecycle(type) {
    let wait;
    events[type]({ waitUntil(promise) { wait = promise; } });
    return wait;
  }
  const message = data => events.message({ source: client, data });
  return { self, client, caches, fetch, request, lifecycle, message };
}

afterEach(() => vi.useRealTimers());

describe('校园通离线服务', () => {
  it('只启用对应安装批次的完整包', async () => {
    const worker = setup();
    await worker.lifecycle('install');
    expect(worker.caches.match).toHaveBeenCalledWith(scope, { cacheName: name });
    expect(worker.self.skipWaiting).toHaveBeenCalledOnce();
    await worker.lifecycle('activate');
    expect(worker.self.clients.claim).toHaveBeenCalledOnce();
    await expect(setup('bad').lifecycle('install')).rejects.toThrow('离线包');
    worker.caches.match.mockResolvedValue(undefined);
    await expect(worker.lifecycle('install')).rejects.toThrow('离线包');
    expect(worker.self.skipWaiting).toHaveBeenCalledOnce();
  });

  it('忽略范围外、带授权、写请求、API 和更新包', () => {
    const worker = setup();
    for (const path of ['../', 'https://school.example.org/data.js', 'api/query', 'api/user.json',
      'campus-pack.bin', 'campus-pack.json']) {
      expect(worker.request(path)).toBeUndefined();
    }
    expect(worker.request('', { method: 'POST' })).toBeUndefined();
    expect(worker.request('file.js', { headers: new Headers({ Authorization: 'test' }) })).toBeUndefined();
    expect(worker.fetch).not.toHaveBeenCalled();
    expect(worker.caches.match).not.toHaveBeenCalled();
  });

  it('断网时处理中文、目录别名和版本号，未命中大图时有占位', async () => {
    const worker = setup();
    worker.self.navigator.onLine = false;
    const index = await worker.request('green-book/academic/curriculum/programs.json');
    expect(await index.text()).toBe('copy');
    const rooms = await worker.request('site-guide/main-campus/library-shelves/rooms.json');
    expect(await rooms.text()).toBe('copy');
    const result = await worker.request('楼/%e5%8c%97/index.html?q=test');
    expect(await result.text()).toBe('copy');
    expect(worker.caches.match).toHaveBeenCalledWith(scope + encodeURI('楼/北/'), { cacheName: name });
    await worker.request('assets/font.woff2?v=9');
    expect(worker.caches.match).toHaveBeenLastCalledWith(scope + 'assets/font.woff2', { cacheName: name });
    worker.caches.match.mockResolvedValue(undefined);
    expect(await (await worker.request('photo.webp', { destination: 'image' })).text()).toContain('图片需联网查看');
    const missing = await worker.request('bad%83/', { mode: 'navigate' });
    expect(missing.status).toBe(503);
    expect(await missing.text()).toContain('href="' + scope + '"');
    expect(worker.fetch).not.toHaveBeenCalled();
  });

  it('离线重开指南时通知新页面正在使用副本，即便窗口仍认为设备在线', async () => {
    const worker = setup();
    worker.self.navigator.onLine = false;
    const page = await worker.request('green-book/', { mode: 'navigate' });
    expect(await page.text()).toBe('copy');
    worker.message('ujn-cache-status');
    expect(worker.client.postMessage).toHaveBeenLastCalledWith({ type: 'ujn-cache-status', active: true });
    worker.self.navigator.onLine = true;
    worker.message('ujn-online');
    expect(worker.client.postMessage).toHaveBeenLastCalledWith({ type: 'ujn-cache-status', active: false });
  });

  it('临时故障后暂停重复请求，仍尝试刷新正文并向页面通知网络恢复', async () => {
    const worker = setup();
    worker.fetch.mockRejectedValueOnce(new Error('down'));
    expect(await (await worker.request('')).text()).toBe('copy');
    expect(worker.client.postMessage).toHaveBeenCalledWith({ type: 'ujn-cache-status', active: true });
    expect(await (await worker.request('pagefind/wasm.unknown.pagefind')).text()).toBe('copy');
    expect(worker.fetch).toHaveBeenCalledOnce();
    expect(await (await worker.request('tools/')).text()).toBe('network');
    expect(worker.client.postMessage).toHaveBeenLastCalledWith({ type: 'ujn-cache-status', active: false });
    expect(await (await worker.request('tools.js')).text()).toBe('network');
    expect(worker.fetch).toHaveBeenCalledTimes(3);
  });

  it('短时复用在计时到期或设备重新联网后结束，保留真实 404', async () => {
    vi.useFakeTimers();
    const worker = setup();
    const down = () => worker.fetch.mockResolvedValueOnce(new Response('busy', { status: 503 }));
    down();
    expect(await (await worker.request('tools/')).text()).toBe('copy');
    await vi.advanceTimersByTimeAsync(20100);
    expect(await (await worker.request('fallback.js')).text()).toBe('network');
    down();
    await worker.request('tools/');
    worker.message('ujn-cache-status');
    expect(worker.client.postMessage).toHaveBeenLastCalledWith({ type: 'ujn-cache-status', active: true });
    worker.message('ujn-online');
    worker.fetch.mockResolvedValueOnce(new Response('missing', { status: 404 }));
    expect((await worker.request('fallback.js')).status).toBe(404);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('慢网络可以先读副本，未打包的附件继续等待下载', async () => {
    vi.useFakeTimers();
    const worker = setup();
    worker.fetch.mockImplementation(() => new Promise(resolve => setTimeout(() => resolve(new Response('slow')), 8000)));
    const copy = worker.request('tools/');
    await vi.advanceTimersByTimeAsync(4100);
    expect(await (await copy).text()).toBe('copy');
    worker.caches.match.mockResolvedValue(undefined);
    const file = worker.request('handbook.pdf');
    await vi.advanceTimersByTimeAsync(8000);
    expect(await (await file).text()).toBe('slow');
    expect(vi.getTimerCount()).toBe(0);
  });
});
