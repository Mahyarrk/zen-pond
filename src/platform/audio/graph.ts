// SPDX-License-Identifier: MIT
// ADR-001 C-070..C-072 — procedural WebAudio graph: water ambience, splash,
// pellet drop, nudge. Starts only after a user gesture. Scaffold stub.
export interface AudioGraph {
  start(): void;
}

export function createAudioGraph(_context: AudioContext): AudioGraph {
  throw new Error('scaffold stub: audio ticket implements this (C-070..C-072)');
}
