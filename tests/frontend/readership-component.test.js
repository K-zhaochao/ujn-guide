import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApp, nextTick } from 'vue';

const id = 'a'.repeat(20);
const summary = (total = 1) => Response.json({
  version: 1, generatedAt: Date.now(), articles: { [id]: { views: total } }, total, since: '2026-12-30',
});
const posted = () => fetch.mock.calls.filter(([, options]) => options.method === 'POST');
let app, settings;

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse('2026-12-30T09:00:00+08:00'));
  vi.stubGlobal('fetch', vi.fn(async (_, opts) => opts.method === 'GET' ? summary() : new Response(null, { status: 204 })));
  document.head.innerHTML = '<meta name="ujn-readership" content="https://reading.example.org" data-site="' + location.origin + '/">';
  document.body.innerHTML = '<main><span data-reading-count></span><span data-reading-total></span><div id="host"></div></main>';
  settings = await import('../../ui/src/reading-preference.js');
  const { default: Readership } = await import('../../ui/src/components/Readership.vue');
  app = createApp(Readership, { page: document.querySelector('main'), id });
});
afterEach(() => {
  app?.unmount();
  document.body.innerHTML = document.head.innerHTML = '';
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const mount = async () => {
  app.mount('#host');
  await vi.advanceTimersByTimeAsync(0);
};

it('零次隐藏，刷新后一次即显示，停留刷新不重复上报', async () => {
  fetch.mockResolvedValueOnce(summary(0));
  await mount();
  const total = document.querySelector('[data-reading-total]');
  const count = document.querySelector('[data-reading-count]');
  expect(total.textContent + count.textContent).toBe('');
  await vi.advanceTimersByTimeAsync(301000);
  expect(total.textContent).toContain('2026.12.30');
  expect(total.textContent).toContain('1 次');
  expect(count.textContent).toContain('近 7 天浏览 1 次');
  expect(posted()).toHaveLength(1);
});

it('汇总失败也按可见时间上报，后台停留不累计，失败不显示空组件', async () => {
  fetch.mockImplementation(async (_, opts) => opts.method === 'GET'
    ? new Response(null, { status: 503 }) : new Response(null, { status: 204 }));
  const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  await mount();
  await vi.advanceTimersByTimeAsync(1000);
  state.mockReturnValue('hidden');
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(3000);
  state.mockReturnValue('visible');
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(1499);
  expect(posted()).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(posted()).toHaveLength(1);
  expect(document.body.textContent).toBe('');
});

it('慢汇总不阻塞计时，切页不撤回已达标的阅读，回到同一篇时仍能去重', async () => {
  let finish;
  fetch.mockImplementationOnce(() => new Promise(() => {}));
  fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await mount();
  await vi.advanceTimersByTimeAsync(1500);
  expect(posted()).toHaveLength(1);
  app.unmount();
  app = null;
  const [, options] = posted()[0];
  expect(options.keepalive).toBe(true);
  expect(options.signal.aborted).toBe(false);
  finish(new Response(null, { status: 204 }));
  await vi.advanceTimersByTimeAsync(0);
  expect(localStorage.getItem(settings.cooldownKey)).toContain('view:' + id);
});

it('关闭统计立即清空并停止，恢复后重新计时，快速离开不上报', async () => {
  await mount();
  expect(document.querySelector('.reading-vote')).toBeTruthy();
  settings.setReading(false);
  await nextTick();
  expect(document.body.textContent).toBe('');
  await vi.advanceTimersByTimeAsync(310000);
  expect(fetch).toHaveBeenCalledTimes(1);
  settings.setReading(true);
  await vi.advanceTimersByTimeAsync(1400);
  app.unmount();
  app = null;
  await vi.advanceTimersByTimeAsync(1000);
  expect(posted()).toHaveLength(0);
});

it('设备时间偏快、边缘仍返回旧摘要时不会每秒重试', async () => {
  const data = { version: 1, generatedAt: Date.now() - 320000, articles: {} };
  fetch.mockImplementation(async (_, opts) => opts.method === 'GET'
    ? Response.json(data) : new Response(null, { status: 204 }));
  await mount();
  await vi.advanceTimersByTimeAsync(60000);
  expect(fetch.mock.calls.filter(([, opts]) => opts.method === 'GET')).toHaveLength(1);
});

it('SPA 卸载后退出统计也能中止上一页在途事件，不恢复旧记录', async () => {
  let finish;
  await mount();
  fetch.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await vi.advanceTimersByTimeAsync(1500);
  app.unmount();
  app = null;
  settings.setReading(false);
  settings.setReading(true);
  finish(new Response(null, { status: 204 }));
  await vi.advanceTimersByTimeAsync(0);
  expect(posted()[0][1].signal.aborted).toBe(true);
  expect(localStorage.getItem(settings.cooldownKey)).toBeNull();
});
