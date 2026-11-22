// SPDX-License-Identifier: MIT
// ADR-001 C-021, C-030, C-102 — water surface material driven by the GPU
// height-field texture: normal from the height gradient, simple sky/depth
// shading with fresnel-weighted sky reflectance. Reflection probes per tier
// are wired by the integration ticket; the shader takes a base reflectance
// weight (reduced on lower tiers, C-102 realism ordering).
import { Color, ShaderMaterial, UniformsLib } from 'three';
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
      uDeepColor: { value: new Color(0x1a3a32) },
      uSkyColor: { value: new Color(0xa8c4c0) },
      uReflect: { value: options.reflect ?? 1 },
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

