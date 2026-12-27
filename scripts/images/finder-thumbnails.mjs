// 从本轮已经校正朝向的实拍预览生成列表小图，只接收内容指纹。
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const root = process.argv[2];
const codes = JSON.parse(readFileSync(0, 'utf8'));
const output = join(root, 'assets/place-thumbs');
if (!Array.isArray(codes) || codes.some(id => !/^[0-9a-f]{32}$/.test(id))) {
  throw new Error('无效的地点预览图编号');
}
await mkdir(output, { recursive: true });
sharp.concurrency(1);
let index = 0;
let bytes = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (index < codes.length) {
    const filename = codes[index++] + '.webp';
    const input = join(root, 'assets/place-previews', filename);
    const data = await sharp(input, { failOn: 'error', limitInputPixels: 40_000_000 })
      .resize(176, 132, { fit: 'cover' }).webp({ quality: 66 }).toBuffer();
    await writeFile(join(output, filename), data);
    bytes += data.length;
  }
}));
console.log('[finder] 生成 ' + codes.length + ' 张实景小图，共 ' + Math.ceil(bytes / 1024) + ' KiB');
