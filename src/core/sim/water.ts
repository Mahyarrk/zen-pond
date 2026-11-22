// SPDX-License-Identifier: MIT
// ADR-001 C-030..C-034 — height-field water simulation state and step.
// Pure math only: no DOM, WebGL, Three.js or WebAudio imports (C-020, INV-009).
// Scaffold stub: signatures and types only; implementation arrives with the
// core water ticket (INV-001 is its invariant).
export type WaterTier = 256 | 128 | 64;

export interface HeightField {
  /** Grid edge length per C-031 quality tier. */
  size: WaterTier;
  heights: Float32Array;
}

export interface Impulse {
  x: number;
  y: number;
  amplitude: number;
}

export function createHeightField(_size: WaterTier): HeightField {
  throw new Error('scaffold stub: core water sim ticket implements this (C-030..C-032)');
}

export function stepHeightField(_field: HeightField): void {
  throw new Error('scaffold stub: core water sim ticket implements this (C-033..C-034)');
}

export function addImpulse(_field: HeightField, _impulse: Impulse): void {
  throw new Error('scaffold stub: core water sim ticket implements this (C-033)');
}
