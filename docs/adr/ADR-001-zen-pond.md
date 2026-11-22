# ADR-001: zen-pond — koi pond PWA

Status: APPROVED 2026-11-22 by Mahyar (human gate), relayed via g-lead on ticket t_3d018038, including flags F-2 (public repo from day one by Mahyar's own action) and clause C-122 (no secrets anywhere). No clause changed by approval.
Brief provenance: grill-me interview, 5 rounds, 25 questions, all answers from Mahyar. Recorded per ticket t_3d018038.
Repo: `Mahyarrk/zen-pond` (public, flipped by Mahyar himself). Ruleset `main-protection` (id 27844915) active.
Hosting: GitHub Pages, `mahyarrk.github.io/zen-pond`, base path `/zen-pond/`.

Conventions: clauses are numbered C-NNN, one checkable statement each. IDs are never reused or renumbered. Invariants INV-NNN live under `tests/invariants/` and cite the clauses they enforce.

---

## 1. Scope and product

- C-001 The product is a single-page progressive web app rendering a koi pond in a Japanese-garden framing, installable to an iOS home screen.
- C-002 v1 is one milestone containing every feature in the approved brief; no partial feature release ships.
- C-003 The scene contains exactly: pond water, koi, stones, one stone lantern, and fog; no other garden elements are in scope.
- C-004 The app renders in portrait orientation only; on landscape or desktop viewports the portrait scene is letterboxed and remains fully rendered and functional.
- C-005 Accounts, any backend, analytics, push notifications, desktop-specific layout, and a full garden are out of scope for v1.

## 2. Stack

Decision: Three.js + Vite + vanilla TypeScript, no UI framework; PWA manifest + service worker; static site on GitHub Pages.

Justification against the three standing constraints:
1. OS coverage (Windows, Linux, macOS, Android, plus required iOS): a browser-delivered PWA is the only single-codebase option that covers all targets including the iPhone home screen, with zero per-OS builds.
2. Open-source licensable: Three.js (MIT), Vite (MIT), TypeScript (Apache-2.0) are all permissively licensed; the project itself ships MIT.
3. Maintainer fit (physician, basic Python): one language (TypeScript), one build command (`npm run build`), no code generation, no monorepo tooling; the rules engine (`src/core/`) is plain functions a basic-programming maintainer can read.

- C-010 The app is built with Three.js, Vite, and vanilla TypeScript; no UI framework (React, Vue, Svelte, etc.) is used.
- C-011 Every runtime and build dependency carries a permissive OSI license (MIT, Apache-2.0, BSD, ISC); each dependency's SPDX identifier is recorded in `LICENSES.md`, regenerated on dependency change.
- C-012 The deployed artifact is a fully static site served from GitHub Pages under base path `/zen-pond/`; all asset URLs are relative to that base.
- C-013 The entire build is `npm ci && npm run build`; no code generation, no native modules, no monorepo tooling.
- C-014 The app loads and runs in current Safari (iOS + macOS), Chrome, Firefox, and Edge across Windows, Linux, macOS, and Android.

Rejected alternatives (recorded, not re-debatable without scope change):
- R-A: Unity / Unreal. Rejected: export and runtime size blow the PWA bundle budget; Unity's free-tier splash and licensing terms are worse than MIT for a public repo; C# plus an editor-centric project is unmaintainable for a basic-Python maintainer.
- R-B: Flutter / React Native. Rejected: neither produces a GitHub Pages static PWA as a first-class artifact; requires native toolchain installs (Xcode/Android SDK) the maintainer cannot maintain; violates the single-codebase web target.
- R-C: Raw WebGL without an engine. Rejected: shader plumbing, matrix math, and asset loading would be hand-written boilerplate an order of magnitude larger than the Three.js adapter, with no maintainability gain.
- R-D: Babylon.js. Rejected for this project: larger runtime (~2x Three.js core) against the bundle budget, and its engine-level features (scene optimizer, GUI system) duplicate what this ADR keeps in plain TypeScript; Three.js gives the thinner adapter the custom ripple sim needs. Not a popularity argument — a footprint and surface-area argument.

## 3. Module boundaries

Three modules. Dependency direction is strict: `platform` → `render` → `core`. Nothing imports upward.

- C-020 `src/core/` contains all simulation and rules (water height-field math, koi behavior, pellets, lighting clock, settings) as pure TypeScript and imports no DOM, WebGL, Three.js, or WebAudio API.
- C-021 `src/render/` is the only module that imports Three.js and the only module that touches WebGL; it adapts `core` state to meshes, materials, and GPU sim passes.
- C-022 `src/platform/` owns browser/OS integration only: service worker, manifest, pointer input, WebAudio graph, localStorage, the no-WebGL fallback.
- C-023 `src/main.ts` is the only composition root; it wires platform → render → core and contains no rules.
- C-024 `tests/invariants/` exercises `src/core/` and build artifacts only; it never imports `render/` or `platform/`.

Ownership matrix: core = sim rules and state; render = pixels and GPU resources; platform = browser APIs and install shell; g-architect = clauses and `tests/invariants/`; coders = everything inside their assigned module.

## 4. Water

- C-030 The water surface is a real-time GPU height-field wave simulation (two render targets in feedback, propagation + damping shader pass per frame); precomputed, baked, or faked ripple animations are prohibited.
- C-031 Simulation resolution is a quality-tier parameter: 256x256 high, 128x128 medium, 64x64 low.
- C-032 If floating-point render targets are unavailable, the sim falls back to half-float, then to byte-encoded heights with reduced precision, in that order, without disabling the simulation.
- C-033 Every water contact event (nudge ripple, pellet splash, koi surface break) injects an impulse into the height field at the contact point in the same frame.
- C-034 The height field applies per-step damping and value clamping such that no impulse sequence can produce NaN or Inf.

## 5. Koi

- C-040 Koi are simple articulated 3D meshes (body with tail bend via a small bone chain or vertex-shader bend), at most 4000 triangles per koi at high tier.
- C-041 Koi count defaults to 8 and is configurable in settings within the clamped range 1..16.
- C-042 The koi behavior set is exactly: wander, flocking, obstacle avoidance, feeding, idle.
- C-043 Flocking uses separation, alignment, and cohesion computed over a bounded neighbor radius in `core`.
- C-044 Obstacle avoidance covers the stones and the lantern base; avoidance runs in `core` against analytic colliders, not mesh raycasts.
- C-045 No koi may leave the pond boundary volume under any behavior, interaction, or frame rate; position is clamped in `core` after every update.

## 6. Lighting

- C-050 Scene lighting derives from the device's real clock by default.
- C-051 A manual time-of-day slider overrides the clock for the current session only; the override resets to real clock on every app launch and is never persisted.
- C-052 The lighting rig is: one directional sun/moon light, one ambient/hemisphere light, one lantern point light active at night; fog color and density track time of day.

## 7. Interaction

- C-060 A swipe near a koi applies a burst impulse pushing that koi away and spawns a ripple at the swipe's water contact point.
- C-061 A drag on a koi moves it with the pointer for at most 2 seconds or until pointer release, after which the koi darts off with a burst velocity.
- C-062 Tap-and-hold on water drops pellets at 5 per second while held; each pellet lands with a splash impulse into the water sim.
- C-063 Koi converge on and eat pellets; a pellet uneaten for 10 seconds sinks and is removed; live pellets are capped at 50, oldest dropped first.
- C-064 All pointer input uses Pointer Events only (touch and mouse unified); no interaction depends on hover.

## 8. Audio

- C-070 All audio is procedurally generated with the WebAudio API; no audio asset files ship.
- C-071 The audio graph contains exactly: continuous water ambience, splash sound, pellet-drop sound, nudge sound.
- C-072 Audio starts only after a user gesture (iOS autoplay policy); before the first gesture the app is silent and fully functional.

## 9. Settings

- C-080 The settings panel contains exactly three controls: koi count, time-of-day override, water quality/fps toggle. No other setting exists.
- C-081 Settings persist in `localStorage`, except the time-of-day override, which is session-only per C-051.

## 10. PWA and offline

- C-090 The app ships a web app manifest with name, icon set including `apple-touch-icon`, `display: standalone`, and `start_url` `/zen-pond/`.
- C-091 The service worker precaches 100% of emitted build assets at install; after first load the app runs fully offline.
- C-092 The service worker scope is exactly `/zen-pond/` and it never caches cross-origin responses.
- C-093 A new build produces a new service worker cache name; the old cache is deleted on activation.
- C-094 If WebGL is unavailable, the app shows a static explanatory message with a retry button; no partial scene is rendered.

## 11. Performance and realism budget

This section reconciles "realism as high as feasible" with the 60 fps target. The fps target wins; realism is spent against it, not beside it.

- C-100 The performance target is 60 fps on iPhone 13 or newer at the high quality tier.
- C-101 Per-frame budget at high tier: at most 40 draw calls, at most 150,000 on-screen triangles, `devicePixelRatio` capped at 2, total frame work 16.6 ms.
- C-102 Three quality tiers exist (high, medium, low) with the parameter matrix below; the settings toggle switches high <-> low, and medium is the automatic degradation step.
- C-103 Automatic degradation: if mean frame time exceeds 20 ms over a rolling 5-second window, the tier steps down one level; the tier never steps up automatically.
- C-104 Realism features are cut or downgraded in this fixed order when the budget is threatened: shadow resolution, reflection/refraction quality, fog density, koi mesh detail, water sim resolution. Koi count is never auto-changed.
- C-105 Total precached payload is at most 4 MB gzip-compressed, verified at build time.

Quality matrix (high / medium / low): water sim 256/128/64; shadows 1024/off/off; reflections: planar probe / static cubemap / none; koi LOD 4k/2k/1k tris; fog full/full/reduced.

## 12. CI policy

- C-110 CI runs on GitHub Actions; the per-PR job is exactly: lint, typecheck, unit + invariant tests, single-OS build. Target under 5 minutes.
- C-111 The full matrix (builds on ubuntu, windows, macos, plus bundle-size and precache-integrity checks) runs only on milestone tags, never per PR, per the standing CI budget constraint.
- C-112 No CI workflow publishes, merges, tags, or deploys; deployment is the gated manual exception in C-121.
- C-113 `LICENSES.md` regeneration (C-011) is a CI check that fails on drift.

## 13. Repository safety and publishing

- C-120 No bot may merge, tag, push to `main`, or change repository visibility; these remain Mahyar's exclusively.
- C-121 The single permitted automated push is g-lead pushing the built site to `gh-pages`, only after a g-auditor-gate PASS and Mahyar's explicit release approval (standing exception granted by Mahyar).
- C-122 The repo is public from day one by Mahyar's own action; therefore no secret, token, credential, or personal data may enter the repo, its issues, its Actions logs, or the published site.
- C-123 The repo ships an MIT `LICENSE` file and every source file carries an SPDX license identifier comment.

---

## Appendix A — Executable invariants (`tests/invariants/`, vitest; authored only by g-architect)

- INV-001 (C-034): property test — random impulse sequences (seeded, >= 1000 impulses) stepped 10,000 frames through the height-field step function leave every cell finite and within clamp bounds.
- INV-002 (C-045): property test — random behavior updates plus random nudge/drag impulses keep every koi position inside the pond boundary for all seeds.
- INV-003 (C-051): unit test — after a simulated relaunch, the settings store contains no time-override key and lighting reads the real clock.
- INV-004 (C-041): property test — the koi-count setter maps any input to [1,16] and the spawned koi count equals the clamped value.
- INV-005 (C-063): property test — under random feeding, live pellet count never exceeds 50 and every pellet is removed within 10 seconds of simulated time.
- INV-006 (C-091): build-time check — the service worker precache manifest equals the exact emitted asset list of `dist/`; any difference fails CI.
- INV-007 (C-105): build-time check — gzip size of `dist/` is at most 4 MB; excess fails CI.
- INV-008 (C-093): build-time check — changing any asset changes the generated cache name.
- INV-009 (C-020): static check — no file under `src/core/` imports `three`, the DOM, WebGL, or WebAudio APIs.

## Appendix B — Scaffold plan

```
zen-pond/
  index.html
  package.json  tsconfig.json  vite.config.ts
  LICENSE  LICENSES.md  README.md
  public/
    manifest.webmanifest
    icons/ (192, 512, apple-touch-icon)
  src/
    main.ts                     # composition root (C-023)
    core/
      sim/water.ts              # height-field state + step (pure math)
      koi/behavior.ts           # wander/flock/avoid/feed/idle
      koi/pellets.ts
      lighting/clock.ts         # real clock + session override
      settings/store.ts         # schema + clamping
    render/
      renderer.ts               # Three.js setup, WebGL detection hook
      waterSimGPU.ts            # ping-pong RT passes (C-030..C-032)
      waterMaterial.ts  koiMesh.ts  scene.ts  quality.ts
    platform/
      sw.ts  pwa.ts  input.ts  storage.ts
      audio/graph.ts
      fallback/noWebGL.ts       # static message + retry (C-094)
  tests/
    invariants/                 # INV-001..INV-009 (g-architect only)
    unit/
  .github/workflows/
    ci.yml                      # per-PR gate (C-110)
    milestone.yml               # full matrix on tags (C-111)
  docs/adr/ADR-001-zen-pond.md
```

Module stubs contain signatures and exported types only; no application logic in scaffold.

## Appendix C — Ticket decomposition proposal (routing is g-lead's; no tickets created here)

1. Scaffold + CI + PWA shell (manifest, SW stub, base-path build) — platform coder.
2. Core water sim + INV-001 — core coder.
3. Core koi behavior + pellets + INV-002/004/005 — core coder (other family from #2).
4. Render adapter: GPU water, koi meshes, scene framing — platform or render-capable coder.
5. Lighting rig + fog + time override + INV-003.
6. Interaction layer (nudge, drag, feeding) wiring input → core → render.
7. WebAudio procedural graph (C-070..C-072).
8. Quality tiers + auto-degradation + INV-006/007/008 + on-device fps verification.
9. Blind tests (authored pre-implementation per standing rules), integration audit, release gate (C-121).

Pairing rule reminder: blind tests for a module are authored by the opposite module's coder whose family differs from the implementer; auditors never audit their own family.

## Appendix D — Flags raised before approval

- F-1 Realism vs 60 fps is the project's heaviest unknown. Reconciled by C-100..C-105: fps wins, realism is a budget. If on-device measurement (ticket C-8) shows high tier misses 60 fps on iPhone 13, the quality matrix degrades, not the target.
- F-2 Repo is public from day one, deviating from the standing "private during development" rule. Mahyar flipped it himself; consequence encoded as C-122 (no secrets anywhere, ever). This needs his explicit confirmation at approval.
- F-3 iOS autoplay policy makes audio silent until first touch. Encoded as C-072; not a defect.
- F-4 iOS may evict PWA storage after weeks of disuse, clearing the offline cache; the app simply re-caches on next launch. Accepted risk, no mitigation in v1.
- F-5 Nothing in the brief is technically infeasible. The only conflict ("realism as high as feasible" vs 60 fps) is resolved by clause, not by hope.

## Appendix E — Risks

- R-001 (high; C-100..C-105): realism scope exceeds the frame budget on target hardware; mitigated by fixed degradation order and auto-tiering.
- R-002 (medium; C-031, C-032): float render-target support varies on older Android/iOS; mitigated by half-float and byte-encoded fallbacks.
- R-003 (medium; C-122, C-120, C-121): public repo from day one raises secret-leakage and drive-by-visibility exposure; mitigated by clauses and unchanged bot push restrictions.
- R-004 (low; C-072): silent-until-gesture audio may read as broken; accepted per iOS policy.
- R-005 (low; C-091): iOS storage eviction clears offline cache; re-caches on next launch.
