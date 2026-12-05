// SPDX-License-Identifier: MIT
// ADR-001 C-023 — the only composition root: platform input -> core
// behavior/tier -> render (GPU water, koi, lighting, quality degradation) ->
// audio. Wiring only: every rule lives behind a core public interface
// (C-020..C-023); three.js objects come exclusively from render factories
// (C-021), so this file imports render/core/platform modules and nothing else.
import { registerServiceWorker } from './platform/pwa';
import { initPointerInput, type InteractionCore } from './platform/input';
import { loadSettings, saveSettings } from './platform/storage';
import { createSettingsPanel } from './platform/settingsPanel';
import { showNoWebGlFallback } from './platform/fallback/noWebGL';
import { createAudioGraph, type AudioGraph } from './platform/audio/graph';
import { buildLightingRig, daylightFactor, type LightingRig } from './render/lighting';
import { createKoiMesh, type KoiMesh } from './render/koiMesh';
import { createRenderer, webglAvailable } from './render/renderer';
import { buildScene, computeLetterbox } from './render/scene';
import { clampPixelRatio, resolveQuality, WATER_SIM_RESOLUTION } from './render/quality';
import { createWaterMaterial } from './render/waterMaterial';
import { createWaterSim } from './render/waterSimGPU';
import { createLightingClock, type LightingState } from './core/lighting/clock';
import {
  clampToPond,
  createPod,
  setKoiCount,
  updatePod,
  type Pod,
  type Vec3,
} from './core/koi/behavior';
import { dropPellet, prunePellets, type Pellet } from './core/koi/pellets';
import { createQualityState, sampleFrame, toggleQuality } from './core/quality/tier';
import { clampKoiCount, type QualityTier } from './core/settings/store';

// --- event-scale wiring magnitudes (the sim rules themselves stay in core) ---
const NUDGE_BURST = 3; // C-060 burst; core notes external impulses may exceed cruise for one step
const DART_BURST = 4; // C-061 dart-off burst velocity on release
const RIPPLE_AMPLITUDE = 1.0; // C-060 swipe ripple
const SPLASH_AMPLITUDE = 0.8; // C-062/C-033 pellet splash
const PICK_RADIUS = 0.9; // world units — "near a koi" (C-060)

/** The pond water disc: CircleGeometry(POND_RADIUS+0.5) rotated flat by buildScene. */
// Water is a disc of radius POND_RADIUS+0.5 centred on the origin; the sim
// texture maps its bounding square, CircleGeometry-style (v flips with z).
const pondUv = (p: Vec3): { u: number; v: number } => ({ u: p.x / 11 + 0.5, v: 0.5 - p.z / 11 });
const onWater = (p: Vec3): boolean => Math.hypot(p.x, p.z) <= 5.45;

/** Screen (client) point -> pond water-plane point, via the camera's basis columns. */
export interface PondCameraView {
  fov: number;
  aspect: number;
  matrixWorld: { elements: ArrayLike<number> };
  position: { x: number; y: number; z: number };
}

export function createPondMapper(
  canvas: HTMLCanvasElement,
  camera: PondCameraView,
): { pointAt(clientX: number, clientY: number): Vec3 | null } {
  const pointAt = (clientX: number, clientY: number): Vec3 | null => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = 1 - ((clientY - rect.top) / rect.height) * 2;
    const e = camera.matrixWorld.elements;
    // three basis columns (column-major): X right, Y up, Z backward (looks down -Z).
    let fx = -e[8];
    let fy = -e[9];
    let fz = -e[10];
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl;
    fy /= fl;
    fz /= fl;
    const t = Math.tan((camera.fov * Math.PI) / 360);
    const rx = e[0] * ndcX * t * camera.aspect;
    const ry = e[1] * ndcX * t * camera.aspect;
    const rz = e[2] * ndcX * t * camera.aspect;
    const ux = e[4] * ndcY * t;
    const uy = e[5] * ndcY * t;
    const uz = e[6] * ndcY * t;
    let dx = fx + rx + ux;
    let dy = fy + ry + uy;
    let dz = fz + rz + uz;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl;
    dy /= dl;
    dz /= dl;
    if (dy >= -1e-6) return null; // ray never reaches the water plane
    const s = -camera.position.y / dy;
    return { x: camera.position.x + dx * s, y: 0, z: camera.position.z + dz * s };
  };
  return { pointAt };
}

/** The core-facing side of interaction: platform events land here (C-060..C-064). */
export interface PondWorld {
  pod: Pod;
  pellets: Pellet[];
  /** C-033: water impulse at pond uv, deposited same frame by the GPU pass. */
  impulse(u: number, v: number, amplitude: number): void;
  audio: Pick<AudioGraph, 'playSplash' | 'playPelletDrop' | 'playNudge'>;
  pondPointAt(clientX: number, clientY: number): Vec3 | null;
  nowMs(): number;
}

export function wireInteraction(world: PondWorld): InteractionCore {
  const byId = (id: number) => world.pod.koi.find((k) => k.id === id) ?? null;

  return {
    pickKoi(x, y) {
      const p = world.pondPointAt(x, y);
      if (!p) return null;
      let best: number | null = null;
      let bestD = PICK_RADIUS;
      for (const koi of world.pod.koi) {
        const d = Math.hypot(koi.position.x - p.x, koi.position.z - p.z);
        if (d <= bestD) {
          best = koi.id;
          bestD = d;
        }
      }
      return best;
    },
    nudge(koiId, x, y) {
      const koi = byId(koiId);
      const p = world.pondPointAt(x, y);
      if (!koi || !p) return;
      const dx = koi.position.x - p.x;
      const dz = koi.position.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      koi.velocity.x += (dx / d) * NUDGE_BURST;
      koi.velocity.z += (dz / d) * NUDGE_BURST;
      world.audio.playNudge();
    },
    ripple(x, y) {
      const p = world.pondPointAt(x, y);
      if (!p || !onWater(p)) return;
      const { u, v } = pondUv(p);
      world.impulse(u, v, RIPPLE_AMPLITUDE);
    },
    dragKoi(koiId, x, y) {
      const koi = byId(koiId);
      const p = world.pondPointAt(x, y);
      if (!koi || !p) return;
      // C-045 clamp lives in core; drag only feeds the pointer point in.
      koi.position = clampToPond({ x: p.x, y: koi.position.y, z: p.z });
      koi.velocity.x = 0;
      koi.velocity.y = 0;
      koi.velocity.z = 0;
    },
    releaseKoi(koiId) {
      const koi = byId(koiId);
      if (!koi) return;
      const sp = Math.hypot(koi.velocity.x, koi.velocity.z);
      const dx = sp > 1e-6 ? koi.velocity.x / sp : 1;
      const dz = sp > 1e-6 ? koi.velocity.z / sp : 0;
      koi.velocity.x = dx * DART_BURST;
      koi.velocity.z = dz * DART_BURST;
      // C-033: the dart-off is a surface break -> same-frame impulse.
      const { u, v } = pondUv(koi.position);
      world.impulse(u, v, RIPPLE_AMPLITUDE);
    },
    dropPellet(x, y) {
      const p = world.pondPointAt(x, y);
      if (!p || !onWater(p)) return;
      world.pellets = dropPellet(world.pellets, { x: p.x, y: -0.1, z: p.z }, world.nowMs()) as Pellet[];
      const { u, v } = pondUv(p);
      world.impulse(u, v, SPLASH_AMPLITUDE); // C-033 pellet splash, same frame
      world.audio.playPelletDrop();
      world.audio.playSplash();
    },
  };
}

/** Core lighting state -> rig + fog (C-052: fog color/density track time of day). */
export function applyLighting(
  state: LightingState,
  rig: LightingRig,
  fog: { color: { setRGB(r: number, g: number, b: number): void }; density: number },
  /** Water sky reflectance tracks the same time-of-day color (uSkyColor == day fog color by design). */
  sky?: { setRGB(r: number, g: number, b: number): void },
  /** Scene background tracks the fog color too, so the void blends at the horizon. */
  backdrop?: { setRGB(r: number, g: number, b: number): void },
): void {
  rig.apply(state);
  fog.color.setRGB(state.fog.color.r, state.fog.color.g, state.fog.color.b);
  fog.density = state.fog.density;
  if (sky) sky.setRGB(state.fog.color.r, state.fog.color.g, state.fog.color.b);
  if (backdrop) backdrop.setRGB(state.fog.color.r, state.fog.color.g, state.fog.color.b);
}

/**
 * Boot the pond. Returns a teardown handle. Headless-safe: with no WebGL the
 * C-094 fallback renders and nothing else is constructed.
 */
export function boot(doc: Document = document): () => void {
  try {
    registerServiceWorker(); // progressive enhancement; must never block boot
  } catch {
    /* no SW in this environment */
  }
  if (!webglAvailable()) {
    showNoWebGlFallback(doc.body); // C-094: static message + retry, no partial scene
    return () => {};
  }

  const canvas = doc.createElement('canvas');
  canvas.style.position = 'absolute';
  doc.body.appendChild(canvas);

  const settings = loadSettings(); // C-081
  const renderer = createRenderer(canvas);
  const scene = buildScene(settings.qualityTier);
  let params = resolveQuality(settings.qualityTier);

  let sim = createWaterSim(WATER_SIM_RESOLUTION[settings.qualityTier], renderer);
  const waterMat = createWaterMaterial({
    heightTexture: sim.currentTexture,
    simResolution: params.simResolution,
    byteMode: sim.precision === 'byte', // C-032 chain end state, from the pass
    lanternPos: {
      x: scene.lantern.position.x,
      y: scene.lantern.position.y + 2.2, // the light chamber, not the base
      z: scene.lantern.position.z,
    },
  });
  scene.water.material = waterMat;

  renderer.shadowMap.enabled = params.shadowMapSize > 0;
  const rig = buildLightingRig(scene.lantern.position, params.shadowMapSize);
  scene.scene.add(rig.directional, rig.ambient, rig.hemisphere, rig.lantern);
  for (const stone of scene.stones.children) stone.castShadow = true;

  const pod = createPod(settings.koiCount); // C-041 clamp is core's job
  const koiMeshes: KoiMesh[] = [];
  const phases: number[] = [];
  let koiTriangles = params.koiTriangles;
  const syncKoiMeshes = (): void => {
    while (koiMeshes.length > pod.koi.length) {
      const gone = koiMeshes.pop();
      if (gone) {
        scene.koiGroup.remove(gone.mesh); // dispose() leaves the mesh in the group — ghost fish otherwise
        gone.dispose();
      }
    }
    while (koiMeshes.length < pod.koi.length) {
      koiMeshes.push(createKoiMesh({ triangleBudget: koiTriangles, seed: koiMeshes.length }));
      koiMeshes[koiMeshes.length - 1].mesh.castShadow = true;
      scene.koiGroup.add(koiMeshes[koiMeshes.length - 1].mesh);
    }
  };
  syncKoiMeshes();

  const audio = createAudioGraph();
  const lighting = createLightingClock(); // C-050 real clock; override is UI-session only (C-051)
  const quality = createQualityState(settings.qualityTier);
  let currentTier = settings.qualityTier;

  let impulseCount = 0; // read-only observability: impulses queued into the GPU sim
  const world: PondWorld = {
    pod,
    pellets: [],
    impulse: (u, v, amplitude) => {
      impulseCount++;
      sim.impulse(u, v, amplitude);
    },
    audio,
    pondPointAt: (x, y) => createPondMapper(canvas, scene.camera).pointAt(x, y),
    nowMs: () => performance.now(),
  };

  /** C-103 step-down landed: re-derive every tier parameter (C-102 matrix). */
  const applyTier = (tier: QualityTier): void => {
    params = resolveQuality(tier);
    sim.dispose();
    sim = createWaterSim(WATER_SIM_RESOLUTION[tier], renderer);
    waterMat.uniforms.uHeights.value = sim.currentTexture;
    waterMat.uniforms.uTexel.value = 1 / params.simResolution;
    waterMat.uniforms.uByteMode.value = sim.precision === 'byte' ? 1 : 0;
    koiTriangles = params.koiTriangles;
    syncKoiMeshes(); // rebuild at the new LOD
    rig.setShadowMapSize(params.shadowMapSize);
    renderer.shadowMap.enabled = params.shadowMapSize > 0;
  };

  const input = initPointerInput(canvas, wireInteraction(world));
  canvas.addEventListener('pointerdown', () => audio.unlock()); // C-072

  // C-080: exactly three controls — koi count, time-of-day override, quality.
  const panel = createSettingsPanel(
    doc,
    {
      setKoiCount: (requested) => {
        setKoiCount(pod, requested); // C-041 clamp in core
        settings.koiCount = clampKoiCount(requested);
        syncKoiMeshes();
        saveSettings(settings); // C-081 persists, time override does not
        return pod.koi.length;
      },
      setTimeOverride: (hour) => {
        lighting.setOverride(hour); // C-051 session-only, never persisted
        return lighting.getEffectiveHour();
      },
      toggleQuality: () => {
        const next = toggleQuality(quality); // C-102 high <-> low
        currentTier = next;
        applyTier(next);
        saveSettings({ koiCount: settings.koiCount, qualityTier: next });
        return next;
      },
    },
    { koiCount: settings.koiCount, hour: lighting.getEffectiveHour(), tier: currentTier },
  );
  doc.body.appendChild(panel.element);

  const layout = (): void => {
    const lb = computeLetterbox(window.innerWidth, window.innerHeight); // C-004
    canvas.style.left = `${lb.x}px`;
    canvas.style.top = `${lb.y}px`;
    // CSS size must track the letterbox rect explicitly: setSize(w, h, false)
    // scales only the drawing buffer, so without this the canvas displays at
    // attribute size (pixelRatio× too big) and overflows the viewport.
    canvas.style.width = `${lb.width}px`;
    canvas.style.height = `${lb.height}px`;
    // DPR changes on zoom/monitor moves; re-apply the C-101 cap on every layout.
    renderer.setPixelRatio(clampPixelRatio(window.devicePixelRatio || 1));
    renderer.setSize(lb.width, lb.height, false);
    // Keep the settings panel inside the portrait strip on letterboxed
    // (landscape/desktop) viewports instead of floating over the margins.
    panel.element.style.left = `calc(${lb.x}px + 0.75rem)`;
    panel.element.style.maxWidth = `calc(${lb.width}px - 1.5rem)`;
  };
  window.addEventListener('resize', layout);
  layout();

  const bootFog = scene.scene.fog;
  // buildScene always installs a Color background; the cast narrows three's union.
  const backdrop = scene.scene.background as { setRGB(r: number, g: number, b: number): void } | undefined;
  if (bootFog && 'density' in bootFog)
    applyLighting(lighting.getState(), rig, bootFog, waterMat.uniforms.uSkyColor.value, backdrop);
  const state = lighting.getState();
  const dayF = daylightFactor(state.hourOfDay);
  waterMat.uniforms.uLanternIntensity.value = (1 - dayF) * 2.2;
  const night = Math.max(0, Math.min(1, 1 - dayF * 1.6));
  for (const m of koiMeshes) m.setNight(night);
  const pane = scene.lantern.getObjectByName('light-pane');
  if (pane) pane.visible = dayF < 0.5;
  const fireflies = scene.scene.getObjectByName('fireflies');
  if (fireflies) fireflies.visible = dayF < 0.35;
  let lastLightHour = lighting.getEffectiveHour();

  // Read-only verification hook for the WebKit smoke leg (local + CI).
  // stageKoi parks the pod in a fixed in-view grid so pixel counts are stable.
  (window as unknown as Record<string, unknown>).__ZEN_POND_DEBUG__ = {
    koiCount: (): number => pod.koi.length,
    hour: (): number => lighting.getEffectiveHour(),
    tier: (): QualityTier => currentTier,
    impulseCount: (): number => impulseCount,
    pelletCount: (): number => world.pellets.length,
    light: (): unknown => ({
      dir: +rig.directional.intensity.toFixed(2),
      hemi: +rig.hemisphere.intensity.toFixed(2),
      fog: scene.scene.fog && 'color' in scene.scene.fog ? (scene.scene.fog as { color: { getHexString(): string } }).color.getHexString() : null,
      bg: scene.scene.background && 'getHexString' in scene.scene.background ? (scene.scene.background as { getHexString(): string }).getHexString() : null,
      backdropRef: backdrop === scene.scene.background,
      hour: lighting.getEffectiveHour(),
    }),
    toggleWater: (): void => { scene.water.visible = !scene.water.visible; },
    stageKoi: (): void => {
      pod.koi.forEach((k, i) => {
        k.position = { x: -2.4 + (i % 4) * 1.6, y: -0.3, z: -1 - Math.floor(i / 4) * 1.6 };
        k.velocity = { x: 0, y: 0, z: 0 };
      });
    },
  };

  // Render loop — zero per-frame GPU allocations in the hot path (audit finding 2):
  // every scratch value is a number or a reused instance; pools resize only on
  // rare tier/count changes.
  let raf = 0;
  let last = performance.now();
  const frame = (nowMs: number): void => {
    const frameMs = nowMs - last;
    last = nowMs;
    const dt = Math.min(frameMs, 50) / 1000;

    input.tick(nowMs); // C-062 pellet cadence + C-061 drag cap — driven by the frame clock

    world.pellets = prunePellets(world.pellets, nowMs) as Pellet[]; // C-063 expiry
    updatePod(pod, dt, world.pellets);

    const tier = sampleFrame(quality, frameMs); // C-103 auto step-down, never up
    if (tier !== currentTier) {
      currentTier = tier;
      applyTier(tier);
      panel.showTier(tier); // keep the C-080 control honest
      saveSettings({ koiCount: settings.koiCount, qualityTier: tier }); // C-081
    }

    waterMat.uniforms.uHeights.value = sim.step(renderer); // C-030: one pass per frame

    const hour = lighting.getEffectiveHour();
    const fog = scene.scene.fog;
    if (fog && 'density' in fog && !(Math.abs(hour - lastLightHour) < 0.05)) {
      // Throttled: getState derives fresh objects; ~3-minute game-time cadence.
      lastLightHour = hour;
      applyLighting(lighting.getState(), rig, fog, waterMat.uniforms.uSkyColor.value, backdrop);
      const state = lighting.getState();
  const dayF = daylightFactor(state.hourOfDay);
  waterMat.uniforms.uLanternIntensity.value = (1 - dayF) * 2.2;
  const night = Math.max(0, Math.min(1, 1 - dayF * 1.6));
  for (const m of koiMeshes) m.setNight(night);
  const pane = scene.lantern.getObjectByName('light-pane');
  if (pane) pane.visible = dayF < 0.5;
  const fireflies = scene.scene.getObjectByName('fireflies');
  if (fireflies) fireflies.visible = dayF < 0.35;
    }

    for (let i = 0; i < pod.koi.length; i++) {
      const koi = pod.koi[i];
      const entry = koiMeshes[i];
      const speed = Math.hypot(koi.velocity.x, koi.velocity.z);
      // Render offset: core spawns koi at y=-0.3; +0.15 left ~95% of the body
      // under the opaque y=0 water plane (koi invisible — 2026-11-23 hotfix).
      // Widest cross-section half-height ≈ 0.23, so +0.28 shows the dorsal
      // dome with the flanks still in the water.
      // Ride height: body center just below the surface so the dorsal dome
      // breaks it AND the fins (local y ≈ +0.01..0.02) stay above y=0 — at
      // +0.28 the whole fin set sat 0.01 under the water plane and drowned.
      entry.mesh.position.set(koi.position.x, koi.position.y + 0.34, koi.position.z);
      entry.mesh.rotation.y = Math.atan2(koi.velocity.x, koi.velocity.z);
      phases[i] = (phases[i] ?? 0) + dt * (2 + speed * 3);
      entry.setBend(phases[i], 0.2 + Math.min(0.3, speed * 0.2));
    }

    const fireflies = scene.scene.getObjectByName('fireflies');
    if (fireflies?.visible) {
      fireflies.rotation.y = nowMs * 0.00012;
      fireflies.position.y = 0.06 * Math.sin(nowMs * 0.0011);
    }

    renderer.render(scene.scene, scene.camera);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', layout);
    input.detach();
    for (const m of koiMeshes) m.dispose();
    sim.dispose();
    renderer.dispose();
  };
}

if (typeof window !== 'undefined') boot();
