# Blind-test contract — core lighting (ADR-001 C-050, C-051, C-052, INV-003)

These blind tests were authored BEFORE any implementation exists (ADR-001 Appendix C
pairing rule: blind tests for a module are written by the opposite module's coder of a
different family; implementers never edit files under `tests/blind/`).

They bind to the following minimal public interface of `src/core/`. If the implemented
module's real names differ, the implementer adapts the implementation to this contract —
the tests and this file are never edited to fit the implementation. Everything below is
derived strictly from the cited clauses; anything the clauses leave unspecified is marked
UNSPECIFIED and is not asserted by the tests.

## `src/core/lighting/clock.ts`

```ts
export interface RGB { r: number; g: number; b: number }   // finite numbers; range UNSPECIFIED

export type LightRole = 'directional' | 'ambient' | 'point';

export interface RigLight {
  role: LightRole;
  active: boolean;
}

export interface LightingState {
  hourOfDay: number;        // effective hour in [0, 24) the state was derived from
  isNight: boolean;
  lanternActive: boolean;   // C-052: the point (lantern) light is active at night
  lights: RigLight[];       // C-052 rig composition
  fog: {
    color: RGB;             // C-052: fog color tracks time of day
    density: number;        // C-052: fog density tracks time of day; finite
  };
}

export interface LightingClock {
  /** C-050/C-051: the time-of-day actually in effect — session override when set, else the real clock. */
  getEffectiveHour(): number;              // hours in [0, 24), fractional allowed
  /** C-051: manual time-of-day override, current session only. */
  setOverride(hour: number): void;
  clearOverride(): void;
  /** Pure mapping time-of-day -> lighting state (C-052). Same input -> deep-equal output. */
  derive(hour: number): LightingState;     // input in [0, 24); behavior outside UNSPECIFIED
  /** derive(getEffectiveHour()). */
  getState(): LightingState;
}

/** C-050: with no factory arguments the clock reads the device's real clock. */
export function createLightingClock(now?: () => Date): LightingClock;
```

Notes
- C-050 "derives from the device's real clock by default": the default `now` is the real
  system clock; tests control it via the test runner's fake system time.
- C-052 "one directional sun/moon light, one ambient/hemisphere light, one lantern point
  light": the rig descriptor carries exactly those three roles. Whether the directional
  light's sun/moon character changes at night, its intensity/direction/color values, and
  the concrete day/night hour boundaries are UNSPECIFIED by the clauses and unasserted;
  the tests only require that a night classification exists, that the lantern is active
  exactly when it is night, and that the other two rig lights are active at all times.

## `src/core/settings/store.ts`

```ts
export interface SettingsStore {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  has(key: string): boolean;
  /** The exact payload handed to persistence (C-081: localStorage). */
  serialize(): string;
}

/** Simulated relaunch: rebuild a store from a persisted payload. */
export function loadSettingsStore(persisted: string | null): SettingsStore;
/** Fresh store against a persistence backend (INV-003 injects in-memory fakes). */
export function createSettingsStore(
  load?: () => string | null,
  save?: (payload: string) => void,
): SettingsStore;

export const TIME_OF_DAY_OVERRIDE_KEY: string;  // C-080/C-051: the override control's key
export const KOI_COUNT_KEY: string;             // C-080/C-081: a setting that DOES persist
```

Notes
- INV-003 checks that the persisted payload contains no time-override key. To keep that
  check meaningful the tests also verify a non-override setting (koi count, C-081)
  round-trips through persistence — otherwise "no override key" is tritially satisfied
  by persisting nothing.
- The persisted payload format is UNSPECIFIED; the tests parse it only to assert key
  absence, and otherwise round-trip it opaquely through `loadSettingsStore`.
