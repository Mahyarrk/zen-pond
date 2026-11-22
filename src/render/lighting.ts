// SPDX-License-Identifier: MIT
// ADR-001 C-052, C-102 — the lighting rig as render objects (render owns
// Three.js, C-021): exactly one directional sun/moon light, one ambient light,
// one lantern point light active at night. Added by the C-023 composition
// ticket because no constructor API for the rig existed; main.ts drives
// apply() from the core lighting clock and never touches three itself.
import { AmbientLight, DirectionalLight, PointLight } from 'three';
import type { LightingState } from '../core/lighting/clock';

export interface LightingRig {
  directional: DirectionalLight;
  ambient: AmbientLight;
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
  const lantern = new PointLight(0xffc978, 0, 14, 1.4);
  lantern.position.set(lanternPosition.x, lanternPosition.y + 2.2, lanternPosition.z);

  const apply = (state: LightingState): void => {
    directional.intensity = state.isNight ? 0.25 : 1; // moon vs sun
    ambient.intensity = state.isNight ? 0.2 : 0.55;
    lantern.intensity = state.lanternActive ? 1.5 : 0; // C-052: night only
  };

  const setShadowMapSize = (size: number): void => {
    directional.castShadow = size > 0;
    if (size > 0) directional.shadow.mapSize.set(size, size);
  };
  setShadowMapSize(shadowMapSize);

  return { directional, ambient, lantern, apply, setShadowMapSize };
}
