import * as Menu from '@radix-ui/react-dropdown-menu';
import { Hexagon, Plus, Pyramid, StickyNote, ImagePlus } from 'lucide-react';
import { insertShape } from './insertShape';
import { useStore } from '../../state/store';
import { useT } from '../../i18n/useT';

export function QuickInsert() {
  const t = useT();
  const mode = useStore((s) => s.railMode);
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className="tool-btn studio-add"
        aria-label={t('studio.add')}
        title={t('studio.add')}
      >
        <Plus size={20} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="studio-menu"
          side={mode === 'top' ? 'bottom' : mode === 'bottom' ? 'top' : 'right'}
          sideOffset={14}
          collisionPadding={10}
          onCloseAutoFocus={(e) => {
            if (useStore.getState().editingId) e.preventDefault();
          }}
        >
          <Menu.Item onSelect={() => insertShape('note')}>
            <StickyNote />
            {t('studio.note')}
          </Menu.Item>
          <Menu.Item onSelect={() => insertShape('polygon')}>
            <Hexagon />
            {t('palette.insertPolygon')}
          </Menu.Item>
          <Menu.Item onSelect={() => insertShape('pyramid')}>
            <Pyramid />
            {t('palette.insertPyramid')}
          </Menu.Item>
          <Menu.Item onSelect={() => document.getElementById('studio-image')?.click()}>
            <ImagePlus />
            {t('image.insert')}
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
