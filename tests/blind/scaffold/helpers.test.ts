// SPDX-License-Identifier: MIT
// Self-check for the parsing helpers the blind assertions depend on (no repo access).
import { describe, expect, it } from 'vitest';
import { globToRe, literals, pointsAt } from './helpers';

describe('globToRe', () => {
  it('matches what vitest include patterns are supposed to match', () => {
    expect(globToRe('tests/**/*.test.ts').test('tests/blind/scaffold/x.test.ts')).toBe(true);
    expect(globToRe('tests/**/*.test.ts').test('tests/x.test.ts')).toBe(true);
    expect(globToRe('tests/**/*.test.ts').test('src/x.test.ts')).toBe(false);
    expect(globToRe('tests/unit/**/*.test.ts').test('tests/blind/scaffold/x.test.ts')).toBe(false);
    expect(globToRe('**/*.test.ts').test('tests/blind/x.test.ts')).toBe(true);
  });
});

describe('literals / pointsAt', () => {
  const src = `const m = [{"url":"/zen-pond/assets/a.js","revision":"d41d"},'/zen-pond/b.css'];`;

  it('extracts quoted strings from a generated service worker', () => {
    expect(literals(src)).toContain('/zen-pond/assets/a.js');
    expect(literals(src)).toContain('/zen-pond/b.css');
  });

  it('recognises assets listed under the base path', () => {
    const lits = literals(src);
    expect(pointsAt(lits, 'assets/a.js')).toBe(true);
    expect(pointsAt(lits, 'b.css')).toBe(true);
    expect(pointsAt(lits, 'missing.js')).toBe(false);
  });

  it('does not treat a foreign origin as the same asset', () => {
    expect(pointsAt(['https://cdn.example.com/assets/a.js'], 'assets/a.js')).toBe(false);
  });
});
