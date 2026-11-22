// SPDX-License-Identifier: MIT
// ADR-001 C-062..C-063 — pellet drops, feeding, sinking and the 50-pellet cap.
// Pure core; scaffold stub: signatures and types only (INV-005 gates it).
export interface Pellet {
  id: number;
  position: { x: number; y: number; z: number };
  landedAt: number;
  eaten: boolean;
}

export function dropPellet(_pellets: readonly Pellet[], _at: { x: number; y: number; z: number }, _now: number): readonly Pellet[] {
  throw new Error('scaffold stub: core pellets ticket implements this (C-062..C-063)');
}
