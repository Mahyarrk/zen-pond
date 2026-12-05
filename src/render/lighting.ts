// SPDX-License-Identifier: MIT
// ADR-001 C-052, C-102 — the lighting rig as render objects (render owns
// Three.js, C-021): exactly one directional sun/moon light, one ambient light,
// one lantern point light active at night. Added by the C-023 composition
// ticket because no constructor API for the rig existed; main.ts drives
// apply() from the core lighting clock and never touches three itself.
import { AmbientLight, DirectionalLight, HemisphereLight, PointLight } from 'three';
import type { LightingState } from '../core/lighting/clock';

/**
 * Continuous daylight factor for an hour (1 = noon, 0 = full night): drives
 * the rig, the water lantern pool and the koi night skin from one function.
 */
export function daylightFactor(hourOfDay: number): number {
  const sunElevation = -Math.cos((hourOfDay / 24) * 2 * Math.PI); // 1 at noon, -1 at midnight
  return Math.max(0, Math.min(1, sunElevation * 2 + 0.3));
}

export interface LightingRig {
  directional: DirectionalLight;
  ambient: AmbientLight;
  hemisphere: HemisphereLight;
  lantern: PointLight;
  /** Apply one core LightingState: sun/moon, ambient and lantern levels. */
  apply(state: LightingState): void;
  /** C-102: 1024 on high, off on medium/low. */
  setShadowMapSize(size: number): void;
}

export function buildLightingRig(
  lanternPosition: { x: number; y: number; z: number },
  shadowMapSize: number,
): LightingRig {
  const directional = new DirectionalLight(0xfff2dd, 1);
  directional.position.set(6, 12, 4);
  const ambient = new AmbientLight(0xbfd4dd, 0.55);
  // C-052 allows one ambient/hemisphere light: sky/ground fill gives the
  // garden colour bounce a flat ambient cannot.
  const hemisphere = new HemisphereLight(0xcfe4ee, 0x44503a, 0.55);
  const lantern = new PointLight(0xffc978, 0, 14, 1.4);
  lantern.position.set(lanternPosition.x, lanternPosition.y + 2.2, lanternPosition.z);

  // Shadow frustum covers the whole garden.
  directional.shadow.camera.left = -16;
  directional.shadow.camera.right = 16;
  directional.shadow.camera.top = 16;
  directional.shadow.camera.bottom = -16;
  directional.shadow.camera.near = 1;
  directional.shadow.camera.far = 60;
  directional.shadow.bias = -0.0005;

  const apply = (state: LightingState): void => {
    // Continuous sun elevation (1 = noon, 0 = horizon, <0 = night): no binary
    // day/night flip — dusk dims smoothly and the lantern fades in.
    const dayF = daylightFactor(state.hourOfDay);
    directional.intensity = 0.35 + dayF * 1.55;
    directional.color.set(dayF > 0.4 ? 0xfff2dd : 0xbfd0ff);
    ambient.intensity = 0.3 + dayF * 0.25;
    hemisphere.intensity = 0.3 + dayF * 0.45;
    lantern.intensity = (1 - dayF) * 2.2; // C-052: lantern owns the night
  };

  const setShadowMapSize = (size: number): void => {
    directional.castShadow = size > 0;
    if (size > 0) directional.shadow.mapSize.set(size, size);
  };
  setShadowMapSize(shadowMapSize);

  return { directional, ambient, hemisphere, lantern, apply, setShadowMapSize };
}
