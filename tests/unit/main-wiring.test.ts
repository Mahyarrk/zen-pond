// SPDX-License-Identifier: MIT
// C-023 composition evidence: the wiring in main.ts actually executes.
// Drives the interaction core seam (events -> pod/pellets/water/audio), the
// lighting seam (core state -> rig + fog), the screen->pond mapping, and the
// C-094 no-WebGL boot path headless.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { applyLighting, boot, createPondMapper, wireInteraction } from '../../src/main';
import type { LightingRig } from '../../src/render/lighting';
import { createPod, POND_BOUNDS } from '../../src/core/koi/behavior';
import type { LightingState } from '../../src/core/lighting/clock';
import type { InteractionCore } from '../../src/platform/input';
import type { AudioGraph } from '../../src/platform/audio/graph';
import type { Pellet } from '../../src/core/koi/pellets';

const fakeAudio = (): Pick<AudioGraph, 'playSplash' | 'playPelletDrop' | 'playNudge'> => ({
  playSplash: vi.fn(),
  playPelletDrop: vi.fn(),
  playNudge: vi.fn(),
});

function makeWorld() {
  const pod = createPod(3);
  const audio = fakeAudio();
  const impulses: Array<[number, number, number]> = [];
  const world = {
    pod,
    pellets: [] as Pellet[],
    impulse: (u: number, v: number, amplitude: number) => {
      impulses.push([u, v, amplitude]);
    },
    audio,
    pondPointAt: (): { x: number; y: number; z: number } | null => ({ x: 0, y: 0, z: 0 }),
    nowMs: () => 1_000,
  };
  return { world, pod, audio, impulses };
}

describe('wireInteraction: platform events reach core state and audio', () => {
  it('C-060 pickKoi finds the nearest koi within radius, null on open water', () => {
    const { world, pod } = makeWorld();
    pod.koi[0].position = { x: 0.4, y: -0.3, z: 0 };
    const core = wireInteraction(world);
    expect(core.pickKoi(50, 50)).toBe(pod.koi[0].id);
    pod.koi[0].position = { x: 5, y: -0.3, z: 5 };
    expect(core.pickKoi(50, 50)).toBeNull();
  });

  it('C-060 nudge bursts the koi away from the contact point', () => {
    const { world, pod, audio } = makeWorld();
    pod.koi[0].position = { x: 2, y: -0.3, z: 0 };
    const core: InteractionCore = wireInteraction(world);
    core.nudge(pod.koi[0].id, 50, 50); // contact at pond origin
    expect(pod.koi[0].velocity.x).toBeCloseTo(3, 9);
    expect(audio.playNudge).toHaveBeenCalledTimes(1);
  });

  it('C-060/C-033 ripple injects a water impulse at the contact uv', () => {
    const { world, impulses } = makeWorld();
    wireInteraction(world).ripple(50, 50);
    expect(impulses).toEqual([[0.5, 0.5, 1.0]]);
  });

  it('C-061 dragKoi moves the koi to the pointer point, clamped into the pond', () => {
    const { world, pod } = makeWorld();
    const core = wireInteraction(world);
    world.pondPointAt = () => ({ x: 99, y: 0, z: -99 }); // far outside the pond
    core.dragKoi(pod.koi[0].id, 10, 10);
    expect(pod.koi[0].position.x).toBeLessThanOrEqual(POND_BOUNDS.max.x);
    expect(pod.koi[0].position.z).toBeGreaterThanOrEqual(POND_BOUNDS.min.z);
    expect(pod.koi[0].velocity.x).toBe(0);
  });

  it('C-061 releaseKoi darts off with a burst and breaks the surface (C-033)', () => {
    const { world, pod, impulses } = makeWorld();
    pod.koi[0].position = { x: 0, y: -0.3, z: 0 };
    pod.koi[0].velocity = { x: 0.5, y: 0, z: 0 };
    wireInteraction(world).releaseKoi(pod.koi[0].id);
    expect(pod.koi[0].velocity.x).toBeCloseTo(4, 9);
    expect(impulses.length).toBe(1);
  });

  it('C-062/C-033 dropPellet appends a pellet, splashes the water, plays the sounds', () => {
    const { world, audio, impulses } = makeWorld();
    wireInteraction(world).dropPellet(50, 50);
    expect(world.pellets.length).toBe(1);
    expect(world.pellets[0].position).toEqual({ x: 0, y: -0.1, z: 0 });
    expect(impulses).toEqual([[0.5, 0.5, 0.8]]);
    expect(audio.playPelletDrop).toHaveBeenCalledTimes(1);
    expect(audio.playSplash).toHaveBeenCalledTimes(1);
  });

  it('every interaction is a no-op off-water', () => {
    const { world, pod, audio, impulses } = makeWorld();
    world.pondPointAt = (): { x: number; y: number; z: number } | null => null;
    const core = wireInteraction(world);
    core.ripple(1, 1);
    core.dropPellet(1, 1);
    core.nudge(pod.koi[0].id, 1, 1);
    expect(core.pickKoi(1, 1)).toBeNull();
    expect(impulses).toEqual([]);
    expect(world.pellets).toEqual([]);
    for (const fn of Object.values(audio)) expect(fn).not.toHaveBeenCalled();
  });
});

describe('applyLighting: core lighting state drives rig and fog (C-052)', () => {
  it('night state lights the lantern and writes fog color/density', () => {
    const state: LightingState = {
      hourOfDay: 23,
      isNight: true,
      lanternActive: true,
      lights: [],
      fog: { color: { r: 0.1, g: 0.2, b: 0.3 }, density: 0.02 },
    };
    const fog = { color: { setRGB: vi.fn() }, density: 0 };
    const rig = { apply: vi.fn() } as unknown as LightingRig;
    applyLighting(state, rig, fog);
    expect(rig.apply).toHaveBeenCalledWith(state);
    expect(fog.color.setRGB).toHaveBeenCalledWith(0.1, 0.2, 0.3);
    expect(fog.density).toBe(0.02);
  });
});

describe('createPondMapper: screen point -> pond plane point', () => {
  const canvas = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }),
  } as unknown as HTMLCanvasElement;
  // Camera at (0,9,0) looking straight down: columns X=(1,0,0), Y=(0,0,-1), Z=(0,1,0).
  const camera = {
    fov: 55,
    aspect: 9 / 16,
    matrixWorld: {
      elements: new Float32Array([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 9, 0, 1]),
    },
    position: { x: 0, y: 9, z: 0 },
  };

  it('center ray hits the water plane at the origin', () => {
    expect(createPondMapper(canvas, camera).pointAt(50, 50)).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('screen right maps to world +x at the expected fov/aspect scale', () => {
    const p = createPondMapper(canvas, camera).pointAt(100, 50);
    const expected = 9 * Math.tan((55 * Math.PI) / 360) * (9 / 16);
    expect(p).not.toBeNull();
    expect(p?.x).toBeCloseTo(expected, 6);
    expect(p?.z).toBeCloseTo(0, 6);
  });
});

describe('boot: C-094 no-WebGL path executes headless', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the static message + retry and constructs no scene', () => {
    interface FakeEl {
      tag: string;
      style: Record<string, string>;
      textContent: string;
      type: string;
      children: FakeEl[];
      appendChild(c: FakeEl): void;
      append(...c: FakeEl[]): void;
      addEventListener(): void;
    }
    const el = (tag: string): FakeEl => ({
      tag,
      style: {},
      textContent: '',
      type: '',
      children: [],
      appendChild(c) {
        this.children.push(c);
      },
      append(...c) {
        this.children.push(...c);
      },
      addEventListener() {},
    });
    const created: FakeEl[] = [];
    const body = el('body');
    const doc = {
      createElement: (tag: string) => {
        const e = el(tag);
        created.push(e);
        return e;
      },
      body,
    };
    vi.stubGlobal('document', doc);
    const cleanup = boot(doc as unknown as Document);
    expect(typeof cleanup).toBe('function');
    cleanup();
    const texts = created.map((e) => e.textContent).join(' ');
    expect(texts).toContain('WebGL');
    expect(created.some((e) => e.tag === 'button' && e.textContent === 'Retry')).toBe(true);
    expect(body.children.some((e) => e.tag === 'canvas')).toBe(false); // no partial scene
  });
});

describe('composition direction: main.ts wires platform -> render -> core (C-021, C-023)', () => {
  const mainSrc = readFileSync(
    fileURLToPath(new URL('../../src/main.ts', import.meta.url)),
    'utf8',
  );
  const specifiers = [...mainSrc.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!);

  it('imports each wiring layer exactly from src/ and never three directly', () => {
    expect(specifiers.length).toBeGreaterThan(0);
    for (const s of specifiers) {
      expect(s.startsWith('../src/') || s.startsWith('./'), `import '${s}'`).toBe(true);
    }
    expect(specifiers.some((s) => s.includes('platform/'))).toBe(true);
    expect(specifiers.some((s) => s.includes('render/'))).toBe(true);
    expect(specifiers.some((s) => s.includes('core/'))).toBe(true);
    expect(specifiers.some((s) => s.includes('three')), 'C-021: three stays in render/').toBe(false);
  });
});
