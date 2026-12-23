import * as THREE from "three";
import { HORIZON_GLOW } from "@/lib/world/scene/horizon";
import { SUN_DIRECTION } from "@/lib/world/scene/sky";

/*
 * Two effects every material in the scene shares, added to three's built-in
 * shaders:
 *
 * - Haze. Replaces three's fog, which is mixed in after tone mapping and so
 *   left a visible seam between the far city and the sky. This one is mixed in
 *   before, and brightens towards the sun exactly as the sky's horizon does
 *   (both use horizon.ts), so distance melts into the sky.
 * - Rise. On load the city builds itself outwards from the camera: streets
 *   run out first, then everything standing on the ground grows from it.
 */

/** Far enough that everything has risen. */
export const RISEN = 1e6;
/** Distance over which a building grows as the wave passes. */
const RISE_BAND = 26;
/** How far ahead of the buildings the streets run. */
const STREET_LEAD = 34;

export interface WorldUniforms {
  uHazeColor: { value: THREE.Color };
  uHazeSun: { value: THREE.Color };
  uHazeDensity: { value: number };
  uSunDirection: { value: THREE.Vector3 };
  uRise: { value: number };
  uRiseOrigin: { value: THREE.Vector2 };
}

export function createWorldUniforms(haze: string, sun: string): WorldUniforms {
  return {
    uHazeColor: { value: new THREE.Color(haze) },
    uHazeSun: { value: new THREE.Color(sun) },
    uHazeDensity: { value: 0.005 },
    uSunDirection: { value: SUN_DIRECTION },
    uRise: { value: RISEN },
    uRiseOrigin: { value: new THREE.Vector2() },
  };
}

export type RiseMode = "none" | "up" | "along";

export interface EffectOptions {
  uniforms: WorldUniforms;
  /** "up" grows from the ground; "along" (streets) grows along its length. */
  rise?: RiseMode;
  /** Instanced meshes with an `aCityInfo` attribute narrow towards the top. */
  taper?: boolean;
  /** Names this combination in three's shader cache. */
  key: string;
  /** Further changes to the shader, made first. */
  extend?: (shader: THREE.WebGLProgramParametersWithUniforms) => void;
}

function vertexRise(rise: RiseMode, taper: boolean) {
  const tapered = taper ? "transformed.xz *= mix(1.0, aCityInfo.w, position.y);" : "";
  if (rise === "none") return tapered;
  const lead = rise === "along" ? STREET_LEAD.toFixed(1) : "0.0";
  const grow =
    rise === "along"
      ? "transformed.x *= risen;"
      : "transformed.y = (risen * (riseFrame[3].y + transformed.y * riseFrame[1].y) - riseFrame[3].y) / riseFrame[1].y;";
  return `
    ${tapered}
    {
      #ifdef USE_INSTANCING
        mat4 riseFrame = instanceMatrix;
      #else
        mat4 riseFrame = modelMatrix;
      #endif
      float risen = clamp((uRise + ${lead} - distance(riseFrame[3].xz, uRiseOrigin)) / ${RISE_BAND.toFixed(1)}, 0.0, 1.0);
      risen = 1.0 - pow(1.0 - risen, 3.0);
      ${grow}
    }`;
}

const RISE_UNIFORMS = "uniform float uRise;\nuniform vec2 uRiseOrigin;";

export function applyWorldEffects<T extends THREE.Material>(
  material: T,
  { uniforms, rise = "none", taper = false, key, extend }: EffectOptions
): T {
  material.onBeforeCompile = (shader) => {
    extend?.(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${RISE_UNIFORMS}\nvarying vec3 vHaze;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${vertexRise(rise, taper)}`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        {
          vec4 hazePosition = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            hazePosition = instanceMatrix * hazePosition;
          #endif
          vHaze = (modelMatrix * hazePosition).xyz - cameraPosition;
        }`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uHazeColor;
        uniform vec3 uHazeSun;
        uniform float uHazeDensity;
        uniform vec3 uSunDirection;
        varying vec3 vHaze;
        ${HORIZON_GLOW}`
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        {
          float hazeDistance = length(vHaze);
          float hazeToSun = max(dot(vHaze / hazeDistance, uSunDirection), 0.0);
          vec3 hazeTint = mix(uHazeColor, uHazeSun, horizonGlow(hazeToSun, 0.0));
          float haze = 1.0 - exp(-pow(hazeDistance * uHazeDensity, 1.6));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeTint, haze);
        }`
      );
  };
  material.customProgramCacheKey = () => `world-${key}-${rise}-${taper}`;
  return material;
}

/** Shadows have to grow (and taper) with what casts them. */
export function createRisingDepthMaterial(uniforms: WorldUniforms, taper: boolean) {
  const material = new THREE.MeshDepthMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const attribute = taper ? "attribute vec4 aCityInfo;" : "";
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${RISE_UNIFORMS}\n${attribute}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${vertexRise("up", taper)}`);
  };
  material.customProgramCacheKey = () => `world-depth-${taper}`;
  return material;
}
