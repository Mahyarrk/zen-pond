// SPDX-License-Identifier: MIT
// ADR-001 C-050..C-052 — lighting clock: real device clock by default, a
// session-only manual override that resets on every launch and is never
// persisted. Pure core; scaffold stub (INV-003 gates it).
export interface TimeOfDay {
  /** Hour of day, 0..24. */
  hour: number;
}

export function readClock(_now: Date): TimeOfDay {
  throw new Error('scaffold stub: lighting ticket implements this (C-050..C-052)');
}

export function applySessionOverride(_base: TimeOfDay, _hour: number): TimeOfDay {
  throw new Error('scaffold stub: lighting ticket implements this (C-051)');
}
