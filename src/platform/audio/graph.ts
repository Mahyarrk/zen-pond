// SPDX-License-Identifier: MIT
// ADR-001 C-070..C-072 — procedural WebAudio graph: continuous water ambience,
// splash, pellet drop, nudge. Silent until the first user gesture (C-072); the
// caller wires which DOM event calls unlock() (C-022 input, C-023 main.ts).
// No audio assets, no decodeAudioData, no fetch — everything is synthesized.

export interface AudioGraph {
  unlock(): void;          // C-072: idempotent; resumes ctx and starts ambience once
  playSplash(): void;      // C-071
  playPelletDrop(): void;  // C-071
  playNudge(): void;       // C-071
}

function makeContext(): AudioContext | null {
  const w = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const AC = w.AudioContext ?? w.webkitAudioContext;
  if (!AC) return null;
  try {
    return new AC();
  } catch {
    return null;
  }
}

function noiseBuffer(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate * seconds)), ctx.sampleRate);
  const data = buf.getChannelData(0);
  let brown = 0;
  for (let i = 0; i < data.length; i++) {
    brown = (brown + (Math.random() * 2 - 1) * 0.02) * 0.998;
    data[i] = brown * 3.5 * Math.exp(-i / (ctx.sampleRate * decay));
  }
  return buf;
}

export function createAudioGraph(context?: AudioContext): AudioGraph {
  const ctx: AudioContext | null = context ?? makeContext();
  let unlocked = false;

  const startAmbience = () => {
    if (!ctx) return;
    // Continuous water ambience (C-071): looping brown-noise bed through a
    // lowpass; started once per graph and never stopped by interaction sounds.
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 4, Number.POSITIVE_INFINITY);
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;
    lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.value = 0.5;
    src.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    src.start();
  };

  // Null prototype keeps the public function surface to exactly the four methods (C-071).
  const graph = Object.create(null) as AudioGraph;

  graph.unlock = () => {
    if (!ctx || unlocked) return;
    unlocked = true;
    void ctx.resume();
    startAmbience();
  };

  graph.playSplash = () => {
    if (!ctx || !unlocked) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.5, 0.08);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.8, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(t);
    src.stop(t + 0.6);
  };

  graph.playPelletDrop = () => {
    if (!ctx || !unlocked) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(600, t);
    osc.frequency.exponentialRampToValueAtTime(200, t + 0.15);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.25);
  };

  graph.playNudge = () => {
    if (!ctx || !unlocked) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(660, t + 0.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  };

  return graph;
}
