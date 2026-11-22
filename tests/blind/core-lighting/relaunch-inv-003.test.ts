// Blind test — ADR-001 INV-003 (enforces C-051), authored before implementation.
// INV-003: "after a simulated relaunch, the settings store contains no
// time-override key and lighting reads the real clock."
// The override is never persisted (C-051), while other settings do persist
// (C-081) so the "no override key" check cannot be satisfied by persisting nothing.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import {
  createSettingsStore as createSettingsStoreImpl,
  loadSettingsStore as loadSettingsStoreImpl,
  TIME_OF_DAY_OVERRIDE_KEY,
  KOI_COUNT_KEY,
} from '../../../src/core/settings/store';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
import { createLightingClock as createLightingClockImpl } from '../../../src/core/lighting/clock';
import type { SettingsStore, LightingClock } from './contract';

const createSettingsStore = createSettingsStoreImpl as (
  ...args: unknown[]
) => SettingsStore;
const loadSettingsStore = loadSettingsStoreImpl as (
  ...args: unknown[]
) => SettingsStore;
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

describe('INV-003: relaunch drops the time override and reads the real clock', () => {
  it('the persisted payload contains no time-override key', () => {
    const store = createSettingsStore(() => null, () => undefined);
    store.set(TIME_OF_DAY_OVERRIDE_KEY, 21.5);
    const persisted = JSON.parse(store.serialize()) as Record<string, unknown>;
    expect(Object.keys(persisted)).not.toContain(TIME_OF_DAY_OVERRIDE_KEY);
  });

  it('a store reloaded from the persisted payload has no override (simulated relaunch)', () => {
    const store = createSettingsStore(() => null, () => undefined);
    store.set(TIME_OF_DAY_OVERRIDE_KEY, 21.5);
    const reloaded = loadSettingsStore(store.serialize());
    expect(reloaded.has(TIME_OF_DAY_OVERRIDE_KEY)).toBe(false);
  });

  it('after relaunch lighting reads the real clock, not the old override', () => {
    const store = createSettingsStore(() => null, () => undefined);
    store.set(TIME_OF_DAY_OVERRIDE_KEY, 21.5);
    const reloaded = loadSettingsStore(store.serialize());
    expect(reloaded.has(TIME_OF_DAY_OVERRIDE_KEY)).toBe(false);

    const clock = createLightingClock(); // fresh launch, default real clock
    expect(Math.abs(clock.getEffectiveHour() - 9)).toBeLessThan(2 / 60);
    expect(clock.getEffectiveHour()).not.toBe(21.5);
  });

  it('other settings still persist across the relaunch (C-081 guard)', () => {
    const store = createSettingsStore(() => null, () => undefined);
    store.set(KOI_COUNT_KEY, 12);
    const reloaded = loadSettingsStore(store.serialize());
    expect(reloaded.get(KOI_COUNT_KEY)).toBe(12);
  });

  it('override set before relaunch does not leak into the fresh clock via persistence', () => {
    const store = createSettingsStore(() => null, () => undefined);
    store.set(TIME_OF_DAY_OVERRIDE_KEY, 21.5);
    const persisted = store.serialize();
    const fresh = loadSettingsStore(persisted);
    fresh.set(KOI_COUNT_KEY, 5);
    const again = JSON.parse(fresh.serialize()) as Record<string, unknown>;
    expect(Object.keys(again)).not.toContain(TIME_OF_DAY_OVERRIDE_KEY);
  });
});
