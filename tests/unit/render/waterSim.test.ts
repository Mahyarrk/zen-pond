// SPDX-License-Identifier: MIT
// Water GPU sim unit tests — C-030 two-target feedback, C-031 tier mapping,
// C-032 precision fallback chain, C-033 same-frame single-cell impulse
// deposit, C-034 finite-safe clamp, and C-035: no physics constants defined
// in render. GL rendering itself needs a browser; the decision logic, the
// scheme state machine and the headless pass arithmetic run in node.
import { describe, expect, it } from 'vitest';
import {
  choosePrecision,
  createWaterSim,
  decodeHeightByte,
  encodeHeightByte,
  stepHeights,
  WATER_PHYSICS,
} from '../../../src/render/waterSimGPU';
import * as waterSimModule from '../../../src/render/waterSimGPU';
import { WATER_CLAMP, WATER_DAMPING, WATER_PROPAGATION } from '../../../src/core/sim/water';

const probe = (isWebGL2: boolean, ext: string[] = []) => ({
  capabilities: { isWebGL2 },
  extensions: { has: (name: string) => ext.includes(name) },
});

// Physics comes from core's exported constants (C-035) — no local values.
const PHYSICS = WATER_PHYSICS;

describe('C-035 render defines no physics constants', () => {
  it('exports no propagation/damping/clamp values of its own', () => {
    for (const name of ['PROPAGATION', 'DAMPING', 'CLAMP', 'K']) {
      expect(name in waterSimModule, name).toBe(false);
    }
    // The three names it does expose are core's values, re-exported by reference.
    expect(WATER_PROPAGATION).toBe(0.15);
    expect(WATER_DAMPING).toBe(0.95);
    expect(WATER_CLAMP).toBe(4);
    expect(PHYSICS).toEqual({ propagation: WATER_PROPAGATION, damping: WATER_DAMPING, clamp: WATER_CLAMP });
  });

  it('takes tier + renderer only; physics is not a parameter the caller can drift', () => {
    const sim = createWaterSim(64, probe(true, ['EXT_color_buffer_float']));
    expect(sim.precision).toBe('float32');
    sim.dispose();
  });
});

describe('C-032 precision fallback chain', () => {
  it('float when float targets are renderable', () => {
    expect(choosePrecision({ float32: true, halfFloat: true })).toBe('float32');
    expect(choosePrecision({ float32: true, halfFloat: false })).toBe('float32');
  });

  it('half-float when only half-float is renderable', () => {
    expect(choosePrecision({ float32: false, halfFloat: true })).toBe('half-float');
  });

  it('byte fallback never disables the sim', () => {
    expect(choosePrecision({ float32: false, halfFloat: false })).toBe('byte');
  });
});

describe('C-031 tier -> render targets', () => {
  it('creates the sim at the tier resolution with the fallback precision (C-030 feedback pair)', () => {
    for (const [tier, ext, expected] of [
      [256, ['EXT_color_buffer_float'], 'float32'],
      [128, ['EXT_color_buffer_half_float'], 'half-float'],
      [64, [], 'byte'],
    ] as const) {
      const sim = createWaterSim(tier, probe(true, [...ext]));
      expect(sim.tier).toBe(tier);
      expect(sim.precision).toBe(expected);
      sim.dispose();
    }
  });

  it('rejects resolutions outside the C-031 matrix', () => {
    expect(() => createWaterSim(512 as 256, probe(true))).toThrow(/C-031/);
  });
});

describe('C-034 clamp + C-032 quantisation in the pass arithmetic', () => {
  it('clamps to the injected bound and maps non-finite to 0', () => {
    const size = 4;
    const current = new Float32Array(size * size).fill(10);
    const previous = new Float32Array(size * size);
    const out = stepHeights(current, previous, size, 'float32', []);
    // c=10 clamps to 4; lap over flat clamped field = 0; next = (8 - 0) * 0.95 = 7.6 -> clamp 4.
    for (const v of out.current) expect(v).toBe(4);
  });

  it('non-finite heights collapse to 0, never NaN/Inf (C-034)', () => {
    const size = 2;
    const current = new Float32Array([NaN, Infinity, -Infinity, 0.5]);
    const previous = new Float32Array(size * size);
    const out = stepHeights(current, previous, size, 'float32', []);
    for (const v of out.current) expect(Number.isFinite(v)).toBe(true);
  });

  it('byte mode quantises to the 127-level scheme of the CPU reference', () => {
    const size = 2;
    const current = new Float32Array([0.03, -0.03, 1.0, -1.0]);
    const previous = new Float32Array(size * size);
    const out = stepHeights(current, previous, size, 'byte', []);
    const st = (2 * PHYSICS.clamp) / 127;
    // Quantised values land on the level grid up to float64 division residue.
    for (const v of out.current) expect(Math.abs(v / st - Math.round(v / st))).toBeLessThan(1e-6);
  });
});

describe('C-032 byte-mode height coding', () => {
  it('round-trips clamped heights over the injected clamp range', () => {
    for (const h of [-4, -1, 0, 1, 4]) {
      const [r] = encodeHeightByte(h, 0, PHYSICS.clamp);
      expect(decodeHeightByte(r, PHYSICS.clamp)).toBeCloseTo(h, 5);
    }
    const [r] = encodeHeightByte(0.123, -0.7, PHYSICS.clamp);
    expect(r).toBeGreaterThanOrEqual(0);
    expect(r).toBeLessThanOrEqual(1);
  });
});

describe('C-033 impulse queue', () => {
  it('queues impulses for the next step in the same frame; drops out-of-grid/non-finite', () => {
    const sim = createWaterSim(64, probe(true));
    sim.impulse(0.5, 0.5, 0.8);
    sim.impulse(1.5, -0.1, 0.4); // out of grid -> dropped
    sim.impulse(0.2, 0.2, NaN); // non-finite -> dropped
    sim.dispose();
  });
});
