import { Blob } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { ReadableStream } from 'node:stream/web';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { downloadPackage } from '../../docs/javascripts/offline-pack.js';
import { packManager, size } from '../../docs/javascripts/offline.js';
import { mountOffline } from '../../ui/src/main.js';
import { releaseDetached } from '../../ui/src/runtime.js';

const source = readFileSync('docs/tools/offline.md', 'utf8');
const get = selector => document.querySelector(selector);
const available = { pages: 268, files: 808, download: 1048576, size: 8388608, version: 'a'.repeat(64) };
const local = { ...available, saved: Date.now(), version: 'b'.repeat(64) };
function setup(options = {}, supported = true) {
  const api = {
    installed: vi.fn(async () => null), latest: vi.fn(async () => available),
    install: vi.fn(async () => {}), remove: vi.fn(async () => {}), ...options,
  };
  const manager = packManager(api, () => supported);
  const values = [];
  const observe = () => manager.watch(document.body, value => values.push(value));
  return { api, manager, values, observe, state: () => values.at(-1) };
}
beforeEach(() => {
  vi.stubGlobal('Blob', Blob);
  vi.stubGlobal('confirm', vi.fn(() => false));
});
afterEach(() => {
  document.body.replaceChildren();
  releaseDetached();
  vi.unstubAllGlobals();
});

describe('按实际下载量显示进度', () => {
  const response = (...blocks) => ({ body: new ReadableStream({
    start(controller) {
      blocks.forEach(bytes => controller.enqueue(Uint8Array.from(bytes)));
      controller.close();
    },
  }) });

  it('累计字节数，保留原始数据，兼容无流接口', async () => {
    const { signal } = new AbortController();
    const read = vi.fn();
    const data = await downloadPackage(response([0, 1], [2, 3, 255]), 5, signal, read);
    expect([...new Uint8Array(data)]).toEqual([0, 1, 2, 3, 255]);
    expect(read.mock.calls).toEqual([[2], [5]]);
    expect(await downloadPackage({ arrayBuffer: async () => data }, 5, signal)).toBe(data);
  });

  it('中断、截断和长度超出清单均不进入解压', async () => {
    const controller = new AbortController();
    const { signal } = controller;
    await expect(downloadPackage(response([1, 2]), 3, signal)).rejects.toThrow('不完整');
    await expect(downloadPackage(response([1], [2]), 1, signal)).rejects.toThrow('大小不符');
    await expect(downloadPackage(response([1], [2]), 2, signal, () => controller.abort()))
      .rejects.toMatchObject({ name: 'AbortError' });
    const read = vi.fn();
    await expect(downloadPackage({ arrayBuffer: read }, 2, signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(read).not.toHaveBeenCalled();
  });
});

describe('离线包状态与版本切换', () => {
  it('检查本地和远程版本，不支持时不注册也不读网络', async () => {
    const blocked = setup({}, false);
    blocked.observe();
    expect(blocked.state().phase).toBe('unsupported');
    expect(blocked.api.installed).not.toHaveBeenCalled();
    expect(blocked.api.latest).not.toHaveBeenCalled();
    const { manager, api, state, observe } = setup();
    api.installed.mockRejectedValueOnce(new Error('denied'));
    observe();
    await vi.waitFor(() => expect(state().phase).toBe('blocked'));
    expect(state().canRetry).toBe(true);
    await manager.refresh();
    expect(state()).toMatchObject({ canSave: true, canDelete: false, info: available });
    expect(api.install).not.toHaveBeenCalled();
    api.installed.mockResolvedValue(local);
    api.latest.mockRejectedValueOnce(new Error('offline'));
    await manager.refresh();
    expect(state()).toMatchObject({ canSave: false, canDelete: true, canRetry: true, info: local });
    expect(state().status).toContain('联网后可检查更新');
  });

  it('下载中返回页面复用进度，拦截重复点击，并允许在新面板取消', async () => {
    const { manager, api, state, observe } = setup();
    api.installed.mockResolvedValue(local);
    api.install.mockImplementation((info, signal, save, receive) => new Promise((resolve, reject) => {
      receive(info.download / 2);
      signal.addEventListener('abort', () => reject(signal.reason));
    }));
    const detach = observe();
    await vi.waitFor(() => expect(state().canSave).toBe(true));
    const job = manager.save();
    expect(state()).toMatchObject({ phase: 'download', progress: .5, canCancel: true, canDelete: false, live: 'off' });
    detach();
    observe();
    expect(state().progress).toBe(.5);
    await manager.save();
    await manager.clear();
    expect(api.install).toHaveBeenCalledTimes(1);
    expect(api.latest).toHaveBeenCalledTimes(1);
    manager.cancel();
    await job;
    expect(state()).toMatchObject({ phase: 'ready', local, canSave: true, canDelete: true, live: 'polite' });
    expect(state().status).toContain('已取消');
    expect(api.remove).not.toHaveBeenCalled();
  });

  it('空间不足保留旧版，激活时禁用取消，重新核对下载版本，删除必须确认', async () => {
    const { manager, api, state, observe } = setup();
    api.installed.mockResolvedValue(local);
    api.install.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
    observe();
    await vi.waitFor(() => expect(state().canSave).toBe(true));
    await manager.save();
    expect(state().status).toContain('空间不足');
    expect(state().local).toBe(local);
    api.install.mockImplementation(async (info, signal, progress, received) => {
      received(info.download);
      expect(state().status).toContain('校验');
      progress(.25);
      expect(state()).toMatchObject({ phase: 'saving', progress: .25, canCancel: true, live: 'off' });
      progress(1);
      expect(state().canCancel).toBe(false);
      manager.cancel();
      expect(signal.aborted).toBe(false);
      api.installed.mockResolvedValue({ ...local, version: info.version });
    });
    await manager.save();
    expect(state()).toMatchObject({ current: true, canSave: false, canDelete: true });
    await manager.clear();
    expect(api.remove).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    api.installed.mockResolvedValue(null);
    await manager.clear();
    expect(api.remove).toHaveBeenCalledOnce();
    expect(state().status).toContain('已删除');
    expect(state().canSave).toBe(true);
  });
});

describe('Vue 离线使用和主屏幕图标', () => {
  async function open() {
    document.body.innerHTML = '<div class="ujn-page">' + source + '<h2 id="manual" data-install-guide>添加到主屏幕</h2></div>';
    const host = get('[data-offline]');
    const { api, manager } = setup();
    const app = { status: vi.fn(() => 'manual'), request: vi.fn(async () => 'accepted') };
    expect(await mountOffline(get('.ujn-page'), host, { manager, size }, app)).toBe(true);
    await vi.waitFor(() => expect(get('[data-pack-save]')).not.toBeNull());
    return { host, app, api };
  }

  it('保留原图标，下载离线包和添加图标分开，只有获得浏览器邀请才能按下安装按钮', async () => {
    const { host, app, api } = await open();
    expect(host.dataset.campusComponent).toBe('OfflinePanel');
    expect(get('.offline-intro source[type="image/webp"]').srcset).toContain('/assets/images/app-ujn-128.webp');
    expect(get('.ujn-app-icon').src).toContain('/assets/images/app-ujn-192.png');
    expect(get('.pack-manual').hash).toBe('#manual');
    expect(get('[data-pack-size]').textContent).toContain('268');
    expect(get('[data-install-app]')).toBeNull();
    app.status.mockReturnValue('available');
    host.dispatchEvent(new Event('ujn-install'));
    await nextTick();
    expect(app.request).not.toHaveBeenCalled();
    app.status.mockReturnValue('manual');
    get('[data-install-app]').focus();
    get('[data-install-app]').click();
    get('[data-install-app]').click();
    await nextTick();
    await nextTick();
    expect(app.request).toHaveBeenCalledOnce();
    expect(get('.install-message').textContent).toContain('已确认');
    expect(document.activeElement).toBe(get('.pack-manual'));
    expect(api.install).not.toHaveBeenCalled();
    app.status.mockReturnValue('installed');
    host.dispatchEvent(new Event('ujn-install'));
    await nextTick();
    expect(get('.install-panel').textContent).toContain('已安装');
    expect(get('[data-install-app]')).toBeNull();
  });

  it('下载、取消与重新检查沿用键盘焦点，离开控件后不抢回焦点', async () => {
    const { api, host } = await open();
    api.install.mockImplementation((info, signal) => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason));
    }));
    get('[data-pack-save]').focus();
    get('[data-pack-save]').click();
    await vi.waitFor(() => expect(document.activeElement.matches('[data-pack-cancel]')).toBe(true));
    get('[data-pack-cancel]').click();
    await vi.waitFor(() => expect(document.activeElement.matches('[data-pack-save]')).toBe(true));
    get('[data-pack-save]').click();
    await nextTick();
    get('.pack-manual').focus();
    get('[data-pack-cancel]').click();
    await vi.waitFor(() => expect(host.querySelector('[data-pack-save]')).not.toBeNull());
    expect(document.activeElement).toBe(get('.pack-manual'));
  });

  it('安装邀请失效时回到说明，不影响离线包', async () => {
    const { host, app } = await open();
    app.status.mockReturnValueOnce('available');
    app.request.mockRejectedValueOnce(new Error('expired'));
    host.dispatchEvent(new Event('ujn-install'));
    await nextTick();
    get('[data-install-app]').click();
    await nextTick();
    await nextTick();
    expect(get('.pack-manual').hash).toBe('#manual');
    expect(get('.install-message').textContent).toContain('未能打开');
    expect(get('[data-pack-save]')).not.toBeNull();
  });
});
