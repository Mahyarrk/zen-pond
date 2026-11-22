// SPDX-License-Identifier: MIT
// ADR-001 C-080..C-081 — settings schema and clamping. Pure core: persistence
// itself lives in platform/storage; only the schema and clamp functions sit
// here. Scaffold stub (INV-004 gates the koi-count clamp).
export type QualityTier = 'high' | 'medium' | 'low';

export interface Settings {
  koiCount: number;
  qualityTier: QualityTier;
}

export function clampKoiCount(_raw: number): number {
  throw new Error('scaffold stub: settings ticket implements this (C-041, C-080)');
}

export function defaultSettings(): Settings {
  throw new Error('scaffold stub: settings ticket implements this (C-080..C-081)');
}
