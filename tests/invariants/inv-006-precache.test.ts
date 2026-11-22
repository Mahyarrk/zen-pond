// SPDX-License-Identifier: MIT
// INV-006 (C-091): build-time check — the service worker precache manifest
// equals the exact emitted asset list of dist/; any difference fails CI.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDist, DIST } from './_helpers';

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

describe('INV-006 (C-091): SW precache manifest equals the exact emitted asset list', () => {
  it('precache list and dist/ assets match exactly, in both directions', () => {
    buildDist();
    const assets = listFiles(DIST).filter((f) => f !== 'sw.js').sort();
    expect(assets.length, 'dist/ must emit assets').toBeGreaterThan(0);

    const sw = readFileSync(join(DIST, 'sw.js'), 'utf8');
    const match = sw.match(/const PRECACHE_URLS = (\[[^\]]*\])/);
    expect(match, 'sw.js must embed a literal PRECACHE_URLS array').not.toBeNull();
    const precached: string[] = JSON.parse(match![1]!);

    const expected = [BASE, ...assets.map((f) => BASE + f)].sort();
    expect([...precached].sort()).toEqual(expected);
  });
});
