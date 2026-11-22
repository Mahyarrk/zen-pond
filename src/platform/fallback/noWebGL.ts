// SPDX-License-Identifier: MIT
// ADR-001 C-094 — when WebGL is unavailable: one static explanatory message
// with a retry button. The caller (main.ts, C-023) guarantees this runs before
// any scene construction, so no partial scene is ever rendered.
export function showNoWebGlFallback(container: HTMLElement): void {
  container.textContent = '';
  const msg = document.createElement('p');
  msg.textContent =
    'This device or browser cannot start WebGL, which the koi pond needs to render. ' +
    'No scene is shown rather than a partial one.';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.textContent = 'Retry';
  retry.addEventListener('click', () => globalThis.location.reload());
  container.append(msg, retry);
}
