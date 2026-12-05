// SPDX-License-Identifier: MIT
// Dev-aid unit tests for src/core/quality/tier.ts — edge cases the blind
// suite does not cover. Not a gate; tests/blind/quality is the gate.
import { describe, expect, it } from 'vitest';
import { createQualityState, sampleFrame, toggleQuality, tierParams } from '../../src/core/quality/tier';

describe('quality tier edges', () => {
  it('a single oversized frame degrades once the window exceeds 5 s', () => {
    const state = createQualityState('high');
    expect(sampleFrame(state, 6_000)).toBe('medium');
  });

  it('a partially filled window never degrades, even with a huge mean', () => {
    const state = createQualityState('high');
    for (let i = 0; i < 10; i++) sampleFrame(state, 400); // 10 x 400 ms = 4000 ms < 5000 ms
    expect(state.tier).toBe('high');
  });

  it('toggle from medium returns to high (C-102 defines only high <-> low; medium is auto-only)', () => {
    const state = createQualityState('medium');
    expect(toggleQuality(state)).toBe('high');
    expect(toggleQuality(state)).toBe('low');
  });

  it('budget fields are identical across tiers (C-101 defines them at high tier)', () => {
    const high = tierParams('high');
    for (const tier of ['medium', 'low'] as const) {
      expect(tierParams(tier).maxDrawCalls).toBe(high.maxDrawCalls);
      expect(tierParams(tier).maxTriangles).toBe(high.maxTriangles);
      expect(tierParams(tier).maxDevicePixelRatio).toBe(high.maxDevicePixelRatio);
      expect(tierParams(tier).frameBudgetMs).toBe(high.frameBudgetMs);
    }
  });
});
