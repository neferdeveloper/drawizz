import { useEffect, useRef, useState } from 'react';
import { FileDown, FileUp, Image as ImageIcon } from 'lucide-react';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import { imagePointFromEvent, insertImageFile, isImageFile } from '../../utils/insertImage';

const hasFiles = (event: DragEvent): boolean => {
  const types = event.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes('Files');
};

export function FileDropOverlay() {
  const openImportWithFile = useStore((s) => s.openImportWithFile);
  const t = useT();
  const [active, setActive] = useState(false);
  const [imageDrop, setImageDrop] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    const reset = () => {
      depth.current = 0;
      setActive(false);
      setImageDrop(false);
    };

    const dragHasImage = (event: DragEvent): boolean => {
      const items = event.dataTransfer?.items;
      if (!items || items.length === 0) return false;
      return Array.from(items).some((item) => item.kind === 'file' && item.type.startsWith('image/'));
    };

    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      if (useStore.getState().dialog !== null) return;
      event.preventDefault();
      depth.current += 1;
      setActive(true);
      setImageDrop(dragHasImage(event));
    };

    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      if (useStore.getState().dialog !== null) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };

    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) reset();
    };

    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      if (useStore.getState().dialog !== null) return;
      event.preventDefault();
      event.stopPropagation();
      const files = Array.from(event.dataTransfer?.files ?? []);
      const point = imagePointFromEvent(event);
      reset();
      const images = files.filter((file) => isImageFile(file));
      // Dropping pictures on the canvas inserts them; everything else opens the importer.
      if (images.length > 0 && useStore.getState().doc) {
        void images.reduce<Promise<unknown>>(
          (chain, file) => chain.then(() => insertImageFile(file, point)),
          Promise.resolve(),
        );
        return;
      }
      const file = files[0] ?? null;
      if (file) openImportWithFile(file);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') reset();
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('blur', reset);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('blur', reset);
    };
  }, [openImportWithFile]);

  if (!active) return null;

  return (
    <div className="drop-overlay" role="presentation" aria-hidden="true">
      <div className="drop-overlay-frame">
        <div className="drop-overlay-icons">
          <span className="drop-icon drop-icon-source">
            {imageDrop ? <ImageIcon size={22} /> : <FileUp size={22} />}
          </span>
          <span className="drop-icon-arrow">→</span>
          <span className="drop-icon drop-icon-target">
            <FileDown size={22} />
          </span>
        </div>
        <h2 className="drop-overlay-title">
          {imageDrop ? t('image.dropTitle') : t('drop.title')}
        </h2>
        <p className="drop-overlay-copy">{imageDrop ? t('image.dropCopy') : t('drop.copy')}</p>
        <p className="drop-overlay-types">{imageDrop ? t('image.dropTypes') : t('drop.types')}</p>
      </div>
    </div>
  );
}
