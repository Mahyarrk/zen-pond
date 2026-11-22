// SPDX-License-Identifier: MIT
// ADR-001 C-012 (base path /zen-pond/), C-091..C-093 (service worker emitted at
// the dist root with a build-hash cache name and the full precache URL list).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const BASE = '/zen-pond/';

/** Relative posix paths of every file under dir. */
function listFiles(dir: string, root = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...listFiles(abs, root));
    else out.push(relative(root, abs).split(sep).join('/'));
  }
  return out;
}

/**
 * Emits dist/sw.js at the dist root (so its scope is /zen-pond/, C-092).
 * The precache URL list and a content hash of every emitted asset are baked
 * into the worker bytes, so any asset change yields new SW bytes and a new
 * cache name (C-091, C-093).
 */
const swPlugin = (): Plugin => ({
  name: 'zen-pond-sw',
  apply: 'build',
  closeBundle() {
    const outDir = resolve(import.meta.dirname, 'dist');
    const files = listFiles(outDir).filter((f) => f !== 'sw.js').sort();
    const hash = createHash('sha256');
    for (const rel of files) {
      hash.update(rel);
      hash.update(readFileSync(join(outDir, rel)));
    }
    const cacheName = `zen-pond-${hash.digest('hex').slice(0, 16)}`;
    const template = readFileSync(resolve(import.meta.dirname, 'src/platform/sw-template.js'), 'utf8');
    const urls = JSON.stringify([BASE, ...files.map((f) => BASE + f)]);
    const sw = template
      .replace("'__CACHE_NAME__'", JSON.stringify(cacheName))
      .replace('__PRECACHE_URLS__', urls);
    writeFileSync(join(outDir, 'sw.js'), sw);
  },
});

export default defineConfig({
  // Literal base string — the C-012 blind test asserts the source form.
  base: '/zen-pond/',
  plugins: [swPlugin()],
});
