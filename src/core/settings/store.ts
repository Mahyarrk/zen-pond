// SPDX-License-Identifier: MIT
// ADR-001 C-080..C-081 — settings. Persistence is injected by the platform
// layer (C-020/C-022); everything persists (C-081) except the session-only
// time-of-day override (C-051).
import { DEFAULT_KOI_COUNT, KOI_COUNT_MAX, KOI_COUNT_MIN } from '../koi/behavior';

export type QualityTier = 'high' | 'medium' | 'low';

export interface Settings {
  koiCount: number;
  qualityTier: QualityTier;
}

/**
 * C-041: any requested koi count maps to an integer in 1..16 — the persisted
 * value and the spawned koi count must agree (INV-004). Same rounding rule the
 * pod clamp uses, so `clampKoiCount(n) === createPod(n).koi.length`.
 */
export function clampKoiCount(raw: number): number {
  if (!Number.isFinite(raw)) return raw > 0 ? KOI_COUNT_MAX : KOI_COUNT_MIN; // NaN counts as "not more"
  return Math.min(KOI_COUNT_MAX, Math.max(KOI_COUNT_MIN, Math.round(raw)));
}

/** C-041 default 8 koi; C-100/C-102 start at the high tier (60 fps target tier). */
export function defaultSettings(): Settings {
  return { koiCount: DEFAULT_KOI_COUNT, qualityTier: 'high' };
}

export const TIME_OF_DAY_OVERRIDE_KEY = 'timeOfDayOverride';
export const KOI_COUNT_KEY = 'koiCount';

export interface SettingsStore {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  has(key: string): boolean;
  /** The exact payload handed to persistence (C-081: localStorage). */
  serialize(): string;
}

// C-051: never written to the persistence payload.
const SESSION_ONLY_KEYS: ReadonlySet<string> = new Set([TIME_OF_DAY_OVERRIDE_KEY]);

// localStorage is a trust boundary: anything unparseable starts an empty store.
const parsePayload = (persisted: string | null): Record<string, unknown> => {
  if (!persisted) return {};
  try {
    const parsed: unknown = JSON.parse(persisted);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return { ...(parsed as Record<string, unknown>) };
  } catch {
    return {};
  }
};

const makeStore = (
  values: Record<string, unknown>,
  save?: (payload: string) => void,
): SettingsStore => {
  const serialize = (): string => {
    const payload: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(values)) {
      if (!SESSION_ONLY_KEYS.has(key)) payload[key] = value;
    }
    return JSON.stringify(payload);
  };
  return {
    get: (key) => values[key],
    set: (key, value) => {
      values[key] = value;
      save?.(serialize());
    },
    has: (key) => Object.prototype.hasOwnProperty.call(values, key),
    serialize,
  };
};

/** Fresh store against an injected persistence backend (INV-003 injects fakes). */
export function createSettingsStore(
  load?: () => string | null,
  save?: (payload: string) => void,
): SettingsStore {
  return makeStore(parsePayload(load?.() ?? null), save);
}

/** Simulated relaunch: rebuild a store from a persisted payload. */
export function loadSettingsStore(persisted: string | null): SettingsStore {
  return makeStore(parsePayload(persisted));
}
