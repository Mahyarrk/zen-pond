// SPDX-License-Identifier: MIT
// Shared helpers for tests/invariants/ only: dist/ build orchestration for the
// build-time invariants (INV-006..INV-008) and a deterministic PRNG for the
// property invariants. Never imported by tests/blind/.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const DIST = join(ROOT, 'dist');
const LOCK = `${DIST}.invariants.lock`;

/** Deterministic PRNG (mulberry32); invariant property runs must be reproducible. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function newestMtimeUnder(dir: string, best = 0): number {
  if (!existsSync(dir)) return best;
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) best = newestMtimeUnder(abs, best);
    else best = Math.max(best, statSync(abs).mtimeMs);
  }
  return best;
}

function distFresh(): boolean {
  const index = join(DIST, 'index.html');
  if (!existsSync(index)) return false;
  const newestInput = Math.max(
    newestMtimeUnder(join(ROOT, 'src')),
    newestMtimeUnder(join(ROOT, 'public')),
    statSync(join(ROOT, 'vite.config.ts')).mtimeMs,
  );
  return statSync(index).mtimeMs >= newestInput;
}

const sleepMs = (ms: number): void => {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

/** Runs `vite build` when dist/ is stale, serialized across vitest workers by an advisory lock. */
export function buildDist(): void {
  const deadline = Date.now() + 120_000;
  for (;;) {
    try {
      mkdirSync(LOCK);
      break;
    } catch {
      if (Date.now() > deadline) throw new Error('invariant build lock held >120s');
      sleepMs(250);
    }
  }
  try {
    if (!distFresh()) {
      execFileSync(process.execPath, [join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], {
        cwd: ROOT,
        stdio: 'pipe',
      });
    }
  } finally {
    rmSync(LOCK, { recursive: true, force: true });
  }
}
