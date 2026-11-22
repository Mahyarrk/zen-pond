// SPDX-License-Identifier: MIT
// ADR-001 C-050..C-052 — lighting clock: real device clock by default, a
// session-only manual override that resets on every launch and is never
// persisted. Pure core; the derived rig + fog are a pure function of time of day.
export interface RGB {
  r: number;
  g: number;
  b: number;
}

export type LightRole = 'directional' | 'ambient' | 'point';

export interface RigLight {
  role: LightRole;
  active: boolean;
}

export interface LightingState {
  /** Effective hour in [0, 24) the state was derived from. */
  hourOfDay: number;
  isNight: boolean;
  /** C-052: the lantern point light is active at night. */
  lanternActive: boolean;
  lights: RigLight[];
  fog: {
    color: RGB;
    density: number;
  };
}

export interface LightingClock {
  /** C-050/C-051: session override when set, else the real clock. */
  getEffectiveHour(): number;
  setOverride(hour: number): void;
  clearOverride(): void;
  /** Pure: same input -> deep-equal output. */
  derive(hour: number): LightingState;
  getState(): LightingState;
}

export interface TimeOfDay {
  /** Hour of day, 0..24. */
  hour: number;
}

// Fog endpoints. C-052 fixes no values; these are the art direction.
const NIGHT_FOG: RGB = { r: 0.05, g: 0.07, b: 0.12 };
const DAY_FOG: RGB = { r: 0.74, g: 0.82, b: 0.86 };
const NIGHT_FOG_DENSITY = 0.02;
const DAY_FOG_DENSITY = 0.006;

const wrapHour = (hour: number): number => ((hour % 24) + 24) % 24;

const hourOfDay = (now: Date): number =>
  now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;

// 0 at midnight, 1 at noon: the daylight share that drives night and fog.
const daylight = (hour: number): number => (1 - Math.cos((hour / 24) * 2 * Math.PI)) / 2;

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

const deriveState = (hour: number): LightingState => {
  const h = wrapHour(hour);
  const day = daylight(h);
  const isNight = day < 0.5;
  return {
    hourOfDay: h,
    isNight,
    lanternActive: isNight,
    lights: [
      { role: 'directional', active: true },
      { role: 'ambient', active: true },
      { role: 'point', active: isNight },
    ],
    fog: {
      color: {
        r: mix(NIGHT_FOG.r, DAY_FOG.r, day),
        g: mix(NIGHT_FOG.g, DAY_FOG.g, day),
        b: mix(NIGHT_FOG.b, DAY_FOG.b, day),
      },
      density: mix(NIGHT_FOG_DENSITY, DAY_FOG_DENSITY, day),
    },
  };
};

/** C-050: with no factory argument the clock reads the device's real clock. */
export function createLightingClock(now: () => Date = () => new Date()): LightingClock {
  let override: number | null = null;
  return {
    getEffectiveHour: () => override ?? hourOfDay(now()),
    setOverride: (hour: number) => {
      override = wrapHour(hour);
    },
    clearOverride: () => {
      override = null;
    },
    derive: deriveState,
    getState: () => deriveState(override ?? hourOfDay(now())),
  };
}

// Scaffold-signature helpers (Appendix B), kept as thin views on the derivation.
export const readClock = (now: Date): TimeOfDay => ({ hour: hourOfDay(now) });

export const applySessionOverride = (_base: TimeOfDay, hour: number): TimeOfDay => ({
  hour: wrapHour(hour),
});
