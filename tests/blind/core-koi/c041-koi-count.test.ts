// SPDX-License-Identifier: MIT
// C-041: koi count defaults to 8 and is configurable in settings within the clamped range 1..16.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KOI_COUNT,
  KOI_COUNT_MAX,
  KOI_COUNT_MIN,
  createPod,
  setKoiCount,
} from '../../../src/core/koi/behavior';

describe('C-041 koi count', () => {
  it('defaults to 8', () => {
    expect(DEFAULT_KOI_COUNT).toBe(8);
    expect(createPod().koi).toHaveLength(8);
  });

  it('exposes the clamped range 1..16', () => {
    expect(KOI_COUNT_MIN).toBe(1);
    expect(KOI_COUNT_MAX).toBe(16);
  });

  it('spawns exactly the requested count when it is already inside 1..16', () => {
    for (const n of [1, 2, 5, 8, 15, 16]) {
      expect(createPod(n).koi, `createPod(${n})`).toHaveLength(n);
    }
  });

  it('clamps any requested count into 1..16', () => {
    const requests = [-1e9, -17, -1, 0, 0.4, 0.6, 17, 50, 1e9, NaN, Infinity, -Infinity];
    for (const n of requests) {
      const spawned = createPod(n).koi.length;
      expect(Number.isInteger(spawned), `createPod(${n}) spawned ${spawned}, not an integer`).toBe(true);
      expect(spawned, `createPod(${n}) spawned ${spawned}`).toBeGreaterThanOrEqual(KOI_COUNT_MIN);
      expect(spawned, `createPod(${n}) spawned ${spawned}`).toBeLessThanOrEqual(KOI_COUNT_MAX);
    }
  });

  it('spawned koi always have unique ids', () => {
    const pod = createPod(16);
    const ids = pod.koi.map((k) => k.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('setKoiCount spawns exactly the clamped count', () => {
    const pod = createPod(3);
    const cases: Array<[number, number]> = [
      [17, 16],
      [50, 16],
      [16, 16],
      [7, 7],
      [0, 1],
      [-9, 1],
      [1, 1],
    ];
    for (const [requested, expected] of cases) {
      setKoiCount(pod, requested);
      expect(pod.koi, `setKoiCount(${requested})`).toHaveLength(expected);
      expect(new Set(pod.koi.map((k) => k.id)).size, `duplicate ids after setKoiCount(${requested})`).toBe(
        pod.koi.length,
      );
    }
  });
});
