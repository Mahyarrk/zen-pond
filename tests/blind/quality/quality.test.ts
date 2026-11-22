// SPDX-License-Identifier: MIT
// Blind test — authored from ADR-001 clauses C-100..C-105 BEFORE any core implementation exists.
// Implementers must not edit this file (tests/blind/ is off-limits to the implementing profile).
//
// Contract pinned by this file, because no core module existed when it was written:
//
//   src/core/quality/tier.ts exports
//     type QualityTier = 'high' | 'medium' | 'low'
//     type QualityParams = {
//       waterSimRes: number            // 256 | 128 | 64
//       shadowMapSize: number          // 1024 | 0 (0 = shadows off)
//       reflections: 'planar' | 'static-cubemap' | 'none'
//       koiMaxTriangles: number        // 4000 | 2000 | 1000
//       fog: 'full' | 'reduced'
//       maxDrawCalls: number
//       maxTriangles: number
//       maxDevicePixelRatio: number
//       frameBudgetMs: number
//     }
//     const QUALITY_MATRIX: Record<QualityTier, QualityParams>
//     const DEGRADATION_CUT_ORDER: readonly string[]   // C-104, in the clause's fixed order
//     function createQualityState(tier?: QualityTier): QualityState   // default 'high'
//     function sampleFrame(state: QualityState, frameTimeMs: number): QualityTier
//     function toggleQuality(state: QualityState): QualityTier        // 'high' <-> 'low' (C-102)
//     function tierParams(tier: QualityTier): QualityParams
//
// Not unit-testable here, covered elsewhere:
//   C-100 (60 fps on iPhone 13+) — hardware measurement, ticket "on-device fps verification".
//   C-105 (4 MB gzip precache)  — build-time check, invariant INV-007.

import { describe, it, expect } from 'vitest';
import {
  QUALITY_MATRIX,
  DEGRADATION_CUT_ORDER,
  createQualityState,
  sampleFrame,
  toggleQuality,
  tierParams,
  type QualityTier,
} from '../../../src/core/quality/tier';

// Feed `ms` milliseconds of frames of the given duration; return every tier change seen.
function feed(state: ReturnType<typeof createQualityState>, frameTimeMs: number, ms: number): QualityTier[] {
  const changes: QualityTier[] = [];
  let last: QualityTier = sampleFrame(state, 0); // sampling 0 ms must not move the tier
  for (let t = 0; t < ms; t += frameTimeMs) {
    const tier = sampleFrame(state, frameTimeMs);
    if (tier !== last) {
      changes.push(tier);
      last = tier;
    }
  }
  return changes;
}

describe('C-101 / C-102 quality tiers and the budget at high tier', () => {
  it('defines exactly the three tiers high, medium, low', () => {
    expect(Object.keys(QUALITY_MATRIX).sort()).toEqual(['high', 'low', 'medium']);
  });

  it('matches the ADR quality matrix row by row', () => {
    expect(tierParams('high').waterSimRes).toBe(256);
    expect(tierParams('medium').waterSimRes).toBe(128);
    expect(tierParams('low').waterSimRes).toBe(64);

    expect(tierParams('high').shadowMapSize).toBe(1024);
    expect(tierParams('medium').shadowMapSize).toBe(0);
    expect(tierParams('low').shadowMapSize).toBe(0);

    expect(tierParams('high').reflections).toBe('planar');
    expect(tierParams('medium').reflections).toBe('static-cubemap');
    expect(tierParams('low').reflections).toBe('none');

    expect(tierParams('high').koiMaxTriangles).toBe(4000);
    expect(tierParams('medium').koiMaxTriangles).toBe(2000);
    expect(tierParams('low').koiMaxTriangles).toBe(1000);

    expect(tierParams('high').fog).toBe('full');
    expect(tierParams('medium').fog).toBe('full');
    expect(tierParams('low').fog).toBe('reduced');
  });

  it('honours the C-101 per-frame budget at high tier', () => {
    const high = tierParams('high');
    expect(high.maxDrawCalls).toBe(40);
    expect(high.maxTriangles).toBe(150_000);
    expect(high.maxDevicePixelRatio).toBe(2);
    expect(high.frameBudgetMs).toBeCloseTo(16.6, 5);
  });

  it('C-102: the manual toggle switches high <-> low', () => {
    const state = createQualityState('high');
    expect(toggleQuality(state)).toBe('low');
    expect(toggleQuality(state)).toBe('high');
  });
});

describe('C-103 automatic degradation', () => {
  it('steps down one level per 5 s window when the mean frame time exceeds 20 ms', () => {
    const state = createQualityState('high');
    expect(feed(state, 25, 5_200)).toEqual(['medium']); // one level, not two
    expect(feed(state, 25, 5_200)).toEqual(['low']);
    expect(feed(state, 25, 10_000)).toEqual([]); // low is the floor
  });

  it('never skips the medium tier', () => {
    const state = createQualityState('high');
    expect(feed(state, 40, 30_000)).toEqual(['medium', 'low']);
  });

  it('does not degrade while the mean stays at or under 20 ms', () => {
    const state = createQualityState('high');
    expect(feed(state, 16, 30_000)).toEqual([]);
    expect(feed(state, 20, 10_000)).toEqual([]); // exactly 20 ms is not "exceeds"
  });

  it('never steps up automatically', () => {
    const state = createQualityState('high');
    feed(state, 40, 12_000);
    expect(feed(state, 1, 60_000)).toEqual([]);
    expect(sampleFrame(state, 1)).toBe('low');
  });

  it('averages over the last 5 s only, not over all history', () => {
    const state = createQualityState('high');
    feed(state, 30, 6_000); // high -> medium
    feed(state, 5, 6_000); // window now holds only fast frames
    expect(feed(state, 5, 1_000)).toEqual([]);
  });
});

describe('C-104 fixed degradation order and the koi-count exemption', () => {
  it('cuts realism features in the clause order', () => {
    expect([...DEGRADATION_CUT_ORDER]).toEqual([
      'shadowResolution',
      'reflectionQuality',
      'fogDensity',
      'koiMeshDetail',
      'waterSimResolution',
    ]);
  });

  it('never carries a koi count in a tier', () => {
    for (const tier of ['high', 'medium', 'low'] as const) {
      const params = tierParams(tier) as Record<string, unknown>;
      expect(Object.keys(params).filter((k) => /koi/i.test(k) && !/triangles/i.test(k))).toEqual([]);
    }
  });
});
