<!-- SPDX-License-Identifier: MIT -->
# zen-pond

A relaxing koi pond in your pocket — an installable progressive web app built
with Three.js, Vite and vanilla TypeScript. No frameworks, no backend, no
tracking: the whole garden ships as static files and runs offline.

**Live:** https://mahyarrk.github.io/zen-pond/

On an iPhone or Android phone, open the link in the browser and choose
*Add to Home Screen* — after the first load the pond works fully offline.

The project also serves as a proof of concept for a multi-agent development
workflow: most of the code was produced by a team of AI agents working from a
spec, compared against what a single agent can do on its own.

## Develop

    npm ci
    npm run dev        # vite dev server
    npm run build      # production build into dist/
    npm test           # unit + blind + invariant tests
    npm run lint       # eslint
    npm run typecheck  # tsc --noEmit

The site is built for the base path `/zen-pond/` (GitHub Pages).

## Structure

Module dependency direction is strict: `platform` → `render` → `core`;
`src/main.ts` is the only composition root. `docs/adr/` holds the numbered
architecture decisions that govern every change.

## License

MIT — see `LICENSE`.
