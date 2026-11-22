// SPDX-License-Identifier: MIT
// ADR-001 C-021 — the only module that imports Three.js and touches WebGL.
// Scaffold stub: signatures and types only (C-094 no-WebGL fallback is
// detected here and routed to platform/fallback).
import type { WebGLRenderer } from 'three';

export function createRenderer(_canvas: HTMLCanvasElement): WebGLRenderer {
  throw new Error('scaffold stub: render adapter ticket implements this (C-021)');
}

export function webglAvailable(): boolean {
  throw new Error('scaffold stub: render adapter ticket implements this (C-094)');
}
