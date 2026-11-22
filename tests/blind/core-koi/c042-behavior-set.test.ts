// SPDX-License-Identifier: MIT
// C-042: the koi behavior set is exactly: wander, flocking, obstacle avoidance, feeding, idle.
// C-043/C-044 anchor the two stimulus-driven labels; pellets are instrumentation for "feeding".
import { describe, expect, it } from 'vitest';
import {
  KOI_BEHAVIORS,
  POND_OBSTACLES,
  createPod,
  updatePod,
  type Koi,
} from '../../../src/core/koi/behavior';

// Label spelling is not the clause's business: compare normalized ("obstacle-avoidance",
// "obstacleAvoidance" and "obstacle_avoidance" are the same behavior).
const norm = (b: unknown): string => String(b).toLowerCase().replace(/[^a-z]/g, '');
const EXPECTED = ['wander', 'flocking', 'obstacleavoidance', 'feeding', 'idle'].sort();
const DT = 1 / 60;

const behaviorsOf = (pod: { koi: Koi[] }): string[] => [...new Set(pod.koi.map((k) => norm(k.behavior)))].sort();

describe('C-042 koi behavior set', () => {
  it('contains exactly the five named behaviors', () => {
    expect(KOI_BEHAVIORS).toHaveLength(5);
    expect(KOI_BEHAVIORS.map(norm).sort()).toEqual(EXPECTED);
  });

  it('never labels a koi outside the set, and never leaves it unlabeled', () => {
    const pod = createPod(4);
    for (let i = 0; i < 300; i++) {
      updatePod(pod, DT);
      for (const k of pod.koi) {
        expect(typeof k.behavior, `koi ${k.id} has no behavior at frame ${i}`).toBe('string');
        expect(EXPECTED).toContain(norm(k.behavior));
      }
    }
  });

  it('selects feeding when a pellet is next to a koi', () => {
    const pod = createPod(3);
    const target = pod.koi[0];
    const pellets = [{ position: { ...target.position } }];
    updatePod(pod, DT, pellets);
    expect(behaviorsOf(pod), 'no koi chose "feeding" with a pellet on top of it').toContain('feeding');
  });

  it('selects obstacle avoidance when a koi touches a stone or the lantern base', () => {
    const stone = POND_OBSTACLES[0];
    const pod = createPod(2);
    const koi = pod.koi[0];
    koi.position = { x: stone.center.x + stone.radius + 1e-4, y: koi.position.y, z: stone.center.z };
    koi.velocity = { x: 0, y: 0, z: 0 };
    updatePod(pod, DT);
    expect(behaviorsOf(pod), 'no koi chose obstacle avoidance while touching a collider').toContain(
      'obstacleavoidance',
    );
  });

  it('selects flocking when koi are crowded together away from obstacles and food', () => {
    const clustered = createPod(3);
    const mean = (pick: (k: Koi) => number) =>
      clustered.koi.reduce((sum: number, k: Koi) => sum + pick(k), 0) / clustered.koi.length;
    const origin = { x: mean((k) => k.position.x), y: mean((k) => k.position.y), z: mean((k) => k.position.z) };
    clustered.koi.forEach((k, i) => {
      k.position = { x: origin.x + i * 0.05, y: origin.y, z: origin.z };
      k.velocity = { x: 0.1, y: 0, z: 0 };
    });
    updatePod(clustered, DT);
    expect(behaviorsOf(clustered), 'no koi chose "flocking" while crowded').toContain('flocking');
  });
});
