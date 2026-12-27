/* 校验后逐行解压，不把上百个页面同时保存在 JS 内存中。 */
const scope = new URL('../', import.meta.url).href;
const worker = new URL('campus-sw.js', scope);
const prefix = 'ujn-offline:' + scope + ':';
const metadata = new URL('campus-pack.json', scope).href;
const resource = new URL('campus-pack.bin', scope).href;

export function validPackage(info) {
  return info?.format === 1 && /^[0-9a-f]{64}$/.test(info.version)
    && ['pages', 'files', 'size', 'download'].every(key => Number.isSafeInteger(info[key]) && info[key] > 0)
    && info.files >= info.pages;
}

export function entryOf(line, base, seen) {
  const [path, mime, content] = JSON.parse(line);
  const url = new URL(path, base);
  // 拒绝跨站、绝对路径、重复项和目录穿越。包中只有构建生成的静态资源。
  if (typeof path !== 'string' || url.href !== base + path || url.search || url.hash ||
      typeof content !== 'string' || typeof mime !== 'string' || seen.has(url.href)) {
    throw new Error('离线包条目无效');
  }
  const binary = !mime.endsWith('; charset=utf-8');
  const body = binary ? Uint8Array.from(atob(content), value => value.charCodeAt(0)) : content;
  seen.add(url.href);
  return { url: url.href, body, mime };
}

async function fetchFile(url, signal) {
  const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal });
  if (!response.ok) throw new Error('暂时无法获取离线包');
  return response;
}

export async function latest() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetchFile(metadata, controller.signal);
    const info = await response.json();
    if (!validPackage(info)) throw new Error('离线包版本信息无效');
    return info;
  } finally { clearTimeout(timer); }
}

async function registered() {
  const reg = await navigator.serviceWorker.getRegistration(scope);
  if (!reg || reg.scope !== scope) return null;
  for (const script of [reg.installing, reg.waiting, reg.active]) {
    if (script && new URL(script.scriptURL).pathname !== worker.pathname) {
      throw new Error('当前范围内已有其他离线应用');
    }
  }
  return reg;
}

export async function installed() {
  const reg = await registered();
  if (!reg?.active) return;
  const id = new URL(reg.active.scriptURL).searchParams.get('pack');
  const response = await caches.match(metadata, { cacheName: prefix + id });
  const info = response && await response.json();
  if (validPackage(info) && info.version + '-' + info.saved === id) return info;
}

async function unpack(payload, info, cache, signal, progress) {
  const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const seen = new Set();
  let line = '';
  let bytes = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      line += decoder.decode(value, { stream: true });
      let end;
      while ((end = line.indexOf('\n')) >= 0) {
        signal.throwIfAborted();
        const { url, body, mime } = entryOf(line.slice(0, end), scope, seen);
        line = line.slice(end + 1);
        bytes += typeof body === 'string' ? new Blob([body]).size : body.byteLength;
        if (bytes > info.size || seen.size > info.files) throw new Error('离线包数据不完整');
        await cache.put(url, new Response(body, { headers: { 'Content-Type': mime } }));
        if (seen.size % 8 === 0 && seen.size < info.files) progress(seen.size / info.files);
      }
    }
    if (line + decoder.decode() || seen.size !== info.files || bytes !== info.size || !seen.has(scope)) {
      throw new Error('离线包数据不完整');
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

async function activate(id) {
  const url = new URL(worker);
  url.searchParams.set('pack', id);
  const reg = await navigator.serviceWorker.register(url, { scope, updateViaCache: 'none' });
  const script = [reg.installing, reg.waiting, reg.active].find(item => item?.scriptURL === url.href);
  if (!script) throw new Error('当前浏览器无法启用离线包');
  if (script.state !== 'activated') {
    await new Promise((resolve, reject) => {
      function changed() {
        if (!['activated', 'redundant'].includes(script.state)) return;
        script.removeEventListener('statechange', changed);
        if (script.state === 'activated') resolve();
        else reject(new Error('当前浏览器无法启用离线包'));
      }
      script.addEventListener('statechange', changed);
      changed();
    });
  }
}

async function clean(keep) {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== keep).map(key => caches.delete(key)));
}

function exclusive(task) {
  // 多标签页之间串行更新。旧版浏览器由按钮状态防止本页重复点击。
  if (!navigator.locks) return task();
  return navigator.locks.request(prefix, { ifAvailable: true }, lock => {
    if (!lock) throw new Error('请等待另一个标签页完成操作');
    return task();
  });
}

// 在校验和解压之前显示真实的网络进度。版本切换导致文件大小变化时直接中止。
export async function downloadPackage(response, expected, signal, progress) {
  signal.throwIfAborted();
  if (!response.body?.getReader) {
    const data = await response.arrayBuffer();
    signal.throwIfAborted();
    if (data.byteLength !== expected) throw new Error('离线包大小不符');
    progress?.(data.byteLength);
    return data;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  let percent = -1;
  try {
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      received += value.byteLength;
      if (received > expected) throw new Error('离线包大小不符');
      chunks.push(value);
      const next = Math.floor(received / expected * 100);
      if (percent !== next) {
        percent = next;
        progress?.(received);
      }
    }
    if (received !== expected) throw new Error('离线包下载不完整');
    return await new Blob(chunks).arrayBuffer();
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export function install(info, signal, progress, received) {
  return exclusive(async () => {
    await registered();
    const response = await fetchFile(resource, signal);
    const payload = await downloadPackage(response, info.download, signal, received);
    signal.throwIfAborted();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', payload));
    const version = Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
    if (version !== info.version || payload.byteLength !== info.download) {
      throw new Error('版本已更新或文件不完整，请重新检查');
    }
    signal.throwIfAborted();
    const saved = Date.now();
    const id = info.version + '-' + saved;
    const name = prefix + id;
    const cache = await caches.open(name);
    try {
      progress(0);
      await unpack(payload, info, cache, signal, progress);
      await cache.put(metadata, new Response(JSON.stringify({ ...info, saved }), {
        headers: { 'Content-Type': 'application/json' },
      }));
      signal.throwIfAborted();
      progress(1);
      // 在数据全部写入后才交给新版本接管。取消或失败时上一份资料仍然可读。
      await activate(id);
    } catch (error) {
      await caches.delete(name);
      throw error;
    }
    await clean(name);
  });
}

export function remove() {
  return exclusive(async () => {
    const reg = await registered();
    if (reg) await reg.unregister();
    await clean();
  });
}
