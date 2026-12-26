// 只供手动维护素材的 Python 命令调用。转换失败时不覆盖旧图。
import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import sharp from 'sharp';

const [source, target, limit, level, mode] = process.argv.slice(2);
const width = Number(limit);
const quality = Number(level);
if (!Number.isInteger(width) || width < 1 || !Number.isInteger(quality) || quality < 1 || quality > 100) {
  throw new Error('宽度应为正整数，质量应在 1–100 之间。');
}
// 标注完整的校区地图可能超过 14000 像素宽。仅处理项目本地的单帧位图。
const input = sharp(source, { failOn: 'error', limitInputPixels: 300_000_000 });
const meta = await input.metadata();
if (!['jpeg', 'png', 'webp'].includes(meta.format) || meta.pages > 1) {
  throw new Error('仅支持静态 JPEG、PNG 和 WebP 文件。');
}
const { data, info } = await input.autoOrient().resize({ width, withoutEnlargement: true })
  .webp({ quality, effort: 6 }).toBuffer({ resolveWithObject: true });
await mkdir(dirname(target), { recursive: true });
if (mode === 'thumbnail') {
  const tmp = target + '.' + randomUUID() + '.tmp';
  await writeFile(tmp, data, { flag: 'wx' });
  await rename(tmp, target);
} else {
  await writeFile(target, data, { flag: 'wx' });
}
process.stdout.write(JSON.stringify({ before: [meta.width, meta.height], after: [info.width, info.height] }));
