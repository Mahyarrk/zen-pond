// SPDX-License-Identifier: MIT
// Blind test — ADR-001 C-030 (physics aspect per ADR-002 §2.2: core/sim/water.ts
// is the authoritative reference implementation of the height-field physics):
// a real height-field wave simulation — the field evolves per step, energy
// spreads with time, and it is not a precomputed or baked animation.
//
// The GPU surface (C-030 pass structure, C-031 render parameter, C-032 render
// targets) is owned by src/render/waterSimGPU.ts and gated by the C-037
// conformance test in the render suite (ADR-002 §2.4); it is intentionally
// not asserted here — this suite gates the CPU physics reference.
import { describe, expect, it } from 'vitest';
import {
  addImpulse,
  createHeightField,
  stepHeightField,
} from '../../../src/core/sim/water';

function chebyshevNonZeroCount(field: { size: number; heights: Float32Array }, minDist: number, cx: number, cy: number): number {
  let count = 0;
  for (let y = 0; y < field.size; y++) {
    for (let x = 0; x < field.size; x++) {
      if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) >= minDist && field.heights[y * field.size + x] !== 0) count++;
    }
  }
  return count;
}

function peak(field: { heights: Float32Array }): number {
  let p = 0;
  for (let i = 0; i < field.heights.length; i++) p = Math.max(p, Math.abs(field.heights[i]));
  return p;
}

describe('C-030 height-field evolution (CPU reference)', () => {
  it('the field keeps evolving while energy is present (not baked or frozen)', () => {
    const field = createHeightField(64);
    addImpulse(field, { x: 32, y: 32, amplitude: 1 });
    let distinctSnapshots = 1;
    let prev = Float32Array.from(field.heights);
    for (let s = 0; s < 20; s++) {
      stepHeightField(field);
      let same = true;
      for (let i = 0; i < field.heights.length; i++) {
        if (field.heights[i] !== prev[i]) {
          same = false;
          break;
        }
      }
      if (!same) distinctSnapshots++;
      prev = Float32Array.from(field.heights);
    }
    // A baked animation frozen at the impulse frame would yield 1; a real
    // per-frame sim keeps changing.
    expect(distinctSnapshots).toBeGreaterThan(10);
  });

  it('energy spreads away from the contact point over time', () => {
    const field = createHeightField(64);
    addImpulse(field, { x: 32, y: 32, amplitude: 4 });
    for (let s = 0; s < 100; s++) stepHeightField(field);
    // 100 steps of a per-frame propagation pass must carry ripples well
    // beyond 8 cells from the contact point.
    expect(chebyshevNonZeroCount(field, 8, 32, 32)).toBeGreaterThan(0);
  });

  it('damping actually dissipates: the peak decays substantially without new input', () => {
    const field = createHeightField(64);
    addImpulse(field, { x: 32, y: 32, amplitude: 4 });
    const peakStart = peak(field);
    for (let s = 0; s < 50; s++) stepHeightField(field);
    expect(peak(field)).toBeLessThanOrEqual(peakStart * 0.5);
  });

  it('free evolution stays inside the decay envelope: the peak falls below 1% of its initial value', () => {
    const field = createHeightField(64);
    addImpulse(field, { x: 32, y: 32, amplitude: 4 });
    const peakStart = peak(field);
    let growths = 0;
    let prevPeak = peakStart;
    for (let s = 0; s < 200; s++) {
      stepHeightField(field);
      const p = peak(field);
      if (p > prevPeak + 1e-9) growths++;
      prevPeak = p;
    }
    // ADR-003 ruling (option a, t_2d6bfc5e): an inertial wave at the certified
    // WATER_DAMPING = 0.95 (C-035) is not per-step peak-monotonic — the h_prev
    // coefficient of -0.95 can overshoot ~1.33x the initial peak on the first
    // step — so no second-order wave scheme can pass a zero-tolerance
    // monotonicity gate. The gate is therefore an end-of-free-evolution decay
    // envelope: after 200 steps with no input, peak <= 1% of the initial peak
    // (documented constant: 0.01, per the ruling). C-030 wave, C-035 constants.
    expect(peak(field)).toBeLessThanOrEqual(peakStart * 0.01);
    // C-030 wave-ness (ADR-003 addendum, comment 93 on t_f6f74ffb): an inertial
    // second-order scheme overshoots during free evolution (measured >= 82
    // growth frames here), while pure diffusion h' = (h + K*lap)*D has only
    // non-negative update weights and by the maximum principle can never grow
    // its peak (exactly 0 growth frames). This lower bound is what rejects a
    // blur. Threshold is 1 per the ruling — do not tighten.
    expect(growths).toBeGreaterThanOrEqual(1);
  });
});
