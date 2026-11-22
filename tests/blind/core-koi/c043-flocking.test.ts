// SPDX-License-Identifier: MIT
// C-043: flocking uses separation, alignment and cohesion computed over a bounded neighbor radius in core.
import { describe, expect, it } from 'vitest';
import { flockingForces, type Koi, type Vec3 } from '../../../src/core/koi/behavior';
import { rng } from './_rng';

const koiAt = (id: number, position: Vec3, velocity: Vec3 = { x: 0, y: 0, z: 0 }): Koi => ({
  id,
  position,
  velocity,
  behavior: 'idle',
});
const length = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

const SELF = koiAt(0, { x: 0, y: 0, z: 0 });
const RADIUS = 1.5;

describe('C-043 flocking forces', () => {
  it('is zero with no neighbors', () => {
    const f = flockingForces(SELF, [], RADIUS);
    expect(length(f.separation)).toBe(0);
    expect(length(f.alignment)).toBe(0);
    expect(length(f.cohesion)).toBe(0);
  });

  it('ignores neighbors outside the bounded radius', () => {
    const far = koiAt(1, { x: RADIUS * 2, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
    const f = flockingForces(SELF, [far], RADIUS);
    expect(length(f.separation), 'separation leaked past the neighbor radius').toBe(0);
    expect(length(f.alignment), 'alignment leaked past the neighbor radius').toBe(0);
    expect(length(f.cohesion), 'cohesion leaked past the neighbor radius').toBe(0);
  });

  it('separation points away from a close neighbor', () => {
    const neighbor = koiAt(1, { x: 0.05, y: 0, z: 0 });
    const f = flockingForces(SELF, [neighbor], RADIUS);
    expect(f.separation.x, 'separation must push away from the neighbor (-x here)').toBeLessThan(0);
  });

  it('alignment follows the neighbor heading', () => {
    const self = koiAt(0, { x: 0, y: 0, z: 0 }, { x: -1, y: 0, z: 0 });
    const neighbor = koiAt(1, { x: 0, y: 0, z: 0.05 }, { x: 1, y: 0, z: 0 });
    const f = flockingForces(self, [neighbor], RADIUS);
    expect(f.alignment.x, 'alignment must steer toward the neighbor heading (+x here)').toBeGreaterThan(0);
  });

  it('cohesion pulls toward the neighbor centroid', () => {
    const neighbor = koiAt(1, { x: 0, y: 0, z: 0.05 });
    const f = flockingForces(SELF, [neighbor], RADIUS);
    expect(f.cohesion.z, 'cohesion must point at the neighbor centroid (+z here)').toBeGreaterThan(0);
  });

  it('stays finite on dense random crowds', () => {
    const rand = rng(10043);
    const center = { x: 0, y: 0, z: 0 };
    for (let trial = 0; trial < 200; trial++) {
      const neighbors: Koi[] = [];
      for (let i = 0; i < 16; i++) {
        neighbors.push(
          koiAt(i, {
            x: center.x + (rand() - 0.5) * RADIUS,
            y: center.y + (rand() - 0.5) * RADIUS,
            z: center.z + (rand() - 0.5) * RADIUS,
          }, { x: rand() - 0.5, y: rand() - 0.5, z: rand() - 0.5 }),
        );
      }
      const f = flockingForces(SELF, neighbors, RADIUS);
      for (const v of [f.separation, f.alignment, f.cohesion]) {
        expect(Number.isFinite(length(v)), `non-finite flocking force in trial ${trial}`).toBe(true);
      }
    }
  });

  it('is bounded in influence: a single distant neighbor cannot outpull a close one', () => {
    const close = koiAt(1, { x: 0.05, y: 0, z: 0 });
    const mid = koiAt(2, { x: RADIUS * 0.5, y: 0, z: 0 });
    const closeForce = length(flockingForces(SELF, [close], RADIUS).separation);
    const midForce = length(flockingForces(SELF, [mid], RADIUS).separation);
    expect(closeForce).toBeGreaterThanOrEqual(midForce);
    expect(dot(flockingForces(SELF, [close], RADIUS).separation, { x: 1, y: 0, z: 0 })).toBeLessThan(0);
  });
});
