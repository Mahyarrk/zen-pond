// SPDX-License-Identifier: MIT
// ADR-001 C-011 (permissive SPDX per dependency, LICENSES.md) and C-113 (CI fails on drift).
import { describe, expect, it } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { copyRepo, listFiles, p, run, text } from './helpers';

const ALLOWED = /\b(MIT|Apache-2\.0|BSD-2-Clause|BSD-3-Clause|ISC|0BSD)\b/;
const DISALLOWED = /\b(A?GPL-[\d.]+|LGPL-[\d.]+|SSPL-[\d.]+|MPL-[\d.]+|CC-BY-NC[\w.-]*|UNLICENSED|UNKNOWN)\b/;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const deps = () => {
  const pkg = JSON.parse(text('package.json'));
  return [...new Set([...Object.keys(pkg.dependencies ?? {}), ...Object.keys(pkg.devDependencies ?? {})])].sort();
};

describe('C-011 every dependency carries a permissive license recorded in LICENSES.md', () => {
  it('LICENSES.md exists at the repo root', () => {
    expect(listFiles(p('.'))).toContain('LICENSES.md');
  });

  it('LICENSES.md lists every declared dependency with a permissive SPDX identifier', () => {
    const lines = text('LICENSES.md').split('\n');
    const bad: string[] = [];
    const missing: string[] = [];
    for (const dep of deps()) {
      const re = new RegExp(`(^|[^\\w@/.\\-])${esc(dep)}([^\\w.\\-]|$)`);
      const rows = lines.filter((l) => re.test(l));
      if (rows.length === 0) missing.push(dep);
      else if (!ALLOWED.test(rows.join(' '))) bad.push(`${dep}: no permissive SPDX id (${rows.join(' / ').trim()})`);
      else if (DISALLOWED.test(rows.join(' '))) bad.push(`${dep}: non-permissive id (${rows.join(' / ').trim()})`);
    }
    expect(missing, 'dependencies absent from LICENSES.md').toEqual([]);
    expect(bad).toEqual([]);
  });
});

describe('C-113 LICENSES.md regeneration is a CI check that fails on drift', () => {
  const licenseCmd = (() => {
    const dir = p('.github', 'workflows');
    const files = listFiles(dir).filter((f) => /\.ya?ml$/.test(f));
    const cmds = files.flatMap((f) =>
      readFileSync(join(dir, f), 'utf8')
        .split('\n')
        .map((l) => l.trim().replace(/^-\s*/, '').replace(/^run:\s*/, ''))
        .filter((l) => /licen/i.test(l) && /^(npm|npx|node|git|sh|bash)\b/.test(l)),
    );
    return [...new Set(cmds)][0];
  })();

  it('a CI workflow step runs a LICENSES.md check', () => {
    expect(licenseCmd, 'no workflow step runs a licenses check (C-113)').toBeTruthy();
  });

  it('the check passes on the committed tree and fails when dependencies drift', () => {
    const repo = copyRepo();
    expect(run('sh', ['-c', 'git init -q && git add -A && git -c user.email=ci@local -c user.name=ci commit -qm base'], repo).status).toBe(0);

    const clean = run('sh', ['-c', licenseCmd!], repo);
    expect(clean.status, `license check must pass on a clean tree:\n${clean.out}`).toBe(0);

    const pkgPath = join(repo, 'package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    pkg.dependencies = { ...(pkg.dependencies ?? {}), 'left-pad': '1.3.0' };
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

    const drifted = run('sh', ['-c', licenseCmd!], repo);
    expect(drifted.status, `license check must fail when a dependency is added but LICENSES.md is not regenerated:\n${drifted.out}`).not.toBe(0);
  }, 120_000);
});
