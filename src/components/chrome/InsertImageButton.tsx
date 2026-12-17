import { useRef } from 'react';
import { ImagePlus } from 'lucide-react';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';
import { insertImageFile } from '../../utils/insertImage';
import { IconButton } from '../ui/IconButton';

export function InsertImageButton() {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasDoc = useStore((s) => Boolean(s.doc));
  const t = useT();

  return (
    <>
      <input
        id="studio-image"
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp,image/svg+xml"
        multiple
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          void files.reduce<Promise<unknown>>(
            (chain, file) => chain.then(() => insertImageFile(file)),
            Promise.resolve(),
          );
        }}
      />
      <IconButton
        label={t('image.insert')}
        shortcut="Ctrl V"
        onClick={() => inputRef.current?.click()}
        disabled={!hasDoc}
      >
        <ImagePlus size={17} aria-hidden="true" />
      </IconButton>
    </>
  );
}
