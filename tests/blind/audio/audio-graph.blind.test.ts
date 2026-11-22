// SPDX-License-Identifier: MIT
// Blind tests for ADR-001 C-070, C-071, C-072. Authored before any implementation exists;
// g-platformdev must never edit this file. Required module surface: see ./CONTRACT.md
import { existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, extname, resolve } from 'node:path';
import { describe, it, expect } from 'vitest';
import { createAudioGraph } from '../../../src/platform/audio/graph';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../../../');

// Node names WebAudio exposes; a tolerant fake so the test judges behaviour, not wiring style.
const PARAMS: Record<string, string[]> = {
  createGain: ['gain'],
  createOscillator: ['frequency', 'detune'],
  createBufferSource: ['playbackRate', 'detune'],
  createConstantSource: ['offset'],
  createBiquadFilter: ['frequency', 'detune', 'Q', 'gain'],
  createStereoPanner: ['pan'],
  createDelay: ['delayTime'],
  createDynamicsCompressor: ['threshold', 'knee', 'ratio', 'attack', 'release'],
  createPanner: ['positionX', 'positionY', 'positionZ', 'orientationX', 'orientationY', 'orientationZ'],
};

function param() {
  const p: any = { value: 0 };
  for (const m of [
    'setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime',
    'setTargetAtTime', 'setValueCurveAtTime', 'cancelScheduledValues', 'cancelAndHoldAtTime',
  ]) p[m] = () => p;
  return p;
}

function makeCtx() {
  const log = {
    created: [] as string[],
    started: [] as any[],
    resumeCalls: 0,
    addModuleCalls: 0,
    decodeCalls: 0,
  };

  const node = (kind: string, extra: Record<string, any> = {}) => {
    log.created.push(kind);
    const n: any = {
      kind,
      ...extra,
      connect(target: any) { if (!target) throw new Error(`${kind}.connect(undefined)`); return target; },
      disconnect() {},
      start(_when?: number, _offset?: number, _duration?: number) {
        n.startCalls = (n.startCalls ?? 0) + 1;
        log.started.push(n);
      },
      stop(_when?: number) { n.stopCalls = (n.stopCalls ?? 0) + 1; },
    };
    return n;
  };

  const factory = (method: string) => () => {
    const extra: Record<string, any> = {};
    for (const p of PARAMS[method] ?? []) extra[p] = param();
    if (method === 'createBufferSource') Object.assign(extra, { buffer: null, loop: false });
    if (method === 'createOscillator') extra.type = 'sine';
    if (method === 'createWaveShaper') extra.curve = null;
    if (method === 'createConvolver') Object.assign(extra, { buffer: null, normalize: true });
    if (method === 'createAnalyser') Object.assign(extra, {
      fftSize: 2048, frequencyBinCount: 1024,
      getByteFrequencyData() {}, getByteTimeDomainData() {}, getFloatFrequencyData() {},
    });
    return node(method.replace(/^create/, ''), extra);
  };

  const ctx: any = {
    state: 'suspended',
    sampleRate: 48000,
    currentTime: 0,
    destination: node('destination'),
    audioWorklet: { addModule: () => { log.addModuleCalls++; return Promise.resolve(); } },
    resume() { log.resumeCalls++; ctx.state = 'running'; return Promise.resolve(); },
    suspend() { ctx.state = 'suspended'; return Promise.resolve(); },
    decodeAudioData() {
      log.decodeCalls++;
      return Promise.reject(new Error('C-070: procedural audio only, decodeAudioData must not be used'));
    },
    createBuffer(channels: number, length: number, sampleRate = 48000) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels, length, sampleRate, duration: length / sampleRate,
        getChannelData: (i: number) => data[i],
        copyToChannel: (src: Float32Array, i: number) => data[i].set(src.subarray(0, data[i].length)),
      };
    },
    createPeriodicWave: () => ({ setPeriodicWave() {} }),
  };

  // Unknown createXxx calls still return a usable node, so an unusual but legal graph is not punished.
  const proxy = new Proxy(ctx, {
    get(target, prop, recv) {
      if (prop in target) return Reflect.get(target, prop, recv);
      if (typeof prop === 'string' && prop.startsWith('create')) return factory(prop);
      return undefined;
    },
  });
  return { ctx: proxy, log };
}

function surface(obj: any): string[] {
  const names = new Set<string>();
  for (let o = obj; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    for (const k of Object.getOwnPropertyNames(o)) {
      if (k !== 'constructor' && typeof obj[k] === 'function') names.add(k);
    }
  }
  return [...names].sort();
}

const AUDIO_EXT = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.opus', '.aiff', '.aif', '.caf']);

function audioFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const p = join(dir, entry.name);
    if (entry.isDirectory()) audioFiles(p, out);
    else if (AUDIO_EXT.has(extname(entry.name).toLowerCase())) out.push(p);
  }
  return out;
}

describe('C-072 audio starts only after a user gesture', () => {
  it('constructing the graph is silent and does not resume the audio context', () => {
    const { ctx, log } = makeCtx();
    createAudioGraph(ctx);
    expect(log.started).toHaveLength(0);
    expect(log.resumeCalls).toBe(0);
    expect(log.addModuleCalls).toBe(0);
  });

  it('interaction sounds before the first gesture are silent and do not resume', () => {
    const { ctx, log } = makeCtx();
    const g = createAudioGraph(ctx);
    g.playSplash();
    g.playPelletDrop();
    g.playNudge();
    expect(log.started).toHaveLength(0);
    expect(log.resumeCalls).toBe(0);
    expect(log.addModuleCalls).toBe(0);
  });

  it('the first unlock resumes the context and starts the water ambience', () => {
    const { ctx, log } = makeCtx();
    const g = createAudioGraph(ctx);
    g.unlock();
    expect(log.resumeCalls).toBeGreaterThanOrEqual(1);
    expect(log.started.length + log.addModuleCalls).toBeGreaterThan(0);
  });

  it('unlock is idempotent: the continuous ambience starts exactly once', () => {
    const { ctx, log } = makeCtx();
    const g = createAudioGraph(ctx);
    g.unlock();
    const afterFirst = log.started.length;
    g.unlock();
    g.unlock();
    expect(log.started.length).toBe(afterFirst);
  });

  it('with no WebAudio available the app stays functional and audio calls are no-ops', () => {
    const savedAudioContext = (globalThis as any).AudioContext;
    const savedWebkit = (globalThis as any).webkitAudioContext;
    delete (globalThis as any).AudioContext;
    delete (globalThis as any).webkitAudioContext;
    try {
      const g = createAudioGraph();
      expect(() => { g.unlock(); g.playSplash(); g.playPelletDrop(); g.playNudge(); }).not.toThrow();
    } finally {
      if (savedAudioContext !== undefined) (globalThis as any).AudioContext = savedAudioContext;
      if (savedWebkit !== undefined) (globalThis as any).webkitAudioContext = savedWebkit;
    }
  });
});

describe('C-071 the audio graph contains exactly four sounds', () => {
  it('exposes exactly the three interaction sounds plus the gesture gate', () => {
    const { ctx } = makeCtx();
    const g = createAudioGraph(ctx);
    expect(surface(g)).toEqual(['playNudge', 'playPelletDrop', 'playSplash', 'unlock']);
  });

  it('each interaction sound produces audio activity once unlocked', () => {
    const { ctx, log } = makeCtx();
    const g = createAudioGraph(ctx);
    g.unlock();
    for (const play of ['playSplash', 'playPelletDrop', 'playNudge'] as const) {
      const before = log.started.length;
      (g as any)[play]();
      expect(log.started.length, `${play} started no sound source`).toBeGreaterThan(before);
    }
  });

  it('the ambience keeps running while interaction sounds play', () => {
    const { ctx, log } = makeCtx();
    const g = createAudioGraph(ctx);
    g.unlock();
    const ambience = log.started.slice();
    expect(ambience.length).toBeGreaterThan(0);
    g.playSplash();
    g.playPelletDrop();
    g.playNudge();
    for (const n of ambience) expect(n.stopCalls ?? 0, `ambience node ${n.kind} was stopped`).toBe(0);
  });
});

describe('C-070 all audio is procedural, no audio asset files ship', () => {
  it('never decodes an audio asset and never fetches one', () => {
    const { ctx, log } = makeCtx();
    const savedFetch = globalThis.fetch;
    const savedAudio = (globalThis as any).Audio;
    const savedAudioContext = (globalThis as any).AudioContext;
    let fetchCalls = 0;
    let elementCalls = 0;
    globalThis.fetch = ((...args: any[]) => { fetchCalls++; throw new Error(`C-070: fetch(${String(args[0])}) during audio`); }) as any;
    (globalThis as any).Audio = function () { elementCalls++; throw new Error('C-070: no <audio> element'); };
    (globalThis as any).AudioContext = function () { throw new Error('the injected fake context must be used'); };
    try {
      const g = createAudioGraph(ctx);
      g.unlock();
      g.playSplash();
      g.playPelletDrop();
      g.playNudge();
    } finally {
      globalThis.fetch = savedFetch;
      if (savedAudio === undefined) delete (globalThis as any).Audio; else (globalThis as any).Audio = savedAudio;
      if (savedAudioContext === undefined) delete (globalThis as any).AudioContext; else (globalThis as any).AudioContext = savedAudioContext;
    }
    expect(log.decodeCalls).toBe(0);
    expect(fetchCalls).toBe(0);
    expect(elementCalls).toBe(0);
    expect(log.created.length).toBeGreaterThan(0);
  });

  it('ships no audio asset file anywhere in the repository', () => {
    expect(audioFiles(REPO_ROOT)).toEqual([]);
  });
});
