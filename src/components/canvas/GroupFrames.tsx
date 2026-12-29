import { useMemo } from 'react';
import { boundsOfElements } from '../../domain/geometry';
import { listGroups } from '../../domain/operations';
import type { Element, Viewport } from '../../domain/types';
import { useT } from '../../i18n/useT';

/** Names and outlines the groups that are pointed at or selected, so a group can be seen. */
export function GroupFrames({
  elements,
  order,
  ids,
  vp,
}: {
  elements: Record<string, Element>;
  order: string[];
  ids: string[];
  vp: Viewport;
}) {
  const t = useT();
  const groups = useMemo(() => listGroups({ elements, order }), [elements, order]);
  const shown = new Set(ids.map((id) => elements[id]?.groupId).filter(Boolean) as string[]);
  // With everything selected the frames would only pile up.
  if (shown.size === 0 || shown.size > 12) return null;
  return (
    <>
      {[...shown].map((groupId) => {
        const group = groups.get(groupId);
        const members = group?.ids.map((id) => elements[id]!).filter((el) => !el.hidden);
        const box = members && boundsOfElements(members);
        if (!group || !box) return null;
        return (
          <div
            key={groupId}
            className="group-frame"
            aria-hidden="true"
            style={{
              left: box.x * vp.zoom + vp.x - 16,
              top: box.y * vp.zoom + vp.y - 16,
              width: box.w * vp.zoom + 32,
              height: box.h * vp.zoom + 32,
            }}
          >
            <span>{t('group.name', { number: group.number })}</span>
          </div>
        );
      })}
    </>
  );
}
