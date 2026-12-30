/* 由用户主动安装。只在网络失败时读取已经校验的静态包，不记录浏览历史或 API 响应。 */
'use strict';

const scope = self.registration.scope;
const pack = new URL(self.location.href).searchParams.get('pack');
const cacheName = 'ujn-offline:' + scope + ':' + pack;
let preferCacheUntil = 0;
const fallbackActive = () => preferCacheUntil > Date.now();
const status = () => ({ type: 'ujn-cache-status', active: fallbackActive() });

// 即使设备连着 Wi-Fi，校园网认证或服务器故障也可能阻断访问。
// 当前页面仍能从离线包重开时，让客户端明确标出内容来自已保存的副本。
self.addEventListener('message', event => {
  if (event.data === 'ujn-online') preferCacheUntil = 0;
  if (event.data === 'ujn-cache-status' || event.data === 'ujn-online') event.source?.postMessage(status());
});
async function updateStatus(fallback) {
  const announce = Boolean(preferCacheUntil) !== fallback;
  preferCacheUntil = fallback ? Date.now() + 20000 : 0;
  if (announce) {
    for (const client of await self.clients.matchAll({ type: 'window' })) client.postMessage(status());
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    if (!/^[a-f0-9]{64}-\d+$/.test(pack) || !await caches.match(scope, { cacheName })) {
      throw new Error('没有完整的校园通离线包');
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

function cached(url) {
  // index.html、目录 URL 和 Markdown 中不同的中文转义方式指向相同条目。
  try {
    const path = new URL(url);
    path.pathname = path.pathname.replace(/\/index\.html$/, '/').split('/').map(
      segment => encodeURIComponent(decodeURIComponent(segment))
    ).join('/');
    path.search = '';
    path.hash = '';
    return caches.match(path.href, { cacheName });
  } catch { return undefined; }
}

function unavailable(request) {
  if (request.destination === 'image') {
    return new Response(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 190">' +
      '<style>rect{fill:#eff1ee}path{fill:#84928c}text{fill:#414c47}' +
      '@media(prefers-color-scheme:dark){rect{fill:#222927}path{fill:#93a59d}text{fill:#e2e9e5}}</style>' +
      '<rect width="420" height="190"/><path d="m172 95 24-30 19 20 13-12 21 22z"/>' +
      '<text x="210" y="128" text-anchor="middle" font-size="17">图片需联网查看</text></svg>',
      { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } }
    );
  }
  if (request.mode === 'navigate') {
    // registration.scope 是已编码的 URL，二次编码会破坏含中文的部署前缀。
    const home = scope.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    return new Response(
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<meta name="color-scheme" content="light dark"><title>需要网络 · 济南大学校园通</title><main style="font:16px/1.8 system-ui;max-width:32em;margin:16vh auto;padding:1.4em">' +
      '<h1>这项内容需要联网</h1><p>当前离线包未包含此文件。请联网后刷新，或返回查看已下载的指南。</p>' +
      '<a href="' + home + '">回到校园通首页</a></main></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
  return Response.error();
}

async function respond(request, url) {
  const page = request.mode === 'navigate' || /\/(?:index\.html)?$/.test(url.pathname);
  if (self.navigator.onLine === false) {
    const copy = await cached(url);
    // 窗口与 Service Worker 的联网状态可能不同步，重开页面时也要告知副本状态。
    if (copy && page) await updateStatus(true);
    return copy || unavailable(request);
  }
  // 页面始终尝试拿新内容。站点刚刚断开时，脚本、样式与索引短期复用同版离线资源。
  if (!page && fallbackActive()) {
    const copy = await cached(url);
    if (copy) return copy;
  }
  let timer;
  try {
    const online = fetch(request).catch(() => null);
    // 连接悬而未决时最多等待 4 秒即可看已有副本。没有副本的大图和附件仍可正常慢速下载。
    const response = await Promise.race([online, new Promise(resolve => {
      timer = setTimeout(() => resolve(null), 4000);
    })]);
    if (!response || response.status >= 500) {
      const copy = await cached(url);
      if (copy) {
        await updateStatus(true);
        return copy;
      }
      return response || await online || unavailable(request);
    }
    if (page && response.ok && preferCacheUntil) await updateStatus(false);
    return response;
  } catch {
    return await cached(url) || unavailable(request);
  } finally { clearTimeout(timer); }
}

const publicIndexes = new Set([
  'site-guide/finder.json', 'phone-book/finder.json', 'clubs/finder.json', 'pagefind/pagefind-entry.json',
  'assets/library/catalogue.json', 'green-book/academic/curriculum/programs.json',
  'site-guide/main-campus/library-shelves/rooms.json',
]);

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope) || request.headers.has('Authorization')) return;
  const url = new URL(request.url);
  const path = url.pathname.slice(new URL(scope).pathname.length);
  // 更新包自身、非静态接口和跨站请求始终由浏览器处理。
  if (!path.endsWith('/') && path &&
      !/\.(?:html|js|css|svg|woff2|png|webp|jpg|xml|txt|pagefind|pf_[a-z]+|webmanifest|pdf|docx?)$/i.test(path) &&
      !publicIndexes.has(path)) return;
  event.respondWith(respond(request, url));
});
