// SPDX-License-Identifier: MIT
// ADR-001 C-003, C-004 — portrait scene framing: exactly pond water, koi,
// stones, one stone lantern and fog; letterboxed portrait on landscape and
// desktop viewports while remaining fully rendered and functional.
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DodecahedronGeometry,
  FogExp2,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
} from 'three';
import { resolveQuality } from './quality';
import type { QualityTier } from '../core/settings/store';
import type { QualityParams } from './quality';

/** Portrait aspect (9:16). The scene is composed for it (C-004). */
export const PORTRAIT_ASPECT = 9 / 16;

/**
 * Letterbox region for a viewport: portrait rectangle centered inside a
 * wider (landscape/desktop) viewport, full-height on a portrait one (C-004).
 */
export function computeLetterbox(viewportW: number, viewportH: number): { x: number; y: number; width: number; height: number } {
  if (viewportW / viewportH > PORTRAIT_ASPECT) {
    const width = Math.floor(viewportH * PORTRAIT_ASPECT);
    return { x: Math.floor((viewportW - width) / 2), y: 0, width, height: viewportH };
  }
  const height = Math.floor(viewportW / PORTRAIT_ASPECT);
  return { x: 0, y: Math.floor((viewportH - height) / 2), width: viewportW, height };
}

export interface PondScene {
  scene: Scene;
  camera: PerspectiveCamera;
  params: QualityParams;
  /** Water plane — integration wires createWaterMaterial's output here. */
  water: Mesh;
  koiGroup: Group;
  stones: Group;
  lantern: Group;
}

export function buildScene(tier: QualityTier): PondScene {
  const params = resolveQuality(tier);
  const scene = new Scene();
  scene.fog = new FogExp2(0xa8c4c0, params.fog === 'full' ? 0.045 : 0.02);

  // Portrait framing: pond plane taller than wide, camera looking down its axis.
  const pond = new Mesh(new PlaneGeometry(10, 16));
  pond.rotation.x = -Math.PI / 2;
  pond.name = 'pond-water';
  scene.add(pond);

  const stoneMaterial = new MeshStandardMaterial({ color: new Color(0x6f6a63), roughness: 0.9 });
  const stones = new Group();
  stones.name = 'stones';
  const stoneSpots: Array<[number, number, number, number]> = [
    [-4.2, 0, -6, 1.1],
    [4.1, 0, -5.2, 0.8],
    [-4.5, 0, 5.5, 0.9],
    [4.4, 0, 6.2, 1.2],
    [-2.8, 0, -7.4, 0.7],
  ];
  for (const [x, y, z, scale] of stoneSpots) {
    const stone = new Mesh(new DodecahedronGeometry(1, 0), stoneMaterial);
    stone.position.set(x, y, z);
    stone.scale.setScalar(scale);
    stones.add(stone);
  }
  scene.add(stones);

  // One stone lantern (C-003: exactly one), on the north bank.
  const lantern = new Group();
  lantern.name = 'stone-lantern';
  const base = new Mesh(new CylinderGeometry(0.5, 0.65, 0.5, 8), stoneMaterial);
  base.position.y = 0.25;
  const post = new Mesh(new CylinderGeometry(0.18, 0.18, 1.2, 8), stoneMaterial);
  post.position.y = 1.1;
  const housing = new Mesh(new BoxGeometry(0.9, 0.6, 0.9), stoneMaterial);
  housing.position.y = 2.0;
  const cap = new Mesh(new CylinderGeometry(0.75, 0.1, 0.4, 8), stoneMaterial);
  cap.position.y = 2.5;
  lantern.add(base, post, housing, cap);
  lantern.position.set(3.6, 0, -6.8);
  scene.add(lantern);

  const koiGroup = new Group();
  koiGroup.name = 'koi';
  scene.add(koiGroup);

  const camera = new PerspectiveCamera(55, PORTRAIT_ASPECT, 0.1, 100);
  camera.position.set(0, 9, 9);
  camera.lookAt(0, 0, -1);

  // The void beyond the pond far edge; applyLighting tracks it to the fog color
  // so the horizon never reads as a hard black seam in daylight.
  scene.background = new Color(0x0b0e14);

  return { scene, camera, params, water: pond, koiGroup, stones, lantern };
}
