import { installed, latest, install, remove } from './offline-pack.js?v=20261226-1';

const mb = bytes => (bytes / 1024 ** 2).toFixed(1) + ' MiB';
const day = stamp => new Date(stamp).toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });

export async function mount(root) {
  if (!root?.isConnected || root.dataset.mounted) return;
  root.dataset.mounted = 'true';
  const node = id => root.querySelector('[data-pack-' + id + ']');
  const status = node('status');
  const progress = node('progress');
  const save = node('save'), cancel = node('cancel'), retry = node('retry'), clear = node('remove');
  const supported = window.isSecureContext && 'serviceWorker' in navigator && 'caches' in window &&
    'DecompressionStream' in window && 'subtle' in crypto && 'throwIfAborted' in AbortSignal.prototype;
  if (!supported) {
    status.textContent = '当前环境无法保存离线包，请使用新版浏览器，通过 HTTPS 打开校园通。';
    return;
  }

  let available, local, busy, controller;
  function start(message) {
    busy = true;
    status.textContent = message;
    save.hidden = cancel.hidden = clear.hidden = retry.hidden = true;
  }

  async function refresh(message) {
    start('正在检查离线资料…');
    progress.hidden = true;
    const [storage, network] = await Promise.allSettled([installed(), navigator.onLine === false ? null : latest()]);
    busy = false;
    if (storage.status === 'rejected') {
      status.textContent = '无法使用离线存储，请检查浏览器的站点权限或退出无痕模式。';
      retry.hidden = false;
      return;
    }
    local = storage.value;
    available = network.value;
    const info = available || local;
    if (info) {
      node('size').textContent = info.pages + ' 页 · 下载 ' + mb(info.download) + ' · 解压后约 ' + mb(info.size);
    }
    const upToDate = local && available?.version === local.version;
    save.hidden = !available || Boolean(upToDate);
    save.textContent = local ? '更新离线包' : '下载离线包';
    clear.hidden = !local;
    retry.hidden = Boolean(available) && !local && !message;
    retry.textContent = available ? '检查更新' : '重新检查';
    let summary = local ? '已保存于 ' + day(local.saved) + '。' : '';
    if (!available) summary += local ? '离线内容可用，联网后可检查更新。' : '暂时无法获取离线包，请联网后重试。';
    else if (upToDate) summary += '当前离线包已是最新。';
    else summary += local ? '有新版可下载，更新期间仍可使用旧版。' : '首次下载请保持联网，完成后可断网打开校园通。';
    status.textContent = message || summary;
  }

  retry.addEventListener('click', () => refresh());
  cancel.addEventListener('click', () => controller?.abort());
  save.addEventListener('click', async () => {
    if (busy || !available) return;
    start('正在下载并校验离线包，请保持此页面打开。');
    controller = new AbortController();
    progress.hidden = cancel.hidden = false;
    progress.removeAttribute('value');
    let message;
    try {
      await install(available, controller.signal, ratio => {
        progress.value = ratio;
        if (ratio === 1) {
          cancel.hidden = true;
          status.textContent = '正在启用离线访问…';
        } else {
          status.textContent = '正在保存到此设备 · ' + Math.floor(ratio * 100) + '%';
        }
      });
    } catch (error) {
      message = error.name === 'AbortError' ? '已取消，原有资料未改动。'
        : error.name === 'QuotaExceededError' ? '设备空间不足，请释放存储空间后重试。'
        : '保存未完成。请检查网络和存储权限，重新检查后再试。';
    }
    controller = null;
    await refresh(message);
  });
  clear.addEventListener('click', async () => {
    if (busy || !local || !confirm('删除此浏览器的离线包？课表、清单和收藏会保留。')) return;
    start('正在移除离线包…');
    try {
      await remove();
      await refresh('已删除离线包。下次打开校园通需要联网。');
    } catch {
      await refresh('删除未完成，请关闭其他校园通页面后重试。');
    }
  });
  root.addEventListener('ujn-network', () => { if (!busy) refresh(); });
  await refresh();
}

for (const event of ['online', 'offline']) {
  window.addEventListener(event, () => document.querySelector('[data-offline]')?.dispatchEvent(new Event('ujn-network')));
}
