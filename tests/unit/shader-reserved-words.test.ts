// SPDX-License-Identifier: MIT
// Hotfix regression (2026-11-23): the koi fragment shader used `patch` as an
// identifier — a reserved word. Chrome compiles it, Safari/ANGLE refuses, and
// every koi disappears without any page error. This sweep fails the gate if
// any `/* glsl */` template string in src/ declares a reserved identifier.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// GLSL ES 1.00 future-use keywords plus the ANGLE/Metal additions that have
// already bitten this repo (`active`, `patch`). Token-equality matching, so
// names that merely contain one of these (`isActive`) pass.
const RESERVED = new Set([
  'active', 'asm', 'cast', 'class', 'common', 'filter', 'fixed', 'flat', 'goto',
  'half', 'image', 'inline', 'input', 'interface', 'long', 'namespace', 'noinline',
  'output', 'packed', 'partition', 'patch', 'public', 'resource', 'sample',
  'sampler3D', 'sampler1D', 'sampler1DShadow', 'sampler2DShadow', 'sampler2DRect',
  'sampler3DRect', 'sampler2DRectShadow', 'short', 'sizeof', 'static', 'subroutine',
  'super', 'superp', 'template', 'this', 'typedef', 'union', 'unsigned', 'using',
  'volatile', 'with', 'external', 'hvec2', 'hvec3', 'hvec4', 'dvec2', 'dvec3',
  'dvec4', 'fvec2', 'fvec3', 'fvec4',
]);

function* shaderFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* shaderFiles(p);
    else if (name.endsWith('.ts')) yield p;
  }
}

/** Strip // line comments (the only comment form used in these GLSL strings). */
const stripLineComments = (src: string): string =>
  src
    .split('\n')
    .map((line) => line.replace(/(^|[^:])\/\/.*$/, '$1'))
    .join('\n');

describe('GLSL reserved-word sweep (Safari/ANGLE compile safety)', () => {
  it('no shader string declares a reserved identifier', () => {
    const offenders: string[] = [];
    for (const file of shaderFiles('src')) {
      const text = readFileSync(file, 'utf8');
      for (const m of text.matchAll(/\/\* glsl \*\/\s*`([^`]*)`/g)) {
        const seen = new Set<string>();
        for (const id of stripLineComments(m[1]).matchAll(/\b[A-Za-z_]\w*\b/g)) {
          const name = id[0];
          if (!seen.has(name)) {
            seen.add(name);
            if (RESERVED.has(name)) offenders.push(`${file}: ${name}`);
          }
        }
      }
    }
    expect(offenders, `reserved GLSL identifiers in: ${offenders.join(', ')}`).toEqual([]);
  });
});
