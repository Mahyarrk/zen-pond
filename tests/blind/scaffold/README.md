# SPDX-License-Identifier: MIT
# Blind tests — scaffold / CI / PWA shell (ADR-001 C-010..C-014, C-090..C-093, C-110..C-113)

Authored by g-coredev for ticket t_5e4f8687, BEFORE the scaffold existed.
Implementers must not edit anything in this directory; a failing test here is a
finding, not a test to change.

## Run

    npm ci
    npx vitest run tests/blind/scaffold

`offline-build.test.ts` builds the site itself (in a throwaway copy of the repo),
so no prior `npm run build` is required and the working tree is not touched.
Suite takes roughly 10-30 s including two Vite builds.

The repo's vitest configuration must let `tests/blind/**/*.test.ts` be collected
(`stack.test.ts` fails loudly if a vitest `include` list excludes this directory).

## Clause map

| file | clauses |
|---|---|
| stack.test.ts | C-010, C-012 (vite base), C-013 |
| licenses.test.ts | C-011, C-113 |
| pwa-shell.test.ts | C-090, C-092 (registration scope) |
| offline-build.test.ts | C-012 (dist URLs), C-091, C-092 (SW location, origin guard), C-093 |
| ci-policy.test.ts | C-110, C-111, C-112 |
| helpers.test.ts | self-check of the parsing helpers (no repo access) |

## Not machine-checkable here (manual / other gates)

- C-014 (Safari/Chrome/Firefox/Edge on Windows/Linux/macOS/Android): real browser
  matrix, verified on device; this suite cannot assert it.
- C-093 activation semantics (old cache actually deleted by a live browser) and
  C-091 offline behaviour after first load: asserted here as static/build
  artifacts only.
- C-010 "target under 5 minutes": CI wall-clock, not asserted.
