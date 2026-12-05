// SPDX-License-Identifier: MIT
// ADR-001 C-041..C-045 — koi pod behavior: wander, flocking, obstacle
// avoidance, feeding, idle. Pure core: analytic colliders only, no DOM,
// WebGL, Three.js or WebAudio imports (C-020, INV-009); avoidance is
// closed-form distance math, never mesh queries (C-044).
// Public interface pinned by tests/blind/core-koi/README.md.

export type Vec3 = { x: number; y: number; z: number };
export type KoiBehavior = 'wander' | 'flocking' | 'obstacle-avoidance' | 'feeding' | 'idle';

/** Exactly the five behaviors of C-042. */
export const KOI_BEHAVIORS: readonly KoiBehavior[] = [
  'wander',
  'flocking',
  'obstacle-avoidance',
  'feeding',
  'idle',
];

export const DEFAULT_KOI_COUNT = 8; // C-041
export const KOI_COUNT_MIN = 1; // C-041
export const KOI_COUNT_MAX = 16; // C-041

/** Pond boundary volume; positions are clamped to this after every update (C-045). */
export const POND_BOUNDS: { min: Vec3; max: Vec3 } = {
  min: { x: -10, y: -1.2, z: -10 },
  max: { x: 10, y: 0.6, z: 10 },
};

/**
 * The pond is circular: koi are clamped inside this radius around the centre
 * (still inside POND_BOUNDS, so both the box and circle invariants hold).
 * The swim radius leaves the fish's nose (≈1.5 units ahead of centre) inside
 * the waterline — otherwise koi clip over the coping.
 */
export const POND_RADIUS = 5;
export const POND_SWIM_RADIUS = POND_RADIUS - 1.3;
export const POND_CENTER = { x: 0, z: 0 };

export interface Obstacle {
  kind: 'circle';
  center: { x: number; z: number };
  radius: number;
}

/** Analytic colliders for the stones and the lantern base (C-044). */
export const POND_OBSTACLES: readonly Obstacle[] = [
  { kind: 'circle', center: { x: -7.5, z: -7.5 }, radius: 0.9 }, // stone
  { kind: 'circle', center: { x: 7.5, z: -7.5 }, radius: 0.7 }, // stone
  { kind: 'circle', center: { x: 6.5, z: 7.5 }, radius: 1.0 }, // stone
  { kind: 'circle', center: { x: -8.0, z: 6.5 }, radius: 0.8 }, // lantern base
];

export interface Koi {
  id: number;
  position: Vec3;
  velocity: Vec3;
  behavior: KoiBehavior;
}

export interface Pod {
  koi: Koi[];
}

/** Read-only pellet view for feeding; pellet ownership stays in pellets.ts (C-062/C-063). */
export interface PelletRef {
  position: Vec3;
}

// --- tuning (the ADR mandates no weights; these are implementation constants) ---
const AVOID_INFLUENCE = 2; // avoidance acts within radius * AVOID_INFLUENCE of a collider
const FLOCK_RADIUS = 2.0; // bounded neighbor radius for flocking (C-043)
const FEED_RADIUS = 2.0; // a pellet within this radius triggers feeding (C-042)
const SEP_WEIGHT = 2.5;
const ALIGN_WEIGHT = 0.6;
const COH_WEIGHT = 0.5;
const MAX_SPEED = 1.5; // cruise speed cap; external impulses may exceed it for one step
const WANDER_CYCLE = 5; // seconds per wander/idle phase cycle

const vec = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z });
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const len = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);

/** Clamps any point into the pond volume; NaN on an axis falls back to that axis's centre (C-045). */
export function clampToPond(p: Vec3): Vec3 {
  const axis = (v: number, lo: number, hi: number): number =>
    Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : (lo + hi) / 2;
  const clamped = {
    x: axis(p.x, POND_BOUNDS.min.x, POND_BOUNDS.max.x),
    y: axis(p.y, POND_BOUNDS.min.y, POND_BOUNDS.max.y),
    z: axis(p.z, POND_BOUNDS.min.z, POND_BOUNDS.max.z),
  };
  // Circular waterline: pull the point back inside the swim radius.
  const r = Math.hypot(clamped.x - POND_CENTER.x, clamped.z - POND_CENTER.z);
  if (Number.isFinite(r) && r > POND_SWIM_RADIUS) {
    clamped.x = POND_CENTER.x + ((clamped.x - POND_CENTER.x) / r) * POND_SWIM_RADIUS;
    clamped.z = POND_CENTER.z + ((clamped.z - POND_CENTER.z) / r) * POND_SWIM_RADIUS;
  }
  return clamped;
}

const clampCount = (raw: number): number => {
  if (!Number.isFinite(raw)) return raw > 0 ? KOI_COUNT_MAX : KOI_COUNT_MIN; // NaN counts as "not more"
  return Math.min(KOI_COUNT_MAX, Math.max(KOI_COUNT_MIN, Math.round(raw)));
};

let nextKoiId = 1;

/** Spawns one koi in the pond centre region, clear of every collider's influence. */
const spawnKoi = (): Koi => {
  const n = nextKoiId++;
  const angle = n * 2.399963; // golden-angle spread
  const radius = 1.5 + ((n * 7) % 5) * 0.25;
  return {
    id: n,
    position: vec(Math.cos(angle) * radius, -0.3, Math.sin(angle) * radius),
    velocity: vec(),
    behavior: 'idle',
  };
};

export function createPod(count: number = DEFAULT_KOI_COUNT): Pod {
  return { koi: Array.from({ length: clampCount(count) }, spawnKoi) };
}

/** Replaces the pod's koi with exactly the clamped count (C-041). */
export function setKoiCount(pod: Pod, count: number): void {
  pod.koi = Array.from({ length: clampCount(count) }, spawnKoi);
}

/**
 * C-043 flocking: separation, alignment and cohesion over the bounded neighbor
 * radius. Separation is inverse-square weighted so close neighbors dominate
 * (bounded influence); alignment is the mean neighbor heading; cohesion points
 * at the neighbor centroid. All zero when there are no neighbors in radius.
 */
export function flockingForces(
  self: Koi,
  neighbors: readonly Koi[],
  radius: number,
): { separation: Vec3; alignment: Vec3; cohesion: Vec3 } {
  const separation = vec();
  const alignment = vec();
  const cohesion = vec();
  let n = 0;
  for (const other of neighbors) {
    if (other === self) continue;
    const d = dist(self.position, other.position);
    if (d > radius || d < 1e-9) continue;
    n++;
    const inv = 1 / d;
    separation.x += (self.position.x - other.position.x) * inv * inv;
    separation.y += (self.position.y - other.position.y) * inv * inv;
    separation.z += (self.position.z - other.position.z) * inv * inv;
    alignment.x += other.velocity.x;
    alignment.y += other.velocity.y;
    alignment.z += other.velocity.z;
    cohesion.x += other.position.x;
    cohesion.y += other.position.y;
    cohesion.z += other.position.z;
  }
  if (n === 0) return { separation, alignment, cohesion };
  return {
    separation,
    alignment: vec(alignment.x / n, alignment.y / n, alignment.z / n),
    cohesion: vec(
      cohesion.x / n - self.position.x,
      cohesion.y / n - self.position.y,
      cohesion.z / n - self.position.z,
    ),
  };
}

/**
 * C-044 avoidance against analytic circle colliders: pushes away from each
 * collider centre with strength that weakens linearly to zero at the influence
 * edge. Defaults to the pond colliders.
 */
export function avoidanceForce(position: Vec3, obstacles: readonly Obstacle[] = POND_OBSTACLES): Vec3 {
  const out = vec();
  for (const o of obstacles) {
    const dx = position.x - o.center.x;
    const dz = position.z - o.center.z;
    const d = Math.hypot(dx, dz);
    const influence = o.radius * AVOID_INFLUENCE;
    if (d >= influence) continue;
    const s = (influence - d) / influence;
    if (d < 1e-9) {
      out.x += s; // dead centre: push along +x
      continue;
    }
    out.x += (dx / d) * s;
    out.z += (dz / d) * s;
  }
  return out;
}

// Per-koi wander phase, invisible to the pinned Koi interface.
const wanderPhase = new WeakMap<Koi, number>();

const nearestPellet = (koi: Koi, pellets: readonly PelletRef[]): PelletRef | null => {
  let best: PelletRef | null = null;
  let bestD = FEED_RADIUS;
  for (const p of pellets) {
    const d = dist(koi.position, p.position);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
};

/**
 * C-042..C-045 per-frame pod update: selects a behavior per koi (obstacle
 * avoidance > feeding > flocking > wander/idle), steers, integrates, and
 * clamps the position into the pond volume after every update (C-045).
 */
export function updatePod(pod: Pod, dt: number, pellets: readonly PelletRef[] = []): void {
  for (const koi of pod.koi) {
    const avoid = avoidanceForce(koi.position);
    const steer = vec();
    let behavior: KoiBehavior;

    if (len(avoid) > 0) {
      behavior = 'obstacle-avoidance';
      steer.x = avoid.x;
      steer.z = avoid.z;
    } else {
      const pellet = nearestPellet(koi, pellets);
      const neighbors = pod.koi.filter((o) => o !== koi && dist(o.position, koi.position) <= FLOCK_RADIUS);
      if (pellet) {
        behavior = 'feeding';
        const d = dist(koi.position, pellet.position);
        if (d > 1e-9) {
          steer.x += ((pellet.position.x - koi.position.x) / d) * MAX_SPEED;
          steer.z += ((pellet.position.z - koi.position.z) / d) * MAX_SPEED;
        }
      } else if (neighbors.length > 0) {
        behavior = 'flocking';
        const f = flockingForces(koi, neighbors, FLOCK_RADIUS);
        steer.x += f.separation.x * SEP_WEIGHT + f.alignment.x * ALIGN_WEIGHT + f.cohesion.x * COH_WEIGHT;
        steer.y += f.separation.y * SEP_WEIGHT + f.alignment.y * ALIGN_WEIGHT + f.cohesion.y * COH_WEIGHT;
        steer.z += f.separation.z * SEP_WEIGHT + f.alignment.z * ALIGN_WEIGHT + f.cohesion.z * COH_WEIGHT;
      } else {
        const phase = (wanderPhase.get(koi) ?? koi.id * 1.7) % WANDER_CYCLE + dt;
        wanderPhase.set(koi, phase);
        if (phase < WANDER_CYCLE * 0.6) {
          behavior = 'wander';
          // Wander toward a roaming point inside the pond, biased inward so
          // fish cruise the open water instead of beaching on the rim.
          const angle = koi.id * 2.399963 + phase * 0.3;
          const roam = POND_RADIUS * (0.25 + 0.55 * Math.abs(Math.sin(phase * 0.11 + koi.id)));
          steer.x += Math.cos(angle) * roam - koi.position.x * 0.12;
          steer.z += Math.sin(angle) * roam - koi.position.z * 0.12;
        } else {
          behavior = 'idle';
          // Idle fish drift gently back toward the middle, never the rim.
          steer.x -= koi.position.x * 0.08;
          steer.z -= koi.position.z * 0.08;
        }
      }
    }

    // Rim steering: bend away from the waterline before reaching it, so fish
    // curve along the coping instead of nose-pressing the boundary (C-045).
    const r = Math.hypot(koi.position.x, koi.position.z);
    const rimDist = POND_SWIM_RADIUS - r;
    if (rimDist < 1.2 && r > 1e-6) {
      const nx = koi.position.x / r, nz = koi.position.z / r;
      const outward = koi.velocity.x * nx + koi.velocity.z * nz;
      if (outward > 0) {
        const w = Math.min(1, (1.2 - rimDist) / 1.2) * 2.4;
        koi.velocity.x -= nx * outward * w;
        koi.velocity.z -= nz * outward * w;
      }
    }

    // integrate: steer, cap cruise speed, advance, clamp into the pond (C-045)
    koi.velocity = {
      x: koi.velocity.x + steer.x * dt,
      y: koi.velocity.y + steer.y * dt,
      z: koi.velocity.z + steer.z * dt,
    };
    const speed = len(koi.velocity);
    if (speed > MAX_SPEED) {
      const s = MAX_SPEED / speed;
      koi.velocity = { x: koi.velocity.x * s, y: koi.velocity.y * s, z: koi.velocity.z * s };
    }
    koi.position = clampToPond({
      x: koi.position.x + koi.velocity.x * dt,
      y: koi.position.y + koi.velocity.y * dt,
      z: koi.position.z + koi.velocity.z * dt,
    });
    // If the clamp pinned us on the waterline, strip the outward velocity so
    // fish slide along the rim instead of grinding against it (C-045).
    const pr = Math.hypot(koi.position.x, koi.position.z);
    if (pr >= POND_SWIM_RADIUS - 0.02 && pr > 1e-6) {
      const nx = koi.position.x / pr, nz = koi.position.z / pr;
      const outward = koi.velocity.x * nx + koi.velocity.z * nz;
      if (outward > 0) {
        koi.velocity.x -= nx * outward * 1.3;
        koi.velocity.z -= nz * outward * 1.3;
      }
    }
    koi.behavior = behavior;
  }
}

// --- legacy scaffold shape, kept for tests/unit/stubs.test.ts ---
// Superseded by updatePod for pod-level simulation; retained so the scaffold
// module shape stays valid. Behaves on the old heading-based KoiState.

export type BehaviorKind = KoiBehavior;

export interface KoiState {
  id: number;
  position: Vec3;
  heading: number;
  behavior: KoiBehavior;
}

/** Single-koi step on the legacy scaffold shape: turn away from colliders, advance, clamp. */
export function updateKoi(state: KoiState, _neighbors: readonly KoiState[]): void {
  const avoid = avoidanceForce(state.position);
  if (len(avoid) > 0) {
    state.heading = Math.atan2(avoid.z, avoid.x);
    state.behavior = 'obstacle-avoidance';
  } else {
    state.behavior = 'wander';
  }
  state.position = clampToPond({
    x: state.position.x + Math.cos(state.heading),
    y: state.position.y,
    z: state.position.z + Math.sin(state.heading),
  });
}
