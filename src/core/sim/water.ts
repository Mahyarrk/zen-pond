// SPDX-License-Identifier: MIT
// ADR-001 C-030..C-034 — height-field water simulation state and step.
// Pure math only: no DOM, WebGL, Three.js or WebAudio imports (C-020, INV-009).
// C-035: the physics constants are defined here and nowhere else.

export type WaterTier = 256 | 128 | 64;

export interface HeightField {
  /** Grid edge length per C-031 quality tier. */
  size: WaterTier;
  /** Latest heights, row-major: cell (x, y) is heights[y * size + x]. */
  heights: Float32Array;
  /** Previous frame's heights: the velocity memory of the wave solver. */
  previous: Float32Array;
}

export interface Impulse {
  x: number;
  y: number;
  amplitude: number;
}

// C-035 / ADR-002 §2.3 certified values. Single source of truth: the GPU pass
// (src/render/waterSimGPU.ts) imports these and defines no physics constant.
export const WATER_PROPAGATION = 0.15;
export const WATER_DAMPING = 0.95;
export const WATER_CLAMP = 4;

/** C-034: every write to a height goes through here — finite, inside the clamp. */
function store(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value > WATER_CLAMP ? WATER_CLAMP : value < -WATER_CLAMP ? -WATER_CLAMP : value;
}

export function createHeightField(size: WaterTier): HeightField {
  return {
    size,
    heights: new Float32Array(size * size),
    previous: new Float32Array(size * size),
  };
}

/** C-033: a contact impulse lands at the contact cell in the same frame. */
export function addImpulse(field: HeightField, impulse: Impulse): void {
  const { amplitude } = impulse;
  if (!Number.isFinite(amplitude) || amplitude === 0) return;
  // Contact points arrive continuous; clamp into the grid so a contact at the
  // pond edge still injects (C-033) instead of falling off the array.
  const x = Math.min(field.size - 1, Math.max(0, Math.round(impulse.x)));
  const y = Math.min(field.size - 1, Math.max(0, Math.round(impulse.y)));
  const i = y * field.size + x;
  field.heights[i] = store(field.heights[i] + amplitude);
}

/**
 * One fixed-timestep frame: damped wave propagation, then clamp (C-030, C-034).
 * Reflecting edges: a pond edge is not a drain, so the boundary cell mirrors.
 */
export function stepHeightField(field: HeightField): void {
  const { size, heights: current, previous } = field;
  for (let y = 0; y < size; y++) {
    const row = y * size;
    const up = (y > 0 ? y - 1 : y) * size;
    const down = (y < size - 1 ? y + 1 : y) * size;
    for (let x = 0; x < size; x++) {
      const i = row + x;
      const c = current[i];
      const lap =
        current[row + (x > 0 ? x - 1 : x)] +
        current[row + (x < size - 1 ? x + 1 : x)] +
        current[up + x] +
        current[down + x] -
        4 * c;
      // Damped wave step; writes over the older buffer, dead after this read.
      previous[i] = store((2 * c - previous[i] + WATER_PROPAGATION * lap) * WATER_DAMPING);
    }
  }
  field.heights = previous;
  field.previous = current;
}
