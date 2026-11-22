// SPDX-License-Identifier: MIT
// Scaffold smoke test: every Appendix B module stub is loadable and exposes
// its signature. Behavior assertions belong to later tickets and the blind
// tests; this only pins the scaffold shape.
import { describe, expect, it } from 'vitest';
import * as water from '../../src/core/sim/water';
import * as behavior from '../../src/core/koi/behavior';
import * as pellets from '../../src/core/koi/pellets';
import * as clock from '../../src/core/lighting/clock';
import * as store from '../../src/core/settings/store';
import * as renderer from '../../src/render/renderer';
import * as waterSim from '../../src/render/waterSimGPU';
import * as quality from '../../src/render/quality';
import * as pwa from '../../src/platform/pwa';
import * as input from '../../src/platform/input';
import * as storage from '../../src/platform/storage';
import * as audio from '../../src/platform/audio/graph';
import * as noWebGL from '../../src/platform/fallback/noWebGL';

const fn = (mod: object, name: string) => expect(typeof (mod as Record<string, unknown>)[name], name).toBe('function');

describe('scaffold stubs export their signatures', () => {
  it('core stubs', () => {
    fn(water, 'createHeightField');
    fn(water, 'stepHeightField');
    fn(water, 'addImpulse');
    fn(behavior, 'updateKoi');
    fn(pellets, 'dropPellet');
    fn(clock, 'readClock');
    fn(clock, 'applySessionOverride');
    fn(store, 'clampKoiCount');
    fn(store, 'defaultSettings');
  });

  it('render and platform stubs', () => {
    fn(renderer, 'createRenderer');
    fn(renderer, 'webglAvailable');
    fn(waterSim, 'createWaterSim');
    fn(quality, 'resolveQuality');
    fn(pwa, 'registerServiceWorker');
    fn(input, 'initPointerInput');
    fn(storage, 'loadSettings');
    fn(storage, 'saveSettings');
    fn(audio, 'createAudioGraph');
    fn(noWebGL, 'showNoWebGlFallback');
  });
});
