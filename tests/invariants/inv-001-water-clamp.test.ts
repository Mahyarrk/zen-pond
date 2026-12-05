// SPDX-License-Identifier: MIT
// INV-001 (C-034): property test — random impulse sequences (seeded, >= 1000
// impulses) stepped 10,000 frames through the height-field step function leave
// every cell finite and within clamp bounds.
import { describe, it } from 'vitest';
import {
  addImpulse,
  createHeightField,
  stepHeightField,
  WATER_CLAMP,
  type WaterTier,
} from '../../src/core/sim/water';
import { mulberry32 } from './_helpers';

const FRAMES = 10_000;
const IMPULSE_COUNT = 1_200;

interface ScheduledImpulse {
  frame: number;
  x: number;
  y: number;
  amplitude: number;
}

function scheduleImpulses(seed: number, size: number): ScheduledImpulse[] {
  const rnd = mulberry32(seed);
  return Array.from({ length: IMPULSE_COUNT }, () => ({
    frame: Math.floor(rnd() * FRAMES),
    x: rnd() * (size + 10) - 5, // contacts may land at or past the edge
    y: rnd() * (size + 10) - 5,
    // amplitudes well past the clamp, including violent splashes, on both signs
    amplitude: (rnd() < 0.5 ? -1 : 1) * (0.1 + rnd() * rnd() * 1e6),
  }));
}

function assertAllCellsClamped(
  heights: Float32Array,
  ctx: string,
): void {
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i]!;
    if (!Number.isFinite(h) || h > WATER_CLAMP || h < -WATER_CLAMP) {
      throw new Error(`${ctx}: cell ${i} = ${h} (clamp ±${WATER_CLAMP})`);
    }
  }
}

describe('INV-001 (C-034): height field survives arbitrary seeded impulse sequences', () => {
  it(`${IMPULSE_COUNT} impulses over ${FRAMES} frames keep every cell finite and within ±${WATER_CLAMP} (64x64, 3 seeds)`, () => {
    for (const seed of [1, 2, 3]) {
      const size: WaterTier = 64;
      const field = createHeightField(size);
      const impulses = scheduleImpulses(seed, size);
      let next = 0;
      for (let frame = 0; frame < FRAMES; frame++) {
        while (next < impulses.length && impulses[next]!.frame === frame) {
          const imp = impulses[next]!;
          addImpulse(field, { x: imp.x, y: imp.y, amplitude: imp.amplitude });
          next++;
        }
        stepHeightField(field);
        if (frame % 500 === 499) {
          assertAllCellsClamped(field.heights, `seed ${seed} frame ${frame}`);
        }
      }
      assertAllCellsClamped(field.heights, `seed ${seed} final`);
    }
  });

  it(`${IMPULSE_COUNT} impulses over ${FRAMES} frames keep every cell finite and within ±${WATER_CLAMP} (256x256 high tier, 1 seed)`, { timeout: 30_000 }, () => {
    const size: WaterTier = 256;
    const field = createHeightField(size);
    const impulses = scheduleImpulses(7, size);
    let next = 0;
    for (let frame = 0; frame < FRAMES; frame++) {
      while (next < impulses.length && impulses[next]!.frame === frame) {
        const imp = impulses[next]!;
        addImpulse(field, { x: imp.x, y: imp.y, amplitude: imp.amplitude });
        next++;
      }
      stepHeightField(field);
    }
    assertAllCellsClamped(field.heights, '256x256 final');
  });
});
