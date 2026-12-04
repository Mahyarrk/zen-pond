// SPDX-License-Identifier: MIT
// Regression pins for the 2026-12-05 audit fixes:
// 1. SW activation must only delete zen-pond-* caches — the same origin hosts
//    other sites (gh-pages project pages share one CacheStorage).
// 2. index.html asset links must not be base-path doubled (dev mode rewrites
//    absolute /zen-pond/ links to /zen-pond/zen-pond/...).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { text } from '../blind/scaffold/helpers';

describe('service worker activation only retires zen-pond caches', () => {
  const sw = text('src', 'platform', 'sw-template.js');

  it('filters cache deletion by the zen-pond- prefix', () => {
    expect(sw).toMatch(/keys\.filter\(\(k\)\s*=>\s*k\.startsWith\('zen-pond-'\)\s*&&\s*k\s*!==\s*CACHE_NAME\)/);
  });

  it('never deletes a cache without the prefix check', () => {
    const activate = sw.slice(sw.indexOf("addEventListener('activate'"));
    expect(activate).not.toMatch(/filter\(\(k\)\s*=>\s*k\s*!==\s*CACHE_NAME\)/);
  });
});

describe('index.html links survive both dev and build base handling', () => {
  const html = readFileSync('index.html', 'utf8');

  it('uses relative asset URLs, not an absolute doubled base', () => {
    for (const href of [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1])) {
      expect(href, `${href} hardcodes the base path — vite dev would double it`).not.toMatch(/^\/zen-pond\//);
    }
  });
});

describe('the composition root drives the interaction tick', () => {
  // Without input.tick() in the render loop, pellet cadence (C-062) and the
  // 2s drag cap (C-061) are dead code — verified live 2026-12-05: holds
  // dropped zero pellets until this wire existed.
  it('main.ts calls input.tick in the frame loop', () => {
    expect(text('src', 'main.ts')).toMatch(/input\.tick\(/);
  });

  it('the debug hooks expose impulse and pellet counters', () => {
    const main = text('src', 'main.ts');
    expect(main).toMatch(/impulseCount:\s*\(/);
    expect(main).toMatch(/pelletCount:\s*\(/);
  });
});
