// SPDX-License-Identifier: MIT
// Render adapter unit tests — C-031 tier resolutions, C-101 frame budget,
// C-102 quality matrix. The blind contract (tests/blind/render, author's
// file) pins the same clauses independently; these pin the matrix shape.
import { describe, expect, it } from 'vitest';
import {
  FRAME_BUDGET,
  WATER_SIM_RESOLUTION,
  clampPixelRatio,
  isWithinFrameBudget,
  resolveQuality,
} from '../../../src/render/quality';

describe('C-031 water sim resolution per tier', () => {
  it('maps tiers to the clause resolutions', () => {
    expect(WATER_SIM_RESOLUTION.high).toBe(256);
    expect(WATER_SIM_RESOLUTION.medium).toBe(128);
    expect(WATER_SIM_RESOLUTION.low).toBe(64);
  });

  it('resolveQuality carries the same resolution', () => {
    expect(resolveQuality('high').simResolution).toBe(256);
    expect(resolveQuality('medium').simResolution).toBe(128);
    expect(resolveQuality('low').simResolution).toBe(64);
  });
});

describe('C-102 quality matrix', () => {
  it('high: 1024 shadows, planar probe, 4k koi tris, full fog', () => {
    const q = resolveQuality('high');
    expect(q.shadowMapSize).toBe(1024);
    expect(q.reflections).toBe('planar-probe');
    expect(q.koiTriangles).toBe(4000);
    expect(q.fog).toBe('full');
  });

  it('medium: shadows off, static cubemap, 2k tris, full fog', () => {
    const q = resolveQuality('medium');
    expect(q.shadowMapSize).toBe(0);
    expect(q.reflections).toBe('static-cubemap');
    expect(q.koiTriangles).toBe(2000);
    expect(q.fog).toBe('full');
  });

  it('low: shadows off, no reflections, 1k tris, reduced fog', () => {
    const q = resolveQuality('low');
    expect(q.shadowMapSize).toBe(0);
    expect(q.reflections).toBe('none');
    expect(q.koiTriangles).toBe(1000);
    expect(q.fog).toBe('reduced');
  });
});

describe('C-101 frame budget', () => {
  it('holds the clause limits', () => {
    expect(FRAME_BUDGET.maxDrawCalls).toBe(40);
    expect(FRAME_BUDGET.maxTriangles).toBe(150_000);
    expect(FRAME_BUDGET.maxPixelRatio).toBe(2);
    expect(FRAME_BUDGET.frameMs).toBe(16.6);
  });

  it('accepts frames at and under the limits', () => {
    expect(isWithinFrameBudget({ drawCalls: 40, triangles: 150_000, frameMs: 16.6 })).toBe(true);
    expect(isWithinFrameBudget({ drawCalls: 0, triangles: 0, frameMs: 0 })).toBe(true);
  });

  it('rejects any limit overrun', () => {
    expect(isWithinFrameBudget({ drawCalls: 41, triangles: 150_000, frameMs: 16.6 })).toBe(false);
    expect(isWithinFrameBudget({ drawCalls: 40, triangles: 150_001, frameMs: 16.6 })).toBe(false);
    expect(isWithinFrameBudget({ drawCalls: 40, triangles: 150_000, frameMs: 16.7 })).toBe(false);
  });
});

describe('C-101 devicePixelRatio cap', () => {
  it('caps above 2 and preserves 2 and below', () => {
    expect(clampPixelRatio(3)).toBe(2);
    expect(clampPixelRatio(2.75)).toBe(2);
    expect(clampPixelRatio(2)).toBe(2);
    expect(clampPixelRatio(1.5)).toBe(1.5);
    expect(clampPixelRatio(1)).toBe(1);
  });
});
