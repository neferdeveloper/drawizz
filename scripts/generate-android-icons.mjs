/**
 * Builds the Android launcher icon set from the modern brand logo.
 *
 * Sources
 *   brand/app-icon.png   – the brush "D" mark on its dark rounded plate (1254²)
 *
 * Outputs (in both src-tauri/icons/android and the generated Gradle project)
 *   mipmap-<density>/ic_launcher.png           legacy square tile (plate edge to edge)
 *   mipmap-<density>/ic_launcher_round.png     legacy circular tile
 *   mipmap-<density>/ic_launcher_foreground.png adaptive foreground, mark inside the
 *                                              66dp safe zone of a 108dp canvas
 *   values/ic_launcher_background.xml          adaptive background colour (plate colour)
 *
 * Run: node scripts/generate-android-icons.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const brand = path.join(root, 'brand', 'app-icon.png');

/** Plate colour of the brand mark; also the adaptive-icon background. */
const PLATE = '#0e0f12';
/** Corner radius of the legacy square tile, as a fraction of its size. */
const RADIUS = 0.225;
/** Android adaptive icons: artwork must sit inside the middle 66 of 108 units. */
const SAFE = 66 / 108;
/** How much of the safe zone the mark itself fills. */
const MARK_FILL = 0.86;

const DENSITIES = /** @type {const} */ [
  ['mdpi', 1],
  ['hdpi', 1.5],
  ['xhdpi', 2],
  ['xxhdpi', 3],
  ['xxxhdpi', 4],
];

/** Bounding box of the visible mark (ignores the dark plate). */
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
      if (luma > 60) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return { left: 0, top: 0, size: Math.min(width, height) };
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const size = Math.round(Math.max(w, h) * 1.08);
  const cx = minX + w / 2;
  const cy = minY + h / 2;
  const left = Math.max(0, Math.round(cx - size / 2));
  const top = Math.max(0, Math.round(cy - size / 2));
  return { left, top, size: Math.min(size, width - left, height - top) };
}

const box = await markBox(brand);
const markSquare = await sharp(brand)
  .extract({ left: box.left, top: box.top, width: box.size, height: box.size })
  .png()
  .toBuffer();

/**
 * The brand art sits on a near-black plate. For the adaptive foreground the plate
 * has to go, otherwise a dark square shows inside the launcher mask. Luminance
 * becomes alpha, which keeps the brush strokes crisp against any background.
 */
async function markOnTransparent() {
  const { data, info } = await sharp(markSquare).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 4);
  for (let i = 0; i < info.width * info.height; i += 1) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const luma = (r + g + b) / 3;
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = Math.max(0, Math.min(255, Math.round((luma - 20) * 6.375)));
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
}

const markCutout = await markOnTransparent();

/** Legacy tile: rounded plate, edge to edge. */
async function squareTile(size) {
  const plate = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<rect width="${size}" height="${size}" rx="${Math.round(size * RADIUS)}" ry="${Math.round(
        size * RADIUS,
      )}" fill="${PLATE}"/></svg>`,
  );
  return sharp(brand)
    .resize(size, size, { fit: 'cover', position: 'center' })
    .composite([{ input: plate, blend: 'dest-in' }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** Legacy round tile. */
async function roundTile(size) {
  const circle = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">` +
      `<circle cx="${size / 2}" cy="${size / 2}" r="${size / 2}" fill="#fff"/></svg>`,
  );
  return sharp(brand)
    .resize(size, size, { fit: 'cover', position: 'center' })
    .composite([{ input: circle, blend: 'dest-in' }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** Adaptive foreground: transparent 108dp canvas with the mark in the safe zone. */
async function foreground(size) {
  const mark = Math.round(size * SAFE * MARK_FILL);
  const scaled = await sharp(markCutout)
    .resize(mark, mark, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();
  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([{ input: scaled, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

const backgroundXml =
  '<?xml version="1.0" encoding="utf-8"?>\n' +
  '<resources>\n' +
  `  <color name="ic_launcher_background">${PLATE.toUpperCase()}</color>\n` +
  '</resources>\n';

const targets = [
  path.join(root, 'src-tauri', 'icons', 'android'),
  path.join(root, 'src-tauri', 'gen', 'android', 'app', 'src', 'main', 'res'),
];

for (const base of targets) {
  for (const [density, scale] of DENSITIES) {
    const dir = path.join(base, `mipmap-${density}`);
    await mkdir(dir, { recursive: true });
    const legacy = Math.round(48 * scale);
    const adaptive = Math.round(108 * scale);
    await sharp(await squareTile(legacy)).toFile(path.join(dir, 'ic_launcher.png'));
    await sharp(await roundTile(legacy)).toFile(path.join(dir, 'ic_launcher_round.png'));
    await sharp(await foreground(adaptive)).toFile(path.join(dir, 'ic_launcher_foreground.png'));
  }
  const valuesDir = path.join(base, 'values');
  await mkdir(valuesDir, { recursive: true });
  await writeFile(path.join(valuesDir, 'ic_launcher_background.xml'), backgroundXml, 'utf8');
}

// PWA maskable icon: full-bleed plate (no transparency) with the mark in the middle 60%.
const maskable = await sharp({
  create: { width: 512, height: 512, channels: 4, background: PLATE },
})
  .composite([
    {
      input: await sharp(markCutout).resize(300, 300, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer(),
      gravity: 'center',
    },
  ])
  .png({ compressionLevel: 9 })
  .toBuffer();
await mkdir(path.join(root, 'public', 'icons'), { recursive: true });
await sharp(maskable).toFile(path.join(root, 'public', 'icons', 'maskable-512.png'));

// Desktop/PWA brand tile kept in sync with the modern logo (icon.png + favicons).
// Those are refreshed by scripts/generate-app-icon.mjs; here we only report the source.

console.log(
  `Android icons regenerated from ${path.relative(root, brand)} ` +
    `(mark box ${box.left},${box.top} ${box.size}px, plate ${PLATE}).`,
);
