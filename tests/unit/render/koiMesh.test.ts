// SPDX-License-Identifier: MIT
// Koi mesh unit tests — C-040 triangle budgets (<= budget per koi at high
// tier; LOD 4k/2k/1k per C-102) and the vertex-shader tail bend rig.
import { describe, expect, it } from 'vitest';
import { createKoiMesh, koiRingCount } from '../../../src/render/koiMesh';

describe('C-040 triangle budget', () => {
  for (const budget of [4000, 2000, 1000] as const) {
    it(`stays within ${budget} triangles`, () => {
      const koi = createKoiMesh({ triangleBudget: budget });
      const index = koi.mesh.geometry.getIndex();
      expect(index).not.toBeNull();
      expect(index!.count / 3).toBeLessThanOrEqual(budget);
      expect(index!.count / 3).toBeGreaterThan(0);
      koi.dispose();
    });
  }

  it('high tier uses more detail than low tier', () => {
    expect(koiRingCount(4000)).toBeGreaterThan(koiRingCount(1000));
  });
});

describe('tail bend rig', () => {
  it('exposes phase/amplitude uniforms for per-frame drive', () => {
    const koi = createKoiMesh({ triangleBudget: 4000 });
    koi.setBend(1.2, 0.25);
    const material = koi.mesh.material as unknown as { uniforms: Record<string, { value: number }> };
    expect(material.uniforms.uPhase.value).toBe(1.2);
    expect(material.uniforms.uAmplitude.value).toBe(0.25);
    koi.dispose();
  });
});
