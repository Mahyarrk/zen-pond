// Blind tests — interaction layer (ADR-001 clauses C-060..C-064).
// Authored pre-implementation by g-coredev-alt (opposite-module, different family
// from the I-interaction implementer). Implementers must never edit this file.
//
// Contract under test: `src/platform/input.ts` exports
//   createInteractionController(surface: EventTarget, core: InteractionCore): {
//     attach(): void; detach(): void; tick(nowMs: number): void;
//   }
// with InteractionCore:
//   pickKoi(x, y): number | null        // core hit/proximity test
//   nudge(koiId, x, y): void            // C-060 burst impulse away from contact point
//   ripple(x, y): void                  // C-060/C-033 ripple at contact point
//   dragKoi(koiId, x, y): void          // C-061 koi follows pointer
//   releaseKoi(koiId): void             // C-061 dart-off burst (velocity computed in core)
//   dropPellet(x, y): void              // C-062 pellet + splash impulse (C-033, core-side)
//
// The input layer owns ONLY input timing (hold cadence, 2s drag cap, gesture
// classification); all simulation state lives behind InteractionCore.
import { describe, it, expect, vi } from 'vitest';
import { createInteractionController, type InteractionCore } from '../../../src/platform/input';

/** PointerEvent stand-in: plain Event + pointer props (runs in node env, no DOM). */
function pe(type: string, x: number, y: number, pointerType = 'mouse', pointerId = 1): Event {
  const e = new Event(type);
  Object.assign(e, {
    pointerId,
    pointerType,
    clientX: x,
    clientY: y,
    button: 0,
    buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
  });
  return e;
}

function setup() {
  const surface = new EventTarget();
  const core = {
    pickKoi: vi.fn((): number | null => null),
    nudge: vi.fn(),
    ripple: vi.fn(),
    dragKoi: vi.fn(),
    releaseKoi: vi.fn(),
    dropPellet: vi.fn(),
  } satisfies InteractionCore;
  const ctl = createInteractionController(surface, core);
  ctl.attach();
  return { surface, core, ctl };
}

describe('C-064: Pointer Events only, touch/mouse unified, no hover', () => {
  it('ignores legacy mouse and touch events entirely', () => {
    const { surface, core } = setup();
    for (const t of ['mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend']) {
      surface.dispatchEvent(pe(t, 50, 50));
    }
    for (const fn of ['nudge', 'ripple', 'dragKoi', 'releaseKoi', 'dropPellet'] as const) {
      expect(core[fn]).not.toHaveBeenCalled();
    }
  });

  it('hover (mousemove, no button) never triggers any interaction', () => {
    const { surface, core } = setup();
    surface.dispatchEvent(pe('pointermove', 50, 50)); // buttons: 0, pointer not down
    expect(core.nudge).not.toHaveBeenCalled();
    expect(core.dragKoi).not.toHaveBeenCalled();
  });

  it('treats pointerType "touch" and "mouse" identically (hold feeding)', () => {
    for (const pointerType of ['touch', 'mouse']) {
      const { surface, core, ctl } = setup();
      surface.dispatchEvent(pe('pointerdown', 100, 100, pointerType));
      ctl.tick(0);
      ctl.tick(200);
      ctl.tick(400);
      expect(core.dropPellet.mock.calls.length).toBe(3);
    }
  });
});

describe('C-062: tap-and-hold on water drops pellets at 5/s while held', () => {
  it('drops one pellet per 200ms of hold, each requested via core', () => {
    const { surface, core, ctl } = setup();
    surface.dispatchEvent(pe('pointerdown', 100, 100)); // water: pickKoi -> null
    for (let t = 0; t <= 800; t += 200) ctl.tick(t);
    // Cadence: first pellet immediately on hold, then every 200ms.
    expect(core.dropPellet.mock.calls).toEqual([
      [100, 100], [100, 100], [100, 100], [100, 100], [100, 100],
    ]);
  });

  it('release stops feeding immediately', () => {
    const { surface, core, ctl } = setup();
    surface.dispatchEvent(pe('pointerdown', 100, 100));
    for (let t = 0; t <= 800; t += 200) ctl.tick(t);
    surface.dispatchEvent(pe('pointerup', 100, 100));
    ctl.tick(1000);
    ctl.tick(1200);
    expect(core.dropPellet.mock.calls.length).toBe(5);
  });

  it('hold over a koi is a drag, not feeding (C-061 precedence)', () => {
    const { surface, core, ctl } = setup();
    vi.mocked(core.pickKoi).mockReturnValue(3);
    surface.dispatchEvent(pe('pointerdown', 10, 10));
    ctl.tick(0);
    ctl.tick(200);
    ctl.tick(400);
    expect(core.dropPellet).not.toHaveBeenCalled();
  });
});

describe('C-061: drag on a koi moves it with the pointer; ends at 2s or release', () => {
  it('koi follows the pointer and darts off on release', () => {
    const { surface, core, ctl } = setup();
    vi.mocked(core.pickKoi).mockReturnValue(3);
    surface.dispatchEvent(pe('pointerdown', 10, 10));
    ctl.tick(0);
    surface.dispatchEvent(pe('pointermove', 20, 20));
    surface.dispatchEvent(pe('pointermove', 30, 25));
    expect(core.dragKoi.mock.calls).toEqual([[3, 20, 20], [3, 30, 25]]);
    surface.dispatchEvent(pe('pointerup', 30, 25));
    expect(core.releaseKoi).toHaveBeenCalledTimes(1);
    expect(core.releaseKoi).toHaveBeenCalledWith(3);
  });

  it('drag force-ends after 2 seconds even while the pointer is still down', () => {
    const { surface, core, ctl } = setup();
    vi.mocked(core.pickKoi).mockReturnValue(5);
    surface.dispatchEvent(pe('pointerdown', 10, 10));
    ctl.tick(0);
    ctl.tick(1000);
    surface.dispatchEvent(pe('pointermove', 40, 40));
    ctl.tick(1999);
    expect(core.releaseKoi).not.toHaveBeenCalled(); // still within 2s
    ctl.tick(2000);
    expect(core.releaseKoi).toHaveBeenCalledTimes(1);
    expect(core.releaseKoi).toHaveBeenCalledWith(5);
    const drags = core.dragKoi.mock.calls.length;
    surface.dispatchEvent(pe('pointermove', 50, 50)); // pointer still held but drag expired
    ctl.tick(2500);
    expect(core.dragKoi.mock.calls.length).toBe(drags); // no further dragging
  });
});

describe('C-060: swipe near a koi -> one burst away + ripple at contact point', () => {
  it('nudges the nearby koi once per swipe and ripples at the contact point', () => {
    const { surface, core, ctl } = setup();
    surface.dispatchEvent(pe('pointerdown', 100, 100)); // water
    ctl.tick(0);
    vi.mocked(core.pickKoi).mockReturnValue(7);
    surface.dispatchEvent(pe('pointermove', 140, 140)); // swipe crosses near koi 7
    surface.dispatchEvent(pe('pointermove', 180, 180)); // still near, same swipe
    expect(core.nudge).toHaveBeenCalledTimes(1);
    expect(core.nudge).toHaveBeenCalledWith(7, 140, 140);
    expect(core.ripple).toHaveBeenCalledTimes(1);
    expect(core.ripple).toHaveBeenCalledWith(140, 140);
  });

  it('a swipe far from any koi triggers no nudge and no ripple', () => {
    const { surface, core, ctl } = setup();
    surface.dispatchEvent(pe('pointerdown', 100, 100));
    surface.dispatchEvent(pe('pointermove', 200, 200));
    surface.dispatchEvent(pe('pointerup', 200, 200));
    expect(core.nudge).not.toHaveBeenCalled();
    expect(core.ripple).not.toHaveBeenCalled();
  });
});

describe('C-063 boundary: pellet cap/expire live in core, input never gates them', () => {
  it('forwards every cadence drop even far past the 50-pellet cap', () => {
    const { surface, core, ctl } = setup();
    surface.dispatchEvent(pe('pointerdown', 100, 100));
    let drops = 0;
    for (let t = 0; t <= 11000; t += 200) {
      ctl.tick(t);
      drops++;
    }
    // 11s hold at 5/s -> 56 drop requests; core owns the 50 cap and 10s expiry
    // (enforced by INV-005), the input layer must not suppress requests.
    expect(core.dropPellet.mock.calls.length).toBe(drops);
  });
});
