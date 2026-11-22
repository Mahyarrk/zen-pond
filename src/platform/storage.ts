// SPDX-License-Identifier: MIT
// ADR-001 C-081 — settings persist in localStorage; the time-of-day override
// is session-only and never written here (C-051; core's settings store already
// excludes it from the persisted payload). localStorage is untrusted input:
// shape-validate, clamp, and fall back to defaults (C-041 range is applied on
// load, not only on spawn, so an out-of-range persisted value cannot survive).
import { clampKoiCount, defaultSettings, type QualityTier, type Settings } from '../core/settings/store';

const SETTINGS_KEY = 'zen-pond.settings';

const asTier = (raw: unknown): QualityTier => (raw === 'medium' || raw === 'low' ? raw : 'high');

export function loadSettings(): Settings {
  const defaults = defaultSettings();
  try {
    const raw = globalThis.localStorage?.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return defaults;
    const rec = parsed as { koiCount?: unknown; qualityTier?: unknown };
    return {
      koiCount: typeof rec.koiCount === 'number' ? clampKoiCount(rec.koiCount) : defaults.koiCount,
      qualityTier: asTier(rec.qualityTier),
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    globalThis.localStorage?.setItem(
      SETTINGS_KEY,
      JSON.stringify({ koiCount: clampKoiCount(settings.koiCount), qualityTier: settings.qualityTier }),
    );
  } catch {
    // Quota / private mode: settings degrade to session-only, never fatal.
  }
}
