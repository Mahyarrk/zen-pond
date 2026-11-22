// SPDX-License-Identifier: MIT
// ADR-001 C-090 (manifest), C-091 (precache everything, offline after first load),
// C-092 (scope /zen-pond/, no cross-origin caching), C-093 (new build -> new cache),
// and the built-site half of C-012 (assets under the base path).
import { describe, expect, it, beforeAll } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BASE, build, copyRepo, listFiles, literals, p, pointsAt, serviceWorker, text } from './helpers';

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
const pngSize = (b: Buffer) => ({ w: b.readUInt32BE(16), h: b.readUInt32BE(20) });
const isPng = (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

let repo: string;
let dist: string;
let firstAssets: string[];
let firstSw: string;
let rebuildSw: string;

beforeAll(() => {
  repo = copyRepo();
  build(repo);
  dist = join(repo, 'dist');
  expect(existsSync(dist), 'npm run build emitted no dist/ (C-013)').toBe(true);
  firstAssets = listFiles(dist);
  firstSw = readFileSync(join(dist, serviceWorker(dist)), 'utf8');

  // C-093 / C-091: a brand-new asset must land in the next build and in the next precache.
  mkdirSync(join(repo, 'public'), { recursive: true });
  writeFileSync(join(repo, 'public', 'blind-probe.txt'), `blind probe ${Date.now()}\n`);
  build(repo);
  rebuildSw = readFileSync(join(dist, serviceWorker(dist)), 'utf8');
}, 300_000);

describe('C-090 web app manifest', () => {
  it('dist/index.html links the manifest and an apple-touch-icon', () => {
    const html = readFileSync(join(dist, 'index.html'), 'utf8');
    expect(html).toMatch(/<link[^>]+rel=["']manifest["'][^>]*>/i);
    expect(html).toMatch(/<link[^>]+rel=["']apple-touch-icon["'][^>]*>/i);
  });

  it('declares name, standalone display and start_url /zen-pond/', () => {
    const file = firstAssets.find((f) => /(^|\/)manifest\.(webmanifest|json)$/i.test(f));
    expect(file, `no manifest emitted into dist/ (assets: ${firstAssets.join(', ')})`).toBeTruthy();
    const m = JSON.parse(readFileSync(join(dist, file!), 'utf8'));
    expect(typeof m.name).toBe('string');
    expect((m.name as string).trim().length).toBeGreaterThan(0);
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe(BASE);
  });

  it('ships a 192 and a 512 icon that actually exist', () => {
    const file = firstAssets.find((f) => /(^|\/)manifest\.(webmanifest|json)$/i.test(f))!;
    const m = JSON.parse(readFileSync(join(dist, file), 'utf8'));
    const icons: { src: string; sizes?: string }[] = m.icons ?? [];
    for (const size of ['192x192', '512x512']) {
      const icon = icons.find((i) => (i.sizes ?? '').split(/\s+/).includes(size));
      expect(icon, `manifest has no ${size} icon`).toBeTruthy();
      const rel = icon!.src.replace(/^\.?\//, '').replace(BASE.slice(1), '');
      expect(firstAssets, `${icon!.src} is not in dist/`).toContain(rel);
    }
  });

  it('ships the apple-touch-icon as a 180x180 PNG', () => {
    const html = readFileSync(join(dist, 'index.html'), 'utf8');
    const href = html.match(/<link[^>]+rel=["']apple-touch-icon["'][^>]*href=["']([^"']+)["']/i)?.[1]
      ?? html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']apple-touch-icon["']/i)?.[1];
    expect(href, 'apple-touch-icon link has no href').toBeTruthy();
    const rel = href!.replace(/^\.?\//, '').replace(BASE.slice(1), '');
    const iconPath = join(dist, rel);
    expect(existsSync(iconPath), `${href} not emitted into dist/`).toBe(true);
    const buf = readFileSync(iconPath);
    expect(isPng(buf), `${href} is not a PNG`).toBe(true);
    expect(pngSize(buf)).toEqual({ w: 180, h: 180 });
  });
});

describe('C-091 the service worker precaches 100% of emitted assets', () => {
  it('every emitted file appears in the precache manifest', () => {
    const swName = serviceWorker(dist);
    const lits = literals(rebuildSw);
    const missing = listFiles(dist)
      .filter((f) => f !== swName)
      .filter((f) => !pointsAt(lits, f));
    expect(missing, `emitted assets absent from the service worker precache: ${missing.join(', ')}`).toEqual([]);
  });

  it('a file that did not exist in the previous build is precached too', () => {
    const lits = literals(rebuildSw);
    expect(listFiles(dist), 'the blind probe file was not emitted to dist/').toContain('blind-probe.txt');
    expect(pointsAt(lits, 'blind-probe.txt'), 'blind-probe.txt is emitted but not precached').toBe(true);
  });
});

describe('C-092 the service worker is scoped to /zen-pond/ and caches nothing cross-origin', () => {
  it('is emitted at the dist root, so its scope is /zen-pond/', () => {
    expect(serviceWorker(dist)).not.toContain('/');
  });

  it('registers without a foreign scope', () => {
    const sources = [...listFiles(p('src')).map((f) => text('src', f)), text('index.html')];
    const registrations = sources.flatMap((s) => [...s.matchAll(/serviceWorker\.register\(([^\n]*)/g)].map((m) => m[1]));
    expect(registrations.length, 'no serviceWorker.register() call found in src/ or index.html').toBeGreaterThan(0);
    for (const args of registrations) {
      const scope = args.match(/scope:\s*['"]([^'"]+)['"]/)?.[1];
      if (scope) expect(scope).toBe(BASE);
    }
  });

  it('neither routes nor caches non-precached (potentially cross-origin) requests', () => {
    const runtimeCaching = /runtimeCaching|NetworkFirst|CacheFirst|StaleWhileRevalidate|NetworkOnly/i.test(rebuildSw);
    const fetchHandler = /addEventListener\(\s*['"]fetch['"]/.test(rebuildSw);
    const cachesOnFetch = fetchHandler && /caches\.match|caches\.open|cache\.put/.test(rebuildSw);
    if (!runtimeCaching && !cachesOnFetch) return; // precache-only worker never touches a non-precached URL
    expect(rebuildSw, 'caching in a fetch handler without a same-origin guard').toMatch(/location\.origin|startsWith\(\s*['"]\/zen-pond/);
  });
});

describe('C-093 a new build invalidates the old cache', () => {
  it('a rebuilt site emits a different service worker', () => {
    expect(sha(rebuildSw), 'the service worker is byte-identical after a content change: browsers would keep the stale cache').not.toBe(sha(firstSw));
  });

  it('deletes superseded caches on activation', () => {
    expect(rebuildSw).toMatch(/caches\.delete|cleanupOutdatedCaches|cache\.delete/);
  });
});

describe('C-012 built asset URLs are relative to /zen-pond/', () => {
  it('every local src/href in dist/index.html is under the base path', () => {
    const html = readFileSync(join(dist, 'index.html'), 'utf8');
    const refs = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
      .map((m) => m[1])
      .filter((u) => !/^(https?:|data:|#|mailto:|\/\/)/.test(u));
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.filter((u) => !u.startsWith(BASE) && !u.startsWith('./'))).toEqual([]);
  });
});
