// SPDX-License-Identifier: MIT
// Blind test — ADR-001 §4 / ADR-002 §2.3 + C-035: the water physics constants
// are defined exactly once, as exported constants of src/core/sim/water.ts.
// Certified values (ADR-002 §2.3): propagation 0.15, damping 0.95, clamp 4.
// Authored before any core-water implementation exists on this line.
import { describe, expect, it } from 'vitest';
import {
  WATER_PROPAGATION,
  WATER_DAMPING,
  WATER_CLAMP,
} from '../../../src/core/sim/water';

describe('C-035 exported physics constants', () => {
  it('exports WATER_PROPAGATION as the certified 0.15', () => {
    expect(WATER_PROPAGATION).toBe(0.15);
  });

  it('exports WATER_DAMPING as the certified 0.95', () => {
    expect(WATER_DAMPING).toBe(0.95);
  });

  it('exports WATER_CLAMP as the certified 4', () => {
    expect(WATER_CLAMP).toBe(4);
  });

  it('exports all three as finite numbers (usable as shader uniforms)', () => {
    expect(Number.isFinite(WATER_PROPAGATION)).toBe(true);
    expect(Number.isFinite(WATER_DAMPING)).toBe(true);
    expect(Number.isFinite(WATER_CLAMP)).toBe(true);
  });
});
