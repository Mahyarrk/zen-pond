// SPDX-License-Identifier: MIT
// Unit tests for the koi pod module's own logic (development aids only —
// they never count toward a gate; the binding spec is tests/blind/core-koi).
import { describe, expect, it } from 'vitest';
import {
  PELLET_CAP,
  PELLET_TTL_MS,
  dropPellet,
  prunePellets,
  type Pellet,
} from '../../src/core/koi/pellets';

const pellet = (id: number, landedAt: number, eaten = false): Pellet => ({
  id,
  position: { x: 0, y: 0, z: 0 },
  landedAt,
  eaten,
});

describe('dropPellet (C-062/C-063 core side)', () => {
  it('appends a pellet with a fresh id and landedAt', () => {
    const next = dropPellet([], { x: 1, y: 0, z: 2 }, 100);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ position: { x: 1, z: 2 }, landedAt: 100, eaten: false });
    expect(next[0].id).toBeGreaterThan(0);
  });

  it('caps live pellets at 50, dropping the oldest first', () => {
    let pellets: readonly Pellet[] = [];
    for (let i = 0; i < PELLET_CAP + 5; i++) pellets = dropPellet(pellets, { x: 0, y: 0, z: 0 }, i);
    expect(pellets).toHaveLength(PELLET_CAP);
    expect(pellets[0].landedAt).toBe(5); // the five oldest are gone
    expect(pellets[pellets.length - 1].landedAt).toBe(PELLET_CAP + 4);
  });
});

describe('prunePellets (C-063)', () => {
  it('removes pellets at or past the 10 s window and eaten ones', () => {
    const pellets = [pellet(1, 0), pellet(2, PELLET_TTL_MS - 1), pellet(3, 0, true)];
    const kept = prunePellets(pellets, PELLET_TTL_MS);
    expect(kept.map((p) => p.id)).toEqual([2]);
  });
});
