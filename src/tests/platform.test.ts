import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * `platform()` memoises its answer, so each case loads a fresh copy of the module with a
 * stubbed window. This is what keeps the Windows-only folder panel off the tablet.
 */
async function load(desktop: boolean, android: boolean) {
  vi.resetModules();
  const stub: Record<string, unknown> = {};
  if (desktop) stub.__TAURI_INTERNALS__ = {};
  vi.stubGlobal('window', stub as unknown as Window);
  vi.stubGlobal('navigator', { userAgent: android ? 'Mozilla/5.0 (Linux; Android 14)' : 'Mozilla/5.0 (Windows NT 10.0)' });
  return import('../utils/platform');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('platform detection', () => {
  it('treats the installed Windows build as windows', async () => {
    const { platform, isWindowsApp, isAndroidApp } = await load(true, false);
    expect(platform()).toBe('windows');
    expect(isWindowsApp()).toBe(true);
    expect(isAndroidApp()).toBe(false);
  });

  it('treats the installed tablet build as android', async () => {
    const { platform, isWindowsApp, isAndroidApp } = await load(true, true);
    expect(platform()).toBe('android');
    expect(isAndroidApp()).toBe(true);
    expect(isWindowsApp()).toBe(false);
  });

  it('treats a plain browser tab as web, so no install claims are made', async () => {
    const { platform, isWindowsApp } = await load(false, false);
    expect(platform()).toBe('web');
    expect(isWindowsApp()).toBe(false);
  });

  it('tells the Mac app apart from Windows and shows Mac keys', async () => {
    vi.resetModules();
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} } as unknown as Window);
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
    });
    const { platform, isWindowsApp, isMacApp, shortcutLabel, commandText } = await import(
      '../utils/platform'
    );
    expect(platform()).toBe('macos');
    expect(isMacApp()).toBe(true);
    expect(isWindowsApp()).toBe(false);
    expect(shortcutLabel('Ctrl Shift Z / Ctrl Y')).toBe('⌘⇧Z / ⌘Y');
    expect(shortcutLabel('Ctrl Alt C')).toBe('⌘⌥C');
    expect(shortcutLabel('Ctrl + wheel')).toBe('⌘ + wheel');
    expect(shortcutLabel('Alt + drag')).toBe('⌥ + drag');
    expect(shortcutLabel('Shift 1')).toBe('⇧1');
    expect(commandText('Word’e Ctrl+V ile yapıştırın.')).toBe('Word’e ⌘V ile yapıştırın.');
    expect(commandText('Alt')).toBe('Alt');
  });

  it('keeps Ctrl labels on Windows', async () => {
    const { shortcutLabel } = await load(true, false);
    expect(shortcutLabel('Ctrl Shift Z')).toBe('Ctrl Shift Z');
  });
});
