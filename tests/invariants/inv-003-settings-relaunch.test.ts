// SPDX-License-Identifier: MIT
// INV-003 (C-051): after a simulated relaunch, the settings store contains no
// time-override key and lighting reads the real clock.
import { describe, expect, it } from 'vitest';
import {
  createSettingsStore,
  KOI_COUNT_KEY,
  loadSettingsStore,
  TIME_OF_DAY_OVERRIDE_KEY,
} from '../../src/core/settings/store';
import { createLightingClock } from '../../src/core/lighting/clock';

/** Circular hour distance on the 24h clock, robust across midnight. */
const hourDelta = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 24;
  return d > 12 ? 24 - d : d;
};

describe('INV-003 (C-051): a relaunch drops the time override and lighting reads the real clock', () => {
  it('the persisted payload never contains the time-of-day override', () => {
    let persisted: string | null = null;
    const store = createSettingsStore(
      () => null,
      (payload) => {
        persisted = payload;
      },
    );
    store.set(TIME_OF_DAY_OVERRIDE_KEY, 3);
    store.set(KOI_COUNT_KEY, 5);
    expect(store.has(TIME_OF_DAY_OVERRIDE_KEY)).toBe(true); // live in this session

    // simulated relaunch: a new store rebuilt from the persisted payload
    const relaunched = loadSettingsStore(persisted);
    expect(relaunched.has(TIME_OF_DAY_OVERRIDE_KEY)).toBe(false);
    expect(relaunched.get(KOI_COUNT_KEY)).toBe(5); // everything else persists (C-081)
  });

  it('a freshly launched lighting clock reads the real device clock', () => {
    const before = new Date();
    const clock = createLightingClock();
    const effective = clock.getEffectiveHour();
    const after = new Date();
    const toHour = (d: Date): number =>
      d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600 + d.getMilliseconds() / 3_600_000;
    // real clock: the effective hour must sit between the two samples (≤ midnight wrap)
    expect(hourDelta(effective, toHour(before))).toBeLessThanOrEqual((after.getTime() - before.getTime()) / 3_600_000 + 1);
    expect(hourDelta(effective, toHour(after))).toBeLessThanOrEqual(1);
  });
});
