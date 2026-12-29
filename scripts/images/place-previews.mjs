// 只处理 MkDocs 明确列出的实拍，保留原件供灯箱和下载。每个尺寸都从原件独立生成。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import sharp from 'sharp';

const folder = fileURLToPath(new URL('../../.cache/place-previews/', import.meta.url));
const sources = JSON.parse(readFileSync(0, 'utf8'));
const sizes = [
  { width: 400, quality: 72 },
  { width: 720, quality: 74 },
  { width: 960, quality: 76 },
];
const version = JSON.stringify([2, sharp.versions.sharp, sharp.versions.vips, sharp.versions.webp]);
await mkdir(folder, { recursive: true });
sharp.concurrency(1);

async function generate(source, index) {
  const bytes = await readFile(source);
  const image = sharp(bytes, { failOn: 'error', limitInputPixels: 40_000_000 });
  const meta = await image.metadata();
  if (meta.format !== 'webp' || meta.pages > 1) return [];
  const digest = createHash('sha256').update(version).update(bytes);
  const results = [];
  // 校区总图含楼名和图例，窄屏上也保留足够的采样精度。六张楼层图直接使用原件。
  const plan = source.endsWith('校区地图.webp');
  for (const { width, quality } of plan ? [{ width: 960, quality: 86 }] : sizes) {
    const resize = { width, height: 1600, fit: 'inside', withoutEnlargement: true };
    const options = { quality, effort: 4 };
    if (plan) options.smartSubsample = true;
    if (meta.autoOrient.width <= width && meta.autoOrient.height <= resize.height) break;
    const id = digest.copy().update(JSON.stringify([resize, options])).digest('hex').slice(0, 32);
    const name = id + '.webp';
    const path = join(folder, name);
    const cached = await stat(path).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
    let length = cached?.size || 0;
    if (length <= 30) {
      const output = await image.clone().autoOrient().resize(resize).webp(options).toBuffer();
      // 写入中断或并发构建都不会让下次读取到半张图。
      const temp = path + '.' + process.pid + '.' + index + '.tmp';
      await writeFile(temp, output);
      await rename(temp, path);
      length = output.length;
    }
    if (length < bytes.length) results.push(name);
    // 长图已经受到高度限制，后续宽度会重复这个尺寸。
    if (meta.autoOrient.height * width >= resize.height * meta.autoOrient.width) break;
  }
  return results;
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
