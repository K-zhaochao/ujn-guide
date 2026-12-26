// 忽略透明通道，与原来的 RGB 亮度差阈值保持一致。
import sharp from 'sharp';

const [a, b] = await Promise.all(process.argv.slice(2).map(path =>
  sharp(path).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true })));
const size = image => [image.info.width, image.info.height];
const same = a.info.width === b.info.width && a.info.height === b.info.height;
let changed = 0;
if (same) {
  const diff = i => Math.abs(a.data[i] - b.data[i]);
  for (let i = 0; i < a.data.length; i += 3) {
    const brightness = (19595 * diff(i) + 38470 * diff(i + 1) + 7471 * diff(i + 2) + 32768) >> 16;
    if (brightness > 8) changed++;
  }
}
process.stdout.write(JSON.stringify([size(a), size(b), changed]));
