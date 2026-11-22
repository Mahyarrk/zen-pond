// SPDX-License-Identifier: MIT
// ADR-001 C-010 / C-012 (base path) / C-013 — stack and build shape.
import { describe, expect, it } from 'vitest';
import { globToRe, has, json, listFiles, p, text } from './helpers';

const FRAMEWORK = /^(react|react-dom|vue|@vue\/|svelte|@sveltejs\/|preact|solid-js|@angular\/|lit|lit-html|next|nuxt|astro|ember-source|alpinejs|jquery|@builder\.io\/qwik)/;
const MONOREPO = ['lerna.json', 'nx.json', 'turbo.json', 'pnpm-workspace.yaml', 'rush.json'];
const NATIVE = /^(node-gyp|node-pre-gyp|node-addon-api|bindings|@mapbox\/node-pre-gyp|sharp|canvas|puppeteer|playwright)$/;

describe('C-010 stack is Three.js + Vite + vanilla TypeScript with no UI framework', () => {
  const pkg = json('package.json');
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}), ...(pkg.peerDependencies ?? {}) };

  it('declares three, vite and typescript', () => {
    expect(Object.keys(deps), `deps: ${Object.keys(deps).join(', ')}`).toEqual(
      expect.arrayContaining(['three', 'vite', 'typescript']),
    );
  });

  it('declares no UI framework dependency', () => {
    expect(Object.keys(deps).filter((d) => FRAMEWORK.test(d))).toEqual([]);
  });

  it('imports no UI framework in src/', () => {
    expect(has('src')).toBe(true);
    const offenders = listFiles(p('src'))
      .filter((f) => /\.(ts|tsx|js|jsx|mts)$/.test(f))
      .flatMap((f) => [...text('src', f).matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => ({ f, mod: m[1] })))
      .filter((x) => FRAMEWORK.test(x.mod))
      .map((x) => `${x.f}: ${x.mod}`);
    expect(offenders).toEqual([]);
  });
});

describe('C-012 the site is served under the /zen-pond/ base path', () => {
  it('vite config sets base to /zen-pond/', () => {
    const cfg = ['vite.config.ts', 'vite.config.mts', 'vite.config.js'].find((f) => has(f));
    expect(cfg, 'no vite config at the repo root').toBeTruthy();
    expect(text(cfg!).replace(/\s+/g, ' ')).toMatch(/base:\s*['"]\/zen-pond\/['"]/);
  });
});

describe('C-013 the whole build is npm ci && npm run build', () => {
  it('has a build script that runs vite build', () => {
    expect(json('package.json').scripts?.build ?? '').toMatch(/vite build/);
  });

  it('is not a monorepo and has no code-generation or native-module tooling', () => {
    expect(MONOREPO.filter((f) => has(f))).toEqual([]);
    const pkg = json('package.json');
    expect(pkg.workspaces ?? null).toBeNull();
    const all = { ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) };
    expect(Object.keys(all).filter((d) => NATIVE.test(d))).toEqual([]);
  });
});

describe('this suite is actually collected by the repo test runner', () => {
  it('vitest include patterns, if set, match tests/blind/**', () => {
    const cfg = ['vitest.config.ts', 'vitest.config.mts', 'vitest.config.js', 'vite.config.ts', 'vite.config.mts', 'vite.config.js']
      .map((f) => (has(f) ? text(f) : null))
      .find((t) => t && /include\s*:/.test(t));
    if (!cfg) return; // vitest's default include already covers tests/**/*.test.ts
    const block = cfg.match(/include\s*:\s*\[([^\]]*)\]/s)?.[1] ?? '';
    const patterns = [...block.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
    if (patterns.length === 0) return;
    expect(
      patterns.some((g) => globToRe(g).test('tests/blind/scaffold/x.test.ts')),
      `vitest include ${JSON.stringify(patterns)} excludes tests/blind/ — the blind tests would never run`,
    ).toBe(true);
  });
});
