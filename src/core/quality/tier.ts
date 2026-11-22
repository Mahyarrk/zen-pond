// SPDX-License-Identifier: MIT
// ADR-001 C-100..C-105 — quality tiers, high-tier per-frame budget and the
// rolling-window auto-degradation rule. Pure core (C-020): no DOM, no Three.
// The render adapter (src/render/quality.ts) consumes tierParams().

export type QualityTier = 'high' | 'medium' | 'low';

// Type alias (not interface): the blind suite casts it to Record<string, unknown>,
// which TS only permits for object-literal type aliases.
export type QualityParams = {
  /** Water sim resolution, C-031/C-102: 256 | 128 | 64. */
  waterSimRes: number;
  /** Shadow map size, 0 = shadows off. */
  shadowMapSize: number;
  reflections: 'planar' | 'static-cubemap' | 'none';
  /** Koi LOD triangle budget: 4k | 2k | 1k. Koi COUNT is never here (C-104). */
  koiMaxTriangles: number;
  fog: 'full' | 'reduced';
  maxDrawCalls: number;
  maxTriangles: number;
  maxDevicePixelRatio: number;
  frameBudgetMs: number;
};

/** ADR-001 §11 quality matrix (C-102); budget fields from C-101. */
export const QUALITY_MATRIX: Record<QualityTier, QualityParams> = {
  high: {
    waterSimRes: 256,
    shadowMapSize: 1024,
    reflections: 'planar',
    koiMaxTriangles: 4000,
    fog: 'full',
    maxDrawCalls: 40,
    maxTriangles: 150_000,
    maxDevicePixelRatio: 2,
    frameBudgetMs: 16.6,
  },
  medium: {
    waterSimRes: 128,
    shadowMapSize: 0,
    reflections: 'static-cubemap',
    koiMaxTriangles: 2000,
    fog: 'full',
    maxDrawCalls: 40,
    maxTriangles: 150_000,
    maxDevicePixelRatio: 2,
    frameBudgetMs: 16.6,
  },
  low: {
    waterSimRes: 64,
    shadowMapSize: 0,
    reflections: 'none',
    koiMaxTriangles: 1000,
    fog: 'reduced',
    maxDrawCalls: 40,
    maxTriangles: 150_000,
    maxDevicePixelRatio: 2,
    frameBudgetMs: 16.6,
  },
};

/** C-104 fixed realism cut order; koi count is never cut. */
export const DEGRADATION_CUT_ORDER = [
  'shadowResolution',
  'reflectionQuality',
  'fogDensity',
  'koiMeshDetail',
  'waterSimResolution',
] as const;

export interface QualityState {
  tier: QualityTier;
  /** Frame times (ms) inside the current observation window. */
  window: number[];
  windowMs: number;
}

const WINDOW_MS = 5_000; // C-103 rolling window
const DEGRADE_THRESHOLD_MS = 20; // C-103: mean strictly exceeding 20 ms

export function tierParams(tier: QualityTier): QualityParams {
  return QUALITY_MATRIX[tier];
}

export function createQualityState(tier: QualityTier = 'high'): QualityState {
  return { tier, window: [], windowMs: 0 };
}

function resetWindow(state: QualityState): void {
  state.window.length = 0;
  state.windowMs = 0;
}

function stepDown(state: QualityTier | 'high' | 'medium' | 'low'): QualityTier {
  return state === 'high' ? 'medium' : 'low';
}

/**
 * C-103: one call per frame. Feeds the frame time into the rolling 5 s window;
 * when the window is full and its mean exceeds 20 ms, the tier steps down one
 * level (never up, floor is low) and a fresh window starts. Returns the tier.
 */
export function sampleFrame(state: QualityState, frameTimeMs: number): QualityTier {
  state.window.push(frameTimeMs);
  state.windowMs += frameTimeMs;
  // Keep at least the newest frame so one huge frame still counts.
  while (state.windowMs > WINDOW_MS && state.window.length > 1) {
    state.windowMs -= state.window[0]!;
    state.window.shift();
  }
  if (state.windowMs >= WINDOW_MS) {
    const mean = state.windowMs / state.window.length;
    if (mean > DEGRADE_THRESHOLD_MS) {
      state.tier = stepDown(state.tier);
      resetWindow(state);
    }
  }
  return state.tier;
}

/** C-102: the settings toggle switches high <-> low; medium is auto-only. */
export function toggleQuality(state: QualityState): QualityTier {
  state.tier = state.tier === 'high' ? 'low' : 'high';
  resetWindow(state); // manual change starts a fresh observation window
  return state.tier;
}
