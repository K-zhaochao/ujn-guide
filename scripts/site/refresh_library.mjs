// Pages 只刷新公开课程目录。网络异常或目录格式变更时沿用仓库里的已核验版本。
import { execFileSync } from 'node:child_process';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import library from '../../docs/javascripts/library.js';

function snapshot(origin) {
  const url = new URL('/data/campus.json', library.origin);
  // 同一次 GET 同时检查浏览器能否读取目录。只保留白名单字段，不把响应头写进页面。
  const text = execFileSync('curl', [
    '--disable', '--fail', '--silent', '--show-error', '--max-time', '6',
    ...(origin ? ['--header', 'Origin: ' + origin] : []),
    '--write-out', '\n%header{access-control-allow-origin}',
    '--max-filesize', '1048576', '--location', '--max-redirs', '0', url.href,
  ], { encoding: 'utf8', maxBuffer: 1024 * 1024 });
  const split = text.lastIndexOf('\n');
  const allowed = text.slice(split + 1).trim();
  const courses = library.catalogue(JSON.parse(text.slice(0, split)));
  return {
    source: !origin || allowed === '*' || allowed === origin ? 'live' : 'snapshot',
    catalogue: { version: 1, snapshotDate: new Date().toISOString().slice(0, 10), courses },
  };
}

const page = new URL('../../site/tools/library/index.html', import.meta.url);
const html = await readFile(page, 'utf8');
let data;
try {
  // 采用构建成品中的规范地址，兼容自定义域名与 GitHub Pages 项目子路径。
  const canonical = JSDOM.fragment(html).querySelector('link[rel="canonical"]')?.href;
  data = snapshot(URL.canParse(canonical) ? new URL(canonical).origin : '');
} catch {
  console.warn('无法刷新课程目录，保留内置备用目录。');
}
if (data) {
  const directory = new URL('../../site/assets/library/', import.meta.url);
  const next = new URL('catalogue.tmp', directory);
  await writeFile(next, JSON.stringify(data.catalogue) + '\n');
  await rename(next, new URL('catalogue.json', directory));
  const updated = html.replace(/data-ujn-library="(?:live|snapshot)"/, 'data-ujn-library="' + data.source + '"');
  if (updated !== html) await writeFile(page, updated);
  const preferred = data.source === 'snapshot' ? '站内目录' : '实时目录';
  console.log('已同步 ' + data.catalogue.courses.length + ' 门课程，优先读取' + preferred + '。');
}
