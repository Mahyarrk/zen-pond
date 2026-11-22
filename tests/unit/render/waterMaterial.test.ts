// SPDX-License-Identifier: MIT
// Water material unit test — C-021/C-030: the surface material binds the
// height-field texture and byte-mode decode, and carries fog uniforms (C-052
// fog tracking, wired by the lighting/integration ticket).
import { describe, expect, it } from 'vitest';
import { FogExp2, Scene, Texture } from 'three';
import { createWaterMaterial } from '../../../src/render/waterMaterial';

describe('C-030 water surface material', () => {
  it('binds the height texture and byte-mode flag', () => {
    const material = createWaterMaterial({ heightTexture: new Texture(), simResolution: 64, byteMode: true });
    const uniforms = material.uniforms as unknown as Record<string, { value: unknown }>;
    expect(uniforms.uByteMode.value).toBe(1);
    expect(uniforms.uTexel.value).toBeCloseTo(1 / 64);
    expect(uniforms.uHeights.value).toBeInstanceOf(Texture);
    material.dispose();
  });

  it('accepts fog uniforms for FogExp2 scenes (C-052 fog tracks time of day)', () => {
    const scene = new Scene();
    scene.fog = new FogExp2(0xa8c4c0, 0.04);
    const material = createWaterMaterial({
      heightTexture: new Texture(),
      simResolution: 256,
      fogColor: 0xa8c4c0,
      fogDensity: 0.04,
    });
    expect(material.fog).toBe(true);
    expect(material.uniforms.fogDensity.value).toBe(0.04);
    material.dispose();
  });
});
