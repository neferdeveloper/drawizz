import { translate, type Lang, type MessageKey } from '../i18n';

type Translate = (key: MessageKey, params?: Record<string, string | number>) => string;

export function formatRelativeTime(iso: string, lang: Lang, now = Date.now()): string {
  const date = new Date(iso);
  const time = date.getTime();
  if (!Number.isFinite(time)) return translate(lang, 'time.unknown');
  const diff = Math.max(0, now - time);
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return translate(lang, 'time.justNow');
  if (minutes < 60) return translate(lang, 'time.minutesAgo', { count: minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return translate(lang, 'time.hoursAgo', { count: hours });
  const days = Math.floor(hours / 24);
  if (days === 1) return translate(lang, 'time.yesterday');
  if (days < 7) return translate(lang, 'time.daysAgo', { count: days });
  return date.toLocaleDateString(lang === 'tr' ? 'tr-TR' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function elementTypeLabel(type: string, t: Translate): string {
  switch (type) {
    case 'rectangle':
    case 'ellipse':
    case 'diamond':
    case 'star':
    case 'polygon':
    case 'pyramid':
    case 'formula':
    case 'text':
    case 'arrow':
    case 'line':
    case 'freehand':
    case 'image':
      return t(`type.${type}` as MessageKey);
    default:
      return t('type.element');
  }
}

export function localeFor(lang: Lang): string {
  return lang === 'tr' ? 'tr-TR' : 'en-US';
}

/** Match Turkish and unaccented spellings in the palette and template gallery. */
export function foldSearch(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}
