/**
 * Rebuilds the Tauri icon master from the modern brand logo.
 *
 * The brush "D" is cut out of its near-black brand plate and placed on a fully
 * transparent canvas, tightly cropped with a small safe padding. Nothing black
 * is shipped behind the mark any more: the OS draws its own tile, shadow or
 * background, and a plate baked into the bitmap just looks like a black square
 * on a light desktop.
 *
 * Source of truth: brand/app-icon.png (the brush "D" on its dark plate).
 * Output: src-tauri/app-icon.png — 1024×1024, transparent, consumed by
 * `tauri icon` for every bundle icon (exe, installer, macOS, iOS, Android).
 *
 * Run:  node scripts/generate-app-icon.mjs
 * Then: npx tauri icon src-tauri/app-icon.png --output src-tauri/icons
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'brand', 'app-icon.png');
const target = path.join(root, 'src-tauri', 'app-icon.png');

const SIZE = 1024;
/** Share of the canvas the mark occupies, leaving an even margin on every side. */
const MARK_FILL = 0.82;

/** Bounding box of the brush mark, ignoring the near-black brand plate. */
async function markBox(file) {
  const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * channels;
      const luma = (data[i] + data[i + 1] + data[i + 2]) / 3;
      if (luma > 70) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error(`no mark found in ${file}`);
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const side = Math.round(Math.max(w, h) * 1.12);
  const cx = minX + w / 2;
  const cy = minY + h / 2;
  const left = Math.min(Math.max(0, Math.round(cx - side / 2)), width - side);
  const top = Math.min(Math.max(0, Math.round(cy - side / 2)), height - side);
  return { left, top, size: side };
}

/** Luminance becomes alpha, so the dark plate disappears and the ink stays. */
async function markCutout(box) {
  const { data, info } = await sharp(source)
    .extract({ left: box.left, top: box.top, width: box.size, height: box.size })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < info.width * info.height; i += 1) {
    const r = data[i * 3] ?? 0;
    const g = data[i * 3 + 1] ?? 0;
    const b = data[i * 3 + 2] ?? 0;
    const luma = (r + g + b) / 3;
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    // The brand plate sits around luma 8; the brush starts above ~40.
    out[i * 4 + 3] = Math.max(0, Math.min(255, Math.round((luma - 20) * 6.375)));
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

const box = await markBox(source);
const cutout = await markCutout(box);

const markSize = Math.round(SIZE * MARK_FILL);
const scaled = await sharp(cutout)
  .resize(markSize, markSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .toBuffer();

await sharp({
  create: {
    width: SIZE,
    height: SIZE,
    channels: 4,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  },
})
  .composite([{ input: scaled, gravity: 'center' }])
  .png({ compressionLevel: 9 })
  .toFile(target);

const meta = await sharp(target).metadata();
const stats = await sharp(target).stats();
console.log(
  `Wrote ${path.relative(root, target)} (${meta.width}x${meta.height}, transparent, ` +
    `alphaMax ${stats.channels[3]?.max}). ` +
    'Run "npx tauri icon src-tauri/app-icon.png --output src-tauri/icons" to refresh bundle icons.',
);
