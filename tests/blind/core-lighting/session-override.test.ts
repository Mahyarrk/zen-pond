// Blind test — ADR-001 C-051 (authored before implementation; see CONTRACT.md).
// C-051: "A manual time-of-day slider overrides the clock for the current session
// only; the override resets to real clock on every app launch and is never persisted."
// Session-scope part: an override set in this session changes the effective
// time-of-day and the derived state; clearing it returns to the real clock.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import { createLightingClock as createLightingClockImpl } from '../../../src/core/lighting/clock';
import type { LightingClock } from './contract';

const createLightingClock = createLightingClockImpl as (
  ...args: unknown[]
) => LightingClock;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 15, 9, 0, 0)); // 09:00 local
});

afterEach(() => {
  vi.useRealTimers();
});

describe('C-051: manual override applies for the current session', () => {
  it('setOverride changes the effective hour and the derived state', () => {
    const clock = createLightingClock();
    clock.setOverride(21.5);
    expect(clock.getEffectiveHour()).toBe(21.5);
    const state = clock.getState();
    expect(state.hourOfDay).toBe(21.5);
    expect(state).toEqual(clock.derive(21.5));
  });

  it('the override holds across repeated reads within the session', () => {
    const clock = createLightingClock();
    clock.setOverride(21.5);
    for (let i = 0; i < 5; i++) {
      expect(clock.getEffectiveHour()).toBe(21.5);
    }
  });

  it('clearOverride returns to the real clock', () => {
    const clock = createLightingClock();
    clock.setOverride(21.5);
    clock.clearOverride();
    expect(Math.abs(clock.getEffectiveHour() - 9)).toBeLessThan(2 / 60);
    expect(clock.getState().hourOfDay).not.toBe(21.5);
  });

  it('a fresh clock instance (new session) never inherits an override', () => {
    const clock = createLightingClock();
    clock.setOverride(21.5);
    const fresh = createLightingClock();
    expect(Math.abs(fresh.getEffectiveHour() - 9)).toBeLessThan(2 / 60);
    expect(fresh.getEffectiveHour()).not.toBe(21.5);
  });

  it('clearOverride on a never-overridden clock is a no-op', () => {
    const clock = createLightingClock();
    expect(() => clock.clearOverride()).not.toThrow();
    expect(Math.abs(clock.getEffectiveHour() - 9)).toBeLessThan(2 / 60);
  });
});
