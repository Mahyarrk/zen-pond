// Blind-test contract types, transcribed from CONTRACT.md (ADR-001 C-050..C-052,
// INV-003). Declarations only, no import from src: the suite must not bind to
// the implementation. Do not edit outside the blind-test authoring ticket.

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export type LightRole = 'directional' | 'ambient' | 'point';

export interface RigLight {
  role: LightRole;
  active: boolean;
}

export interface LightingState {
  hourOfDay: number;
  isNight: boolean;
  lanternActive: boolean;
  lights: RigLight[];
  fog: {
    color: RGB;
    density: number;
  };
}

export interface LightingClock {
  getEffectiveHour(): number;
  setOverride(hour: number): void;
  clearOverride(): void;
  derive(hour: number): LightingState;
  getState(): LightingState;
}

export interface SettingsStore {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  has(key: string): boolean;
  serialize(): string;
}
