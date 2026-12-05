// SPDX-License-Identifier: MIT
// ADR-001 C-030..C-034 + ADR-002 C-035..C-037 — GPU height-field passes: two
// render targets in feedback (C-030), one propagation pass per frame, tier
// resolution (C-031), the float -> half-float -> byte fallback chain (C-032),
// same-frame impulse injection (C-033), finite-safe clamping (C-034).
//
// ADR-002 rulings implemented here:
// - C-035: this module defines NO physics constants. Propagation, damping and
//   the clamp bound are imported from src/core/sim/water.ts (the certified
//   single source of truth) and injected into the pass as uniforms.
// - C-036: the pass mirrors the CPU reference scheme exactly — 5-point
//   Laplacian with zero-gradient (clamped-edge) boundaries, per-step order
//   propagation (2c - prev + K*lap) -> damping (*damping) -> clamp/quantise,
//   impulses deposited into the CURRENT field at the single contact cell
//   before the step, two-buffer ping-pong.
// - C-037: `stepHeights` below is the headless TS execution of the exact pass
//   arithmetic (kept line-for-line in sync with STEP_FRAG) so the render
//   conformance suite can run the GPU scheme without a WebGL context.
import {
  ClampToEdgeWrapping,
  FloatType,
  HalfFloatType,
  LinearFilter,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  WebGLRenderTarget,
  Mesh,
  Vector3,
} from 'three';
import type { Texture, WebGLRenderer } from 'three';
import type { WaterTier } from '../core/sim/water';
import { WATER_CLAMP, WATER_DAMPING, WATER_PROPAGATION } from '../core/sim/water';

export type WaterPrecision = 'float32' | 'half-float' | 'byte';

export interface PrecisionSupport {
  float32: boolean;
  halfFloat: boolean;
}

/** C-032 fallback order: float -> half-float -> byte, never disabled. */
export function choosePrecision(support: PrecisionSupport): WaterPrecision {
  if (support.float32) return 'float32';
  if (support.halfFloat) return 'half-float';
  return 'byte';
}

const RT_TYPE: Record<WaterPrecision, typeof FloatType | typeof HalfFloatType | typeof UnsignedByteType> = {
  float32: FloatType,
  'half-float': HalfFloatType,
  byte: UnsignedByteType,
};

/**
 * Quantisation levels across [-clamp, +clamp] per precision mode — the scheme
 * parameters of the certified CPU reference (ADR-002 §1: f32 unquantised,
 * f16 1024 levels, byte 127 levels). Precision-scheme parameters, not physics
 * constants (C-035 enumerates propagation/damping/clamp only).
 */
const QUANT_LEVELS: Record<WaterPrecision, number> = { float32: 0, 'half-float': 1024, byte: 127 };

/**
 * The shared physics — core's exported constants are the single source of
 * truth (C-035); this module defines none of its own.
 */
export interface WaterPhysics {
  propagation: number;
  damping: number;
  clamp: number;
}

/** C-035: the pass's physics, taken from src/core/sim/water.ts, nowhere else. */
export const WATER_PHYSICS: WaterPhysics = {
  propagation: WATER_PROPAGATION,
  damping: WATER_DAMPING,
  clamp: WATER_CLAMP,
};

/** C-033: impulse deposited at ONE contact cell of the current field, same frame. */
export interface WaterImpulse {
  x: number;
  y: number;
  amount: number;
}

/** Byte mode stores heights normalized over [-clamp, +clamp] in R/G (C-032). */
export function encodeHeightByte(h: number, hPrev: number, clamp: number): [number, number] {
  const s = 0.5 / clamp;
  return [h * s + 0.5, hPrev * s + 0.5];
}
export function decodeHeightByte(r: number, clamp: number): number {
  return (r * 2 - 1) * clamp;
}

const IMPULSE_SLOTS = 8;

/**
 * GPU pass, C-036 mirror of the CPU step. Keep line-for-line in sync with
 * `stepHeights` below and with src/core/sim/water.ts stepWater.
 *
 * Buffer layout (single ping-pong texture pair, C-030): R = current heights,
 * G = previous heights as the CPU reference holds them after its swap — i.e.
 * the previous frame's current WITH that frame's deposits materialised. The
 * pass writes (next, depositedCurrent) into the other target and swaps, so
 * deposits persist into the velocity memory exactly like the CPU store-then-
 * swap sequence.
 */
const STEP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uCurr;
uniform float uTexel;
uniform float uSize;
uniform float uProp;
uniform float uDamp;
uniform float uClamp;
uniform float uQuantLevels;
uniform float uByteMode;
uniform vec3 uImpulses[${IMPULSE_SLOTS}];
uniform float uImpulseCount;
varying vec2 vUv;

float decodeR(vec4 s) {
  return uByteMode > 0.5 ? (s.r * 2.0 - 1.0) * uClamp : s.r;
}
float decodeG(vec4 s) {
  return uByteMode > 0.5 ? (s.g * 2.0 - 1.0) * uClamp : s.g;
}

// CPU store(): non-finite -> 0, clamp, then level quantise (C-034).
float quantiseH(float v) {
  if (!(v == v)) return 0.0;
  v = clamp(v, -uClamp, uClamp);
  if (uQuantLevels > 0.5) {
    float st = 2.0 * uClamp / uQuantLevels;
    v = floor(v / st + 0.5) * st;
  }
  return v;
}

// Cell-center uv of the cell containing uv, clamped into the grid.
vec2 cellCenter(vec2 uv) {
  vec2 cell = clamp(floor(uv * uSize), vec2(0.0), vec2(uSize - 1.0));
  return (cell + 0.5) / uSize;
}

// Current-field value at uv (hardware clamps the sample at edges), with any
// same-frame contact impulse deposited at its single cell (C-033/C-036).
float currentAt(vec2 uv) {
  float base = decodeR(texture2D(uCurr, uv));
  vec2 cc = cellCenter(uv);
  float dep = 0.0;
  for (int i = 0; i < ${IMPULSE_SLOTS}; i++) {
    float isActive = step(float(i) + 0.5, uImpulseCount);
    vec3 im = uImpulses[i];
    vec2 d = abs(floor(cc * uSize) + 0.5 - im.xy);
    dep += im.z * isActive * step(max(d.x, d.y), 0.25);
  }
  return quantiseH(base + dep);
}

void main() {
  float c = currentAt(vUv);
  // Zero-gradient edges: sampling outside the grid clamps to the edge texel.
  float lap =
    currentAt(vUv + vec2(uTexel, 0.0)) +
    currentAt(vUv - vec2(uTexel, 0.0)) +
    currentAt(vUv + vec2(0.0, uTexel)) +
    currentAt(vUv - vec2(0.0, uTexel)) -
    4.0 * c;
  // Velocity memory: previous heights as the CPU holds them after its swap.
  float prev = decodeG(texture2D(uCurr, vUv));
  // Propagation -> damping (C-036 order), then clamp/quantise inside quantiseH.
  float next = (2.0 * c - prev + uProp * lap) * uDamp;
  next = quantiseH(next);
  // Write (next, depositedCurrent): the G value becomes the next frame's
  // previous exactly as the CPU's swapped buffer does.
  gl_FragColor = uByteMode > 0.5
    ? vec4(next * (0.5 / uClamp) + 0.5, c * (0.5 / uClamp) + 0.5, 0.0, 1.0)
    : vec4(next, c, 0.0, 1.0);
}
`;

const PASS_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/**
 * Headless TS execution of the pass arithmetic above — the C-037 conformance
 * side. Same stencil, same deposit, same propagation -> damping ->
 * clamp/quantise order, same buffer semantics as STEP_FRAG and the CPU
 * reference: deposits materialise into the current field (sequentially, like
 * the CPU's injectImpulse), and after the step the DEPOSITED current becomes
 * the previous buffer. Zero-gradient edges via index clamping.
 */
export function stepHeights(
  current: Float32Array,
  previous: Float32Array,
  size: number,
  precision: WaterPrecision,
  impulses: readonly WaterImpulse[],
): { current: Float32Array; previous: Float32Array } {
  const levels = QUANT_LEVELS[precision];
  const physics = WATER_PHYSICS;
  const clamp = physics.clamp;
  const quantise = (v: number): number => {
    if (!Number.isFinite(v)) return 0;
    let out = v > clamp ? clamp : v < -clamp ? -clamp : v;
    if (levels > 0) {
      const st = (2 * clamp) / levels;
      out = Math.round(out / st) * st;
    }
    return out;
  };
  // Deposits materialise into the current field, sequentially (CPU injectImpulse).
  const deposited = current.slice();
  for (const im of impulses) {
    const i = im.y * size + im.x;
    deposited[i] = quantise(deposited[i] + im.amount);
  }
  const at = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x > size - 1 ? size - 1 : x;
    const cy = y < 0 ? 0 : y > size - 1 ? size - 1 : y;
    return deposited[cy * size + cx];
  };
  const next = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const c = at(x, y);
      const lap = at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1) - 4 * c;
      next[i] = quantise((2 * c - previous[i] + physics.propagation * lap) * physics.damping);
    }
  }
  // Swap: the deposited current becomes the velocity memory, as on the CPU.
  return { current: next, previous: deposited };
}

export interface WaterSimPasses {
  tier: WaterTier;
  precision: WaterPrecision;
  readonly currentTexture: Texture;
  /** Queue an impulse at uv (0..1); deposited at its single cell in the next step() (same frame). */
  impulse(u: number, v: number, amplitude: number): void;
  /** One propagation pass; returns the texture holding the updated field. */
  step(renderer: WebGLRenderer): Texture;
  dispose(): void;
}

interface GLProbe {
  capabilities: { isWebGL2: boolean };
  extensions: { has(name: string): boolean };
}

function makeTarget(tier: WaterTier, precision: WaterPrecision): WebGLRenderTarget {
  return new WebGLRenderTarget(tier, tier, {
    type: RT_TYPE[precision],
    format: RGBAFormat,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    wrapS: ClampToEdgeWrapping,
    wrapT: ClampToEdgeWrapping,
    depthBuffer: false,
    generateMipmaps: false,
  });
}

export function createWaterSim(tier: WaterTier, renderer: GLProbe): WaterSimPasses {
  if (tier !== 256 && tier !== 128 && tier !== 64) {
    throw new Error(`tier ${tier} is not a C-031 sim resolution`);
  }
  const precision = choosePrecision({
    float32: renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float'),
    halfFloat: renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_half_float'),
  });

  const ping = makeTarget(tier, precision);
  const pong = makeTarget(tier, precision);
  const material = new ShaderMaterial({
    vertexShader: PASS_VERT,
    fragmentShader: STEP_FRAG,
    uniforms: {
      // R = current heights, G = previous heights (velocity memory).
      uCurr: { value: ping.texture },
      uTexel: { value: 1 / tier },
      uSize: { value: tier },
      // C-035: injected from core's exported constants — no local values.
      uProp: { value: WATER_PHYSICS.propagation },
      uDamp: { value: WATER_PHYSICS.damping },
      uClamp: { value: WATER_PHYSICS.clamp },
      uQuantLevels: { value: QUANT_LEVELS[precision] },
      uByteMode: { value: precision === 'byte' ? 1 : 0 },
      uImpulses: { value: Array.from({ length: IMPULSE_SLOTS }, () => new Vector3()) },
      uImpulseCount: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const passScene = new Scene();
  passScene.add(quad);
  const passCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let pingIsCurrent = true;
  const pending: WaterImpulse[] = [];

  const sim: WaterSimPasses = {
    tier,
    precision,
    get currentTexture() {
      return pingIsCurrent ? ping.texture : pong.texture;
    },
    impulse(u, v, amplitude) {
      // CPU parity: out-of-grid or non-finite deposits are dropped (injectImpulse guards).
      if (!Number.isFinite(amplitude)) return;
      const size = tier;
      const x = Math.min(size - 1, Math.max(0, Math.floor(u * size)));
      const y = Math.min(size - 1, Math.max(0, Math.floor(v * size)));
      pending.push({ x, y, amount: amplitude });
    },
    step(renderer: WebGLRenderer) {
      const impulses = material.uniforms.uImpulses.value as Vector3[];
      const count = Math.min(pending.length, IMPULSE_SLOTS);
      for (let i = 0; i < count; i++) {
        // Uniform carries the cell center in cell units plus the amount.
        impulses[i].set(pending[i].x + 0.5, pending[i].y + 0.5, pending[i].amount);
      }
      pending.splice(0, count);
      material.uniforms.uImpulseCount.value = count;

      // Read (current, previous) from uCurr, write (next, depositedCurrent)
      // into the other target, then swap roles.
      const write = pingIsCurrent ? pong : ping;
      material.uniforms.uCurr.value = sim.currentTexture;
      renderer.setRenderTarget(write);
      renderer.render(passScene, passCam);
      renderer.setRenderTarget(null);
      pingIsCurrent = !pingIsCurrent;
      return sim.currentTexture;
    },
    dispose() {
      ping.dispose();
      pong.dispose();
      material.dispose();
      quad.geometry.dispose();
    },
  };
  return sim;
}
