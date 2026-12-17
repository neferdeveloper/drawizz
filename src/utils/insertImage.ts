import { t } from '../i18n';
import { createId } from '../domain/factory';
import { screenToWorld } from '../domain/geometry';
import { isSafeImageSrc } from '../domain/image';
import { LIMITS, type ImageElement } from '../domain/types';
import { useStore } from '../state/store';

const ACCEPTED = /^image\/(?:png|jpe?g|webp|gif|avif|bmp|svg\+xml)$/i;
/**
 * Long-edge cap for a dropped or pasted picture. It used to be 460, which turned a
 * pasted screenshot into a soft thumbnail the moment it landed on the board; 1600 keeps
 * it crisp on a projector without letting a photo bloat the board file.
 */
const MAX_EDGE = 1600;

export function isImageFile(file: File): boolean {
  return ACCEPTED.test(file.type);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('read'));
    reader.onerror = () => reject(reader.error ?? new Error('read'));
    reader.readAsDataURL(file);
  });
}

function measure(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      resolve(w > 0 && h > 0 ? { w, h } : { w: 640, h: 400 });
    };
    img.onerror = () => reject(new Error('decode'));
    img.src = src;
  });
}

/**
 * Turns a dropped or pasted image file into an image element on the current
 * board. The pixels are embedded in the board file, so the board stays portable.
 */
export async function insertImageFile(
  file: File,
  screenPoint?: { x: number; y: number },
): Promise<boolean> {
  const state = useStore.getState();
  if (!state.doc) return false;
  if (!isImageFile(file)) return false;

  if (file.size > LIMITS.maxImageFileBytes) {
    state.toast(t('image.tooLarge', { mb: Math.round(LIMITS.maxImageFileBytes / 1024 / 1024) }), 'warning');
    return false;
  }

  try {
    const src = await readAsDataUrl(file);
    if (!isSafeImageSrc(src)) throw new Error('unsafe');
    const natural = await measure(src);
    const scale = Math.min(1, MAX_EDGE / Math.max(natural.w, natural.h));
    const w = Math.max(32, Math.round(natural.w * scale));
    const h = Math.max(32, Math.round(natural.h * scale));

    const latest = useStore.getState();
    if (!latest.doc) return false;
    const at = screenPoint ?? {
      x: latest.canvasSize.w / 2 || 400,
      y: latest.canvasSize.h / 2 || 300,
    };
    const world = screenToWorld(latest.doc.appState.viewport, at.x, at.y);

    const element: ImageElement = {
      id: createId('img'),
      type: 'image',
      x: Math.round(world.x - w / 2),
      y: Math.round(world.y - h / 2),
      w,
      h,
      angle: 0,
      style: {
        stroke: 'transparent',
        fill: 'transparent',
        strokeWidth: 1,
        roughness: 'clean',
        opacity: 1,
      },
      locked: false,
      src,
    };

    latest.addElementsCommit([element], { select: true });
    useStore.getState().toast(t('image.added'), 'success');
    return true;
  } catch {
    useStore.getState().toast(t('image.failed'), 'error');
    return false;
  }
}

export function imagePointFromEvent(event: { clientX: number; clientY: number }):
  | { x: number; y: number }
  | undefined {
  const stage = document.querySelector('.stage');
  if (!(stage instanceof HTMLElement)) return undefined;
  const rect = stage.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  if (x < 0 || y < 0 || x > rect.width || y > rect.height) return undefined;
  return { x, y };
}
