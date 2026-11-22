// SPDX-License-Identifier: MIT
// ADR-001 C-062..C-063 — pellet drops, feeding, sinking and the 50-pellet cap.
// Pure core: no DOM, WebGL, Three.js or WebAudio imports (C-020, INV-009).
// Drop cadence (5/s) and the splash impulse belong to the interaction layer;
// this module owns pellet state, the 50-live cap and the 10 s expiry (C-063).

export interface Pellet {
  id: number;
  position: { x: number; y: number; z: number };
  landedAt: number;
  eaten: boolean;
}

/** Live pellets are capped at 50; the oldest is dropped first (C-063). */
export const PELLET_CAP = 50;

/** A pellet uneaten for this long sinks and is removed (C-063). Milliseconds, matching performance.now(). */
export const PELLET_TTL_MS = 10_000;

let nextPelletId = 1;

/** Appends a pellet at `at` landed at time `now`; enforces the 50-live cap (C-062/C-063). */
export function dropPellet(
  pellets: readonly Pellet[],
  at: { x: number; y: number; z: number },
  now: number,
): readonly Pellet[] {
  const next: Pellet[] = [...pellets, { id: nextPelletId++, position: { ...at }, landedAt: now, eaten: false }];
  return next.length > PELLET_CAP ? next.slice(next.length - PELLET_CAP) : next;
}

/** Removes eaten pellets and any whose landedAt is older than the 10 s sink window (C-063). */
export function prunePellets(pellets: readonly Pellet[], now: number): readonly Pellet[] {
  return pellets.filter((p) => !p.eaten && now - p.landedAt < PELLET_TTL_MS);
}
