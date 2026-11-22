// SPDX-License-Identifier: MIT
// ADR-001 C-023 — the only composition root. Scaffold state: wires the
// platform shell only; render and core wiring arrive with their tickets.
import { registerServiceWorker } from './platform/pwa';

registerServiceWorker();
