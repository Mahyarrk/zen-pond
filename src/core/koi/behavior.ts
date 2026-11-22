// SPDX-License-Identifier: MIT
// ADR-001 C-042..C-045 — koi behavior: wander, flocking, obstacle avoidance,
// feeding, idle. Pure core: analytic colliders only, positions clamped here.
// Scaffold stub: signatures and types only (INV-002/INV-004 gate it).
export type BehaviorKind = 'wander' | 'flocking' | 'avoidance' | 'feeding' | 'idle';

export interface KoiState {
  id: number;
  position: { x: number; y: number; z: number };
  heading: number;
  behavior: BehaviorKind;
}

export function updateKoi(_state: KoiState, _neighbors: readonly KoiState[]): void {
  throw new Error('scaffold stub: core koi behavior ticket implements this (C-042..C-045)');
}
