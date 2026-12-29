/** Which shell the interface is running in. */
export type Platform = 'windows' | 'macos' | 'android' | 'web';

let cached: Platform | null = null;

/**
 * Detects the shell Drawizz is running in.
 *
 * The distinction matters for wording: a Windows install can talk about folders and
 * `.exe` files, while an Android tablet has neither, so any panel that names a Windows
 * path must not appear there. A Mac keeps its data elsewhere and saves files differently.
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
  cached = /Android/i.test(navigator.userAgent)
    ? 'android'
    : isAppleKeyboard()
      ? 'macos'
      : 'windows';
  return cached;
}

/** True on the installed Windows build, where folders and file associations exist. */
export function isWindowsApp(): boolean {
  return platform() === 'windows';
}

/** True on the installed Mac build. */
export function isMacApp(): boolean {
  return platform() === 'macos';
}

/** True on any Mac, installed or in a browser: shortcuts use ⌘ there instead of Ctrl. */
export function isAppleKeyboard(): boolean {
  return typeof navigator !== 'undefined' && /Macintosh/.test(navigator.userAgent ?? '');
}

/** Names ⌘ in a sentence. Only Ctrl is touched: "Alt" is also Turkish for "bottom". */
export function commandText(text: string): string {
  return isAppleKeyboard() ? text.replace(/\bCtrl[ +]/g, '⌘') : text;
}

/** Rewrites "Ctrl Shift Z" with the key symbols printed on a Mac keyboard. */
export function shortcutLabel(text: string): string {
  if (!isAppleKeyboard()) return text;
  return text
    .replace(/\bCtrl \+ (?=wheel)/g, '⌘ + ')
    .replace(/\bCtrl[ +]/g, '⌘')
    .replace(/\bShift (?=\S)/g, '⇧')
    .replace(/\bAlt (?=[A-Z↑↓])/g, '⌥')
    .replace(/\bAlt\b/g, '⌥');
}

/** True on the installed Android build. */
export function isAndroidApp(): boolean {
  return platform() === 'android';
}
