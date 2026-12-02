/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { contentSecurityPolicy } from './vite-plugins/csp';
import { spaFallback } from './vite-plugins/spa-fallback';

/** This build's tag: the commit on GitHub Actions, the time anywhere else (see src/app/update-check.ts). */
const BUILD_ID = process.env.GITHUB_SHA?.slice(0, 12) ?? String(Date.now());

// Pages have real addresses (`/votacao`), so the build must know the path the
// site lives under: `/<repo>/` on GitHub Pages, set by the deploy workflow.
// Anywhere else (the dev server, a custom domain) it is the root.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react(), contentSecurityPolicy(), spaFallback(BUILD_ID)],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  server: {
    // The emulators' saves: watching them only reloads the page and, on
    // Windows, holds the files so the save cannot finish.
    watch: { ignored: ['**/.emulator-data/**', '**/firebase-export-*/**', '**/*-debug.log'] },
  },
  build: {
    // The Firebase SDK (auth + Firestore) is its own chunk, ~580 kB before
    // compression (~175 kB gzipped). Anything larger is worth a look.
    chunkSizeWarningLimit: 600,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    restoreMocks: true,
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.test.ts'], environment: 'node' },
      },
      {
        extends: true,
        test: {
          name: 'ui',
          include: ['src/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['src/test/setup.ts'],
        },
      },
    ],
  },
});
