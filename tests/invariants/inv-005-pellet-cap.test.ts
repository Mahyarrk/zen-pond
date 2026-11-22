// SPDX-License-Identifier: MIT
// INV-005 (C-063): property test — under random feeding, live pellet count
// never exceeds 50 and every pellet is removed within 10 seconds of simulated
// time.
import { describe, expect, it } from 'vitest';
import {
  dropPellet,
  PELLET_CAP,
  PELLET_TTL_MS,
  prunePellets,
  type Pellet,
} from '../../src/core/koi/pellets';
import { mulberry32 } from './_helpers';

const STEPS = 3_000;

describe('INV-005 (C-063): random feeding respects the 50-live cap and the 10s sink window', () => {
  it(`never exceeds ${PELLET_CAP} live pellets and none outlives ${PELLET_TTL_MS} ms`, () => {
    const rnd = mulberry32(2026);
    let pellets: readonly Pellet[] = [];
    let now = 0;
    for (let step = 0; step < STEPS; step++) {
      if (rnd() < 0.7) {
        const drops = 1 + Math.floor(rnd() * 4);
        for (let d = 0; d < drops; d++) {
          pellets = dropPellet(pellets, { x: rnd() * 20 - 10, y: -0.1, z: rnd() * 20 - 10 }, now);
        }
      }
      // random feeding removes some pellets
      if (rnd() < 0.2 && pellets.length > 0) {
        const victim = pellets[Math.floor(rnd() * pellets.length)]!;
        pellets = pellets.map((p) => (p.id === victim.id ? { ...p, eaten: true } : p));
      }
      now += 30 + rnd() * 170;
      pellets = prunePellets(pellets, now);

      expect(pellets.length, `step ${step} t=${now.toFixed(0)}ms`).toBeLessThanOrEqual(PELLET_CAP);
      for (const p of pellets) {
        expect(now - p.landedAt, `pellet ${p.id} age at t=${now.toFixed(0)}ms`).toBeLessThan(PELLET_TTL_MS);
      }
    }
  });

  it('every pellet is gone once simulated time passes its 10s sink window', () => {
    const rnd = mulberry32(777);
    let pellets: readonly Pellet[] = [];
    let now = 0;
    for (let step = 0; step < 500; step++) {
      pellets = dropPellet(pellets, { x: rnd() * 20 - 10, y: -0.1, z: rnd() * 20 - 10 }, now);
      now += 100;
      pellets = prunePellets(pellets, now);
    }
    now += PELLET_TTL_MS;
    expect(prunePellets(pellets, now)).toEqual([]);
  });
});
