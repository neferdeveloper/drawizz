import { describe, expect, it } from 'vitest';
import {
  alphaOf,
  colorOf,
  hexToHsv,
  hsvToHex,
  isLightBackground,
  parseRgba,
  toHex,
  withAlpha,
} from '../domain/color';

/**
 * The colour picker and the fill-opacity slider both lean on these helpers, so a wrong
 * alpha or a hue that drifts between HSV and hex would show up as a colour that will not
 * stay where the user put it.
 */
describe('colour notation', () => {
  it('reads alpha from every supported notation', () => {
    expect(alphaOf('rgba(90, 169, 255, 0.22)')).toBeCloseTo(0.22, 3);
    expect(alphaOf('#5aa9ff')).toBe(1);
    expect(alphaOf('transparent')).toBe(0);
  });

  it('keeps the hue when the alpha changes', () => {
    const changed = withAlpha('rgba(90, 169, 255, 0.2)', 0.6);
    const parsed = parseRgba(changed)!;
    expect(parsed.r).toBe(90);
    expect(parsed.g).toBe(169);
    expect(parsed.b).toBe(255);
    expect(parsed.a).toBeCloseTo(0.6, 2);
  });

  it('returns a plain hex once a fill becomes fully opaque', () => {
    expect(withAlpha('rgba(90, 169, 255, 0.2)', 1)).toBe('#5aa9ff');
  });

  it('leaves transparent alone', () => {
    expect(withAlpha('transparent', 0.5)).toBe('transparent');
  });

  it('converts any notation to hex for the colour input', () => {
    expect(toHex('rgba(90, 169, 255, 0.2)')).toBe('#5aa9ff');
    expect(toHex('#abc')).toBe('#aabbcc');
    expect(colorOf('rgba(1, 2, 3, 0.4)')).toEqual({ r: 1, g: 2, b: 3 });
  });
});

describe('hsv round trip', () => {
  it('keeps a colour stable through hex -> hsv -> hex', () => {
    for (const hex of ['#5aa9ff', '#ffb454', '#4ade80', '#ff6b6b', '#000000', '#ffffff']) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
  });

  it('maps primaries to the expected hues', () => {
    expect(Math.round(hexToHsv('#ff0000').h)).toBe(0);
    expect(Math.round(hexToHsv('#00ff00').h)).toBe(120);
    expect(Math.round(hexToHsv('#0000ff').h)).toBe(240);
  });
});

describe('document surfaces', () => {
  it('treats a missing or white background as a document', () => {
    expect(isLightBackground(null)).toBe(true);
    expect(isLightBackground(undefined)).toBe(true);
    expect(isLightBackground('#ffffff')).toBe(true);
    expect(isLightBackground('white')).toBe(true);
  });

  it('recognises the dark canvas so a dark copy keeps its own inks', () => {
    expect(isLightBackground('#0f1116')).toBe(false);
    expect(isLightBackground('#000000')).toBe(false);
  });
});
