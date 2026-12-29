import { contentBounds, sceneToPngBlob, sceneToSvg } from '../domain/exporters';
import { isLightBackground } from '../domain/color';
import { onPaper } from '../domain/paper';
import type { Element, SceneDoc } from '../domain/types';

export type CopyResult = 'copied' | 'unsupported';

export interface CopyOptions {
  background: string | null;
  scale: number;
}

/**
 * Marker written to the plain-text flavour of the clipboard. Pasting back into Drawizz
 * reads it to tell "this is my own drawing" from an unrelated image, which is what keeps
 * Ctrl+V inside the app pasting editable elements instead of a flat picture.
 */
export const CLIPBOARD_MARKER = 'drawizz-selection:';

/** Must match `sceneToPngBlob`'s default padding, or the HTML size drifts from the render. */
const PADDING = 32;

/**
 * Re-inks a board for a *document*, not for a screen.
 *
 * Drawizz stores colour as literal hex, so a board drawn in the dark theme carries
 * near-white strokes (#e9ebef). Pasting that onto the white page of LibreOffice, Word or
 * a slide reads as washed out — the ink is there, it just has no contrast. Before the
 * picture leaves the app, the two automatic theme inks are swapped for their
 * light-background counterparts. Colours the user picked by hand are left untouched, so
 * a deliberate palette survives the trip.
 */
export function inkForDocument(doc: SceneDoc): SceneDoc {
  let changed = false;
  const elements: Record<string, Element> = { ...doc.elements };
  for (const [id, el] of Object.entries(elements)) {
    const next = onPaper(el);
    if (next === el) continue;
    elements[id] = next;
    changed = true;
  }
  return changed ? { ...doc, elements } : doc;
}

function markerFor(doc: SceneDoc): string {
  return `${CLIPBOARD_MARKER}${doc.id}:${doc.order.length}`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('read-failed'));
    reader.readAsDataURL(blob);
  });
}

/**
 * HTML flavour for Word, LibreOffice Writer, Google Docs and slides. Those programs
 * paste an embedded `<img>` far more reliably than a bare image flavour, and the data
 * URL keeps the picture crisp instead of the blurry bitmap some of them produce.
 */
function htmlFor(doc: SceneDoc, dataUrl: string, width: number, height: number): string {
  const alt = doc.name.replace(/[<>&"]/g, '');
  return `<meta charset="utf-8"><img src="${dataUrl}" width="${width}" height="${height}" alt="${alt}">`;
}

async function writeOnce(records: Array<Record<string, Blob>>): Promise<boolean> {
  for (const record of records) {
    try {
      await navigator.clipboard.write([new ClipboardItem(record)]);
      return true;
    } catch {
      /* Try the next representation. */
    }
  }
  return false;
}

/** Safari's engine, which the Mac app runs on. Chromium also names WebKit in its UA. */
function isSafariEngine(): boolean {
  const agent = navigator.userAgent ?? '';
  return /AppleWebKit/.test(agent) && !/Chrome|Chromium|Android/.test(agent);
}

/**
 * Safari only accepts a clipboard write made during the key press or click itself, so the
 * write has to start before the picture is drawn: each flavour is handed over as a promise.
 */
async function writePending(
  png: Promise<Blob>,
  html: Promise<Blob>,
  marker: Blob,
): Promise<boolean> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/png': png, 'text/html': html, 'text/plain': marker }),
    ]);
    return true;
  } catch {
    return false;
  }
}

function clipboardAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.clipboard) &&
    typeof ClipboardItem !== 'undefined'
  );
}

/**
 * Copies a scene — a whole board or just the selection — so it can be pasted straight
 * into Word, LibreOffice, Google Docs, slides or chat. The image flavours serve those
 * programs; the text/plain marker identifies the copy when it comes back to Drawizz.
 */
export async function copySceneToClipboard(
  doc: SceneDoc,
  options: CopyOptions,
): Promise<CopyResult> {
  if (!clipboardAvailable()) return 'unsupported';

  // The ink is chosen from the surface, not from whether a surface was requested. A white
  // background needs the dark-ink swap most of all; only a dark background keeps the
  // board's own colours. Getting this backwards is what left white-background copies
  // washed out.
  const onLight = isLightBackground(options.background);
  const rendered = onLight ? inkForDocument(doc) : doc;

  const marker = new Blob([markerFor(doc)], { type: 'text/plain' });
  const pendingPng = sceneToPngBlob(rendered, {
    background: options.background ?? undefined,
    scale: options.scale,
  });
  const documentHtml = async (): Promise<Blob> => {
    const bounds = contentBounds(doc);
    const dataUrl = await blobToDataUrl(await pendingPng);
    // The PNG is rasterised at `scale` (2x by default), so its pixel size is already
    // larger than the drawn size. The width/height attributes are the *layout* size, so
    // they must stay at the drawn size — multiplying them by the scale pasted the picture
    // at double size. Keep them in drawn units and let the extra pixels buy sharpness.
    const width = Math.round((bounds?.w ?? 800) + PADDING * 2);
    const height = Math.round((bounds?.h ?? 500) + PADDING * 2);
    return new Blob([htmlFor(doc, dataUrl, width, height)], { type: 'text/html' });
  };

  if (isSafariEngine()) {
    const written = await writePending(pendingPng, documentHtml(), marker);
    // A board that cannot be drawn must still surface its own error.
    await pendingPng;
    return written ? 'copied' : 'unsupported';
  }

  const png = await pendingPng;
  const svg = sceneToSvg(rendered, { background: options.background, title: doc.name });
  const svgBlob = new Blob([svg], { type: 'image/svg+xml' });
  let html: Blob | null = null;
  try {
    html = await documentHtml();
  } catch {
    html = null;
  }

  const supportsSvg =
    typeof ClipboardItem.supports === 'function' && ClipboardItem.supports('image/svg+xml');

  return (await writeOnce([
    html
      ? { 'image/png': png, 'text/html': html, 'text/plain': marker }
      : { 'image/png': png, 'text/plain': marker },
    supportsSvg
      ? { 'image/png': png, 'image/svg+xml': svgBlob, 'text/plain': marker }
      : { 'image/png': png },
    { 'image/png': png },
  ]))
    ? 'copied'
    : 'unsupported';
}

/** Backwards-compatible entry point used by the export dialog and Ctrl+Shift+C. */
export async function copyBoardToClipboard(
  doc: SceneDoc,
  options: CopyOptions,
): Promise<CopyResult> {
  return copySceneToClipboard(doc, options);
}
