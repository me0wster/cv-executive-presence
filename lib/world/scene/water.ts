import * as THREE from "three";
import { applyWorldEffects, type WorldUniforms } from "@/lib/world/scene/effects";

/**
 * River water: smooth, reflecting the sky, broken up by ripples. The ripples
 * come from noise rather than regular waves, so no pattern repeats across the
 * harbour, and drift between ruffled and calm patches the way wind does.
 * They fade out with distance to avoid shimmer.
 */
export function createWaterMaterial(color: string, uniforms: WorldUniforms) {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.12, metalness: 0 });
  return applyWorldEffects(material, {
    uniforms,
    key: "water",
    extend(shader) {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWaterPos;")
        .replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          vWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vWaterPos;
          float waterHash(vec2 p) {
            p = fract(p * vec2(0.1031, 0.1137));
            p += dot(p, p.yx + 33.33);
            return fract((p.x + p.y) * p.x * 7.13);
          }
          // Value noise: x is the height, yz its slope.
          vec3 waterNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            vec2 du = 6.0 * f * (1.0 - f);
            float a = waterHash(i);
            float b = waterHash(i + vec2(1.0, 0.0));
            float c = waterHash(i + vec2(0.0, 1.0));
            float d = waterHash(i + vec2(1.0, 1.0));
            float k = a - b - c + d;
            return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
              du * vec2(b - a + k * u.y, c - a + k * u.x));
          }`
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          // Broad patches of ruffled and calm water, stretched along the rivers.
          float waterWind = 0.6 * waterNoise(vWaterPos.xz * vec2(0.085, 0.035)).x
            + 0.4 * waterNoise(vWaterPos.xz * vec2(0.31, 0.12) + 40.0).x;
          diffuseColor.rgb *= 0.72 + 0.56 * waterWind;`
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          {
            vec2 p = vWaterPos.xz;
            float px = length(fwidth(p));
            vec2 slope = waterNoise(p * vec2(1.9, 1.1)).yz * 0.022 * (1.0 - smoothstep(0.25, 0.8, px * 1.9));
            slope += waterNoise(p.yx * vec2(4.3, 5.9) + 11.0).zy * 0.026 * (1.0 - smoothstep(0.2, 0.7, px * 5.0));
            slope += waterNoise(p * vec2(13.0, 11.0) + 71.0).yz * 0.024 * (1.0 - smoothstep(0.2, 0.7, px * 12.0));
            slope *= 0.35 + 1.1 * waterWind;
            normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x, 1.0, -slope.y)), 0.0)).xyz);
          }`
        );
    },
  });
}
