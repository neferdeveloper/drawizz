/**
 * Builds every in-app brand asset from one source of truth.
 *
 * Icons — two opaque TopBar tiles, named by mark polarity, not by theme:
 *   public/brand/icon-light.png  light brush mark on the dark plate  → dark chrome
 *   public/brand/icon-dark.png   dark brush mark on the light plate  → light chrome
 * Both are fully opaque (alpha 255 everywhere) and square, so the browser never
 * composites them against the chrome colour. Rounded corners come from
 * `border-radius` on `.brand-logo` in app.css, not from the bitmap.
 *
 * Wordmarks — transparent cut-outs of the brush logo lettering, deliberately
 * kept transparent so the loading shell can place them on any chrome colour:
 *   public/brand/wordmark-light.png  white lettering → dark chrome
 *   public/brand/wordmark-dark.png   black lettering → light chrome
 * Naming follows the lettering colour, matching the icons' convention.
 *
 * Sources of truth: brand/app-icon.png (the brush "D") and brand/wordmark.png
 * (the DRAWIZZ lettering, alpha-only). Run: node scripts/generate-brand-assets.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const brand = path.join(root, 'brand', 'app-icon.png');
const wordmarkSource = path.join(root, 'brand', 'wordmark.png');
const outDir = path.join(root, 'public', 'brand');

const SIZE = 256;
/** How much of the tile the mark fills. */
const MARK_FILL = 0.78;
/**
 * Wordmark export height in pixels. app.css renders it at 22px, so this keeps it
 * crisp on 3× displays without shipping the original 213px-tall raster.
 */
const WORDMARK_HEIGHT = 66;

const PLATES = {
  'icon-light': { plate: '#0e0f12', mark: '#f3f2ef' },
  'icon-dark': { plate: '#f7f5f1', mark: '#14161b' },
};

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

/** Alpha-only mask of the mark: luminance becomes alpha, the plate is keyed out. */
async function markMask(box) {
  const { data, info } = await sharp(brand)
    .extract({ left: box.left, top: box.top, width: box.size, height: box.size })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < info.width * info.height; i += 1) {
    const luma = (data[i * 3] + data[i * 3 + 1] + data[i * 3 + 2]) / 3;
    // The brand plate sits around luma 8; the brush starts above ~40.
    out[i * 4 + 3] = Math.max(0, Math.min(255, Math.round((luma - 22) * 5.6)));
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

/** Paints the mask in a solid colour, keeping its alpha. */
async function tintedMark(mask, colour, size) {
  const scaled = await sharp(mask).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
  const solid = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="${colour}"/></svg>`,
  );
  return sharp(solid).composite([{ input: scaled, blend: 'dest-in' }]).png().toBuffer();
}

const box = await markBox(brand);
const mask = await markMask(box);
const markSize = Math.round(SIZE * MARK_FILL);

for (const [name, { plate, mark }] of Object.entries(PLATES)) {
  const canvas = await sharp({
    create: { width: SIZE, height: SIZE, channels: 4, background: plate },
  })
    .composite([{ input: await tintedMark(mask, mark, markSize), gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toBuffer();

  // Guarantee full opacity: the browser must never blend this against the chrome.
  const { data, info } = await sharp(canvas).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  const file = path.join(outDir, `${name}.png`);
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toFile(file);

  const meta = await sharp(file).metadata();
  console.log(
    `Wrote ${path.relative(root, file)} (${meta.width}x${meta.height}, opaque, ` +
      `plate ${plate}, mark ${mark}).`,
  );
}

/* ---- wordmark: alpha-only source, tinted per chrome ---- */

/** The DRAWIZZ lettering is stored as alpha only; give it a solid colour. */
async function wordmark(colour) {
  const alpha = await sharp(wordmarkSource)
    .ensureAlpha()
    .resize({ height: WORDMARK_HEIGHT, fit: 'inside', withoutEnlargement: false })
    .toBuffer();
  const info = await sharp(alpha).metadata();
  const solid = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}">` +
      `<rect width="${info.width}" height="${info.height}" fill="${colour}"/></svg>`,
  );
  return sharp(solid).composite([{ input: alpha, blend: 'dest-in' }]).png({ compressionLevel: 9 }).toBuffer();
}

/** Trim transparent padding so the lettering sits flush in its box. */
async function trimmedWordmark(colour) {
  const tinted = await wordmark(colour);
  return sharp(tinted).trim({ threshold: 1 }).png({ compressionLevel: 9 }).toBuffer();
}

const WORDMARKS = {
  'wordmark-light': { colour: '#f3f2ef', chrome: 'dark chrome' },
  'wordmark-dark': { colour: '#14161b', chrome: 'light chrome' },
};

for (const [name, { colour, chrome }] of Object.entries(WORDMARKS)) {
  const buffer = await trimmedWordmark(colour);
  const file = path.join(outDir, `${name}.png`);
  await sharp(buffer).toFile(file);
  const meta = await sharp(file).metadata();
  const stats = await sharp(file).stats();
  console.log(
    `Wrote ${path.relative(root, file)} (${meta.width}x${meta.height}, ` +
      `transparent, lettering ${colour} for ${chrome}, alphaMax ${stats.channels[3]?.max}).`,
  );
}
