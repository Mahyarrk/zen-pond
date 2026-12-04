// SPDX-License-Identifier: MIT
// ADR-001 C-110 (minimal per-PR gate), C-111 (full matrix on tags only), C-112 (CI never deploys).
// Workflows are read as text: no YAML dependency, no assumption about job/step layout.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { listFiles, p } from './helpers';

const dir = p('.github', 'workflows');
const files = listFiles(dir).filter((f) => /\.ya?ml$/.test(f));
const wf = files.map((f) => ({ f, t: readFileSync(join(dir, f), 'utf8') }));
// pull_request(?!_target): pull_request_target checks out untrusted PR code with
// repo secrets — it must never appear (audit: `/pull_request/` matched it too).
const pr = wf.filter((w) => /pull_request(?!_target)/.test(w.t));
const tags = wf.filter((w) => /^\s*tags:/m.test(w.t));
const runsOn = (t: string) => [...t.matchAll(/runs-on:\s*(.+)/g)].map((m) => m[1].trim());
const all = (re: RegExp) => wf.filter((w) => re.test(w.t)).map((w) => w.f);

describe('C-110 the per-PR job is lint + typecheck + tests + one build', () => {
  it('at least one workflow runs on pull_request', () => {
    expect(pr.map((w) => w.f)).not.toEqual([]);
  });

  it('runs lint, typecheck, tests and a build on every PR', () => {
    const body = pr.map((w) => w.t).join('\n');
    expect(body, 'no lint step').toMatch(/\blint\b/);
    expect(body, 'no typecheck step').toMatch(/\b(tsc\b|typecheck|type-check)/);
    expect(body, 'no test step').toMatch(/(vitest|npm (run )?test)/);
    expect(body, 'no build step').toMatch(/(vite build|npm run build)/);
  });

  it('builds on a single OS with no matrix', () => {
    const body = pr.map((w) => w.t).join('\n');
    expect(runsOn(body).filter((r) => /\$\{\{/.test(r)), 'per-PR runs-on must not be a matrix expression').toEqual([]);
    expect(body, 'per-PR workflow must not use a matrix').not.toMatch(/^\s*matrix:/m);
    expect(runsOn(body).filter((r) => /(windows|macos)/i.test(r)), 'per-PR must not build on windows/macos (C-111)').toEqual([]);
  });
});

describe('C-111 the full matrix runs only on milestone tags', () => {
  it('has a tag-triggered workflow covering ubuntu, windows and macos', () => {
    expect(tags.map((w) => w.f), 'no tag-triggered workflow').not.toEqual([]);
    const body = tags.map((w) => w.t).join('\n');
    for (const os of ['ubuntu', 'windows', 'macos']) expect(body, `milestone matrix misses ${os}`).toMatch(new RegExp(os, 'i'));
  });

  it('includes the bundle-size and precache-integrity checks', () => {
    const body = tags.map((w) => w.t).join('\n');
    expect(body).toMatch(/(bundle|size-limit|gzip|du -sh)/i);
    expect(body).toMatch(/precache/i);
  });

  it('never runs on pull_request', () => {
    expect(tags.filter((w) => /pull_request(?!_target)/.test(w.t)).map((w) => w.f)).toEqual([]);
  });
});

describe('C-112 no CI workflow publishes, merges, tags or deploys', () => {
  it('contains no release, push, tag, merge or deploy command', () => {
    const forbidden = /(gh\s+release|npm\s+publish|git\s+push|git\s+tag|gh\s+pr\s+merge|actions\/deploy-pages|peaceiris|pages-action|softprops\/action-gh-release|deploy-pages)/;
    expect(all(forbidden), 'workflow(s) publish/deploy (C-112 forbids it)').toEqual([]);
  });
});

describe('audit hardening: workflows stay least-privilege and SHA-pinned', () => {
  it('pull_request_target is never used as a trigger', () => {
    expect(all(/pull_request_target/), 'workflow(s) use pull_request_target (untrusted code + repo secrets)').toEqual([]);
  });

  it('every workflow declares read-only permissions', () => {
    for (const w of wf) {
      expect(w.t, `${w.f} has no permissions: block`).toMatch(/^permissions:/m);
      const block = w.t.slice(w.t.indexOf('permissions:')).match(/permissions:\n((?:\s+.*\n)+)/)?.[1] ?? '';
      expect(block, `${w.f} grants write access`).not.toMatch(/write/);
      expect(w.t, `${w.f} grants write-all`).not.toMatch(/write-all/);
      expect(block, `${w.f} permissions must be contents-only`).toMatch(/contents:\s*read/);
    }
  });

  it('every action is pinned to a full commit SHA, not a tag', () => {
    const uses = wf.flatMap((w) => [...w.t.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]));
    expect(uses.length).toBeGreaterThan(0);
    for (const u of uses) {
      expect(u, `${u} is not SHA-pinned (mutable tag refs can be hijacked)`).toMatch(/@[\da-f]{40}$/);
    }
  });

  it('the milestone checks run as actual npm commands, not just words in comments', () => {
    const body = tags.map((w) => w.t).join('\n');
    expect(body, 'no run: invocation of the precache check').toMatch(/run:.*(npm run check:precache|node scripts\/check-precache)/);
    expect(body, 'no run: invocation of the bundle-size check').toMatch(/run:.*(npm run check:bundle-size|node scripts\/check-bundle-size)/);
  });
});
