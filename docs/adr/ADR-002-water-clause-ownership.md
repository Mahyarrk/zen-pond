# ADR-002: Water clause ownership — adjudication of C-030..C-034

Status: APPROVED 2026-11-22 (human gate — Mahyar, relayed by g-lead; his words: "Approve ADR-002 as written (conformance test in CI; fall back to my device only if CI can't do WebGL)"). Amends ADR-001 by adding clauses C-035, C-036, C-037. No existing clause is renumbered, reused, or weakened.
Provenance: ticket t_668c202d, conflict raised by g-platformdev during I-render review, confirmed by g-lead. ADR-001 text remains the base; this document is the ruling.

## 1. The conflict

C-030..C-034 were implemented twice:

1. `src/core/sim/water.ts` (I-core-water, tip `1daf167b`): CPU damped height-field wave, two-buffer scheme, propagation K=0.15, DAMPING=0.95, tiers 256/128/64, f32/f16/byte quantisation, clamp ±4. Certified: `tsc` exit 0, vitest 22/22 on the repaired blind suite BT-core-water.
2. `src/render/waterSimGPU.ts` (I-render): the same equations as a GLSL pass with propagation 0.35, damping 0.995 — uncertified, drifting constants.

If both land as-is, the certified CPU physics and the visible GPU surface disagree, and the mismatch surfaces only at on-device QA.

## 2. Ruling

The split is intentional in ADR-001's design (Appendix B tags `waterSimGPU.ts` "(C-030..C-032)" and `core/sim/water.ts` as the pure-math step INV-001 exercises; C-020 keeps core WebGL-free; C-024 keeps invariants out of render). What was missing is a conformance rule between the two. This ruling supplies it.

1. **Authority for C-030..C-032 (GPU sim, tier resolution, RT fallback):** `src/render/waterSimGPU.ts`. C-021 assigns all GPU passes to render. This is unchanged.
2. **Authority for the physics in C-033..C-034 (impulse injection, damping, clamping, finiteness):** `src/core/sim/water.ts` is the authoritative reference implementation — the only form executable under C-020/C-024 and the one certified by BT-core-water. The GPU pass is a *derived* implementation of the same physics, not a second physics.
3. **Constants are shared.** The certified values (propagation 0.15, damping 0.95, clamp 4) win because they are the ones the blind suite certifies; the render values (0.35, 0.995) are uncertified and are the defect. The single source of truth is exported constants in `src/core/sim/water.ts`, consumed by `src/render/waterSimGPU.ts` via import (render already imports `WaterTier` from core per the scaffold; dependency direction platform → render → core permits this) and injected into the shader as uniforms or compile-time defines.
4. **Gate split.** BT-core-water's blind suite remains the physics gate, unchanged. The GPU path gets its own conformance contract (C-037), owned by the render lane — it cannot live in `tests/invariants/` because C-024 forbids invariants importing `render/`.

### New clauses (appended to ADR-001 §4 registry; IDs continue, none reused)

- C-035 The water simulation's physics constants (propagation coefficient, damping factor, clamp bound) are defined exactly once, as exported constants of `src/core/sim/water.ts`; `src/render/waterSimGPU.ts` consumes them by import and defines no physics constants of its own.
- C-036 The GPU water pass implements the same discrete update scheme as the CPU reference in `src/core/sim/water.ts`: identical neighbor stencil, identical per-step order of propagation, damping and clamping, two-buffer ping-pong.
- C-037 The render water suite contains a conformance test that steps the GPU pass and the CPU reference with identical seeded impulse sequences on a 64x64 grid for at least 100 steps and requires per-cell agreement within max absolute error 1e-3 in float32 mode, or within a documented half-float tolerance when the C-032 fallback is active.

INV-001 (C-034) is unchanged and remains satisfied by the CPU reference. C-037 is deliberately not an invariant: it must import `render/`, which C-024 prohibits in `tests/invariants/`.

## 3. Instructions to the tickets

**I-core-water (t_2d56d67c):** no physics change. Export the three certified constants as named exports (`WATER_PROPAGATION`, `WATER_DAMPING`, `WATER_CLAMP` or equivalent names the implementer already uses) from `src/core/sim/water.ts`. Re-run the blind suite; it must stay 22/22.

**I-render:** delete the local constants 0.35 and 0.995. Import the shared constants from `src/core/sim/water.ts` and inject them into the GLSL pass. Align the shader's update scheme with the CPU reference per C-036 (stencil, damping/clamp order, ping-pong). Add the C-037 conformance test to the render suite. Tier resolutions and the f32 → f16 → byte fallback chain (C-031, C-032) are unchanged.

## 4. Risks

- R-006 (medium; C-037): the conformance test needs a WebGL context in CI. If headless WebGL (SwiftShader or equivalent) is unavailable in the GitHub Actions per-PR job within the C-110 time budget, the test runs on the maintainer's device instead of CI — a human decision at approval time.
- R-007 (low; C-036): GLSL float32 rounding can differ from V8 float64 math; absorbed by the 1e-3 tolerance in C-037 at 64x64/100 steps. If on-device QA shows visible divergence beyond tolerance, the tolerance — not the shared constants — is revisited by a new amendment.
