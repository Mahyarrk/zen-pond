// SPDX-License-Identifier: MIT
// C-045: no koi may leave the pond boundary volume under any behavior, interaction or frame rate;
// position is clamped in core after every update.
import { describe, expect, it } from 'vitest';
import { POND_BOUNDS, clampToPond, createPod, updatePod, type Koi, type Vec3 } from '../../../src/core/koi/behavior';
import { rng } from './_rng';

const EPS = 1e-9;
const AXES = ['x', 'y', 'z'] as const;
const { min, max } = POND_BOUNDS;

const escapes = (p: Vec3): boolean =>
  AXES.some((a) => !Number.isFinite(p[a]) || p[a] < min[a] - EPS || p[a] > max[a] + EPS);
const isInside = (p: Vec3): boolean => !escapes(p);

describe('C-045 pond boundary', () => {
  it('declares a non-degenerate pond volume', () => {
    for (const a of AXES) expect(max[a], `pond ${a} extent must be positive`).toBeGreaterThan(min[a]);
  });

  it('clampToPond brings any point back inside', () => {
    const outside: Vec3[] = [
      { x: min.x - 5, y: 0, z: 0 },
      { x: max.x + 5, y: 0, z: 0 },
      { x: 0, y: max.y + 5, z: 0 },
      { x: 0, y: min.y - 5, z: 0 },
      { x: 0, y: 0, z: min.z - 5 },
      { x: 1e9, y: 1e9, z: 1e9 },
      { x: -1e9, y: -1e9, z: -1e9 },
    ];
    for (const p of outside) expect(isInside(clampToPond(p)), `clampToPond(${JSON.stringify(p)}) escaped`).toBe(true);
  });

  it('keeps every koi inside for a single absurd step (worst case frame rate)', () => {
    const pod = createPod(5);
    pod.koi.forEach((k) => (k.velocity = { x: 1e6, y: -1e6, z: 1e6 }));
    updatePod(pod, 1.0);
    for (const k of pod.koi) expect(isInside(k.position), `koi ${k.id} escaped at ${JSON.stringify(k.position)}`).toBe(true);
  });

  it('keeps every koi inside under random behaviors, impulses and frame times', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rand = rng(seed);
      const pod = createPod(1 + Math.floor(rand() * 16));
      for (let step = 0; step < 300; step++) {
        const dt = 1 / 240 + rand() * (0.05 - 1 / 240);
        // arbitrary impulses: nudges, drags and eating bursts are all velocity changes
        for (const k of pod.koi) {
          if (rand() < 0.2) k.velocity = { x: (rand() - 0.5) * 200, y: (rand() - 0.5) * 200, z: (rand() - 0.5) * 200 };
        }
        const pellets = rand() < 0.3 ? [{ position: { x: (rand() - 0.5) * 40, y: 0, z: (rand() - 0.5) * 40 } }] : [];
        updatePod(pod, dt, pellets);
        for (const k of pod.koi) {
          expect(isInside(k.position), `seed ${seed} step ${step}: koi ${k.id} at ${JSON.stringify(k.position)}`).toBe(true);
        }
      }
    }
  });

  it('holds for an extreme frame time with fast koi (seeded, 20 seeds)', () => {
    for (let seed = 1000; seed < 1020; seed++) {
      const rand = rng(seed);
      const pod = createPod(4);
      for (const k of pod.koi) {
        k.velocity = { x: (rand() - 0.5) * 1e7, y: (rand() - 0.5) * 1e7, z: (rand() - 0.5) * 1e7 };
      }
      updatePod(pod, 5);
      for (const k of pod.koi) expect(isInside(k.position), `seed ${seed}: koi ${k.id} escaped`).toBe(true);
    }
  });

  it('leaves positions it is given inside the volume untouched', () => {
    const centre: Vec3 = { x: (min.x + max.x) / 2, y: (min.y + max.y) / 2, z: (min.z + max.z) / 2 };
    const clamped = clampToPond(centre);
    expect(clamped.x).toBeCloseTo(centre.x, 12);
    expect(clamped.y).toBeCloseTo(centre.y, 12);
    expect(clamped.z).toBeCloseTo(centre.z, 12);
  });
});
