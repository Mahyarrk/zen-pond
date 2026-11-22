// Blind test — ADR-001 C-052 (authored before implementation; see CONTRACT.md).
// C-052: "The lighting rig is: one directional sun/moon light, one ambient/
// hemisphere light, one lantern point light active at night; fog color and
// density track time of day."
// Clause-strict properties: rig composition and counts, lantern active iff
// night, fog as a pure, time-varying function. Concrete hour boundaries and
// color values are UNSPECIFIED by the clauses and are not asserted.
import { describe, it, expect } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import { createLightingClock as createLightingClockImpl } from '../../../src/core/lighting/clock';
import type { LightingClock } from './contract';

const createLightingClock = createLightingClockImpl as (
  ...args: unknown[]
) => LightingClock;

// 97 samples covering the full 24 h cycle at 15-minute resolution
const HOURS: number[] = [];
for (let h = 0; h < 24; h += 0.25) HOURS.push(h);

const finite = (n: number): boolean => Number.isFinite(n);

describe('C-052: rig composition', () => {
  it('every derived state carries exactly one directional, one ambient, one point light', () => {
    const clock = createLightingClock();
    for (const h of HOURS) {
      const roles = clock.derive(h).lights.map((l) => l.role);
      expect(roles.filter((r) => r === 'directional')).toHaveLength(1);
      expect(roles.filter((r) => r === 'ambient')).toHaveLength(1);
      expect(roles.filter((r) => r === 'point')).toHaveLength(1);
      expect(roles).toHaveLength(3);
    }
  });

  it('directional and ambient lights are active at all times of day', () => {
    const clock = createLightingClock();
    for (const h of HOURS) {
      const { lights } = clock.derive(h);
      expect(lights.find((l) => l.role === 'directional')?.active).toBe(true);
      expect(lights.find((l) => l.role === 'ambient')?.active).toBe(true);
    }
  });
});

describe('C-052: lantern point light is active at night', () => {
  it('lantern active flag equals the night classification at every sampled hour', () => {
    const clock = createLightingClock();
    for (const h of HOURS) {
      const state = clock.derive(h);
      expect(state.lanternActive).toBe(state.isNight);
      const point = state.lights.find((l) => l.role === 'point');
      expect(point?.active).toBe(state.isNight);
    }
  });

  it('both night and day exist in a full day (a never-night or always-night rig is invalid)', () => {
    const clock = createLightingClock();
    const states = HOURS.map((h) => clock.derive(h));
    expect(states.some((s) => s.isNight)).toBe(true);
    expect(states.some((s) => !s.isNight)).toBe(true);
  });

  it('day/night classification is consistent for the same hour', () => {
    const clock = createLightingClock();
    for (const h of HOURS) {
      const a = clock.derive(h);
      const b = clock.derive(h);
      expect(a.isNight).toBe(b.isNight);
      expect(a).toEqual(b); // derivation is pure
    }
  });
});

describe('C-052: fog tracks time of day', () => {
  it('fog color and density are defined and finite at every sampled hour', () => {
    const clock = createLightingClock();
    for (const h of HOURS) {
      const { fog } = clock.derive(h);
      expect(finite(fog.color.r)).toBe(true);
      expect(finite(fog.color.g)).toBe(true);
      expect(finite(fog.color.b)).toBe(true);
      expect(finite(fog.density)).toBe(true);
    }
  });

  it('fog is not constant across the day (it tracks time of day)', () => {
    const clock = createLightingClock();
    const states = HOURS.map((h) => clock.derive(h));
    const first = states[0].fog;
    const varies =
      states.some((s) => s.fog.density !== first.density) ||
      states.some(
        (s) =>
          s.fog.color.r !== first.color.r ||
          s.fog.color.g !== first.color.g ||
          s.fog.color.b !== first.color.b,
      );
    expect(varies).toBe(true);
  });
});
