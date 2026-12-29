// 栏目封面原图是四宫格。只使用一个象限的页面无需下载其他三个象限。
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const [source, output] = process.argv.slice(2);
await mkdir(output, { recursive: true });
const files = [];
async function save(pipeline, name, width) {
  const filename = name + '.webp';
  await pipeline.resize({ width, withoutEnlargement: true }).webp({ quality: 76, effort: 4 }).toFile(join(output, filename));
  files.push(filename);
}
async function split(file, tiles) {
  const image = sharp(join(source, file + '.webp'), { failOn: 'error', limitInputPixels: 40_000_000 });
  const { width, height } = await image.metadata();
  const w = Math.floor(width / 2), h = Math.floor(height / 2);
  for (const [index, name, limit] of tiles) {
    const left = (index % 2) * w, top = Math.floor(index / 2) * h;
    // 留出拼图接缝，原件和拼图文件仍按原路径发布。
    const area = { left: left + 3, top: top + 3, width: w - 6, height: h - 6 };
    await save(image.clone().extract(area), name, limit);
  }
  return image;
}

await split('handbook', [[0, 'guide', 534], [1, 'rules', 534], [2, 'repair', 252], [3, 'network', 252]]);
const campus = await split('student-life', [[1, 'books', 360]]);
await save(campus, 'student-life-sm', 720);
await save(sharp(join(source, 'library-dusk-sm.webp')), 'study', 440);
process.stdout.write(JSON.stringify(files));
