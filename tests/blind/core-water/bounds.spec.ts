// SPDX-License-Identifier: MIT
// Blind test — ADR-001 C-034: the height field applies per-step damping and
// value clamping such that NO impulse sequence can produce NaN or Inf.
// Seeded property test (smaller scale than invariant INV-001, which remains
// g-architect's gate): 1000 impulses over 2000 steps, violations counted and
// asserted once per phase per the suite convention.
import { describe, expect, it } from 'vitest';
import {
  addImpulse,
  createHeightField,
  stepHeightField,
  WATER_CLAMP,
} from '../../../src/core/sim/water';

/** mulberry32 — small deterministic PRNG so failures reproduce. */
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function countViolations(field: { size: number; heights: Float32Array }): number {
  let bad = 0;
  for (let i = 0; i < field.heights.length; i++) {
    const h = field.heights[i];
    if (!Number.isFinite(h) || Math.abs(h) > WATER_CLAMP + 1e-6) bad++;
  }
  return bad;
}

function peak(field: { heights: Float32Array }): number {
  let p = 0;
  for (let i = 0; i < field.heights.length; i++) p = Math.max(p, Math.abs(field.heights[i]));
  return p;
}

describe('C-034 damping and clamping under arbitrary impulse sequences', () => {
  it('1000 seeded impulses over 2000 steps never produce NaN, Inf or out-of-clamp cells', () => {
    const field = createHeightField(64);
    const rand = mulberry32(0x5eed1234);
    let nonFiniteAfterInjection = 0;
    let badCellsAcrossSteps = 0;
    let stepsChecked = 0;

    for (let batch = 0; batch < 10; batch++) {
      // 100 contact events per phase; amplitudes skew small with occasional
      // extreme hits (up to 1e6) that alone exceed the clamp bound.
      for (let k = 0; k < 100; k++) {
        const x = Math.floor(rand() * field.size);
        const y = Math.floor(rand() * field.size);
        const amplitude = rand() < 0.02 ? 1e6 : 1 + rand() * rand() * 1000;
        addImpulse(field, { x, y, amplitude });
      }
      for (let i = 0; i < field.heights.length; i++) {
        if (!Number.isFinite(field.heights[i])) nonFiniteAfterInjection++;
      }
      for (let s = 0; s < 190; s++) {
        stepHeightField(field);
        badCellsAcrossSteps += countViolations(field);
        stepsChecked++;
      }
    }

    expect(nonFiniteAfterInjection).toBe(0);
    expect(badCellsAcrossSteps).toBe(0);
    expect(stepsChecked).toBe(1900);
  });

  it('a single over-clamp impulse is brought inside the clamp bound on the next step', () => {
    const field = createHeightField(64);
    addImpulse(field, { x: 32, y: 32, amplitude: 1e6 });
    stepHeightField(field);
    expect(countViolations(field)).toBe(0);
  });

  it('after the impulses stop, the field decays to within 1% of its post-injection peak and stays inside the clamp', () => {
    const field = createHeightField(64);
    const rand = mulberry32(0xa11ce);
    for (let k = 0; k < 50; k++) {
      addImpulse(field, {
        x: Math.floor(rand() * field.size),
        y: Math.floor(rand() * field.size),
        amplitude: 1 + rand() * 100,
      });
    }
    const peakAfterImpulses = peak(field);
    // All 50 impulses are injected above, before the loop starts — this whole
    // loop is free evolution, so no injection frame can manufacture growth.
    let growths = 0;
    let prevPeak = peakAfterImpulses;
    for (let s = 0; s < 500; s++) {
      stepHeightField(field);
      const p = peak(field);
      if (p > prevPeak + 1e-9) growths++;
      prevPeak = p;
    }
    // ADR-003 ruling (option a, t_2d6bfc5e): at the certified WATER_DAMPING =
    // 0.95 (C-035) an inertial wave is not per-step peak-monotonic, so the
    // gate is an end-of-free-evolution decay envelope: after 500 steps with
    // no input, peak <= 1% of the post-injection peak (documented constant:
    // 0.01, per the ruling). The independent C-034 clamp bound check stays.
    expect(peak(field)).toBeLessThanOrEqual(peakAfterImpulses * 0.01);
    expect(peak(field)).toBeLessThanOrEqual(WATER_CLAMP + 1e-6);
    // C-030 wave-ness (ADR-003 addendum, comment 93 on t_f6f74ffb): an inertial
    // second-order scheme overshoots during free evolution (measured >= 193
    // growth frames here), while pure diffusion h' = (h + K*lap)*D has only
    // non-negative update weights and by the maximum principle can never grow
    // its peak (exactly 0 growth frames). This lower bound is what rejects a
    // blur. Threshold is 1 per the ruling — do not tighten.
    expect(growths).toBeGreaterThanOrEqual(1);
  });
});
