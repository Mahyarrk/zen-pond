// SPDX-License-Identifier: MIT
// ADR-001 C-031, C-101..C-105 — quality tiers as testable contracts: water sim
// resolution per tier (C-031), the high-tier frame budget (C-101), the tier
// parameter matrix (C-102), devicePixelRatio cap and the frame-budget check.
import type { QualityTier } from '../core/settings/store';

/** Water sim grid edge per tier — clause C-031 exactly: 256 high, 128 medium, 64 low. */
export const WATER_SIM_RESOLUTION = {
  high: 256,
  medium: 128,
  low: 64,
} as const satisfies Record<QualityTier, 256 | 128 | 64>;

/** High-tier per-frame budget — clause C-101 exactly. */
export const FRAME_BUDGET = {
  maxDrawCalls: 40,
  maxTriangles: 150_000,
  maxPixelRatio: 2,
  frameMs: 16.6,
} as const;

export type ReflectionMode = 'planar-probe' | 'static-cubemap' | 'none';
export type FogMode = 'full' | 'reduced';

export interface QualityParams {
  tier: QualityTier;
  simResolution: 256 | 128 | 64;
  /** 0 = shadows off. High 1024, medium/low off (C-102). */
  shadowMapSize: 1024 | 0;
  reflections: ReflectionMode;
  /** Koi LOD triangle budget (C-102: 4k/2k/1k). */
  koiTriangles: 4000 | 2000 | 1000;
  fog: FogMode;
}

/** Quality matrix — clause C-102. */
export function resolveQuality(tier: QualityTier): QualityParams {
  switch (tier) {
    case 'high':
      return { tier, simResolution: 256, shadowMapSize: 1024, reflections: 'planar-probe', koiTriangles: 4000, fog: 'full' };
    case 'medium':
      return { tier, simResolution: 128, shadowMapSize: 0, reflections: 'static-cubemap', koiTriangles: 2000, fog: 'full' };
    case 'low':
      return { tier, simResolution: 64, shadowMapSize: 0, reflections: 'none', koiTriangles: 1000, fog: 'reduced' };
  }
}

/** devicePixelRatio cap of 2 at every tier (C-101). */
export function clampPixelRatio(ratio: number): number {
  return Math.min(ratio, FRAME_BUDGET.maxPixelRatio);
}

export interface FrameSample {
  drawCalls: number;
  triangles: number;
  frameMs: number;
}

/** Inclusive of every limit (C-101): a frame exactly at the limits is within budget. */
export function isWithinFrameBudget(sample: FrameSample): boolean {
  return (
    sample.drawCalls <= FRAME_BUDGET.maxDrawCalls &&
    sample.triangles <= FRAME_BUDGET.maxTriangles &&
    sample.frameMs <= FRAME_BUDGET.frameMs
  );
}
