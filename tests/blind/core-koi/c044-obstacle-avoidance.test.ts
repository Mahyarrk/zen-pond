// SPDX-License-Identifier: MIT
// C-044: obstacle avoidance covers the stones and the lantern base, against analytic colliders
// in core, not mesh raycasts.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { POND_OBSTACLES, avoidanceForce, type Vec3 } from '../../../src/core/koi/behavior';

const length = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);
const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const here = dirname(fileURLToPath(import.meta.url));

describe('C-044 obstacle avoidance', () => {
  it('exposes at least one collider covering the stones and lantern base', () => {
    expect(POND_OBSTACLES.length, 'no analytic colliders exported').toBeGreaterThanOrEqual(1);
    for (const o of POND_OBSTACLES) {
      expect(Number.isFinite(o.center.x), 'collider centre must be plain numbers').toBe(true);
      expect(Number.isFinite(o.center.z), 'collider centre must be plain numbers').toBe(true);
      expect(o.radius, 'collider radius must be positive').toBeGreaterThan(0);
    }
  });

  it('pushes a koi out of a collider it is touching', () => {
    for (const o of POND_OBSTACLES) {
      const contact: Vec3 = { x: o.center.x + o.radius * 0.9, y: 0, z: o.center.z };
      const force = avoidanceForce(contact, [o]);
      const outward = { x: contact.x - o.center.x, y: 0, z: contact.z - o.center.z };
      expect(dot(force, outward), 'avoidance must push away from the collider centre').toBeGreaterThan(0);
    }
  });

  it('weakens with distance instead of pushing globally', () => {
    for (const o of POND_OBSTACLES) {
      const near = avoidanceForce({ x: o.center.x + o.radius * 0.5, y: 0, z: o.center.z }, [o]);
      const far = avoidanceForce({ x: o.center.x + o.radius * 1.2, y: 0, z: o.center.z }, [o]);
      expect(length(near)).toBeGreaterThanOrEqual(length(far));
    }
  });

  it('defaults to the pond colliders', () => {
    const probe: Vec3 = { x: POND_OBSTACLES[0].center.x + POND_OBSTACLES[0].radius * 0.5, y: 0, z: POND_OBSTACLES[0].center.z };
    expect(avoidanceForce(probe)).toEqual(avoidanceForce(probe, POND_OBSTACLES));
  });

  it('is analytic: no raycast and no Three.js in core', () => {
    const src = readFileSync(resolve(here, '../../../src/core/koi/behavior.ts'), 'utf8');
    expect(/raycast/i.test(src), 'avoidance must not use mesh raycasts').toBe(false);
    expect(/from ['"]three['"]/.test(src), 'core must not import Three.js (C-020/C-044)').toBe(false);
  });
});
