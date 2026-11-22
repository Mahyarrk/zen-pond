// SPDX-License-Identifier: MIT
// INV-004 (C-041): property test — the koi-count setter maps any input to
// [1,16] and the spawned koi count equals the clamped value.
import { describe, expect, it } from 'vitest';
import { createPod, KOI_COUNT_MAX, KOI_COUNT_MIN, setKoiCount } from '../../src/core/koi/behavior';
import { mulberry32 } from './_helpers';

const NASTY: number[] = [0, 1, 8, 16, 17, 100, -1, -100, 0.4, 15.5, NaN, Infinity, -Infinity, 1e9];

describe('INV-004 (C-041): the koi-count setter clamps any input into [1,16]', () => {
  it(`constructor and setter agree and never leave [${KOI_COUNT_MIN}, ${KOI_COUNT_MAX}] on hostile inputs`, () => {
    const rnd = mulberry32(424242);
    const inputs = [
      ...NASTY,
      ...Array.from({ length: 200 }, () => (rnd() - 0.5) * 2e6),
      ...Array.from({ length: 100 }, () => Math.round((rnd() - 0.5) * 100)),
    ];
    for (const raw of inputs) {
      const pod = createPod(raw);
      expect(pod.koi.length, `createPod(${String(raw)})`).toBeGreaterThanOrEqual(KOI_COUNT_MIN);
      expect(pod.koi.length, `createPod(${String(raw)})`).toBeLessThanOrEqual(KOI_COUNT_MAX);

      const setterPod = createPod();
      setKoiCount(setterPod, raw);
      expect(setterPod.koi.length, `setKoiCount(${String(raw)})`).toBe(pod.koi.length);
    }
  });

  it('integer inputs clamp exactly to min(16, max(1, n))', () => {
    for (let n = -50; n <= 50; n++) {
      expect(createPod(n).koi.length).toBe(Math.min(KOI_COUNT_MAX, Math.max(KOI_COUNT_MIN, n)));
    }
  });
});
