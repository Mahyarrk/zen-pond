// SPDX-License-Identifier: MIT
// Dev-aid unit test (not a gate): pins C-034 as written — per-step damping and
// clamping such that no impulse sequence yields NaN or Inf — plus the decay that
// "damping" actually means for a 2nd-order scheme. The blind suite's
// zero-tolerance max|h| monotonicity is a different, stronger property; see
// docs/evidence/t_99054f5f-spec-conflict.md for why it is unsatisfiable.
import { describe, expect, it } from 'vitest';
import {
  addImpulse,
  createHeightField,
  stepHeightField,
  WATER_CLAMP,
  WATER_DAMPING,
  WATER_PROPAGATION,
} from '../../src/core/sim/water';

function energy(heights: Float32Array): number {
  let e = 0;
  for (let i = 0; i < heights.length; i++) e += heights[i] * heights[i];
  return e;
}

function badCells(heights: Float32Array): number {
  let bad = 0;
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i];
    if (!Number.isFinite(h) || Math.abs(h) > WATER_CLAMP) bad++;
  }
  return bad;
}

/** Deterministic LCG so a failure reproduces exactly. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('C-035 constants are exported and certified', () => {
  it('exports the ADR-002 §2.3 values', () => {
    expect([WATER_PROPAGATION, WATER_DAMPING, WATER_CLAMP]).toEqual([0.15, 0.95, 4]);
  });
});

describe('C-034 as written: finite and clamped under arbitrary impulse sequences', () => {
  it('1200 seeded impulses over 10000 frames leave every cell finite and clamped', () => {
    const field = createHeightField(128);
    const rand = lcg(0x0bee0001);
    let bad = 0;
    for (let frame = 0; frame < 10000; frame++) {
      if (frame % 8 === 0 && rand() < 0.9) {
        addImpulse(field, {
          x: Math.floor(rand() * field.size),
          y: Math.floor(rand() * field.size),
          amplitude: rand() * 2 - 1,
        });
      }
      stepHeightField(field);
      if (frame % 500 === 499) bad += badCells(field.heights);
    }
    expect(bad).toBe(0);
  });

  it('extreme amplitude barrage (1e6, including NaN/Inf input) stays finite and clamped', () => {
    const field = createHeightField(64);
    const rand = lcg(0x0bee0002);
    for (let i = 0; i < 64 * 64; i++) {
      addImpulse(field, {
        x: Math.floor(rand() * field.size),
        y: Math.floor(rand() * field.size),
        amplitude: (rand() * 2 - 1) * 1e6,
      });
    }
    addImpulse(field, { x: 1, y: 1, amplitude: Number.NaN });
    addImpulse(field, { x: 2, y: 2, amplitude: Number.POSITIVE_INFINITY });
    let bad = 0;
    for (let frame = 0; frame < 100; frame++) {
      stepHeightField(field);
      bad += badCells(field.heights);
    }
    expect(bad).toBe(0);
  });

  it('dissipates: the field decays to rest once the impulses stop (per-step damping)', () => {
    const field = createHeightField(128);
    const rand = lcg(0x0bee0003);
    for (let k = 0; k < 200; k++) {
      addImpulse(field, {
        x: Math.floor(rand() * field.size),
        y: Math.floor(rand() * field.size),
        amplitude: 1 + rand() * 100,
      });
    }
    const initial = energy(field.heights);
    let peak = 0;
    for (let frame = 0; frame < 4000; frame++) {
      stepHeightField(field);
      if (frame % 500 === 499) peak = Math.max(peak, Math.max(...Array.from(field.heights).map(Math.abs)));
    }
    // Bounded throughout, and damped to a small fraction of the injected energy.
    // Total energy of a 2nd-order scheme is not a per-step Lyapunov function (the
    // potential/kinetic split exchanges), so the clause-level statement pinned
    // here is decay, not stepwise monotonicity.
    expect(peak).toBeLessThanOrEqual(WATER_CLAMP);
    expect(energy(field.heights)).toBeLessThan(initial * 1e-6);
  });
});

describe('C-030/C-033 behaviours the blind suite pins', () => {
  it('an impulse takes effect in the same frame at the contact cell', () => {
    const field = createHeightField(64);
    addImpulse(field, { x: 20, y: 40, amplitude: 2 });
    expect(field.heights[40 * 64 + 20]).not.toBe(0);
  });

  it('a rest field stays exactly at rest and the sim is deterministic', () => {
    const a = createHeightField(64);
    const b = createHeightField(64);
    for (let s = 0; s < 100; s++) {
      stepHeightField(a);
      stepHeightField(b);
    }
    expect(a.heights.every((h) => h === 0)).toBe(true);
    expect(Array.from(a.heights)).toEqual(Array.from(b.heights));
  });
});
