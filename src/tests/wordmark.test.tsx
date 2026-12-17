import { describe, expect, it, beforeAll, afterEach } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { LoadingShell } from '../components/chrome/LoadingShell';
import { useStore } from '../state/store';

/**
 * The loading shell swaps the wordmark per theme. File names describe the
 * lettering colour, so the white cut-out must be paired with dark chrome.
 */
describe('loading shell wordmark', () => {
  beforeAll(async () => {
    await useStore.getState().boot();
  });

  afterEach(() => {
    cleanup();
  });

  function srcFor(theme: 'dark' | 'light') {
    act(() => {
      useStore.setState({ theme });
    });
    const { container } = render(<LoadingShell />);
    const img = container.querySelector('.loading-wordmark img');
    expect(img).not.toBeNull();
    return img!.getAttribute('src');
  }

  it('uses the white lettering on dark chrome', () => {
    expect(srcFor('dark')).toBe('/brand/wordmark-light.png');
  });

  it('uses the black lettering on light chrome', () => {
    expect(srcFor('light')).toBe('/brand/wordmark-dark.png');
  });

  it('never points at the lettering for the wrong chrome', () => {
    const dark = srcFor('dark');
    cleanup();
    const light = srcFor('light');
    expect(dark).not.toBe(light);
  });
});
