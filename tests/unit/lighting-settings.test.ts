// SPDX-License-Identifier: MIT
// Unit tests for core lighting/settings — development aid only; the gate is
// tests/blind/core-lighting (ADR-001 C-050..C-052, INV-003).
import { describe, expect, it } from 'vitest';
import { createLightingClock } from '../../src/core/lighting/clock';
import {
  KOI_COUNT_KEY,
  TIME_OF_DAY_OVERRIDE_KEY,
  createSettingsStore,
  loadSettingsStore,
} from '../../src/core/settings/store';

const at = (hour: number) => () => new Date(2026, 5, 15, hour, 0, 0);

describe('lighting derivation', () => {
  it('is night around midnight and day around noon', () => {
    const clock = createLightingClock();
    expect(clock.derive(0).isNight).toBe(true);
    expect(clock.derive(12).isNight).toBe(false);
  });

  it('fog is denser at night than at noon', () => {
    const clock = createLightingClock();
    expect(clock.derive(0).fog.density).toBeGreaterThan(clock.derive(12).fog.density);
  });

  it('wraps out-of-range hours instead of throwing', () => {
    const clock = createLightingClock();
    expect(clock.derive(25)).toEqual(clock.derive(1));
    expect(clock.derive(-1)).toEqual(clock.derive(23));
  });

  it('derives from the injected clock, not the wall clock', () => {
    const clock = createLightingClock(at(3));
    expect(clock.getEffectiveHour()).toBe(3);
    expect(clock.getState()).toEqual(clock.derive(3));
  });
});

describe('settings store', () => {
  it('round-trips a persisted setting through save -> load', () => {
    let saved = '';
    const store = createSettingsStore(() => null, (payload) => {
      saved = payload;
    });
    store.set(KOI_COUNT_KEY, 9);
    expect(loadSettingsStore(saved).get(KOI_COUNT_KEY)).toBe(9);
  });

  it('keeps the override in session but never in the payload', () => {
    const store = createSettingsStore();
    store.set(TIME_OF_DAY_OVERRIDE_KEY, 21.5);
    expect(store.get(TIME_OF_DAY_OVERRIDE_KEY)).toBe(21.5);
    expect(Object.keys(JSON.parse(store.serialize()))).toEqual([]);
  });

  it('starts empty on corrupt or non-object payloads', () => {
    expect(loadSettingsStore('{not json').has(KOI_COUNT_KEY)).toBe(false);
    expect(loadSettingsStore('[1,2]').has('0')).toBe(false);
    expect(loadSettingsStore(null).serialize()).toBe('{}');
  });
});
