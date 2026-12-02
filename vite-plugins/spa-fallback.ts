import { copyFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import type { Plugin } from 'vite';

/**
 * GitHub Pages serves only files, so an address like `/votacao` has no file
 * of its own: Pages answers it with `404.html`. That page is a copy of the
 * site's own, so the club opens and the router shows the page asked for.
 * It also writes `version.json`, the build's tag (see src/app/update-check.ts).
 */
export function spaFallback(buildId: string): Plugin {
  let outDir = 'dist';
  return {
    name: 'spa-fallback',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      await copyFile(join(outDir, 'index.html'), join(outDir, '404.html'));
      // The tag open pages compare with their own, to reload into a new version.
      await writeFile(join(outDir, 'version.json'), JSON.stringify({ build: buildId }));
    },
  };
}
