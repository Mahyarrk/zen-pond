<!-- SPDX-License-Identifier: MIT -->
# Blind tests: core koi behavior + pellets (ADR-001 C-040..C-045)

Authored BEFORE implementation, from ADR-001 clauses only. Implementers must not edit
files in this directory; a failing test here is a defect in `src/`, not in the test.

Run: `npx vitest run tests/blind/core-koi`

## Pinned public interface (derived from ADR-001 Appendix B + clauses)

Appendix B names `src/core/koi/behavior.ts` ("wander/flock/avoid/feed/idle") and
`src/core/koi/pellets.ts`. This suite pins only `src/core/koi/behavior.ts`, plus one
source-level check of `src/render/koiMesh.ts` (C-040).

```ts
// src/core/koi/behavior.ts
export type Vec3 = { x: number; y: number; z: number };
export type KoiBehavior = 'wander' | 'flocking' | 'obstacle-avoidance' | 'feeding' | 'idle';
export const KOI_BEHAVIORS: readonly KoiBehavior[];         // exactly the five labels, C-042
export const DEFAULT_KOI_COUNT = 8;                         // C-041
export const KOI_COUNT_MIN = 1;                             // C-041
export const KOI_COUNT_MAX = 16;                            // C-041
export const POND_BOUNDS: { min: Vec3; max: Vec3 };         // pond volume, C-045
export const POND_OBSTACLES: readonly Obstacle[];           // stones + lantern base, C-044
export function createPod(count?: number): Pod;             // clamped 1..16, default 8, C-041
export function setKoiCount(pod: Pod, count: number): void;  // mutates pod.koi, C-041
export function updatePod(pod: Pod, dt: number, pellets?: readonly PelletRef[]): void;
export function flockingForces(self: Koi, neighbors: readonly Koi[], radius: number):
  { separation: Vec3; alignment: Vec3; cohesion: Vec3 };    // C-043
export function avoidanceForce(position: Vec3, obstacles?: readonly Obstacle[]): Vec3; // C-044

export interface Pod { koi: Koi[] }
export interface Koi { id: number; position: Vec3; velocity: Vec3; behavior: KoiBehavior }
export interface PelletRef { position: Vec3 }               // read-only view; ownership is pellets.ts
export interface Obstacle { kind: 'circle'; center: { x: number; z: number }; radius: number }
```

`pellets` is passed into `updatePod` only as feeding instrumentation for C-042 (a koi
must select `feeding` when food is present). Pellet scheduling, the 5/s drop rate, the
10 s sink and the 50-pellet cap are C-062/C-063, owned by `tests/blind/interaction/`
and INV-005; they are deliberately not re-pinned here.

## Clause map

| File | Clause |
| --- | --- |
| c040-koi-mesh.test.ts | C-040 triangle budget at high tier + tail articulation |
| c041-koi-count.test.ts | C-041 default 8, clamped 1..16, spawned count == clamped count |
| c042-behavior-set.test.ts | C-042 exactly five behaviors; stimulus selects the matching one |
| c043-flocking.test.ts | C-043 separation/alignment/cohesion over a bounded neighbor radius |
| c044-obstacle-avoidance.test.ts | C-044 analytic circle colliders, force points away from obstacle |
| c045-boundary.test.ts | C-045 clamp inside pond volume after every update, any dt/velocity |
