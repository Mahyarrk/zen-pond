// SPDX-License-Identifier: MIT
// ADR-002 C-037 — browser-side executor for the real GPU conformance run.
// Runs INSIDE headless Chromium (bundled to an IIFE by the vitest harness in
// gpu-conformance.test.ts) against a real WebGL context: the actual
// createWaterSim pass (STEP_FRAG) is executed on the GPU and compared per cell
// against the CPU reference (src/core/sim/water.ts) through core's public
// interface only. Exposes results on window.__conformance for the harness.
import * as THREE from 'three';
import {
  addImpulse,
  createHeightField,
  stepHeightField,
  type HeightField,
} from '../../../src/core/sim/water';
import { createWaterSim, type WaterImpulse, type WaterPrecision } from '../../../src/render/waterSimGPU';

const SIZE = 64;
const STEPS = 120;

interface StepResult {
  webgl2: boolean;
  glRenderer: string;
  float32: PrecisionRun;
  'half-float': PrecisionRun;
}
interface PrecisionRun {
  maxAbsError: number;
  gpuFinite: boolean;
}

/** Deterministic PRNG — must match the schedule both sides step with. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Same-frame, at-most-one-impulse-per-cell schedule (GPU deposit semantics). */
function impulseSchedule(rng: () => number): WaterImpulse[] {
  const out: WaterImpulse[] = [];
  const seen = new Set<number>();
  const count = 1 + Math.floor(rng() * 3);
  for (let i = 0; i < count; i++) {
    const x = Math.floor(rng() * SIZE);
    const y = Math.floor(rng() * SIZE);
    const key = y * SIZE + x;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ x, y, amount: (rng() - 0.5) * 2 });
  }
  return out;
}

/** IEEE half -> float, for readback of the half-float render target. */
function halfToFloat(h: number): number {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7c00) >> 10;
  const f = h & 0x3ff;
  if (e === 0) return (s ? -1 : 1) * 2 ** -14 * (f / 1024);
  if (e === 0x1f) return f ? NaN : (s ? -1 : 1) * Infinity;
  return (s ? -1 : 1) * 2 ** (e - 15) * (1 + f / 1024);
}

/**
 * Copy the sim's current texture into a fresh target and read it back to the
 * CPU (WebGL origin is bottom-left, so rows are flipped on the way out).
 */
function readCurrent(
  renderer: THREE.WebGLRenderer,
  texture: THREE.Texture,
  precision: WaterPrecision,
): Float32Array {
  const type = precision === 'half-float' ? THREE.HalfFloatType : THREE.FloatType;
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, {
    type,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'varying vec2 vUv; uniform sampler2D uTex; void main(){ gl_FragColor = texture2D(uTex, vUv); }',
    uniforms: { uTex: { value: texture } },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  renderer.setRenderTarget(target);
  renderer.render(scene, cam);
  renderer.setRenderTarget(null);
  const raw =
    precision === 'half-float'
      ? new Uint16Array(SIZE * SIZE * 4)
      : new Float32Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, raw);
  const out = new Float32Array(SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    // readRenderTargetPixels row 0 is v=0 — the same y the pass and sim.impulse
    // use, so no row flip: element i maps 1:1 to field cell i.
    out[i] =
      precision === 'half-float'
        ? halfToFloat((raw as Uint16Array)[i * 4])
        : (raw as Float32Array)[i * 4];
  }
  quad.geometry.dispose();
  mat.dispose();
  target.dispose();
  return out;
}

/** One full seeded run of CPU reference vs real GPU pass at one precision. */
function runPrecision(precision: WaterPrecision, seed: number): PrecisionRun {
  const cpu: HeightField = createHeightField(SIZE);
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
  // Precision is forced through the support probe so the run exercises the
  // exact C-032 mode under test; the pass itself is untouched.
  const sim = createWaterSim(SIZE, {
    capabilities: { isWebGL2: true },
    extensions: { has: (n: string) => n === (precision === 'float32' ? 'EXT_color_buffer_float' : 'EXT_color_buffer_half_float') },
  });
  if (sim.precision !== precision) throw new Error(`precision ${sim.precision} != ${precision}`);

  const rng = mulberry32(seed);
  let gpu: Float32Array<ArrayBufferLike> = new Float32Array(SIZE * SIZE);
  let maxErr = 0;
  let gpuFinite = true;
  for (let s = 0; s < STEPS; s++) {
    const impulses = impulseSchedule(rng);
    for (const im of impulses) addImpulse(cpu, { x: im.x, y: im.y, amplitude: im.amount });
    stepHeightField(cpu);
    for (const im of impulses) sim.impulse((im.x + 0.5) / SIZE, (im.y + 0.5) / SIZE, im.amount);
    sim.step(renderer);
    gpu = readCurrent(renderer, sim.currentTexture, precision);
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (!Number.isFinite(gpu[i])) gpuFinite = false;
      const err = Math.abs(gpu[i] - cpu.heights[i]);
      if (err > maxErr) maxErr = err;
    }
  }
  sim.dispose();
  renderer.dispose();
  return { maxAbsError: maxErr, gpuFinite };
}

declare global {
  interface Window {
    __conformance?: StepResult;
    __conformanceError?: string;
  }
}

try {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) throw new Error('webgl2 context unavailable in this browser');
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const glRenderer = String(
    dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
  );
  const float32 = runPrecision('float32', 0x5eed);
  const halfFloat = runPrecision('half-float', 0x5eed);
  window.__conformance = {
    webgl2: true,
    glRenderer,
    float32,
    'half-float': halfFloat,
  };
} catch (err) {
  window.__conformanceError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}
