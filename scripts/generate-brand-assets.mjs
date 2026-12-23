/**
 * Builds the in-app wordmarks: transparent cut-outs of the brush logo lettering, so the
 * top bar and loading shell can place them on any chrome colour.
 *   public/brand/wordmark-light.png  white lettering → dark chrome
 *   public/brand/wordmark-dark.png   black lettering → light chrome
 *
 * Source of truth: brand/wordmark.png (the DRAWIZZ lettering, alpha-only).
 * Run: node scripts/generate-brand-assets.mjs
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wordmarkSource = path.join(root, 'brand', 'wordmark.png');
const outDir = path.join(root, 'public', 'brand');

/**
 * Wordmark export height in pixels. app.css renders it at 22px, so this keeps it
 * crisp on 3× displays without shipping the original 213px-tall raster.
 */
const WORDMARK_HEIGHT = 66;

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
