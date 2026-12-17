import { LIMITS, type ImageCrop } from './types';

const BASE64_HEADER = /^data:image\/(?:png|jpe?g|webp|gif|avif|bmp|svg\+xml);base64,/i;
const TEXT_SVG_HEADER = /^data:image\/svg\+xml(?:;charset=[\w-]+)?,/i;

/**
 * Drawizz only accepts pixels that travel inside the board file itself.
 * Remote URLs are rejected so opening a board can never make a network request.
 */
export function isSafeImageSrc(value: string): boolean {
  if (typeof value !== 'string') return false;
  if (value.length < 32 || value.length > LIMITS.maxImageSrc) return false;
  const base64 = BASE64_HEADER.exec(value);
  if (base64) return /^[A-Za-z0-9+/=\r\n]+$/.test(value.slice(base64[0].length));
  // Excalidraw may store hand-made SVGs URL-encoded instead of base64.
  const text = TEXT_SVG_HEADER.exec(value);
  if (text) return !value.slice(text[0].length).includes('\u0000');
  return false;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function base64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * Stand-in pixels for an image whose own pixels never made it into the file.
 * It keeps the original box so drawings made on top of it stay aligned, and it
 * tells the reader what happened instead of leaving an empty hole.
 */
export function missingImageSrc(width: number, height: number, title: string): string {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const label = escapeXml(title.slice(0, 60));
  const fontSize = Math.max(9, Math.min(26, Math.round(Math.min(w, h) / 9)));
  const showText = w >= 72 && h >= 40;
  const text = showText
    ? `<text x="${w / 2}" y="${h / 2 - fontSize * 0.25}" text-anchor="middle" font-family="sans-serif" font-size="${fontSize}" fill="#8b8f94">${label}</text>` +
      `<text x="${w / 2}" y="${h / 2 + fontSize * 1.35}" text-anchor="middle" font-family="sans-serif" font-size="${Math.max(8, Math.round(fontSize * 0.72))}" fill="#9aa0a6">${w} x ${h}</text>`
    : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" fill="#808080" fill-opacity="0.12" stroke="#9aa0a6" stroke-width="2" stroke-dasharray="8 6"/>` +
    text +
    `</svg>`;
  return `data:image/svg+xml;base64,${base64Utf8(svg)}`;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Reads an Excalidraw crop object, dropping malformed values instead of failing the import. */
export function imageCropFrom(value: unknown): ImageCrop | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const x = finiteNumber(raw.x);
  const y = finiteNumber(raw.y);
  const w = finiteNumber(raw.width ?? raw.w);
  const h = finiteNumber(raw.height ?? raw.h);
  const naturalW = finiteNumber(raw.naturalWidth ?? raw.naturalW);
  const naturalH = finiteNumber(raw.naturalHeight ?? raw.naturalH);
  if (x === null || y === null || w === null || h === null) return undefined;
  if (w <= 0 || h <= 0) return undefined;
  if (naturalW === null || naturalH === null || naturalW <= 0 || naturalH <= 0) return undefined;
  return { x, y, w, h, naturalW, naturalH };
}
