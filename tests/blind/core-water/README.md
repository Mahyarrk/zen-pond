# SPDX-License-Identifier: MIT
# Blind tests — core water simulation, physics gate (ADR-001 §4 as adjudicated by ADR-002)

Authored by g-platformdev (GLM family) for ticket t_c16aa7c3, BEFORE any core
water implementation exists on the scaffold line (base bad7f14). Implementation
is g-coredev (DeepSeek family) per the family separation rule.

Implementers must not edit anything in this directory; a failing test here is
a finding, not a test to change.

## Run

    npx vitest run tests/blind/core-water

On the scaffold tree every file must FAIL (RED): the src/core/sim/water.ts
scaffold stub throws and the ADR-002 constants are not exported yet. Green is
only legitimate once the implementation lands.

Import depth: from this directory the src import is `../../../src/...`
(three levels). The `../../src` form resolves to `tests/src` and is the known
defect that burned two prior tickets.

## Ownership scope (ADR-002, APPROVED 2026-11-22)

This suite is the physics gate for `src/core/sim/water.ts`, the authoritative
reference implementation of the water physics. Per ADR-002 §2:

- C-030..C-032 (GPU pass, tier render parameter, render-target fallback) are
  owned by `src/render/waterSimGPU.ts`; their gate is the C-037 conformance
  test in the render suite, NOT this directory.
- C-033..C-034 physics (impulse injection, damping, clamping, finiteness) and
  the C-035 shared constants are gated here.

## Clause map

| file | clauses |
|---|---|
| constants.spec.ts | C-035 (certified values 0.15 / 0.95 / 4, ADR-002 §2.3) |
| field.spec.ts | C-031 (tiers 256/128/64), plus rest-state and determinism contract |
| impulse.spec.ts | C-033 (contact-point injection, same frame, locality, per-event effect) |
| step.spec.ts | C-030 physics aspect (per-step evolution, propagation spread, damping decay) |
| bounds.spec.ts | C-034 (damping + clamping, no NaN/Inf under 1000 seeded impulses / 2000 steps) |

## Not machine-checkable here (other gates)

- C-030 GPU pass structure (two render targets in feedback): render lane, C-037.
- C-031 as a render quality-tier parameter and C-032 f32 → f16 → byte
  fallback chain: render lane, C-037.
- INV-001 (C-034) at its full 10,000-frame scale: g-architect's invariant.

## Conventions

- Grid indexing is row-major: cell (x, y) lives at `heights[y * size + x]`.
- Violation loops count and assert ONCE per phase (no per-cell expect()).
- All randomness is seeded (mulberry32) so failures reproduce exactly.
