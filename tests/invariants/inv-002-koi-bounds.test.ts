// SPDX-License-Identifier: MIT
// INV-002 (C-045): property test — random behavior updates plus random
// nudge/drag impulses keep every koi position inside the pond boundary for all
// seeds. External impulses are applied the way the interaction layer hands
// them over: as velocity bursts on the pod before updatePod.
import { describe, expect, it } from 'vitest';
import {
  createPod,
  POND_BOUNDS,
  updatePod,
  type PelletRef,
} from '../../src/core/koi/behavior';
import { mulberry32 } from './_helpers';

const FRAMES = 3_000;
const SEEDS = [7, 42, 2026, 99, 123_456_789];

describe('INV-002 (C-045): random behavior + impulses keep every koi inside the pond', () => {
  it(`no koi ever leaves POND_BOUNDS over ${FRAMES} frames (${SEEDS.length} seeds)`, () => {
    for (const seed of SEEDS) {
      const rnd = mulberry32(seed);
      const pod = createPod(1 + Math.floor(rnd() * 16));
      const violations: string[] = [];
      for (let frame = 0; frame < FRAMES; frame++) {
        // random nudge/drag impulses: external velocity bursts, sometimes violent
        for (const koi of pod.koi) {
          if (rnd() < 0.1) {
            koi.velocity = {
              x: (rnd() - 0.5) * 60,
              y: (rnd() - 0.5) * 10,
              z: (rnd() - 0.5) * 60,
            };
          }
        }
        // random feeding scenes
        const pellets: PelletRef[] =
          rnd() < 0.3
            ? Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => ({
                position: { x: (rnd() - 0.5) * 24, y: -0.2, z: (rnd() - 0.5) * 24 },
              }))
            : [];
        updatePod(pod, 0.008 + rnd() * 0.05, pellets);
        for (const koi of pod.koi) {
          const { position } = koi;
          if (
            !Number.isFinite(position.x) ||
            !Number.isFinite(position.y) ||
            !Number.isFinite(position.z) ||
            position.x < POND_BOUNDS.min.x ||
            position.x > POND_BOUNDS.max.x ||
            position.y < POND_BOUNDS.min.y ||
            position.y > POND_BOUNDS.max.y ||
            position.z < POND_BOUNDS.min.z ||
            position.z > POND_BOUNDS.max.z
          ) {
            violations.push(`seed ${seed} frame ${frame} koi ${koi.id} at ${JSON.stringify(position)}`);
          }
        }
      }
      expect(violations, `seed ${seed}`).toEqual([]);
    }
  });
});
