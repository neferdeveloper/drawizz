import { isMacApp } from './platform';

/**
 * Hands a finished file to the user. Browsers, WebView2 and Android do it through a link;
 * the Mac web view drops such downloads, so the native side writes the file to Downloads
 * and shows it in Finder. Rejects when the file could not be written.
 */
export async function downloadBlob(blob: Blob, filename: string): Promise<void> {
  if (isMacApp()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('save_download', new Uint8Array(await blob.arrayBuffer()), {
      headers: { 'x-file-name': encodeURIComponent(filename) },
    });
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
