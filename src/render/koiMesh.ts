// SPDX-License-Identifier: MIT
// ADR-001 C-040, C-102 — articulated koi: procedural body mesh within the
// tier triangle budget (4k/2k/1k), tail bend in the vertex shader so no bone
// chain or CPU skinning is needed. The head faces +z; bend grows toward -z.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Mesh as TMesh } from 'three';

export interface KoiMeshOptions {
  triangleBudget: 4000 | 2000 | 1000;
}

const RADIAL = 8;
const BODY_LENGTH = 3;
const HEAD_Z = BODY_LENGTH / 2;

export interface KoiMesh {
  mesh: TMesh;
  /** Tail-bend phase; drive from core koi heading/velocity per frame. */
  setBend(phase: number, amplitude: number): void;
  dispose(): void;
}

/**
 * Rings of an elliptical cross-section along the spine. Triangle count is
 * (rings - 1) * RADIAL * 2, clamped to the tier budget (C-040: at most the
 * budget at high tier; lower tiers get proportionally fewer segments).
 */
export function koiRingCount(triangleBudget: number): number {
  return Math.floor(triangleBudget / (RADIAL * 2)) + 1;
}

const VERT = /* glsl */ `
uniform float uPhase;
uniform float uAmplitude;
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  vec3 p = position;
  float f = clamp((${HEAD_Z.toFixed(1)} - p.z) / ${BODY_LENGTH.toFixed(1)}, 0.0, 1.0);
  p.x += sin(uPhase + f * 3.0) * uAmplitude * f * f;
  vNormal = normalize(normalMatrix * normal);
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
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  // Orange-white koi pattern: patches keyed off body position.
  // koiPatch, not patch: patch is a reserved word; Safari/ANGLE refuses
  // to compile the program and every koi disappears (2026-11-23 hotfix).
  float koiPatch = smoothstep(0.4, 0.6, sin(vWorldPos.z * 2.3) * cos(vWorldPos.x * 3.1));
  vec3 base = mix(uBase, uPatch, koiPatch);
  float lambert = max(dot(normalize(vNormal), normalize(uLightDir)), 0.0);
  gl_FragColor = vec4(base * (0.35 + 0.65 * lambert), 1.0);
}
`;

export function createKoiMesh(options: KoiMeshOptions): KoiMesh {
  const rings = koiRingCount(options.triangleBudget);
  const positions = new Float32Array(rings * RADIAL * 3);
  const indices: number[] = [];
  let vi = 0;
  for (let r = 0; r < rings; r++) {
    const s = r / (rings - 1); // 0 head -> 1 tail
    const z = HEAD_Z - s * BODY_LENGTH;
    // Blunt head, tapered tail.
    const radius = 0.5 * Math.pow(Math.sin(Math.PI * Math.min(s, 0.98) * 0.5 + 0.02), 0.9) * (1 - s * 0.35);
    for (let a = 0; a < RADIAL; a++) {
      const theta = (a / RADIAL) * Math.PI * 2;
      positions[vi++] = Math.cos(theta) * radius * 1.4; // wider than tall
      positions[vi++] = Math.sin(theta) * radius * 0.8;
      positions[vi++] = z;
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
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uPhase: { value: 0 },
      uAmplitude: { value: 0.3 },
      uBase: { value: new Color(0xf5f0e6) },
      uPatch: { value: new Color(0xd4622a) },
      uLightDir: { value: new Vector3(0.3, 1, 0.2) },
    },
  });
  const mesh = new Mesh(geometry, material);

  return {
    mesh,
    setBend(phase, amplitude) {
      material.uniforms.uPhase.value = phase;
      material.uniforms.uAmplitude.value = amplitude;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

