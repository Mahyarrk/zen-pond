// SPDX-License-Identifier: MIT
// ADR-001 C-003, C-004 — portrait scene framing: pond water, koi, stones,
// one stone lantern and fog; letterboxed portrait on landscape and desktop
// viewports while remaining fully rendered and functional.
// 2026-12-05 environment rework (maintainer request): circular pond with a
// stone coping ring on a moss garden floor, banks, relocated rocks/lantern
// and lily pads — no more floating-slab look.
import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  FogExp2,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  RepeatWrapping,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  SphereGeometry,
} from 'three';
import { resolveQuality } from './quality';
import type { QualityTier } from '../core/settings/store';
import type { QualityParams } from './quality';
import { POND_RADIUS } from '../core/koi/behavior';

/** Portrait aspect (9:16). The scene is composed for it (C-004). */
export const PORTRAIT_ASPECT = 9 / 16;

/**
 * Procedural speckle texture: mottled blotches over a base colour, so grounds
 * and stone read as material instead of flat plastic. No asset files (C-013).
 */
function speckleTexture(base: string, tones: string[], repeat = 1): CanvasTexture | null {
  // Node/test environments have no DOM: skip textures, geometry stays untextured.
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 1100; i++) {
    ctx.fillStyle = tones[i % tones.length];
    ctx.globalAlpha = 0.06 + ((i * 37) % 10) / 40;
    ctx.beginPath();
    ctx.arc((i * 71) % size, (i * 41) % size, 2 + ((i * 13) % 16), 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  return tex;
}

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

  // Garden floor the pond sits in; fog swallows it at distance.
  const garden = new Mesh(
    new CircleGeometry(45, 48),
    new MeshStandardMaterial({
      color: new Color(0x3a4530),
      roughness: 1,
      map: speckleTexture('#3a4530', ['#42522f', '#33402c', '#4c5c33'], 7) ?? undefined,
    }),
  );
  garden.rotation.x = -Math.PI / 2;
  garden.position.y = -0.18;
  garden.receiveShadow = true;
  garden.name = 'garden';
  scene.add(garden);

  // Circular water surface (the GPU sim maps this disc's bounding square).
  const waterRadius = POND_RADIUS + 0.5; // koi clamp at POND_RADIUS, rim margin
  const pond = new Mesh(new CircleGeometry(waterRadius, 48));
  pond.rotation.x = -Math.PI / 2;
  pond.name = 'pond-water';
  scene.add(pond);

  // Sand/pebble bank ring between the coping and the lawn.
  const bank = new Mesh(
    new RingGeometry(waterRadius + 0.6, waterRadius + 3.2, 48),
    new MeshStandardMaterial({
      color: new Color(0x8a7a5c),
      roughness: 1,
      map: speckleTexture('#8a7a5c', ['#96865f', '#7d6f52', '#a08f6a'], 4) ?? undefined,
    }),
  );
  bank.rotation.x = -Math.PI / 2;
  bank.position.y = -0.05;
  bank.name = 'bank';
  scene.add(bank);

  // Continuous coping slab the rim stones sit on — a built pond edge.
  const coping = new Mesh(
    new RingGeometry(waterRadius - 0.15, waterRadius + 0.75, 48),
    new MeshStandardMaterial({ color: new Color(0x837c72), roughness: 0.85 }),
  );
  coping.rotation.x = -Math.PI / 2;
  coping.position.y = 0.01;
  coping.name = 'coping';
  scene.add(coping);

  // Stone coping ring around the waterline: the pond reads as built, not cut.
  const stoneMaterial = new MeshStandardMaterial({
    color: new Color(0x6f6a63),
    roughness: 0.9,
    map: speckleTexture('#6f6a63', ['#7a756d', '#625d57', '#837d74'], 2) ?? undefined,
  });
  const granite = new MeshStandardMaterial({
    color: new Color(0x7d786f),
    roughness: 0.85,
    map: speckleTexture('#7d786f', ['#8a857c', '#6e6960', '#948e84'], 2) ?? undefined,
  });
  const stones = new Group();
  stones.name = 'stones';
  const COPING = waterRadius + 0.28;
  const copingCount = 22;
  for (let i = 0; i < copingCount; i++) {
    const a = (i / copingCount) * Math.PI * 2;
    const stone = new Mesh(new DodecahedronGeometry(0.42, 0), i % 2 ? stoneMaterial : granite);
    stone.position.set(Math.cos(a) * COPING, 0.06, Math.sin(a) * COPING);
    const jitter = 0.85 + ((i * 37) % 10) / 24; // deterministic organic variance
    stone.scale.set(1.25 * jitter, 0.45, 0.95 * (1.7 - jitter));
    stone.rotation.set(0.06 * ((i % 3) - 1), a + 0.35, 0.04 * ((i % 2) - 0.5));
    stone.castShadow = true;
    stone.receiveShadow = true;
    stones.add(stone);
  }

  // Feature boulders on the banks (outside the water).
  const boulderSpots: Array<[number, number, number, number]> = [
    [7.2, 0, -6.4, 1.2],
    [-7.8, 0, -4.6, 0.9],
    [-8.4, 0, 5.2, 1.1],
    [6.6, 0, 7.4, 0.8],
    [0.4, 0, -9.2, 1.3],
  ];
  for (const [x, y, z, scale] of boulderSpots) {
    const stone = new Mesh(new DodecahedronGeometry(1, 0), stoneMaterial);
    stone.position.set(x, y - 0.1, z);
    stone.scale.setScalar(scale);
    stone.rotation.y = x + z;
    stone.castShadow = true;
    stone.receiveShadow = true;
    stones.add(stone);
  }

  // Trees ringing the garden: trunk + two stacked canopy blobs.
  const trunkMaterial = new MeshStandardMaterial({ color: new Color(0x4a3826), roughness: 1 });
  const leafMaterial = new MeshStandardMaterial({ color: new Color(0x2c5231), roughness: 1 });
  const treeSpots: Array<[number, number, number, number]> = [
    [-11, 0, -7, 1.2], [11.5, 0, -5, 1.0], [-9.5, 0, 8.5, 1.35],
    [10.5, 0, 7.0, 1.1], [2.5, 0, -13.5, 1.25], [-4.5, 0, 12.5, 0.95],
  ];
  for (const [x, y, z, scale] of treeSpots) {
    const tree = new Group();
    const trunk = new Mesh(new CylinderGeometry(0.13, 0.2, 1.6, 6), trunkMaterial);
    trunk.position.y = 0.8;
    const canopyLow = new Mesh(new DodecahedronGeometry(1.05, 0), leafMaterial);
    canopyLow.position.y = 2.0;
    const canopyTop = new Mesh(new DodecahedronGeometry(0.7, 0), leafMaterial);
    canopyTop.position.set(0.15, 2.75, -0.1);
    trunk.castShadow = true;
    canopyLow.castShadow = true;
    canopyTop.castShadow = true;
    tree.add(trunk, canopyLow, canopyTop);
    tree.position.set(x, y, z);
    tree.scale.setScalar(scale);
    tree.rotation.y = x * 1.7 + z;
    stones.add(tree);
  }

  // Stepping stones: a path from the south coping into the lawn.
  for (let i = 0; i < 5; i++) {
    const step = new Mesh(new CylinderGeometry(0.42, 0.45, 0.09, 10), granite);
    step.position.set(0.25 * Math.sin(i * 0.9), -0.02, waterRadius + 1.6 + i * 1.05);
    step.receiveShadow = true;
    step.castShadow = true;
    stones.add(step);
  }

  // Raked-sand rings on the bank: fine grooves, the dry-zen garden read.
  for (let i = 0; i < 6; i++) {
    const groove = new Mesh(
      new RingGeometry(waterRadius + 1.05 + i * 0.42, waterRadius + 1.17 + i * 0.42, 48),
      new MeshStandardMaterial({ color: new Color(0x6f6144), roughness: 1 }),
    );
    groove.rotation.x = -Math.PI / 2;
    groove.position.y = -0.032;
    scene.add(groove);
  }

  // --- vegetation layer (instanced: one draw call per species) ---
  const m4 = new Matrix4();
  const scatter = (i: number, rMin: number, rMax: number) => {
    const a = (i * 2.399963) % (Math.PI * 2); // golden-angle spread
    const r = rMin + ((i * 53) % 100) / 100 * (rMax - rMin);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, a, r };
  };

  // Grass tufts: small cones, dense, two green tones.
  const grass = new InstancedMesh(
    new ConeGeometry(0.07, 0.34, 5),
    new MeshStandardMaterial({ color: new Color(0x4d7038), roughness: 1 }),
    110,
  );
  for (let i = 0; i < 110; i++) {
    const { x, z } = scatter(i, waterRadius + 1.1, waterRadius + 6.5);
    const s = 0.7 + ((i * 29) % 10) / 18;
    m4.makeScale(s, s * (1 + ((i * 17) % 10) / 12), s);
    m4.setPosition(x, -0.02, z);
    grass.setMatrixAt(i, m4);
  }
  grass.castShadow = true;
  scene.add(grass);

  // Shrubs: low leafy blobs between the bank and the tree line.
  const shrubs = new InstancedMesh(
    new DodecahedronGeometry(0.55, 0),
    new MeshStandardMaterial({ color: new Color(0x33582e), roughness: 1 }),
    12,
  );
  for (let i = 0; i < 12; i++) {
    const { x, z } = scatter(i + 40, waterRadius + 2.4, waterRadius + 5.5);
    const s = 0.7 + ((i * 31) % 10) / 16;
    m4.makeScale(s * 1.25, s, s * 1.1);
    m4.setPosition(x, 0.1 + s * 0.2, z);
    shrubs.setMatrixAt(i, m4);
  }
  shrubs.castShadow = true;
  scene.add(shrubs);

  // Bamboo groves: two clusters of slender culms with cone leaves.
  const bamboo = new InstancedMesh(
    new CylinderGeometry(0.06, 0.08, 2.6, 5),
    new MeshStandardMaterial({ color: new Color(0x7ba03c), roughness: 0.8 }),
    14,
  );
  const bambooLeaf = new InstancedMesh(
    new ConeGeometry(0.05, 0.55, 4),
    new MeshStandardMaterial({ color: new Color(0x7ba648), roughness: 0.8 }),
    28,
  );
  let li = 0;
  for (let i = 0; i < 14; i++) {
    const grove = i < 8 ? { x: -6.6, z: -5.2 } : { x: 7.6, z: -5.8 };
    const ox = ((i * 41) % 100) / 100 * 2.2 - 1.1;
    const oz = ((i * 67) % 100) / 100 * 2.2 - 1.1;
    const h = 2.2 + ((i * 23) % 10) / 14;
    m4.makeScale(1, h / 2.6, 1);
    m4.setPosition(grove.x + ox, h / 2 - 0.2, grove.z + oz);
    bamboo.setMatrixAt(i, m4);
    for (let k = 0; k < 2; k++) {
      m4.identity();
      m4.makeRotationZ(0.7 * (k === 0 ? 1 : -1) * ((i % 2) + 0.5));
      m4.setPosition(grove.x + ox + (k === 0 ? 0.16 : -0.16), h * 1.15 + k * 0.28, grove.z + oz);
      bambooLeaf.setMatrixAt(li++, m4);
    }
  }
  bamboo.castShadow = true;
  bambooLeaf.castShadow = true;
  scene.add(bamboo, bambooLeaf);

  // Sakura near the pond's west bank: the pink accent of the garden.
  const sakuraTrunk = new Mesh(new CylinderGeometry(0.13, 0.2, 1.5, 6), trunkMaterial);
  sakuraTrunk.position.set(-5.1, 0.6, -2.7);
  const sakuraCanopy = new Mesh(new DodecahedronGeometry(1.2, 0), new MeshStandardMaterial({
    color: new Color(0xe3b0bc),
    roughness: 0.9,
    map: speckleTexture('#e3b0bc', ['#e8bcc6', '#d9a2b0', '#efc9d2'], 2) ?? undefined,
  }));
  sakuraCanopy.position.set(-5.1, 1.9, -2.7);
  const sakuraBloom = new Mesh(new DodecahedronGeometry(0.8, 0), new MeshStandardMaterial({ color: new Color(0xf0c4cd), roughness: 0.9 }));
  sakuraBloom.position.set(-5.45, 2.45, -2.95);
  sakuraTrunk.castShadow = true;
  sakuraCanopy.castShadow = true;
  sakuraBloom.castShadow = true;
  stones.add(sakuraTrunk, sakuraCanopy, sakuraBloom);

  // Lotus flowers on two of the pads.
  const petalMaterial = new MeshStandardMaterial({ color: new Color(0xf2d7dc), roughness: 0.7 });
  for (const [lx, lz] of [[-2.6, -1.8], [3.1, 1.1]] as const) {
    const bud = new Mesh(new ConeGeometry(0.11, 0.22, 7), petalMaterial);
    bud.position.set(lx, 0.05, lz);
    const heart = new Mesh(new SphereGeometry(0.045, 8, 6), new MeshBasicMaterial({ color: 0xd8b24a }));
    heart.position.set(lx, 0.16, lz);
    scene.add(bud, heart);
  }

  // Fireflies: warm drifting motes, visible only after dusk (main drives it).
  const fireflies = new Group();
  const fireflyMaterial = new MeshBasicMaterial({ color: 0xffe08a });
  for (let i = 0; i < 12; i++) {
    const fly = new Mesh(new SphereGeometry(0.035, 6, 5), fireflyMaterial);
    const a = (i * 2.399963) % (Math.PI * 2);
    const r = 1.5 + ((i * 47) % 100) / 100 * 3;
    fly.position.set(Math.cos(a) * r, 0.35 + ((i * 13) % 10) / 28, Math.sin(a) * r);
    fireflies.add(fly);
  }
  fireflies.name = 'fireflies';
  fireflies.visible = false;
  scene.add(fireflies);

  scene.add(stones);

  // One stone lantern (C-003: exactly one), on the north-east bank.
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
  // Glowing light chamber: a warm band wrapping the housing, lit at night.
  const pane = new Mesh(
    new BoxGeometry(0.96, 0.34, 0.96),
    new MeshBasicMaterial({ color: 0xffc978 }),
  );
  pane.position.y = 2.0;
  pane.name = 'light-pane';
  pane.visible = false;
  lantern.add(base, post, housing, pane, cap);
  lantern.traverse((o) => { o.castShadow = true; });
  lantern.position.set(5.4, 0, -6.4);
  scene.add(lantern);

  // Lily pads: flat notched discs drifting on the surface.
  const padMaterial = new MeshStandardMaterial({ color: new Color(0x3a7a3f), roughness: 0.6 });
  const padSpots: Array<[number, number, number]> = [
    [-2.6, -1.8, 0.5], [2.2, -2.9, 0.62], [-1.1, 2.4, 0.42],
    [3.1, 1.1, 0.55], [-3.6, 0.6, 0.36], [0.8, -4.0, 0.48],
  ];
  for (const [x, z, size] of padSpots) {
    const pad = new Mesh(new CircleGeometry(size, 20, Math.PI * 0.08, Math.PI * 1.84), padMaterial);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = x * 2.1 + z;
    pad.position.set(x, 0.015, z);
    pad.castShadow = true;
    pad.name = 'lily-pad';
    scene.add(pad);
  }

  const koiGroup = new Group();
  koiGroup.name = 'koi';
  scene.add(koiGroup);

  const camera = new PerspectiveCamera(55, PORTRAIT_ASPECT, 0.1, 100);
  camera.position.set(0.4, 16, 15);
  camera.lookAt(0.4, 0, -0.8);

  // The void beyond the garden; applyLighting tracks it to the fog color
  // so the horizon never reads as a hard black seam in daylight.
  scene.background = new Color(0x0b0e14);

  return { scene, camera, params, water: pond, koiGroup, stones, lantern };
}
