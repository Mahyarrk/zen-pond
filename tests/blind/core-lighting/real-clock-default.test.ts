// Blind test — ADR-001 C-050 (authored before implementation; see CONTRACT.md).
// C-050: "Scene lighting derives from the device's real clock by default."
// With no override set, the effective time-of-day is the real system clock's
// local time, and the lighting state is derived from that time.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import { createLightingClock as createLightingClockImpl } from '../../../src/core/lighting/clock';
import type { LightingClock } from './contract';

const createLightingClock = createLightingClockImpl as (
  ...args: unknown[]
) => LightingClock;

const realHours = (): number => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('C-050: default source is the real device clock', () => {
  it('effective hour tracks the system clock with no override set', () => {
    vi.setSystemTime(new Date(2026, 5, 15, 13, 0, 0));
    const clock = createLightingClock();
    expect(Math.abs(clock.getEffectiveHour() - 13)).toBeLessThan(2 / 60);
  });

  it('a different system time yields the corresponding time-of-day', () => {
    vi.setSystemTime(new Date(2026, 5, 15, 2, 30, 0));
    const clock = createLightingClock();
    expect(Math.abs(clock.getEffectiveHour() - 2.5)).toBeLessThan(2 / 60);
  });

  it('the default clock is the live real clock, not a frozen value', () => {
    vi.setSystemTime(new Date(2026, 5, 15, 9, 0, 0));
    const clock = createLightingClock();
    const before = clock.getEffectiveHour();
    vi.setSystemTime(new Date(2026, 5, 15, 21, 0, 0));
    const after = clock.getEffectiveHour();
    expect(Math.abs(after - before)).toBeGreaterThan(6);
  });

  it('getState() derives from the effective (real-clock) hour', () => {
    vi.setSystemTime(new Date(2026, 5, 15, 13, 0, 0));
    const clock = createLightingClock();
    const state = clock.getState();
    const h = realHours();
    expect(Math.abs(state.hourOfDay - h)).toBeLessThan(2 / 60);
    expect(state).toEqual(clock.derive(state.hourOfDay));
  });
});
