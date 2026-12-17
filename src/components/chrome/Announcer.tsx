import { useStore } from '../../state/store';

export function Announcer() {
  const announcement = useStore((s) => s.announcement);
  return (
    <div className="visually-hidden" aria-live="polite" aria-atomic="true">
      <span key={announcement.nonce}>{announcement.text}</span>
    </div>
  );
}
