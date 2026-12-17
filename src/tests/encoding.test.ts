import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Vitest starts at the project root, and this test is about the files on disk.
const srcRoot = join(process.cwd(), 'src');

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      found.push(...sourceFiles(full));
    } else if (/\.(tsx?|css)$/.test(name) && name !== 'encoding.test.ts') {
      found.push(full);
    }
  }
  return found;
}

/**
 * A Turkish character written as UTF-8 and then read back as Latin-1 turns "Türkçe" into
 * "TÃ¼rkÃ§e". That shipped once, in the language picker, so the whole source tree is
 * scanned here instead of relying on someone noticing the wrong glyphs again.
 */
const MOJIBAKE = /Ã[\u0080-\u00BF]|Ä[\u0080-\u00BF]|Å[\u0080-\u00BF]|Â[\u0080-\u00BF]|â€/;

describe('text encoding', () => {
  it('has no double-encoded UTF-8 in the source tree', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(srcRoot)) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, index) => {
        if (MOJIBAKE.test(line)) {
          offenders.push(`${file.slice(srcRoot.length)}:${index + 1} ${line.trim()}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it('keeps Turkish letters intact in both message catalogues', () => {
    const source = readFileSync(join(srcRoot, 'i18n', 'messages.ts'), 'utf8');
    expect(source).toContain('Türkçeye geç');
    expect(source).toContain('Panolar');
    expect(MOJIBAKE.test(source)).toBe(false);
  });
});
