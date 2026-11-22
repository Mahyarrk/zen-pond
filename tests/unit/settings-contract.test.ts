// SPDX-License-Identifier: MIT
// Unit tests for the settings contract (ADR-001 C-041, C-080, C-081):
// core clamping/defaults, clamp-on-load at the localStorage trust boundary,
// and the three-control settings panel. Not a gate — gates live in tests/blind/.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clampKoiCount, defaultSettings } from '../../src/core/settings/store';
import { createPod } from '../../src/core/koi/behavior';
import { loadSettings, saveSettings } from '../../src/platform/storage';
import { createSettingsPanel } from '../../src/platform/settingsPanel';

const STORE_KEY = 'zen-pond.settings';

const fakeLocalStorage = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    data,
  };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('C-041 clampKoiCount', () => {
  it('maps any input into the integer range 1..16', () => {
    const inputs = [-1e9, -17, -1, 0, 0.4, 0.6, 1, 8, 16, 17, 50, 1e9, NaN, Infinity, -Infinity];
    for (const n of inputs) {
      const clamped = clampKoiCount(n);
      expect(Number.isInteger(clamped), `clampKoiCount(${n}) = ${clamped}`).toBe(true);
      expect(clamped, `clampKoiCount(${n})`).toBeGreaterThanOrEqual(1);
      expect(clamped, `clampKoiCount(${n})`).toBeLessThanOrEqual(16);
    }
  });

  it('agrees with the spawned koi count (INV-004)', () => {
    for (const n of [-9, 0, 1, 4.4, 4.6, 8, 16, 17, 99]) {
      expect(createPod(n).koi.length, `createPod(${n}) vs clampKoiCount(${n})`).toBe(clampKoiCount(n));
    }
  });
});

describe('C-041 defaultSettings', () => {
  it('is 8 koi at the high quality tier', () => {
    expect(defaultSettings()).toEqual({ koiCount: 8, qualityTier: 'high' });
  });
});

describe('C-081 clamp on load (localStorage is a trust boundary)', () => {
  it('clamps an out-of-range persisted koi count instead of trusting it', () => {
    for (const [stored, expected] of [
      [999, 16],
      [-5, 1],
      [3, 3],
      [0, 1],
    ] as const) {
      vi.stubGlobal('localStorage', fakeLocalStorage({ [STORE_KEY]: JSON.stringify({ koiCount: stored }) }));
      expect(loadSettings().koiCount, `persisted ${stored}`).toBe(expected);
    }
  });

  it('falls back to the defaults on missing, corrupt or wrongly shaped payloads', () => {
    const defaults = defaultSettings();
    for (const stored of [null, '{not json', '[]', '"8"', JSON.stringify({ koiCount: 'many' })]) {
      const ls = fakeLocalStorage();
      if (stored !== null) ls.data.set(STORE_KEY, stored);
      vi.stubGlobal('localStorage', ls);
      expect(loadSettings(), `payload ${stored}`).toEqual(defaults);
    }
  });

  it('keeps the quality tier and rejects unknown tiers', () => {
    vi.stubGlobal('localStorage', fakeLocalStorage({ [STORE_KEY]: JSON.stringify({ qualityTier: 'low' }) }));
    expect(loadSettings().qualityTier).toBe('low');
    vi.stubGlobal('localStorage', fakeLocalStorage({ [STORE_KEY]: JSON.stringify({ qualityTier: 'ultra' }) }));
    expect(loadSettings().qualityTier).toBe('high');
  });

  it('never writes the time-of-day override to localStorage (C-051)', () => {
    const ls = fakeLocalStorage();
    vi.stubGlobal('localStorage', ls);
    saveSettings({ koiCount: 12, qualityTier: 'low' });
    const payload = JSON.parse(ls.data.get(STORE_KEY) ?? '{}');
    expect(Object.keys(payload).sort()).toEqual(['koiCount', 'qualityTier']);
    expect(payload.koiCount).toBe(12);
  });
});

// --- minimal fake DOM: enough for the panel's createElement/append/listeners ---
type FakeEl = {
  tag: string;
  textContent: string;
  type: string;
  min: string;
  max: string;
  step: string;
  value: string;
  style: Record<string, string>;
  attrs: Record<string, string>;
  children: FakeEl[];
  listeners: Record<string, Array<() => void>>;
  setAttribute(k: string, v: string): void;
  append(...c: FakeEl[]): void;
  addEventListener(k: string, fn: () => void): void;
  fire(k: string): void;
};

const makeDoc = () => {
  const all: FakeEl[] = [];
  const createElement = (tag: string): FakeEl => {
    const el: FakeEl = {
      tag,
      textContent: '',
      type: '',
      min: '',
      max: '',
      step: '',
      value: '',
      style: {},
      attrs: {},
      children: [],
      listeners: {},
      setAttribute(k, v) {
        this.attrs[k] = v;
      },
      append(...c) {
        this.children.push(...c);
      },
      addEventListener(k, fn) {
        (this.listeners[k] ??= []).push(fn);
      },
      fire(k) {
        for (const fn of this.listeners[k] ?? []) fn();
      },
    };
    all.push(el);
    return el;
  };
  return { doc: { createElement } as unknown as Document, all };
};

describe('C-080 settings panel', () => {
  it('renders exactly three controls: koi count, time-of-day, quality', () => {
    const { doc } = makeDoc();
    const panel = createSettingsPanel(
      doc,
      { setKoiCount: (n) => n, setTimeOverride: (h) => h, toggleQuality: () => 'low' },
      { koiCount: 8, hour: 12, tier: 'high' },
    );
    expect(panel.element.children).toHaveLength(3);
    const [count, hour, tier] = panel.element.children as unknown as FakeEl[];
    expect(count.children[0].tag).toBe('input');
    expect(count.children[0].type).toBe('range');
    expect(hour.children[0].tag).toBe('input');
    expect(tier.children[0].tag).toBe('button');
  });

  it('routes each control to exactly its own handler and reflects the clamped result', () => {
    const { doc } = makeDoc();
    const calls: string[] = [];
    const panel = createSettingsPanel(
      doc,
      {
        setKoiCount: (n) => {
          calls.push(`count:${n}`);
          return 16; // core's clamp
        },
        setTimeOverride: (h) => {
          calls.push(`hour:${h}`);
          return h;
        },
        toggleQuality: () => {
          calls.push('tier');
          return 'low';
        },
      },
      { koiCount: 8, hour: 12, tier: 'high' },
    );
    const [count, hour, tier] = panel.element.children as unknown as FakeEl[];
    const countInput = count.children[0];
    countInput.value = '99';
    countInput.fire('input');
    expect(calls).toEqual(['count:99']);
    expect(countInput.value).toBe('16'); // panel shows the clamped count, not 99

    hour.children[0].fire('input');
    expect(calls).toContain('hour:12');

    const tierButton = tier.children[0];
    expect(tierButton.textContent).toBe('High');
    tierButton.fire('click');
    expect(tierButton.textContent).toBe('Low'); // reflects the tier now in effect
  });
});
