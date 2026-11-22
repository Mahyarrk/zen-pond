// SPDX-License-Identifier: MIT
// ADR-001 C-081 — settings persistence in localStorage, except the
// time-of-day override which is never persisted (C-051). Scaffold stub.
import type { Settings } from '../core/settings/store';

export function loadSettings(): Settings {
  throw new Error('scaffold stub: settings wiring ticket implements this (C-081)');
}

export function saveSettings(_settings: Settings): void {
  throw new Error('scaffold stub: settings wiring ticket implements this (C-081)');
}
