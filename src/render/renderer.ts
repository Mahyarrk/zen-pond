// SPDX-License-Identifier: MIT
// ADR-001 C-021, C-094, C-101 — Three.js renderer construction: WebGL
// availability detection (C-094 routes to platform/fallback on false),
// devicePixelRatio capped at 2 (C-101).
import { ACESFilmicToneMapping, SRGBColorSpace, WebGLRenderer } from 'three';
import { clampPixelRatio } from './quality';

export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(clampPixelRatio(window.devicePixelRatio || 1));
  // Filmic curve + sRGB: the scene reads lit instead of murky.
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.outputColorSpace = SRGBColorSpace;
  return renderer;
}

/** Detection only — never throws; false routes the app to the C-094 fallback. */
export function webglAvailable(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    return Boolean(probe.getContext('webgl2')) || Boolean(probe.getContext('webgl'));
  } catch {
    return false;
  }
}
