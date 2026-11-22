// SPDX-License-Identifier: MIT
// Shared helpers for the blind scaffold/CI/PWA-shell tests (ADR-001).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASE = '/zen-pond/';
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

export const p = (...parts: string[]) => join(REPO, ...parts);
export const has = (...parts: string[]) => existsSync(p(...parts));
export const text = (...parts: string[]) => readFileSync(p(...parts), 'utf8');
export const json = (...parts: string[]) => JSON.parse(text(...parts));

/** Recursive file list, repo-relative posix paths (sorted, directories excluded). */
export function listFiles(dirAbs: string, base = dirAbs): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dirAbs, { withFileTypes: true })) {
    const abs = join(dirAbs, e.name);
    if (e.isDirectory()) out.push(...listFiles(abs, base));
    else out.push(relative(base, abs).split(sep).join('/'));
  }
  return out.sort();
}

/** Every quoted string literal in a source file — used to read generated SW manifests. */
export function literals(src: string): string[] {
  return [...src.matchAll(/["'`]([^"'`\n]{1,300})["'`]/g)].map((m) => m[1]);
}

/** Does any literal point at `rel` (a dist-relative path) under the /zen-pond/ base? */
export function pointsAt(lits: string[], rel: string): boolean {
  const want = [BASE + rel, './' + rel, rel, '/' + rel];
  return lits.some((l) => !/^[a-z]+:\/\/|^\/\//i.test(l) && (want.includes(l) || l.endsWith('/' + rel)));
}

export type Run = { status: number | null; out: string };

export function run(cmd: string, args: string[], cwd: string, timeout = 180_000): Run {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

/**
 * Copy the repo to a throwaway dir (node_modules symlinked, dist/.git skipped) so
 * build-level assertions never touch the working tree.
 */
export function copyRepo(): string {
  const dest = mkdtempSync(join(tmpdir(), 'zen-pond-blind-'));
  cpSync(REPO, dest, {
    recursive: true,
    filter: (src) => !['node_modules', 'dist', '.git'].includes(relative(REPO, src).split(sep)[0]),
  });
  if (has('node_modules')) symlinkSync(realpathSync(p('node_modules')), join(dest, 'node_modules'), 'dir');
  return dest;
}

/** Build a copy of the repo; throws with the verbatim build log on failure. */
export function build(cwd: string): void {
  const r = run('npm', ['run', 'build'], cwd);
  if (r.status !== 0) throw new Error(`npm run build failed in ${cwd} (C-013):\n${r.out}`);
}

/** Locate the emitted service worker at the dist root (where /zen-pond/ scope requires it). */
export function serviceWorker(dist: string): string {
  const f = listFiles(dist).find((x) => !x.includes('/') && /^(sw|service-worker)\.js$/i.test(x));
  if (!f) {
    throw new Error(`C-092 no service worker emitted at the dist root (found: ${listFiles(dist).join(', ') || 'nothing'})`);
  }
  return f;
}

/** Minimal glob -> RegExp, enough for vitest `include` patterns. */
export function globToRe(glob: string): RegExp {
  const body = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\?/g, '[^/]')
    .replace(/\*\*\//g, '\u0000')
    .replace(/\*\*/g, '.*')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0000/g, '(?:[^/]+/)*');
  return new RegExp(`^${body}$`);
}

export function writeInto(dir: string, rel: string, content: string) {
  writeFileSync(join(dir, rel), content);
}
