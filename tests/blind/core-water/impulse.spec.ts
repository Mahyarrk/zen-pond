// SPDX-License-Identifier: MIT
// Blind test — ADR-001 C-033: every water contact event injects an impulse
// into the height field AT THE CONTACT POINT, visible in the same frame
// (i.e. addImpulse mutates the field synchronously, before any step).
import { describe, expect, it } from 'vitest';
import {
  addImpulse,
  createHeightField,
  type HeightField,
  type Impulse,
} from '../../../src/core/sim/water';

/** Row-major index of a cell (the usual grid convention). */
function idx(field: HeightField, x: number, y: number): number {
  return y * field.size + x;
}

/** Chebyshev distance from the contact point, per cell. */
function snapshot(field: HeightField): Float32Array {
  return Float32Array.from(field.heights);
}

describe('C-033 impulse injection', () => {
  it('an impulse takes effect without a step (same frame)', () => {
    const field = createHeightField(64);
    const before = snapshot(field);
    addImpulse(field, { x: 32, y: 32, amplitude: 1 });
    let changed = 0;
    for (let i = 0; i < field.heights.length; i++) {
      if (field.heights[i] !== before[i]) changed++;
    }
    expect(changed).toBeGreaterThan(0);
  });

  it('the impulse lands at the contact point: the contact cell changes', () => {
    const field = createHeightField(64);
    const before = snapshot(field);
    addImpulse(field, { x: 20, y: 40, amplitude: 2 });
    expect(field.heights[idx(field, 20, 40)]).not.toBe(before[idx(field, 20, 40)]);
  });

  it('the largest change is at or immediately beside the contact point', () => {
    const field = createHeightField(64);
    const before = snapshot(field);
    const at: Impulse = { x: 10, y: 50, amplitude: 3 };
    addImpulse(field, at);
    let bestDelta = 0;
    let bestDist = Infinity;
    for (let y = 0; y < field.size; y++) {
      for (let x = 0; x < field.size; x++) {
        const d = Math.abs(field.heights[idx(field, x, y)] - before[idx(field, x, y)]);
        if (d > bestDelta) {
          bestDelta = d;
          bestDist = Math.max(Math.abs(x - at.x), Math.abs(y - at.y));
        }
      }
    }
    expect(bestDelta).toBeGreaterThan(0);
    expect(bestDist).toBeLessThanOrEqual(1);
  });

  it('injection stays local: cells farther than 2 from the contact point are untouched before any step', () => {
    const field = createHeightField(64);
    const before = snapshot(field);
    const at: Impulse = { x: 30, y: 30, amplitude: 1 };
    addImpulse(field, at);
    let farChanged = 0;
    for (let y = 0; y < field.size; y++) {
      for (let x = 0; x < field.size; x++) {
        const dist = Math.max(Math.abs(x - at.x), Math.abs(y - at.y));
        if (dist > 2 && field.heights[idx(field, x, y)] !== before[idx(field, x, y)]) farChanged++;
      }
    }
    expect(farChanged).toBe(0);
  });

  it('every contact event in a frame has an effect: the second impulse is not idempotent', () => {
    const field = createHeightField(64);
    addImpulse(field, { x: 32, y: 32, amplitude: 1 });
    const afterOne = snapshot(field);
    addImpulse(field, { x: 32, y: 32, amplitude: 1 });
    let changed = 0;
    for (let i = 0; i < field.heights.length; i++) {
      if (field.heights[i] !== afterOne[i]) changed++;
    }
    expect(changed).toBeGreaterThan(0);
  });

  it('different contact points inject at their own points', () => {
    const field = createHeightField(64);
    addImpulse(field, { x: 5, y: 5, amplitude: 2 });
    const afterFirst = snapshot(field);
    addImpulse(field, { x: 50, y: 50, amplitude: 2 });
    expect(field.heights[idx(field, 50, 50)]).not.toBe(afterFirst[idx(field, 50, 50)]);
  });

  it('impulses at the grid border work (contacts happen at the pond edge too)', () => {
    const field = createHeightField(64);
    const before = snapshot(field);
    addImpulse(field, { x: 0, y: 0, amplitude: 1 });
    expect(field.heights[idx(field, 0, 0)]).not.toBe(before[idx(field, 0, 0)]);
    let bad = 0;
    for (let i = 0; i < field.heights.length; i++) {
      if (!Number.isFinite(field.heights[i])) bad++;
    }
    expect(bad).toBe(0);
  });
});
