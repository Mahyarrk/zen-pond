// SPDX-License-Identifier: MIT
// ADR-001 C-060..C-064 — pointer input: Pointer Events only, unified touch
// and mouse, nothing hover-dependent. Scaffold stub.
export interface PointerEventMap {
  down: { x: number; y: number };
  move: { x: number; y: number };
  up: { x: number; y: number };
}

export function initPointerInput(_target: HTMLElement): void {
  throw new Error('scaffold stub: interaction ticket implements this (C-060..C-064)');
}
