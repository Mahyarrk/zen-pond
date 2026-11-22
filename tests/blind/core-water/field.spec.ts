// SPDX-License-Identifier: MIT
// Blind test — ADR-001 C-031: simulation resolution is a quality-tier
// parameter: 256x256 high, 128x128 medium, 64x64 low. Plus the basic
// height-field contract the rest of the suite relies on (rest state stays at
// rest; identical histories produce identical fields).
import { describe, expect, it } from 'vitest';
import {
  createHeightField,
  stepHeightField,
  type WaterTier,
} from '../../../src/core/sim/water';

const TIERS: WaterTier[] = [256, 128, 64];

describe('C-031 quality tiers', () => {
  for (const size of TIERS) {
    it(`creates a ${size}x${size} height field for tier ${size}`, () => {
      const field = createHeightField(size);
      expect(field.size).toBe(size);
      expect(field.heights.length).toBe(size * size);
    });

    it(`tier ${size} field starts finite (a calm pond has no NaN/Inf cells)`, () => {
      const field = createHeightField(size);
      let bad = 0;
      for (let i = 0; i < field.heights.length; i++) {
        if (!Number.isFinite(field.heights[i])) bad++;
      }
      expect(bad).toBe(0);
    });
  }

  it('a field at rest stays at rest: stepping without impulses changes nothing', () => {
    // C-033 makes impulses the only energy source; with none injected the
    // height field must not invent motion.
    const field = createHeightField(64);
    const before = Float32Array.from(field.heights);
    for (let s = 0; s < 100; s++) stepHeightField(field);
    let drift = 0;
    for (let i = 0; i < field.heights.length; i++) {
      if (field.heights[i] !== before[i]) drift++;
    }
    expect(drift).toBe(0);
  });

  it('is deterministic: identical fields with identical histories stay identical', () => {
    const a = createHeightField(64);
    const b = createHeightField(64);
    for (let s = 0; s < 50; s++) {
      stepHeightField(a);
      stepHeightField(b);
    }
    let diff = 0;
    for (let i = 0; i < a.heights.length; i++) {
      if (a.heights[i] !== b.heights[i]) diff++;
    }
    expect(diff).toBe(0);
  });
});
