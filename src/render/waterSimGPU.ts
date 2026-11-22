// SPDX-License-Identifier: MIT
// ADR-001 C-030..C-032 — GPU height-field passes: two render targets in
// feedback, per-frame propagation + damping, tier resolution and the
// float -> half-float -> byte fallback chain. Scaffold stub.
import type { WaterTier } from '../core/sim/water';

export interface WaterSimPasses {
  tier: WaterTier;
}

export function createWaterSim(_tier: WaterTier): WaterSimPasses {
  throw new Error('scaffold stub: render water ticket implements this (C-030..C-032)');
}
