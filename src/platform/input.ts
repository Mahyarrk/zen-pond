// SPDX-License-Identifier: MIT
// Interaction layer: pointer input -> core (C-060..C-064).
// Owns input timing only: gesture classification, hold cadence, 2s drag cap.
// All simulation state (koi hit test, impulses, pellets) stays behind InteractionCore.

/** The slice of core the input layer is allowed to call (C-020, C-022). */
export interface InteractionCore {
  /** core hit/proximity test; null when the point is open water */
  pickKoi(x: number, y: number): number | null;
  /** C-060 burst impulse pushing the koi away from the contact point */
  nudge(koiId: number, x: number, y: number): void;
  /** C-060/C-033 ripple impulse at the water contact point */
  ripple(x: number, y: number): void;
  /** C-061 koi follows the pointer */
  dragKoi(koiId: number, x: number, y: number): void;
  /** C-061 dart-off burst; velocity is computed in core */
  releaseKoi(koiId: number): void;
  /** C-062 pellet + splash impulse (C-033), cap/expiry owned by core (C-063) */
  dropPellet(x: number, y: number): void;
}

export interface InteractionController {
  attach(): void;
  detach(): void;
  /** drive hold cadence and the drag deadline; call once per frame */
  tick(nowMs: number): void;
}

const PELLET_INTERVAL_MS = 200; // C-062: 5 pellets per second
const DRAG_CAP_MS = 2000; // C-061: drag lasts at most 2 seconds

type Gesture =
  | { kind: 'idle' }
  | { kind: 'feed'; x: number; y: number; lastDropMs: number | null }
  | { kind: 'drag'; koiId: number; startMs: number | null }
  | { kind: 'ended' }; // this pointer gesture is spent; ignore it until pointerup

export function createInteractionController(
  surface: EventTarget,
  core: InteractionCore,
): InteractionController {
  let gesture: Gesture = { kind: 'idle' };
  let attached = false;

  const onDown = (e: PointerEvent) => {
    if (gesture.kind !== 'idle') return; // one gesture at a time
    const koi = core.pickKoi(e.clientX, e.clientY);
    if (koi === null) {
      gesture = { kind: 'feed', x: e.clientX, y: e.clientY, lastDropMs: null };
    } else {
      gesture = { kind: 'drag', koiId: koi, startMs: null };
      // keep receiving moves when the pointer leaves the surface mid-drag (C-061)
      (e.target as Element | null)?.setPointerCapture?.(e.pointerId);
    }
  };

  const onMove = (e: PointerEvent) => {
    if (gesture.kind === 'feed') {
      const koi = core.pickKoi(e.clientX, e.clientY);
      if (koi !== null) {
        // C-060: one burst per swipe, at the first contact with a koi
        core.nudge(koi, e.clientX, e.clientY);
        core.ripple(e.clientX, e.clientY);
        gesture = { kind: 'ended' };
      }
    } else if (gesture.kind === 'drag') {
      core.dragKoi(gesture.koiId, e.clientX, e.clientY);
    }
  };

  const onUp = () => {
    if (gesture.kind === 'drag') core.releaseKoi(gesture.koiId); // C-061
    gesture = { kind: 'idle' };
  };

  const tick = (nowMs: number) => {
    if (gesture.kind === 'feed') {
      // C-062: first pellet on hold start, then one every 200ms
      if (gesture.lastDropMs === null || nowMs - gesture.lastDropMs >= PELLET_INTERVAL_MS) {
        core.dropPellet(gesture.x, gesture.y);
        gesture.lastDropMs = nowMs;
      }
    } else if (gesture.kind === 'drag') {
      // shortcut: the drag clock starts at the first tick after pointerdown (one frame
      // of slop), because PointerEvent.timeStamp is not guaranteed to share tick()'s clock;
      // upgrade if a frame-accurate 2s cap is ever required.
      if (gesture.startMs === null) gesture.startMs = nowMs;
      else if (nowMs - gesture.startMs >= DRAG_CAP_MS) {
        core.releaseKoi(gesture.koiId);
        gesture = { kind: 'ended' };
      }
    }
  };

  return {
    attach() {
      if (attached) return;
      attached = true;
      surface.addEventListener('pointerdown', onDown as EventListener);
      surface.addEventListener('pointermove', onMove as EventListener);
      surface.addEventListener('pointerup', onUp);
      surface.addEventListener('pointercancel', onUp);
    },
    detach() {
      if (!attached) return;
      attached = false;
      surface.removeEventListener('pointerdown', onDown as EventListener);
      surface.removeEventListener('pointermove', onMove as EventListener);
      surface.removeEventListener('pointerup', onUp);
      surface.removeEventListener('pointercancel', onUp);
      gesture = { kind: 'idle' };
    },
    tick,
  };
}

/** Composition entry (C-023): attach the interaction layer to the pond surface. */
export function initPointerInput(surface: EventTarget, core: InteractionCore): InteractionController {
  const controller = createInteractionController(surface, core);
  controller.attach();
  return controller;
}
