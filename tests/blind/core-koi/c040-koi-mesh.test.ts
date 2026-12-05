// SPDX-License-Identifier: MIT
// C-040: koi are simple articulated 3D meshes (body plus tail bend via a bone chain or a
// vertex-shader bend), at most 4000 triangles per koi at high tier.
// WebGL is not available in a unit test, so this checks the mesh source for the two
// clause-checkable facts: a triangle budget below the cap and articulation.
// A runtime geometry measurement belongs to the render suite / on-device budget (C-101).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const meshPath = resolve(here, '../../../src/render/koiMesh.ts');

const source = (): string => {
  expect(existsSync(meshPath), `${meshPath} is missing (ADR-001 Appendix B names src/render/koiMesh.ts)`).toBe(true);
  return readFileSync(meshPath, 'utf8');
};

describe('C-040 koi mesh', () => {
  it('declares a koi triangle budget at or below 4000', () => {
    const src = source();
    const integers = (src.match(/\b\d+\b/g) ?? []).map(Number);
    expect(integers.length, 'koi mesh source contains no numeric budget').toBeGreaterThan(0);
    const biggest = Math.max(...integers);
    expect(biggest, `largest numeric literal in src/render/koiMesh.ts is ${biggest}; the high-tier koi cap is 4000 triangles (C-040)`).toBeLessThanOrEqual(4000);
    expect(
      /\b\w*(?:tri(?:angle)?s?|faces?|segments?)\w*\b/i.test(src),
      'no named triangle/segment budget found, so the 4000 cap is not inspectable',
    ).toBe(true);
  });

  it('is articulated: tail bend via bones or a vertex-shader bend', () => {
    const src = source();
    expect(/bone|skeleton|skinning|joint|bend/i.test(src), 'no tail articulation (bone chain or shader bend) found in src/render/koiMesh.ts').toBe(true);
  });
});
