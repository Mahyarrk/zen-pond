// SPDX-License-Identifier: MIT
// INV-007 (C-105): build-time check — gzip size of dist/ is at most 4 MB;
// excess fails CI.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildDist, DIST } from './_helpers';

const LIMIT_BYTES = 4 * 1024 * 1024;

/** Absolute paths of every file under dir. */
function listFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...listFiles(abs));
    else out.push(abs);
  }
  return out;
}

describe('INV-007 (C-105): dist/ gzip payload stays within the 4 MB budget', () => {
  it(`total gzip size of every dist asset is <= ${LIMIT_BYTES} bytes`, () => {
    buildDist();
    let total = 0;
    for (const abs of listFiles(DIST)) {
      total += gzipSync(readFileSync(abs), { level: 9 }).length;
    }
    expect(total, `dist/ gzip payload ${total} bytes`).toBeLessThanOrEqual(LIMIT_BYTES);
  });
});
