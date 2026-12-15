// Pages 只刷新公开课程目录。网络异常或目录格式变更时沿用仓库里的已核验版本。
import { execFileSync } from 'node:child_process';
import { rename, writeFile } from 'node:fs/promises';
import library from '../../docs/javascripts/library.js';

function snapshot() {
  const url = new URL('/data/campus.json', library.origin);
  // 使用 Ubuntu 构建环境的证书和代理设置。限制下载大小、耗时及重定向。
  const text = execFileSync('curl', [
    '--disable', '--fail', '--silent', '--show-error', '--max-time', '6',
    '--max-filesize', '1048576', '--location', '--max-redirs', '0', url.href,
  ], { encoding: 'utf8', maxBuffer: 1024 * 1024 });
  const courses = library.catalogue(JSON.parse(text));
  return { version: 1, snapshotDate: new Date().toISOString().slice(0, 10), courses };
}

let data;
try {
  data = snapshot();
} catch {
  console.warn('无法刷新课程目录，保留内置备用目录。');
}
if (data) {
  const directory = new URL('../../site/assets/library/', import.meta.url);
  const next = new URL('catalogue.tmp', directory);
  await writeFile(next, JSON.stringify(data) + '\n');
  await rename(next, new URL('catalogue.json', directory));
  console.log('已刷新站内备用目录，共 ' + data.courses.length + ' 门课程。');
}
