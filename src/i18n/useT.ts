import { useMemo } from 'react';
import { useStore } from '../state/store';
import {
  countLabel,
  translate,
  type Lang,
  type MessageKey,
  type MessageParams,
} from './index';

export interface Translator {
  (key: MessageKey, params?: MessageParams): string;
  count: (base: 'board' | 'element', count: number) => string;
}

export function useLang(): Lang {
  return useStore((s) => s.lang);
}

export function useT(): Translator {
  const lang = useLang();
  return useMemo(() => {
    const translator = ((key: MessageKey, params?: MessageParams) =>
      translate(lang, key, params)) as Translator;
    translator.count = (base: 'board' | 'element', count: number) =>
      countLabel(lang, base, count);
    return translator;
  }, [lang]);
}
