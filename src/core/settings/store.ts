// SPDX-License-Identifier: MIT
// ADR-001 C-080..C-081 — settings. Persistence is injected by the platform
// layer (C-020/C-022); everything persists (C-081) except the session-only
// time-of-day override (C-051).
export type QualityTier = 'high' | 'medium' | 'low';

export interface Settings {
  koiCount: number;
  qualityTier: QualityTier;
}

export function clampKoiCount(_raw: number): number {
  throw new Error('scaffold stub: settings ticket implements this (C-041, C-080)');
}

export function defaultSettings(): Settings {
  throw new Error('scaffold stub: settings ticket implements this (C-080..C-081)');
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
