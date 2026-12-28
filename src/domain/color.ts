const NAMED_COLORS = new Set([
  'transparent',
  'none',
  'white',
  'black',
  'red',
  'green',
  'blue',
  'gray',
  'grey',
  'orange',
  'yellow',
  'purple',
  'pink',
  'brown',
  'cyan',
  'magenta',
  'navy',
  'teal',
  'olive',
  'maroon',
  'silver',
  'lime',
  'aqua',
  'fuchsia',
]);

export function isSafeColor(value: string): boolean {
  const v = value.trim();
  if (v.length === 0 || v.length > 64) return false;
  if (NAMED_COLORS.has(v.toLowerCase())) return true;
  if (/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) return true;
  if (/^rgba?\(\s*[\d.%\s,]+\)$/i.test(v)) return true;
  if (/^hsla?\(\s*[\d.%\s,deg]+\)$/i.test(v)) return true;
  return false;
}

/** Perceived luminance (0-1) for hex colors, or null when the color is not parseable. */
export function hexLuminance(value: string): number | null {
  const match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
  if (!match) return null;
  let hex = match[1]!;
  if (hex.length === 3 || hex.length === 4) {
    hex = hex
      .slice(0, 3)
      .split('')
      .map((c) => c + c)
      .join('');
  } else {
    hex = hex.slice(0, 6);
  }
  const r = parseInt(hex.slice(0, 2), 16) / 255;
  const g = parseInt(hex.slice(2, 4), 16) / 255;
  const b = parseInt(hex.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function parseHex(value: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
  if (!match) return null;
  let hex = match[1]!;
  if (hex.length === 3 || hex.length === 4) {
    hex = hex
      .slice(0, 3)
      .split('')
      .map((c) => c + c)
      .join('');
  } else {
    hex = hex.slice(0, 6);
  }
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

/** Blends a hex color toward black or white, keeping its hue. Returns the input when unparseable. */
export function shadeColor(value: string, target: 'black' | 'white', amount: number): string {
  const rgb = parseHex(value);
  if (!rgb) return value;
  const t = target === 'black' ? 0 : 255;
  const ratio = Math.min(1, Math.max(0, amount));
  const mixed = rgb.map((channel) => Math.round(channel + (t - channel) * ratio));
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** WCAG contrast ratio (1-21) between two hex colors, or null when either is unparseable. */
export function contrastRatio(a: string, b: string): number | null {
  const toLinear = (channel: number) =>
    channel <= 0.03928 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
  const luminance = (value: string): number | null => {
    const rgb = parseHex(value);
    if (!rgb) return null;
    const [r, g, bl] = rgb.map((c) => toLinear(c / 255)) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const la = luminance(a);
  const lb = luminance(b);
  if (la === null || lb === null) return null;
  const l1 = Math.max(la, lb);
  const l2 = Math.min(la, lb);
  return (l1 + 0.05) / (l2 + 0.05);
}

/**
 * Reads an `rgb()` / `rgba()` string into channels plus alpha, or null.
 * Only the notation Drawizz writes itself is accepted.
 */
export function parseRgba(value: string): { r: number; g: number; b: number; a: number } | null {
  const match = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(
    value.trim(),
  );
  if (!match) return null;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  const a = match[4] === undefined ? 1 : Number(match[4]);
  if (![r, g, b, a].every((n) => Number.isFinite(n))) return null;
  if (r > 255 || g > 255 || b > 255 || a > 1 || a < 0) return null;
  return { r, g, b, a };
}

/**
 * Strengthens a translucent fill so it survives a white page.
 *
 * Template and theme fills are stored as low-alpha washes (`rgba(90,169,255,0.16)`) tuned
 * for the dark canvas. Composited on white they land within a few points of #fff — the
 * shapes are technically there but read as empty, which is the "the colours look dead in
 * the document" complaint. Raising the alpha keeps the hue and the transparency, and
 * makes the fill visible again.
 */
export function documentFill(value: string): string {
  const parsed = parseRgba(value);
  if (!parsed || parsed.a <= 0) return value;
  if (parsed.a >= 0.6) return value; // Already strong enough to read on white.
  // Roughly triple the wash, with a floor that guarantees a visible tint. The ceiling is
  // where fills start being left alone, so a stronger fill never comes out paler.
  const boosted = Math.min(0.6, Math.max(0.3, parsed.a * 3));
  return `rgba(${Math.round(parsed.r)}, ${Math.round(parsed.g)}, ${Math.round(parsed.b)}, ${+boosted.toFixed(2)})`;
}

/** Alpha channel of any supported fill notation; opaque colours report 1. */
export function alphaOf(value: string): number {
  const parsed = parseRgba(value);
  if (parsed) return parsed.a;
  if (value.trim() === 'transparent') return 0;
  return 1;
}

/** Base colour of a fill with its alpha removed, so the hue survives an alpha change. */
export function colorOf(value: string): { r: number; g: number; b: number } {
  const parsed = parseRgba(value);
  if (parsed) return { r: parsed.r, g: parsed.g, b: parsed.b };
  const hex = parseHex(value);
  if (hex) return { r: hex[0], g: hex[1], b: hex[2] };
  return { r: 90, g: 169, b: 255 };
}

/** Rebuilds a fill with a new alpha, keeping its hue. `transparent` stays transparent. */
export function withAlpha(value: string, alpha: number): string {
  if (value.trim() === 'transparent') return value;
  const clamped = Math.min(1, Math.max(0, alpha));
  const { r, g, b } = colorOf(value);
  if (clamped >= 1) {
    return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
  }
  return `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${+clamped.toFixed(2)})`;
}

/** True when a background is bright enough that dark ink is the readable choice. */
export function isLightBackground(value: string | null | undefined): boolean {
  if (!value) return true; // Documents, slides and chat are white by default.
  const trimmed = value.trim();
  if (trimmed === 'transparent' || trimmed === 'none') return true;
  if (/^(white|ivory|snow)$/i.test(trimmed)) return true;
  if (/^(black|#000|#000000)$/i.test(trimmed)) return false;
  const parsed = parseRgba(trimmed);
  if (parsed) {
    const lum = (0.2126 * parsed.r + 0.7152 * parsed.g + 0.0722 * parsed.b) / 255;
    return lum > 0.5;
  }
  const lum = hexLuminance(trimmed);
  return lum === null ? true : lum > 0.5;
}

/** `#rrggbb` for a colour in any supported notation, for inputs that only accept hex. */
export function toHex(value: string): string {
  const { r, g, b } = colorOf(value);
  return `#${[r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
}

export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export function hexToHsv(hex: string): Hsv {
  const rgb = parseHex(hex) ?? [90, 169, 255];
  const r = rgb[0] / 255;
  const g = rgb[1] / 255;
  const b = rgb[2] / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const c = v * s;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = v - c;
  return `#${[r + m, g + m, b + m]
    .map((channel) => Math.round(Math.min(1, Math.max(0, channel)) * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}
