<!-- SPDX-License-Identifier: MIT -->
# zen-pond

A koi pond in a Japanese-garden framing, delivered as an installable PWA.
See `docs/adr/ADR-001-zen-pond.md` for the architecture and the numbered
clause list that governs every change.

## Build

    npm ci
    npm run build

The site is served under the base path `/zen-pond/` (GitHub Pages).

## Develop

    npm run dev       # vite dev server
    npm run lint      # eslint
    npm run typecheck # tsc --noEmit
    npm test          # vitest (tests/unit + tests/blind + tests/invariants)
    npm run smoke:webkit # Safari-engine render smoke (builds first; installs playwright ad hoc)
    npm run licenses  # regenerate LICENSES.md after dependency changes

## Structure

Module dependency direction is strict: `platform` -> `render` -> `core`;
`src/main.ts` is the only composition root. `tests/blind/` is authored
before implementation by the opposite module's coder and must never be
edited by implementers; `tests/invariants/` belongs to g-architect.
