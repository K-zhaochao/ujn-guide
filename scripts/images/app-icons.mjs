// 页头、收藏夹和手机图标都从 config.theme.logo 缩放，保留完整图案和原文件。
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

const [source, output] = process.argv.slice(2);
const image = sharp(source, { failOn: 'error', limitInputPixels: 40_000_000 });
const { width, height } = await image.metadata();
if (width !== height || width < 512) throw new Error('请提供至少 512 像素的方形站标原图');
await mkdir(output, { recursive: true });
for (const size of [64, 128, 180, 192, 512]) {
  await image.clone().resize(size).png({ compressionLevel: 9 })
    .toFile(join(output, 'app-ujn-' + size + '.png'));
}
// 仅在网页中优先使用 WebP，图标和手机安装入口继续提供 PNG。
await image.clone().resize(128).webp({ quality: 92, smartSubsample: true, effort: 5 })
  .toFile(join(output, 'app-ujn-128.webp'));
// Android 自适应图标只保证中间直径 80% 的圆形区域可见。保留校名和外圈。
await image.clone().resize(432).extend({ top: 40, right: 40, bottom: 40, left: 40, background: '#fff' })
  .png({ compressionLevel: 9 }).toFile(join(output, 'app-ujn-maskable.png'));
