// SPDX-License-Identifier: MIT
// INV-008 (C-093): build-time check — changing any asset changes the generated
// cache name. Proven end to end: two real builds, one differing by a single
// probe asset, must yield different cache names.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDist, DIST, ROOT } from './_helpers';

const PROBE = join(ROOT, 'public', 'inv008-probe.asset');

function cacheName(): string {
  const sw = readFileSync(join(DIST, 'sw.js'), 'utf8');
  const match = sw.match(/zen-pond-[0-9a-f]{16}/);
  expect(match, 'dist/sw.js must embed the hashed cache name').not.toBeNull();
  return match![0];
}

describe('INV-008 (C-093): changing any asset changes the generated cache name', () => {
  it('a build with one extra asset produces a different cache name than the baseline build', () => {
    buildDist();
    const baseline = cacheName();
    try {
      writeFileSync(PROBE, `inv008 probe asset ${Date.now()}\n`);
      buildDist(); // the probe is newer than dist/, so this is a real rebuild
      expect(cacheName()).not.toBe(baseline);
    } finally {
      rmSync(PROBE, { force: true });
      buildDist(); // leave a clean, probe-free dist behind
    }
  });
});
