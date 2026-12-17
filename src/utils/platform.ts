/** Which shell the interface is running in. */
export type Platform = 'windows' | 'android' | 'web';

let cached: Platform | null = null;

/**
 * Detects the shell Drawizz is running in.
 *
 * The distinction matters for wording: a Windows install can talk about folders and
 * `.exe` files, while an Android tablet has neither, so any panel that names a Windows
 * path must not appear there.
 */
export function platform(): Platform {
  if (cached) return cached;
  if (typeof window === 'undefined') {
    cached = 'web';
    return cached;
  }
  const isTauri = '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
  if (!isTauri) {
    cached = 'web';
    return cached;
  }
  cached = /Android/i.test(navigator.userAgent) ? 'android' : 'windows';
  return cached;
}

/** True on the installed Windows build, where folders and file associations exist. */
export function isWindowsApp(): boolean {
  return platform() === 'windows';
}

/** True on the installed Android build. */
export function isAndroidApp(): boolean {
  return platform() === 'android';
}
