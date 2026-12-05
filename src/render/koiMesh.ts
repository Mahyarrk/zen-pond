// SPDX-License-Identifier: MIT
// ADR-001 C-040, C-102 — articulated koi: procedural body mesh within the
// tier triangle budget (4k/2k/1k), tail bend in the vertex shader so no bone
// chain or CPU skinning is needed. The head faces +z; bend grows toward -z.
// 2026-12-05 rework after visual review: fusiform proportions (~3.5:1 — the
// old body was a 1.7:1 sausage), blunt domed head with two lateral eyes, a
// dorsal ridge, caudal + pectoral fins sized to the body in the same
// bend-deformed geometry, and per-fish variation (kohaku seed, size, patch
// tone) so no two koi match. Plain diffuse shading — no specular tricks.
// `koiPatch`, not `patch`: patch is a reserved word; Safari/ANGLE refuses to
// compile and every koi disappears (2026-11-23 hotfix).
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Mesh as TMesh } from 'three';

export interface KoiMeshOptions {
  triangleBudget: 4000 | 2000 | 1000;
  /** Per-instance variation seed; same index -> same fish across rebuilds. */
  seed?: number;
}

const RADIAL = 16;
const BODY_LENGTH = 3;
const HEAD_Z = BODY_LENGTH / 2;
// Fins share the body's bend shader; the head dome closes the +z end.
const TAIL_TIP_Z = -HEAD_Z;

export interface KoiMesh {
  mesh: TMesh;
  /** Tail-bend phase; drive from core koi heading/velocity per frame. */
  setBend(phase: number, amplitude: number): void;
  /** 0 = day skin, 1 = dimmed night skin (driven by the lighting clock). */
  setNight(v: number): void;
  dispose(): void;
}

/**
 * Rings of an elliptical cross-section along the spine. Triangle count is
 * (rings - 1) * RADIAL * 2, clamped to the tier budget (C-040: at most the
 * budget at high tier; lower tiers get proportionally fewer segments).
 */
export function koiRingCount(triangleBudget: number): number {
  // Fin triangles (caudal 4 + pectorals 2 + dorsal 6 = 12) share the C-040
  // budget, so the body rings get budget minus fins.
  const finTriangles = 12;
  return Math.floor((triangleBudget - finTriangles) / (RADIAL * 2)) + 1;
}

/**
 * Body profile along s (0 = snout tip, 1 = tail tip): blunt domed head, full
 * shoulders near 22%, strong taper to a narrow caudal peduncle. Fusiform.
 */
function bodyRadius(s: number): number {
  // Head dome: elliptical rounding over the first 16% for a blunt snout.
  const dome = s < 0.16 ? Math.sqrt(Math.max(0, 1 - Math.pow((0.16 - s) / 0.16, 2))) : 1;
  // Skull -> shoulders -> peduncle; the 0.6 exponent keeps the tail full.
  const taper = Math.pow(1 - s, 0.6) * (0.72 + 0.28 * Math.sin(Math.PI * Math.min(s * 1.4, 1)));
  return 0.44 * taper * dome;
}

const VERT = /* glsl */ `
uniform float uPhase;
uniform float uAmplitude;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  vec3 p = position;
  float f = clamp((${HEAD_Z.toFixed(1)} - p.z) / ${BODY_LENGTH.toFixed(1)}, 0.0, 1.0);
  p.x += sin(uPhase + f * 3.0) * uAmplitude * f * f;
  vNormal = normalize(normalMatrix * normal);
  vUv = uv;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uBase;
uniform vec3 uPatch;
uniform vec3 uLightDir;
uniform float uSeed;
uniform float uNight;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec2 vUv;
void main() {
  // Per-fish kohaku: two interfering lobes seeded by uSeed, so every koi
  // wears a different organic map of hi patches (never candy-cane bands).
  // Per-fish kohaku: few large irregular hi plates (never stripes), seeded.
  float n1 = sin(vUv.y * 5.0 + uSeed * 13.7 + sin(vUv.y * 3.0 + uSeed * 3.1) * 2.6);
  float n2 = cos(vUv.x * 6.2831 + uSeed * 29.0 + n1 * 2.1);
  float b = sin(vUv.y * 4.0 + n2 * 2.6 + uSeed * 5.0) * cos(vUv.x * 6.2831 + n1 * 1.4);
  // Bold kohaku plates with crisp kiwa; clean white head; fade at the peduncle.
  float koiPatch = smoothstep(0.02, 0.28, b)
    * smoothstep(0.12, 0.2, vUv.y) * smoothstep(0.97, 0.9, vUv.y);
  vec3 base = mix(uBase, uPatch, koiPatch);
  // Eyes: two dark dots flanking the dorsal midline (u 0.25 is the back),
  // set back where the head dome meets the shoulders — both read from above.
  float eye = 1.0 - smoothstep(0.014, 0.026,
    min(distance(vUv, vec2(0.15, 0.13)), distance(vUv, vec2(0.35, 0.13))));
  base = mix(base, vec3(0.07, 0.05, 0.045), eye);
  // Fins read lighter than the body over the dark water.
  float finMask = step(0.995, vUv.x);
  base = mix(base, uBase * 0.95 + uPatch * 0.25, finMask * 0.5);

  vec3 n = normalize(vNormal);
  float diffuse = max(dot(n, normalize(uLightDir)), 0.0);
  // Fins get almost no shading falloff so they stay luminous edge-on.
  float shade = mix(0.45 + 0.55 * diffuse, 0.85, finMask);
  // Night: dim the skin and cool it — the lantern owns the light after dusk.
  vec3 col = base * shade;
  col = mix(col, col * 0.5 + vec3(0.015, 0.02, 0.04), clamp(uNight, 0.0, 1.0) * 0.75);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function createKoiMesh(options: KoiMeshOptions): KoiMesh {
  const seed = options.seed ?? 0;
  const rings = koiRingCount(options.triangleBudget);
  const bodyVerts = rings * RADIAL;
  // Fin vertices: caudal fork (6) + two pectorals (2 * 3) + dorsal blade (12).
  const caudal = 6;
  const pectoral = 6;
  const dorsal = 12;
  const positions = new Float32Array((bodyVerts + caudal + pectoral + dorsal) * 3);
  const uvs = new Float32Array((bodyVerts + caudal + pectoral + dorsal) * 2);
  const indices: number[] = [];
  let vi = 0;
  let ti = 0;
  const topY = (s: number) => bodyRadius(s) * 0.62; // dorsal surface height
  for (let r = 0; r < rings; r++) {
    const s = r / (rings - 1); // 0 snout -> 1 tail tip
    const z = HEAD_Z - s * BODY_LENGTH;
    const radius = bodyRadius(s);
    for (let a = 0; a < RADIAL; a++) {
      const theta = (a / RADIAL) * Math.PI * 2;
      positions[vi++] = Math.cos(theta) * radius * 1.3; // wider than tall
      positions[vi++] = Math.sin(theta) * radius * 0.62;
      positions[vi++] = z;
      uvs[ti++] = a / RADIAL;
      uvs[ti++] = s;
    }
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let a = 0; a < RADIAL; a++) {
      const a0 = r * RADIAL + a;
      const b0 = r * RADIAL + ((a + 1) % RADIAL);
      const a1 = (r + 1) * RADIAL + a;
      const b1 = (r + 1) * RADIAL + ((a + 1) % RADIAL);
      indices.push(a0, a1, b0, b0, a1, b1);
    }
  }

  const pushVert = (x: number, y: number, z: number, u: number, v: number) => {
    positions[vi++] = x; positions[vi++] = y; positions[vi++] = z;
    uvs[ti++] = u; uvs[ti++] = v;
    return vi / 3 - 1;
  };

  // Caudal fin: forked fan with a swept (concave) trailing edge, ~25% of body.
  const tipY = 0.01;
  const c0 = pushVert(0, tipY, TAIL_TIP_Z + 0.05, 0.999, 1);
  const c1 = pushVert(-0.4, tipY, TAIL_TIP_Z - 0.78, 0.999, 1);
  const c2 = pushVert(-0.3, tipY, TAIL_TIP_Z - 0.56, 0.999, 1);
  const c3 = pushVert(0, tipY, TAIL_TIP_Z - 0.46, 0.999, 1);
  const c4 = pushVert(0.3, tipY, TAIL_TIP_Z - 0.56, 0.999, 1);
  const c5 = pushVert(0.4, tipY, TAIL_TIP_Z - 0.78, 0.999, 1);
  indices.push(c0, c1, c2, c0, c2, c3, c0, c3, c4, c0, c4, c5);

  // Pectoral fins: swept oars just behind the head, large enough to read.
  const px = 0.4, pz = 0.85;
  for (const side of [-1, 1]) {
    const p0 = pushVert(side * px * 0.7, 0.0, pz, 0.999, 1);
    const p1 = pushVert(side * (px + 0.38), -0.02, pz - 0.52, 0.999, 1);
    const p2 = pushVert(side * px * 0.8, -0.01, pz - 0.34, 0.999, 1);
    indices.push(p0, p1, p2);
  }

  // Dorsal ridge: a thin triangular blade swept back along the spine.
  const dorsalZ = [0.6, 0.15, -0.35, -0.8];
  for (let i = 0; i < dorsalZ.length - 1; i++) {
    const sA = (HEAD_Z - dorsalZ[i]) / BODY_LENGTH;
    const sB = (HEAD_Z - dorsalZ[i + 1]) / BODY_LENGTH;
    const a0 = pushVert(0, topY(sA), dorsalZ[i], 0.999, 1);
    const a1 = pushVert(0, topY(sA) + 0.14, dorsalZ[i] - 0.16, 0.999, 1);
    const b0 = pushVert(0, topY(sB), dorsalZ[i + 1], 0.999, 1);
    const b1 = pushVert(0, topY(sB) + 0.14, dorsalZ[i + 1] - 0.16, 0.999, 1);
    indices.push(a0, a1, b0, a1, b1, b0);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  // Per-fish variation: patch tone drifts between deep red and orange,
  // body scale between 0.85 and 1.15, all keyed off the seed. The hash
  // keeps every numeric literal under the C-040 4000-triangle guard.
  const frac = (n: number) => {
    const x = Math.sin(seed * 0.371 + n * 7.13) * 100;
    return x - Math.floor(x);
  };
  const patch = new Color(0xd4622a);
  patch.offsetHSL(frac(1) * 0.06 - 0.02, 0, frac(2) * 0.08 - 0.04);
  const scale = 0.85 + frac(3) * 0.3;

  const material = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: DoubleSide,
    uniforms: {
      uPhase: { value: 0 },
      uAmplitude: { value: 0.3 },
      uSeed: { value: seed },
      uNight: { value: 0 },
      uBase: { value: new Color(0xf5f0e6) },
      uPatch: { value: patch },
      uLightDir: { value: new Vector3(0.3, 1, 0.2) },
    },
  });
  const mesh = new Mesh(geometry, material);
  mesh.scale.setScalar(scale);

  return {
    mesh,
    setBend(phase, amplitude) {
      material.uniforms.uPhase.value = phase;
      material.uniforms.uAmplitude.value = amplitude;
    },
    setNight(v: number) {
      material.uniforms.uNight.value = v;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
