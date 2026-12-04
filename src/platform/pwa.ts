// SPDX-License-Identifier: MIT
// ADR-001 C-022 platform module: PWA shell wiring. The worker lives at the
// dist root as /zen-pond/sw.js, so its default scope is /zen-pond/ (C-092) —
// no scope option is passed, keeping the registration free of any foreign
// scope. Downstream tickets extend this shell (install prompt, updates).
export function registerServiceWorker(): void {
  // Absolute path so the default scope is exactly /zen-pond/ (C-092). The
  // worker exists only in builds; in `vite dev` this 404s, so swallow the
  // rejection instead of littering the console with an unhandled error.
  navigator.serviceWorker.register('/zen-pond/sw.js').catch(() => {});
}
