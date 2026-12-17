import { en, tr, type MessageKey } from './messages';

export type Lang = 'en' | 'tr';

export type MessageParams = Record<string, string | number>;

const dictionaries = { en, tr } as const;

let activeLang: Lang = 'en';

export function isLang(value: unknown): value is Lang {
  return value === 'en' || value === 'tr';
}

export function setActiveLang(lang: Lang): void {
  activeLang = lang;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
}

export function getActiveLang(): Lang {
  return activeLang;
}

export function translate(lang: Lang, key: MessageKey, params?: MessageParams): string {
  const template = dictionaries[lang][key] ?? en[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : String(value);
  });
}

export function countLabel(lang: Lang, base: 'board' | 'element', count: number): string {
  const key = `units.${base}.${count === 1 ? 'one' : 'other'}` as MessageKey;
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  return translate(lang, key, { count: count.toLocaleString(locale) });
}

/** Translate using the currently active language. Safe for non-React modules. */
export function t(key: MessageKey, params?: MessageParams): string {
  return translate(activeLang, key, params);
}

export function tc(base: 'board' | 'element', count: number): string {
  return countLabel(activeLang, base, count);
}

export type { MessageKey };
