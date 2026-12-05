// SPDX-License-Identifier: MIT
// ADR-001 C-080 — the settings panel contains exactly three controls: koi
// count, time-of-day override, water quality/fps toggle. No other setting
// exists, so no fourth control is built here. C-081: koi count and quality tier
// persist (through the injected handlers); the time-of-day override is
// session-only and never persisted (C-051).
import type { QualityTier } from '../core/settings/store';

export interface SettingsPanelHandlers {
  /** C-041: applies the count and returns the clamped value actually spawned. */
  setKoiCount(requested: number): number;
  /** C-051: session-only override; returns the hour in effect. */
  setTimeOverride(hour: number): number;
  /** C-102: high <-> low; returns the tier now in effect. */
  toggleQuality(): QualityTier;
}

export interface SettingsPanelState {
  koiCount: number;
  /** Hour the override slider starts at (the real clock when unset, C-050). */
  hour: number;
  tier: QualityTier;
}

export interface SettingsPanel {
  element: HTMLElement;
  /** Reflect an externally driven tier change (C-103 auto step-down). */
  showTier(tier: QualityTier): void;
}

const TIER_LABEL: Record<QualityTier, string> = { high: 'High', medium: 'Medium', low: 'Low' };

export function createSettingsPanel(
  doc: Document,
  handlers: SettingsPanelHandlers,
  initial: SettingsPanelState,
): SettingsPanel {
  const panel = doc.createElement('section');
  panel.setAttribute('aria-label', 'Settings');
  // The canvas is position:absolute and fills the viewport; the panel floats
  // above it on a dark glass chip — the scene is the hero, the UI whispers.
  panel.style.position = 'fixed';
  panel.style.zIndex = '1';
  panel.style.left = '0.75rem';
  panel.style.bottom = '0.75rem';
  panel.style.padding = '0.45rem 0.7rem';
  panel.style.borderRadius = '0.8rem';
  panel.style.background = 'rgba(11, 14, 20, 0.55)';
  panel.style.backdropFilter = 'blur(6px)';
  panel.style.color = '#d8dee6';
  panel.style.font = '600 0.72rem system-ui, sans-serif';
  // The scene is dark in every lighting state — controls need light text.
  panel.style.color = '#d8dee6';

  // 1/3 — C-041 koi count, clamped range 1..16.
  const count = doc.createElement('input');
  count.type = 'range';
  count.min = '1';
  count.max = '16';
  count.step = '1';
  count.value = String(initial.koiCount);
  count.setAttribute('aria-label', 'Koi count');
  count.addEventListener('input', () => {
    count.value = String(handlers.setKoiCount(Number(count.value))); // reflect the clamp
  });

  // 2/3 — C-051 time-of-day override, session-only.
  const hour = doc.createElement('input');
  hour.type = 'range';
  hour.min = '0';
  hour.max = '23.5';
  hour.step = '0.5';
  hour.value = String(initial.hour);
  hour.setAttribute('aria-label', 'Time of day override');
  // shortcut: the override cannot be cleared without a fourth control, so it
  // resets on relaunch only; upgrade if in-session "back to real clock" is asked for.
  hour.addEventListener('input', () => {
    hour.value = String(handlers.setTimeOverride(Number(hour.value)));
  });

  // 3/3 — C-102 the water quality/fps toggle: high <-> low.
  const tier = doc.createElement('button');
  tier.type = 'button';
  tier.textContent = TIER_LABEL[initial.tier];
  tier.setAttribute('aria-label', 'Water quality');
  tier.addEventListener('click', () => {
    tier.textContent = TIER_LABEL[handlers.toggleQuality()];
  });

  for (const [label, control] of [['Koi', count], ['Time', hour], ['Quality', tier]] as const) {
    const row = doc.createElement('label');
    row.textContent = label;
    row.append(control);
    // Unbreakable label+control unit: on narrow letterboxed strips the panel
    // wraps between controls, never splitting a label from its control.
    row.style.display = 'inline-flex';
    row.style.alignItems = 'center';
    row.style.gap = '0.35rem';
    panel.append(row);
  }
  return {
    element: panel,
    showTier: (next: QualityTier) => {
      tier.textContent = TIER_LABEL[next];
    },
  };
}
