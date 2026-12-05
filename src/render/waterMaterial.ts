// SPDX-License-Identifier: MIT
// ADR-001 C-021, C-030, C-102 — water surface material driven by the GPU
// height-field texture: normal from the height gradient, simple sky/depth
// shading with fresnel-weighted sky reflectance. Reflection probes per tier
// are wired by the integration ticket; the shader takes a base reflectance
// weight (reduced on lower tiers, C-102 realism ordering).
import { Color, ShaderMaterial, UniformsLib, Vector3 } from 'three';
import type { Texture } from 'three';

const VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uHeights;
uniform float uTexel;
uniform float uByteMode;
uniform vec3 uDeepColor;
uniform vec3 uSkyColor;
uniform float uReflect;
uniform vec3 uLanternPos;
uniform float uLanternIntensity;
varying vec2 vUv;
varying vec3 vWorldPos;
#include <fog_pars_fragment>
float decodeH(vec4 s) {
  return uByteMode > 0.5 ? s.r * 2.0 - 1.0 : s.r;
}
void main() {
  float hL = decodeH(texture2D(uHeights, vUv - vec2(uTexel, 0.0)));
  float hR = decodeH(texture2D(uHeights, vUv + vec2(uTexel, 0.0)));
  float hD = decodeH(texture2D(uHeights, vUv - vec2(0.0, uTexel)));
  float hU = decodeH(texture2D(uHeights, vUv + vec2(0.0, uTexel)));
  vec3 n = normalize(vec3(hL - hR, 2.0 * uTexel, hD - hU));
  vec3 viewDir = normalize(cameraPosition - vWorldPos);
  float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
  vec3 water = mix(uDeepColor, uSkyColor, uReflect * (0.25 + 0.75 * fresnel));
  float sparkle = smoothstep(0.15, 0.6, abs(decodeH(texture2D(uHeights, vUv))));
  water += uSkyColor * sparkle * 0.15;
  // Lantern pool: warm glint + gentle glow falloff around the tōrō.
  vec3 toLantern = uLanternPos - vWorldPos;
  float dL = max(length(toLantern), 0.001);
  vec3 lDir = toLantern / dL;
  float atten = 1.0 / (1.0 + dL * dL * 0.03);
  float lSpec = pow(max(dot(reflect(-lDir, n), viewDir), 0.0), 40.0) * atten;
  float lGlow = max(dot(n, lDir), 0.0) * atten;
  water += vec3(1.0, 0.78, 0.45) * uLanternIntensity * (lSpec * 0.7 + lGlow * 0.3);
  gl_FragColor = vec4(water, 1.0);
  #include <fog_fragment>
}
`;

export interface WaterMaterialOptions {
  heightTexture: Texture;
  /** Sim grid edge, for texel-size gradient sampling. */
  simResolution: number;
  /** Byte-encoded heights (C-032 low end of the fallback chain). */
  byteMode?: boolean;
  /** Sky reflectance weight per tier (C-102): full on high, reduced on low. */
  reflect?: number;
  /** World position of the tōrō lantern for the night water pool. */
  lanternPos?: { x: number; y: number; z: number };
  fogColor?: number;
  fogDensity?: number;
}

export function createWaterMaterial(options: WaterMaterialOptions): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    fog: true,
    uniforms: {
      ...UniformsLib.fog,
      uHeights: { value: options.heightTexture },
      uTexel: { value: 1 / options.simResolution },
      uByteMode: { value: options.byteMode ? 1 : 0 },
      uDeepColor: { value: new Color(0x2a5c50) },
      uSkyColor: { value: new Color(0xa8c4c0) },
      uReflect: { value: options.reflect ?? 1 },
      uLanternPos: {
        value: new Vector3(options.lanternPos?.x ?? 0, options.lanternPos?.y ?? 2.2, options.lanternPos?.z ?? 0),
      },
      uLanternIntensity: { value: 0 },
      ...(options.fogDensity !== undefined
        ? { fogColor: { value: new Color(options.fogColor ?? 0xa8c4c0) }, fogDensity: { value: options.fogDensity } }
        : {}),
    },
  });
}

/** Fog uniform helper so scene.ts and the material share one fog state (C-052 fog tracks time of day). */
export function fogUniforms(color: number, density: number): { fogColor: { value: Color }; fogDensity: { value: number } } {
  return { fogColor: { value: new Color(color) }, fogDensity: { value: density } };
}

