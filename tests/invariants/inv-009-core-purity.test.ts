// SPDX-License-Identifier: MIT
// INV-009 (C-020): static check — no file under src/core/ imports `three`, the
// DOM, WebGL, or WebAudio APIs. Comments and strings that merely mention the
// words are stripped first, so only real code references count.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const CORE = fileURLToPath(new URL('../../src/core', import.meta.url));

/** Removes line and block comments, keeping string literals intact. */
function stripComments(src: string): string {
  let out = '';
  let i = 0;
  let mode: 'code' | 'line' | 'block' | 'single' | 'double' | 'template' = 'code';
  while (i < src.length) {
    const c = src[i]!;
    const n = src[i + 1];
    if (mode === 'code') {
      if (c === '/' && n === '/') { mode = 'line'; i += 2; continue; }
      if (c === '/' && n === '*') { mode = 'block'; i += 2; continue; }
      if (c === "'") { mode = 'single'; }
      else if (c === '"') { mode = 'double'; }
      else if (c === '`') { mode = 'template'; }
      out += c;
      i++;
      continue;
    }
    if (mode === 'line') {
      if (c === '\n') { mode = 'code'; out += c; }
      i++;
      continue;
    }
    if (mode === 'block') {
      if (c === '*' && n === '/') { mode = 'code'; i += 2; continue; }
      i++;
      continue;
    }
    // inside a string literal
    if (c === '\\') { out += src.slice(i, i + 2); i += 2; continue; }
    if (
      (mode === 'single' && c === "'") ||
      (mode === 'double' && c === '"') ||
      (mode === 'template' && c === '`')
    ) {
      mode = 'code';
    }
    out += c;
    i++;
  }
  return out;
}

// Each pattern fires only on the global/namespace being *used* in code:
// preceded by neither a word char, dot nor $ (so `state.window` never counts)
// and, for DOM/WebAudio globals, followed by member access or a call.
const FORBIDDEN: ReadonlyArray<[string, RegExp]> = [
  ['three.js import', /['"]three['"]/],
  ['document usage', /(?<![\w.$])document\s*[.([]/],
  ['window usage', /(?<![\w.$])window\s*[.([]/],
  ['navigator usage', /(?<![\w.$])navigator\s*[.([]/],
  ['localStorage usage', /(?<![\w.$])localStorage\s*[.[]/],
  ['sessionStorage usage', /(?<![\w.$])sessionStorage\s*[.[]/],
  ['animation-frame API', /(?<![\w.$])(requestAnimationFrame|cancelAnimationFrame)\s*\(/],
  ['WebGL usage', /(?<![\w.$])WebGL\w*|getContext\(\s*['"]webgl/],
  ['WebAudio usage', /(?<![\w.$])(AudioContext|BaseAudioContext|webkitAudioContext)\b|createOscillator\s*\(/],
  ['DOM element API', /(?<![\w.$])(HTMLElement|HTMLCanvasElement|getElementById|querySelector|createElement|matchMedia|devicePixelRatio|performance)\s*[.([]/],
];

function coreFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) out.push(...coreFiles(abs));
    else if (abs.endsWith('.ts')) out.push(abs);
  }
  return out;
}

describe('INV-009 (C-020): src/core/ imports no three, DOM, WebGL or WebAudio API', () => {
  it('every src/core file is free of forbidden browser/three references in code', () => {
    const violations: string[] = [];
    for (const abs of coreFiles(CORE)) {
      const rel = relative(CORE, abs).split(sep).join('/');
      const code = stripComments(readFileSync(abs, 'utf8'));
      for (const [label, pattern] of FORBIDDEN) {
        const m = code.match(pattern);
        if (m) violations.push(`${rel}: ${label} matched "${m[0]}"`);
      }
    }
    expect(violations, 'src/core purity violations').toEqual([]);
  });
});
