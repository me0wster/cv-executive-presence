import type * as THREE from "three";

/**
 * Gentle ripples on a flat water surface: a few crossing waves perturb the
 * normal, so the environment's reflection of the sky breaks up the way it
 * does on a river. Fades out with distance to avoid shimmer.
 */
export function addWaterDetail(material: THREE.MeshStandardMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWaterPos;")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWaterPos;")
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          vec2 p = vWaterPos.xz * 2.6;
          float amp = 1.0 - smoothstep(0.15, 0.9, length(fwidth(p)));
          float dx = cos(p.x * 1.9 + p.y * 0.7) * 0.5
            + cos(p.x * 4.7 - p.y * 2.9 + 1.3) * 0.3
            + cos(p.x * 11.0 + p.y * 7.0 + 0.4) * 0.15;
          float dz = cos(p.y * 2.3 - p.x * 0.5 + 0.7) * 0.5
            + cos(p.y * 5.3 + p.x * 3.7 + 2.1) * 0.3
            + cos(p.y * 12.0 - p.x * 6.0 + 1.9) * 0.15;
          vec3 ripple = normalize(vec3(-dx * 0.03 * amp, 1.0, -dz * 0.03 * amp));
          normal = normalize((viewMatrix * vec4(ripple, 0.0)).xyz);
        }`
      );
  };
  material.customProgramCacheKey = () => "city-water";
}
