// SPDX-License-Identifier: MIT
// ADR-002 C-037 — TS-mirror conformance: stepHeights (the headless TS
// execution of STEP_FRAG's arithmetic) vs the CPU reference through core's
// public interface only. This is a fast regression net that keeps the TS
// mirror in sync with core; the ACTUAL C-037 evidence — the real GPU pass
// executed under headless Chromium WebGL — lives in gpu-conformance.test.ts.
// Runs the render pass arithmetic (stepHeights, the
// headless execution of STEP_FRAG — no WebGL context in CI) against the core
// reference through its public interface only. Lives in the render suite:
// C-024 forbids tests/invariants/ from importing render/.
//
// Half-float tolerance: the C-032 fallback quantises heights to
// QUANT_LEVELS['half-float'] = 1024 levels over [-4, +4], i.e. one level
// q = 2*clamp/1024 = 7.8125e-3 — larger than the float32 1e-3 budget, so the
// f32 requirement is asserted at full strength and the half-float mode against
// its own documented bound. Derivation: each step injects a quantisation
// residue of at most q/2, and the residues accumulate over N steps as a random
// walk, giving 2*(q/2)*sqrt(N) = q*sqrt(N) (0.0856 at N=120). Measured
// divergence on this seeded schedule is ~0.046, i.e. inside the bound.
import { describe, expect, it } from 'vitest';
import {
  addImpulse,
  createHeightField,
  stepHeightField,
  WATER_CLAMP,
  WATER_DAMPING,
  WATER_PROPAGATION,
} from '../../../src/core/sim/water';
import type { HeightField } from '../../../src/core/sim/water';
import { stepHeights, WATER_PHYSICS, type WaterImpulse } from '../../../src/render/waterSimGPU';

// Physics for the render side is core's exported constants (C-035), never a
// value written in render or in this test.
describe('C-035 the pass reads core\'s certified constants', () => {
  it('WATER_PHYSICS is exactly core\'s exports', () => {
    expect(WATER_PHYSICS).toEqual({
      propagation: WATER_PROPAGATION,
      damping: WATER_DAMPING,
      clamp: WATER_CLAMP,
    });
  });
});

const SIZE = 64;
const STEPS = 120;

/** Deterministic PRNG so both sides see byte-identical impulse sequences. */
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

/**
 * Seeded impulse schedule: at most one impulse per cell per frame — the GPU
 * pass deposits same-cell impulses in one quantise step while the CPU applies
 * them sequentially, so the schedules are kept equivalent this way.
 */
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

/** Step both sides with the same schedule; returns the final fields. */
function runBoth(seed: number, precision: 'float32' | 'half-float') {
  const cpu: HeightField = createHeightField(SIZE);
  let current: Float32Array = new Float32Array(SIZE * SIZE);
  let previous: Float32Array = new Float32Array(SIZE * SIZE);
  const rng = mulberry32(seed);
  for (let s = 0; s < STEPS; s++) {
    const impulses = impulseSchedule(rng);
    for (const im of impulses) addImpulse(cpu, { x: im.x, y: im.y, amplitude: im.amount });
    stepHeightField(cpu);
    const out = stepHeights(current, previous, SIZE, precision, impulses);
    current = out.current;
    previous = out.previous;
  }
  return { cpu: cpu.heights, gpu: current };
}

describe('C-037 GPU pass vs CPU reference conformance (64x64, 120 steps)', () => {
  it('agrees within max abs error 1e-3 per cell in float32 mode', () => {
    const { cpu, gpu } = runBoth(0x5eed, 'float32');
    let maxErr = 0;
    for (let i = 0; i < SIZE * SIZE; i++) maxErr = Math.max(maxErr, Math.abs(gpu[i] - cpu[i]));
    expect(maxErr).toBeLessThanOrEqual(1e-3);
  });

  it('agrees within the documented half-float quantisation tolerance', () => {
    // q * sqrt(STEPS): one level of quantisation accumulation per step.
    const q = (2 * WATER_CLAMP) / 1024;
    const halfFloatTolerance = q * Math.sqrt(STEPS);
    const { cpu, gpu } = runBoth(0x5eed, 'half-float');
    let maxErr = 0;
    for (let i = 0; i < SIZE * SIZE; i++) maxErr = Math.max(maxErr, Math.abs(gpu[i] - cpu[i]));
    expect(maxErr).toBeLessThanOrEqual(halfFloatTolerance);
  });

  it('both sides stay finite and inside the clamp bound under the same impulses (C-034)', () => {
    const { cpu, gpu } = runBoth(0xf1e1d, 'float32');
    for (const v of gpu) {
      expect(Number.isFinite(v)).toBe(true);
      expect(Math.abs(v)).toBeLessThanOrEqual(WATER_CLAMP);
    }
    for (const v of cpu) {
      expect(Number.isFinite(v)).toBe(true);
      expect(Math.abs(v)).toBeLessThanOrEqual(WATER_CLAMP);
    }
  });
});
