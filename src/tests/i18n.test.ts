import { afterEach, describe, expect, it } from 'vitest';
import {
  countLabel,
  getActiveLang,
  setActiveLang,
  t,
  translate,
} from '../i18n';
import { en, tr } from '../i18n/messages';

afterEach(() => {
  setActiveLang('en');
});

describe('i18n', () => {
  it('has the same keys in English and Turkish', () => {
    expect(Object.keys(tr).sort()).toEqual(Object.keys(en).sort());
  });

  it('translates known keys and falls back to English', () => {
    expect(translate('tr', 'topbar.boards')).toBe('Panolar');
    expect(translate('en', 'topbar.boards')).toBe('Boards');
    expect(translate('tr', 'tool.select')).toBe('Seç');
  });

  it('interpolates parameters', () => {
    expect(translate('en', 'boards.open', { name: 'Flow' })).toBe('Open Flow');
    expect(translate('tr', 'boards.open', { name: 'Akış' })).toBe('Akış panosunu aç');
    expect(translate('tr', 'validation.nameTooLong', { max: 120 })).toContain('120');
  });

  it('pluralizes counts per language', () => {
    expect(countLabel('en', 'board', 1)).toBe('1 board');
    expect(countLabel('en', 'board', 3)).toBe('3 boards');
    expect(countLabel('tr', 'board', 1)).toBe('1 pano');
    expect(countLabel('tr', 'board', 3)).toBe('3 pano');
  });

  it('uses the active language for global translations', () => {
    setActiveLang('tr');
    expect(getActiveLang()).toBe('tr');
    expect(t('topbar.export')).toBe('Dışa aktar');
    setActiveLang('en');
    expect(t('topbar.export')).toBe('Export');
  });

  it('sets the document language', () => {
    setActiveLang('tr');
    expect(document.documentElement.lang).toBe('tr');
    setActiveLang('en');
    expect(document.documentElement.lang).toBe('en');
  });
});
