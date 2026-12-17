import { describe, expect, it } from 'vitest';
import { formulaSize, layoutFormula, normalizeLatex } from '../domain/formula';
import { expandShortcuts } from '../domain/shortcuts';
import { compileSpoken, looksLikeFormulaSource, normalizeFormulaInput } from '../domain/spokenMath';

function paths(source: string) {
  const layout = layoutFormula(source, 30);
  expect(layout.error, source).toBeUndefined();
  return layout.items.filter((item) => item.kind === 'path');
}

describe('formula layout', () => {
  it('draws a fraction with two glyphs on either side of a rule', () => {
    const fraction = layoutFormula('\\frac{x}{y}', 30);
    expect(fraction.h).toBeGreaterThan(layoutFormula('x', 30).h);
    expect(fraction.w).toBeGreaterThan(layoutFormula('x', 30).w);
    const [x, y, bar] = paths('\\frac{x}{y}');
    expect(bar?.code).toBe('rect');
    expect(x!.y).toBeLessThan(bar!.y);
    expect(y!.y).toBeGreaterThan(bar!.y);
  });

  it('uses Greek letter outlines and a radical with an overbar', () => {
    expect(paths('\\alpha+\\beta').map((p) => p.code)).toEqual(['1D6FC', '2B', '1D6FD']);
    expect(paths('\\sqrt{x}').map((p) => p.code)).toEqual(['221A', '1D465', 'rect']);
  });

  it('places smaller scripts beside their base', () => {
    const [x, sup] = paths('x^2');
    expect(sup!.x).toBeGreaterThan(x!.x);
    expect(sup!.sx).toBeLessThan(x!.sx);
    expect(sup!.y).toBeLessThan(x!.y);
  });

  it('supports pasted math, multi-digit scripts and AMS environments', () => {
    expect(normalizeLatex('$$∫₀¹ x¹² dx$$')).toBe('∫_{0}^{1} x^{12} dx');
    for (const source of [
      '\\[\\iint_D x y\\,dx\\,dy\\]',
      '\\left(\\frac{1}{\\sqrt[3]{x}}\\right)',
      '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}',
      '\\begin{cases}1&x>0\\\\0&x\\le0\\end{cases}',
      '\\lim_{x\\to0}\\frac{\\sin x}{x}',
      '\\vec{v}\\in\\mathbb{R}^3',
    ])
      expect(paths(source).length).toBeGreaterThan(2);
  });

  it('sizes the element box to the ink including the depth', () => {
    const size = formulaSize('\\frac{a}{b}', 30);
    const layout = layoutFormula('\\frac{a}{b}', 30);
    expect(size.h).toBe(Math.ceil(layout.h + layout.d));
  });

  it('accepts common omitted backslashes and shortcut arguments', () => {
    expect(normalizeLatex('int_0^1 frac{1}{sqrt{x}}')).toBe('\\int_0^1 \\frac{1}{\\sqrt{x}}');
    expect(expandShortcuts('//frac{a}{b}+//root[3]{x}')).toBe('\\frac{a}{b}+\\sqrt[3]{x}');
    expect(paths(expandShortcuts('//oint_C //frac{1}{z} dz'))[0]?.code).toBe('222E');
  });

  it('keeps failed input editable and does not affect the following formula', () => {
    expect(layoutFormula('\\badcommand', 30).error?.id).toBe('UndefinedControlSequence');
    expect(layoutFormula('x'.repeat(401), 30).error?.id).toBe('TooLong');
    expect(layoutFormula('\\int_a^b t\\,dt', 30).error).toBeUndefined();
  });

  it('clamps the font size to the supported range', () => {
    const tiny = layoutFormula('x', 1);
    const huge = layoutFormula('x', 10_000);
    expect(tiny.w).toBeLessThan(huge.w);
    expect(tiny.w).toBeGreaterThan(0);
  });

  it('never throws on broken input', () => {
    for (const junk of ['\\frac{', '{{{', '\\', '^^^', '\\sqrt[', 'a b c \\unknown x']) {
      expect(layoutFormula(junk, 24).error).toBeDefined();
      expect(() => layoutFormula(junk, 24)).not.toThrow();
    }
  });
});

describe('spoken maths', () => {
  it('reads an integral with both bounds, in either order', () => {
    const a = compileSpoken('integralin üst sınırı 5, alt sınırı eksi 2');
    expect(a.source).toContain('\\int');
    expect(a.source).toContain('_{-2}');
    expect(a.source).toContain('^{5}');

    const b = compileSpoken('integralin alt sınırı 0 üst sınırı 1');
    expect(b.source).toContain('_{0}');
    expect(b.source).toContain('^{1}');
  });

  it.each([
    ["integral 0'dan 1'e kadar x kare dx", '\\int_{0}^{1} x^{2}\\,dx'],
    ['integral sıfırdan bire y üzeri iki dy', '\\int_{0}^{1} y^{2}\\,dy'],
    ['integral eksi 1 den pi ye kadar sin t d t', '\\int_{-1}^{\\pi} \\sin t\\,dt'],
    ['integral sıfırdan sonsuza e üzeri eksi x kare dx', '\\int_{0}^{\\infty} e^{-x^{2}}\\,dx'],
    ['integral x kare dx', '\\int x^{2}\\,dx'],
    ['integral alt sınırı 2 t dt', '\\int_{2} t\\,dt'],
    ['integral 0 dan sonsuza kadar t^2 dt', '\\int_{0}^{\\infty} t^2\\,dt'],
    ['toplam i eşittir 1 den n e kadar i kare', '\\sum_{i=1}^{n} i^{2}'],
    ['limit x sıfıra giderken sin x bölü x', '\\lim_{x \\to 0} \\frac{\\sin x}{x}'],
    ['A kare artı B kare', 'A^{2}+B^{2}'],
    ['integral from zero to one x squared dx', '\\int_{0}^{1} x^{2}\\,dx'],
    ['square root of x squared plus 1', '\\sqrt{x^{2}+1}'],
  ])('keeps bounds, operands and variables in %s', (input, expected) => {
    const result = normalizeFormulaInput(input);
    expect(result.source).toBe(expected);
    expect(result.unknown).toEqual([]);
    expect(layoutFormula(result.source, 32).error).toBeUndefined();
  });

  it('understands a spoken range', () => {
    const result = compileSpoken('integral 2 den 5 e kadar');
    expect(result.source).toContain('\\int');
    expect(result.source).toContain('_{2}');
    expect(result.source).toContain('^{5}');
  });

  it('reads division words as a fraction', () => {
    const result = compileSpoken('a bölü b');
    expect(result.source).toContain('\\frac');
  });

  it('maps greek names to their letters', () => {
    const result = compileSpoken('alfa artı beta eşittir teta');
    expect(result.source).toContain('\\alpha');
    expect(result.source).toContain('\\beta');
    expect(result.source).toContain('\\theta');
  });

  it('keeps spoken numbers as digits', () => {
    const result = compileSpoken('üç artı beş eşittir sekiz');
    expect(result.source).toContain('3');
    expect(result.source).toContain('5');
    expect(result.source).toContain('8');
  });

  it('remembers what it understood', () => {
    const result = compileSpoken('karekök içinde x kare artı 1');
    expect(result.understood.length).toBeGreaterThan(0);
    expect(result.source).toContain('\\sqrt');
  });

  it('reports words it could not read instead of dropping them silently', () => {
    const result = compileSpoken('merhaba dünya nasılsın');
    expect(result.unknown.length).toBeGreaterThan(0);
  });

  it('leaves real formula source untouched', () => {
    expect(looksLikeFormulaSource('\\frac{a}{b}')).toBe(true);
    expect(looksLikeFormulaSource('x^2')).toBe(true);
    expect(looksLikeFormulaSource('a bölü b')).toBe(false);
    const normalized = normalizeFormulaInput('\\theta');
    expect(normalized.source).toBe('\\theta');
  });

  it('lays out whatever it produced', () => {
    for (const phrase of [
      'integralin üst sınırı 5, alt sınırı eksi 2',
      'a bölü b eşittir c',
      'karekök içinde x kare artı 1',
      'alfa artı beta',
      'sigma toplam i eşittir 1 den n e kadar',
    ]) {
      const { source } = compileSpoken(phrase);
      expect(source.length).toBeGreaterThan(0);
      expect(() => layoutFormula(source, 28)).not.toThrow();
      expect(layoutFormula(source, 28).w).toBeGreaterThan(0);
    }
  });
});
