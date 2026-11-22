// SPDX-License-Identifier: MIT
// ADR-001 C-101..C-105 — quality tiers, draw-call/triangle budget,
// devicePixelRatio cap and the fixed realism degradation order. Scaffold stub.
import type { QualityTier } from '../core/settings/store';

export interface QualityParams {
  tier: QualityTier;
}

export function resolveQuality(_tier: QualityTier): QualityParams {
  throw new Error('scaffold stub: quality ticket implements this (C-101..C-105)');
}
