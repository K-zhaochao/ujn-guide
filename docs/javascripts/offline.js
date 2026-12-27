import * as pack from './offline-pack.js?v=20261227-2';

export const size = bytes => (bytes / 1024 ** 2).toFixed(1) + '\u00a0MiB';
const day = stamp => new Date(stamp).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
function supported() {
  return Boolean(window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window &&
    'DecompressionStream' in window && window.crypto?.subtle && window.AbortSignal?.prototype.throwIfAborted);
}

function summary(local, available) {
  let text = local ? day(local.saved) + ' 已保存。' : '';
  if (!available) text += local ? '离线内容可用，联网后可检查更新。' : '暂时无法获取离线包，请联网后重试。';
  else if (!local) text += '首次下载需联网，保存后可离线使用。';
  else if (local.version === available.version) text += '可离线使用。';
  else text += '有新版可下载，更新期间仍可使用旧版。';
  return text;
}

// 下载、校验和切换版本属于同一个操作。站内即时导航离开再回来时可继续查看和取消。
export function packManager(api = pack, canUse = supported) {
  const subscribers = new Set();
  let state = { phase: 'idle', status: '正在检查离线资料…' };
  let controller;

  function update(phase, status, details = {}) {
    state = { phase, status, local: state.local, available: state.available, ...details };
    const { local, available } = state;
    state.info = available || local;
    state.current = Boolean(local && local.version === available?.version);
    state.canSave = phase === 'ready' && Boolean(available) && !state.current;
    state.canDelete = phase === 'ready' && Boolean(local);
    state.canRetry = phase === 'blocked' || phase === 'ready' && (!available || Boolean(local));
    state.canCancel = Boolean(controller && !controller.signal.aborted && ['download', 'saving'].includes(phase));
    // 保留可查询的原生进度条，避免每次更新百分比都打断读屏。
    state.live = state.canCancel && state.progress != null && state.progress < 1 ? 'off' : 'polite';
    for (const render of subscribers) render(state);
  }

  function watch(root, callback) {
    function render(value) {
      if (root.isConnected) callback(value);
      else subscribers.delete(render);
    }
    subscribers.add(render);
    render(state);
    refresh();
    return () => subscribers.delete(render);
  }

  async function check(message) {
    if (!canUse()) {
      update('unsupported', '当前环境无法保存离线包，请使用新版浏览器，通过 HTTPS 打开校园通。');
      return;
    }
    update('checking', '正在检查离线资料…');
    const [storage, network] = await Promise.allSettled([api.installed(), navigator.onLine === false ? null : api.latest()]);
    if (storage.status === 'rejected') {
      update('blocked', '无法使用离线存储，请检查浏览器的站点权限或退出无痕模式。');
      return;
    }
    const local = storage.value, available = network.value;
    update('ready', message || summary(local, available), { local, available });
  }

  function refresh() {
    if (['idle', 'ready', 'blocked', 'unsupported'].includes(state.phase)) return check();
  }

  async function save() {
    if (!state.canSave) return;
    const info = state.available;
    controller = new AbortController();
    const { signal } = controller;
    update('download', '正在下载离线包，请保持此页面打开。');
    let message;
    try {
      await api.install(info, signal, ratio => {
        if (signal.aborted) return;
        if (ratio === 1) update('activating', '正在启用离线访问…', { progress: 1 });
        else update('saving', '正在保存到此设备 · ' + Math.floor(ratio * 100) + '%', { progress: ratio });
      }, received => {
        if (signal.aborted) return;
        const ratio = received / info.download;
        if (ratio === 1) update('download', '下载完成，正在校验离线包…', { progress: 1 });
        else update('download', '正在下载 · ' + size(received) + ' / ' + size(info.download), { progress: ratio });
      });
    } catch (error) {
      if (error.name === 'AbortError') {
        update('ready', '已取消，原有资料未改动。');
        return;
      }
      message = error.name === 'QuotaExceededError' ? '设备空间不足，请释放存储空间后重试。'
        : '保存未完成。请检查网络和存储权限，重新检查后再试。';
    } finally { controller = null; }
    await check(message);
  }

  function cancel() {
    if (!state.canCancel) return;
    controller.abort();
    update('cancelling', '正在取消下载…');
  }

  async function clear() {
    if (!state.canDelete || !confirm('删除此浏览器的离线包？课表、清单和收藏会保留。')) return;
    update('removing', '正在移除离线包…');
    let message;
    try {
      await api.remove();
      message = '已删除离线包。下次打开校园通需要联网。';
    } catch {
      message = '删除未完成，请关闭其他校园通页面后重试。';
    }
    await check(message);
  }

  return { watch, refresh, save, cancel, clear };
}

export const manager = packManager();

// 未能加载 Vue 时继续使用原始页面上的进度条和按钮。
export function mount(root) {
  if (!root?.isConnected || root.dataset.mounted) return;
  root.dataset.mounted = 'true';
  const node = id => root.querySelector('[data-pack-' + id + ']');
  const progress = node('progress');
  const save = node('save'), cancel = node('cancel'), retry = node('retry'), clear = node('remove');
  save.addEventListener('click', manager.save);
  retry.addEventListener('click', manager.refresh);
  cancel.addEventListener('click', manager.cancel);
  clear.addEventListener('click', manager.clear);
  manager.watch(root, state => {
    const { info } = state;
    if (info) node('size').textContent = info.pages + ' 页 · 下载 ' + size(info.download) + ' · 解压后约 ' + size(info.size);
    node('status').setAttribute('aria-live', state.live || 'polite');
    node('status').textContent = state.status;
    progress.hidden = !state.canCancel && state.phase !== 'activating';
    if (state.progress == null) progress.removeAttribute('value');
    else progress.value = state.progress;
    save.hidden = !state.canSave;
    save.textContent = state.local ? '更新离线包' : '下载离线包';
    cancel.hidden = !state.canCancel;
    clear.hidden = !state.canDelete;
    retry.hidden = !state.canRetry;
    retry.textContent = state.available ? '检查更新' : '重新检查';
  });
}

for (const event of ['online', 'offline']) {
  window.addEventListener(event, () => {
    if (document.querySelector('[data-offline][data-mounted]')) manager.refresh();
  });
}
