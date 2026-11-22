// SPDX-License-Identifier: MIT
// ADR-001 C-081 — settings persist in localStorage; the time-of-day override
// is session-only and never written here (C-051; core's settings store already
// excludes it from the persisted payload). localStorage is untrusted input:
// shape-validate and fall back to defaults. Range rules stay in core —
// createPod/setKoiCount clamp the koi count (C-041) — so none are repeated here.
import { DEFAULT_KOI_COUNT } from '../core/koi/behavior';
import type { QualityTier, Settings } from '../core/settings/store';

const SETTINGS_KEY = 'zen-pond.settings';

const DEFAULTS: Settings = { koiCount: DEFAULT_KOI_COUNT, qualityTier: 'high' };

const asTier = (raw: unknown): QualityTier => (raw === 'medium' || raw === 'low' ? raw : 'high');

export function loadSettings(): Settings {
  try {
    const raw = globalThis.localStorage?.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return { ...DEFAULTS };
    const rec = parsed as { koiCount?: unknown; qualityTier?: unknown };
    return {
      koiCount:
        typeof rec.koiCount === 'number' && Number.isFinite(rec.koiCount)
          ? rec.koiCount
          : DEFAULT_KOI_COUNT,
      qualityTier: asTier(rec.qualityTier),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    globalThis.localStorage?.setItem(
      SETTINGS_KEY,
      JSON.stringify({ koiCount: settings.koiCount, qualityTier: settings.qualityTier }),
    );
  } catch {
    // Quota / private mode: settings degrade to session-only, never fatal.
  }
}
