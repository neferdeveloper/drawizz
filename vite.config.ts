import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

const host = process.env.TAURI_DEV_HOST;

/** Surfaced in the Help dialog so the installed build can be identified at a glance. */
const appVersion: string = JSON.parse(readFileSync('./package.json', 'utf8')).version;

export default defineConfig({
  plugins: [react()],
  // MathJax also imports a default font. Resolve it to the bundled TeX outlines
  // so the browser doesn't ship a second, unused set of glyphs.
  resolve: { alias: { '#default-font/svg/default.js': '@mathjax/mathjax-tex-font/js/svg/default.js' } },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: 'ws', host, port: 1421 } : undefined,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  preview: {
    port: 4173,
    strictPort: true,
    host: '127.0.0.1',
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: 'chrome110',
    sourcemap: false,
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/tests/setup.ts'],
    include: ['src/tests/**/*.test.ts', 'src/tests/**/*.test.tsx'],
    css: false,
  },
});
