// SPDX-License-Identifier: MIT
// Scene framing unit tests — C-003 exact element set (pond water, koi,
// stones, one stone lantern, fog) and C-004 portrait letterbox math.
import { describe, expect, it } from 'vitest';
import { PORTRAIT_ASPECT, buildScene, computeLetterbox } from '../../../src/render/scene';

describe('C-003 scene composition', () => {
  const pond = buildScene('high');

  it('has exactly one lantern', () => {
    expect(pond.lantern.children.length).toBeGreaterThan(0);
    const lanterns = pond.scene.children.filter((c) => c.name === 'stone-lantern');
    expect(lanterns).toHaveLength(1);
  });

  it('contains pond, koi group and stones', () => {
    expect(pond.water.name).toBe('pond-water');
    expect(pond.koiGroup.name).toBe('koi');
    expect(pond.stones.children.length).toBeGreaterThan(0);
  });

  it('carries fog, denser at high tier than low tier (C-102)', () => {
    const high = pond.scene.fog as { density: number };
    const low = buildScene('low').scene.fog as { density: number };
    expect(high).not.toBeNull();
    expect(low).not.toBeNull();
    expect(high.density).toBeGreaterThan(low.density);
  });

  it('camera is portrait-framed (C-004)', () => {
    expect(pond.camera.aspect).toBe(PORTRAIT_ASPECT);
    expect(PORTRAIT_ASPECT).toBeLessThan(1);
  });
});

describe('C-004 letterbox', () => {
  it('portrait viewport renders full-bleed', () => {
    expect(computeLetterbox(450, 800)).toEqual({ x: 0, y: 0, width: 450, height: 800 });
  });

  it('landscape viewport centers a portrait region', () => {
    const box = computeLetterbox(1920, 1080);
    expect(box.height).toBe(1080);
    expect(box.width).toBe(Math.floor(1080 * PORTRAIT_ASPECT));
    expect(box.x).toBe(Math.floor((1920 - box.width) / 2));
    expect(box.y).toBe(0);
  });

  it('letterbox region keeps the portrait aspect', () => {
    const box = computeLetterbox(1280, 720);
    expect(box.width / box.height).toBeCloseTo(PORTRAIT_ASPECT, 2);
  });
});
