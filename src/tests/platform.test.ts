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
});
