import * as THREE from "three";
import { HEIGHT_STRETCH, METRES_PER_UNIT } from "@/lib/world/scene/city-data";
import { applyWorldEffects, type WorldUniforms } from "@/lib/world/scene/effects";

export interface WindowUniforms {
  uCityWindow: { value: THREE.Color };
  uCityGlow: { value: number };
}

/** Floors per unit up (3.6 m each). */
export const FLOORS_PER_UNIT = METRES_PER_UNIT / 3.6 / HEIGHT_STRETCH;
/** Window bays per unit across (about 3.5 m each). */
export const BAYS_PER_UNIT = METRES_PER_UNIT / 3.5;

/**
 * Facades, drawn in the shader:
 *
 * - Glass curtain walls: mirror-like panes between thin mullions, with an
 *   opaque spandrel band at each floor.
 * - Masonry: rough walls with punched windows of dark glass, shopfronts along
 *   the street and a cornice.
 * - Plain surfaces (spires, domes, copper roofs): no windows.
 * - Roofs of white membrane, gravel or tar, one per building.
 * - Lit windows (emissive), per building and overall (`uCityGlow`, rising
 *   towards dusk as the visitor scrolls).
 *
 * Every wall holds a whole number of window bays, whatever way it faces. Far
 * away, where the grid would shimmer, everything fades to its average.
 *
 * Instanced buildings pass `aCityInfo` = (glow, glass, top, taper), where glass
 * is 1 for curtain walls, 0 for masonry and -1 for plain. Other meshes give the
 * bay and floor at each corner as `uv`, and `glass` here.
 */
export function createFacadeMaterial(
  uniforms: WorldUniforms,
  windows: WindowUniforms,
  { instanced, glass = 0 }: { instanced: boolean; glass?: number }
) {
  const material = new THREE.MeshStandardMaterial({ color: "#ffffff" });
  return applyWorldEffects(material, {
    uniforms,
    rise: "up",
    taper: instanced,
    key: `facade-${instanced ? "instanced" : glass}`,
    extend(shader) {
      Object.assign(shader.uniforms, windows);
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          ${instanced ? "attribute vec4 aCityInfo;" : ""}
          varying vec2 vCityCell;
          varying vec2 vCitySeed;
          varying vec4 vCityInfo;
          varying float vCityHeight;
          varying float vCityWall;`
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vCityWall = 1.0 - abs(normal.y);
          #ifdef USE_INSTANCING
          {
            vCityInfo = aCityInfo;
            vCitySeed = fract(sin(vec2(
              dot(instanceMatrix[3].xz, vec2(12.9898, 78.233)),
              dot(instanceMatrix[3].xz, vec2(39.346, 11.135))
            )) * 43758.5453);
            bool cityEnd = abs(normal.x) > 0.5;
            float cityWidth = length(cityEnd ? instanceMatrix[2].xyz : instanceMatrix[0].xyz);
            float cityBays = max(1.0, floor(cityWidth * ${BAYS_PER_UNIT.toFixed(2)} * (0.8 + 0.4 * vCitySeed.x) + 0.5));
            vCityHeight = instanceMatrix[3].y + position.y * instanceMatrix[1].y;
            vCityCell = vec2(
              ((cityEnd ? position.z : position.x) + 0.5) * cityBays + floor(vCitySeed.y * 90.0) + (cityEnd ? 37.0 : 0.0),
              vCityHeight * ${FLOORS_PER_UNIT.toFixed(2)} * (0.92 + 0.16 * vCitySeed.y)
            );
          }
          #else
            vCityInfo = vec4(0.7, ${glass.toFixed(1)}, 1000.0, 1.0);
            vCitySeed = vec2(0.5);
            vCityHeight = position.y;
            vCityCell = uv;
          #endif`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec2 vCityCell;
          varying vec2 vCitySeed;
          varying vec4 vCityInfo;
          varying float vCityHeight;
          varying float vCityWall;
          uniform vec3 uCityWindow;
          uniform float uCityGlow;`
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float cityGlass = max(vCityInfo.y, 0.0);
          float cityHasWindows = step(-0.5, vCityInfo.y);
          vec2 cityF = fract(vCityCell);
          vec2 cityW = fwidth(vCityCell);
          float cityFade = 1.0 - smoothstep(0.25, 0.6, max(cityW.x, cityW.y));
          float cityWall = smoothstep(0.3, 0.7, vCityWall);

          // Masonry: a punched window in the middle of each bay.
          float cityPunched = smoothstep(0.24 - cityW.x, 0.24 + cityW.x, cityF.x)
            * (1.0 - smoothstep(0.76 - cityW.x, 0.76 + cityW.x, cityF.x))
            * smoothstep(0.28 - cityW.y, 0.28 + cityW.y, cityF.y)
            * (1.0 - smoothstep(0.82 - cityW.y, 0.82 + cityW.y, cityF.y));
          // Curtain wall: glass everywhere but the mullions and the spandrels.
          float cityCurtain = smoothstep(0.04, 0.04 + 2.0 * cityW.x, cityF.x)
            * (1.0 - smoothstep(0.96 - 2.0 * cityW.x, 0.96, cityF.x))
            * smoothstep(0.16, 0.16 + 2.0 * cityW.y, cityF.y);
          float cityGlassMask = mix(cityPunched, cityCurtain, cityGlass);
          cityGlassMask = mix(mix(0.28, 0.72, cityGlass), cityGlassMask, cityFade);
          // Shopfronts: a band of glass along the street on masonry buildings.
          float cityShop = (1.0 - smoothstep(0.095, 0.105, vCityHeight)) * smoothstep(0.045, 0.055, vCityHeight);
          cityGlassMask = mix(cityGlassMask, 0.85, cityShop * (1.0 - cityGlass));
          // Cornice (masonry) or parapet (glass) along the top of each building.
          float cityCrown = smoothstep(vCityInfo.z - 0.035, vCityInfo.z - 0.025, vCityHeight) * cityHasWindows;
          cityGlassMask *= (1.0 - cityCrown) * cityWall * cityHasWindows;

          vec3 cityBase = diffuseColor.rgb;
          // Punched windows: dark interiors. Curtain wall: the building's tint.
          vec3 cityPane = mix(vec3(0.045, 0.055, 0.07), cityBase * 0.9, cityGlass);
          diffuseColor.rgb = mix(cityBase, cityPane, cityGlassMask);
          diffuseColor.rgb *= 1.0 + cityCrown * cityWall * mix(0.14, -0.25, cityGlass);
          // Roofs: white membrane, gravel or tar, one kind per building.
          vec3 cityRoof = vCitySeed.x < 0.3 ? vec3(0.56, 0.55, 0.53)
            : vCitySeed.x < 0.7 ? vec3(0.32, 0.31, 0.30)
            : vec3(0.17, 0.17, 0.18);
          cityRoof *= 0.85 + 0.3 * vCitySeed.y;
          diffuseColor.rgb = mix(diffuseColor.rgb, cityRoof, (1.0 - cityWall) * cityHasWindows);
          // Canyon shade near the street.
          diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 0.7, vCityHeight));

          float cityRough = mix(mix(0.88, 0.55, cityGlass), mix(0.22, 0.06, cityGlass), cityGlassMask);
          cityRough = mix(cityRough, 0.95, (1.0 - cityWall) * cityHasWindows);
          cityRough = mix(0.5, cityRough, cityHasWindows);
          float cityMetal = mix(0.25, mix(0.0, mix(0.35, 0.9, cityGlass), cityGlassMask), cityHasWindows);

          // About a third of the windows are lit, starting above the street.
          float cityOn = step(mix(0.66, 0.74, cityGlass),
            fract(sin(dot(floor(vCityCell), vec2(12.9898, 78.233))) * 43758.5453));
          float cityLit = mix(0.12, cityOn, cityFade) * cityGlassMask * smoothstep(0.08, 0.3, vCityHeight);`
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = cityRough;")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = cityMetal;")
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += uCityWindow * (0.6 * uCityGlow * vCityInfo.x * cityLit);`
        );
    },
  });
}
