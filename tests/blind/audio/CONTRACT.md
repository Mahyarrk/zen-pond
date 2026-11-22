# Blind-test contract — platform audio graph (ADR-001 C-070, C-071, C-072)

Authored before implementation by g-coredev (opposite module, different model family from the
implementer g-platformdev). Implementers and auditors must not edit these files; a failure here
is a finding against the implementation, not against the test.

## Clauses under test

- C-070 All audio is procedurally generated with the WebAudio API; no audio asset files ship.
- C-071 The audio graph contains exactly: continuous water ambience, splash sound, pellet-drop
  sound, nudge sound.
- C-072 Audio starts only after a user gesture (iOS autoplay policy); before the first gesture the
  app is silent and fully functional.

## Module under test

Path from ADR-001 Appendix B: `src/platform/audio/graph.ts`. The clauses name four sounds and one
gesture gate; the minimum observable surface that expresses exactly those is:

```ts
export interface AudioGraph {
  unlock(): void;          // C-072: called once the first user gesture has happened; idempotent
  playSplash(): void;      // C-071 splash
  playPelletDrop(): void;  // C-071 pellet drop
  playNudge(): void;       // C-071 nudge
}

export function createAudioGraph(ctx?: AudioContext): AudioGraph;
```

Rules that follow from the clauses and are asserted:

- `createAudioGraph()` must not sound anything and must not resume a suspended context (C-072).
- Every `play*` call before `unlock()` must be silent (C-072).
- `unlock()` resumes the context and starts the continuous ambience exactly once (C-071, C-072).
- The ambience stays running while interaction sounds play (C-071 "continuous").
- The returned graph exposes no fifth sound and no extra function besides the four above (C-071
  "exactly"). Non-function properties are allowed.
- No `decodeAudioData`, no `fetch`, no `<audio>` element, no audio file of any extension in the
  repository (C-070). Registering an AudioWorklet module is tolerated (it is code, not an asset);
  the ambience may be node-graph based or worklet based.
- With no WebAudio available at all, `createAudioGraph()` still returns a working no-op graph and
  nothing throws — this is what keeps the app functional before the gesture (C-072).

Gesture wiring itself (which DOM event calls `unlock()`) is not asserted here: C-022 puts pointer
input in `src/platform/input.ts` and C-023 makes `src/main.ts` the only wiring point.

## Harness

`vitest`, as provisioned by the scaffold ticket (C-110). No other dependency is used; the fake
`AudioContext` used to drive these tests is defined inside the test file. No jsdom, no WebAudio
implementation needed.
