// MkDocs 提供校内实景图文件列表。正文只引用缩小版，点击放大继续使用原件。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';

const folder = fileURLToPath(new URL('../../.cache/place-previews/', import.meta.url));
const sources = JSON.parse(readFileSync(0, 'utf8'));
const width = 960;
const options = { quality: 78, effort: 4 };
const version = JSON.stringify([1, width, options, sharp.versions.sharp, sharp.versions.webp]);
await mkdir(folder, { recursive: true });
sharp.concurrency(1);

async function generate(source, index) {
  const bytes = await readFile(source);
  const id = createHash('sha256').update(version).update(bytes).digest('hex').slice(0, 32);
  const name = id + '.webp';
  const path = join(folder, name);
  const cached = await stat(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (cached?.size > 30) return cached.size < bytes.length ? name : null;
  const image = sharp(bytes, { failOn: 'error', limitInputPixels: 40_000_000 });
  const meta = await image.metadata();
  if (meta.format !== 'webp' || meta.width <= width || meta.pages > 1) return null;
  const output = await image.autoOrient().resize({ width, withoutEnlargement: true }).webp(options).toBuffer();
  // 文件写完后再替换，构建中断不留下可被下次构建复用的半张图。
  const temp = path + '.' + process.pid + '.' + index + '.tmp';
  await writeFile(temp, output);
  await rename(temp, path);
  return output.length < bytes.length ? name : null;
}

const result = new Array(sources.length);
let next = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (next < sources.length) {
    const index = next++;
    result[index] = await generate(sources[index], index);
  }
}));
process.stdout.write(JSON.stringify(result));
