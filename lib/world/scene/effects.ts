import * as THREE from "three";
import { AERIAL_GLSL, createAerialUniforms, type AerialUniforms } from "@/lib/world/scene/aerial";
import { HORIZON_GLOW } from "@/lib/world/scene/horizon";
import { SUN_DIRECTION } from "@/lib/world/scene/sky";
import { createSkylightUniforms, SKYLIGHT_GLSL, type SkylightUniforms } from "@/lib/world/scene/skylight";

/*
 * What every material in the scene shares, added to three's built-in shaders:
 *
 * - Haze. Replaces three's fog, which is mixed in after tone mapping and so
 *   left a visible seam between the far city and the sky. This one is mixed in
 *   before, thins with height (towers rise out of it), and brightens towards the sun exactly as the sky's horizon does
 *   (both use horizon.ts), so distance melts into the sky.
 * - Rise. On load the city builds itself outwards from the camera: streets
 *   run out first, then everything standing on the ground grows from it. The
 *   sun's shadows are drawn once, for the finished city, so they fade in as it
 *   rises.
 * - Skylight. Less light from the sky reaches the foot of a street canyon
 *   (skylight.ts).
 *
 * The aerial photographs (aerial.ts) are also within reach of every material,
 * as `aerialAt`, and `worldPoint` is the point being drawn.
 */

/** Far enough that everything has risen. */
export const RISEN = 1e6;
/** Distance over which a building grows as the wave passes. */
const RISE_BAND = 26;
/** How far ahead of the buildings the streets run. */
const STREET_LEAD = 34;

/** Height over which the haze thins to about a third. */
const HAZE_HEIGHT = 7;

export interface WorldUniforms extends AerialUniforms, SkylightUniforms {
  uHazeColor: { value: THREE.Color };
  uHazeSun: { value: THREE.Color };
  uHazeDensity: { value: number };
  uSunDirection: { value: THREE.Vector3 };
  uRise: { value: number };
  uRiseOrigin: { value: THREE.Vector2 };
}

export function createWorldUniforms(haze: string, sun: string): WorldUniforms {
  return {
    ...createAerialUniforms(),
    ...createSkylightUniforms(),
    uHazeColor: { value: new THREE.Color(haze) },
    uHazeSun: { value: new THREE.Color(sun) },
    uHazeDensity: { value: 0.005 },
    uSunDirection: { value: SUN_DIRECTION },
    uRise: { value: RISEN },
    uRiseOrigin: { value: new THREE.Vector2() },
  };
}

/** "custom" materials move their own vertices, with `risenAt`. */
export type RiseMode = "none" | "up" | "along" | "custom";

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
  if (rise === "none" || rise === "custom") return tapered;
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
      float risen = risenAt(riseFrame[3].xz, ${lead});
      ${grow}
    }`;
}

export const RISE_GLSL = /* glsl */ `
  uniform float uRise;
  uniform vec2 uRiseOrigin;
  float risenAt(vec2 xz, float lead) {
    float risen = clamp((uRise + lead - distance(xz, uRiseOrigin)) / ${RISE_BAND.toFixed(1)}, 0.0, 1.0);
    return 1.0 - pow(1.0 - risen, 3.0);
  }
`;

/** three's lights, with shadows that wait for the city to stand. */
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replaceAll(
  /getShadow\( directionalShadowMap.*?\) : 1\.0;/g,
  (call) => call.replace("getShadow(", "mix(1.0, getShadow(").replace(") : 1.0;", "), vRisen) : 1.0;")
);

export function applyWorldEffects<T extends THREE.Material>(
  material: T,
  { uniforms, rise = "none", taper = false, key, extend }: EffectOptions
): T {
  material.onBeforeCompile = (shader) => {
    extend?.(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${RISE_GLSL}\nvarying vec3 vHaze;\nvarying float vRisen;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${vertexRise(rise, taper)}`)
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        {
          vec4 hazePosition = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            hazePosition = instanceMatrix * hazePosition;
          #endif
          vec3 hazeWorld = (modelMatrix * hazePosition).xyz;
          vHaze = hazeWorld - cameraPosition;
          vRisen = risenAt(hazeWorld.xz, -12.0);
        }`
      );
    const isLit = shader.fragmentShader.includes("#include <lights_fragment_begin>"); // cables aren't
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform vec3 uHazeColor;
        uniform vec3 uHazeSun;
        uniform float uHazeDensity;
        uniform vec3 uSunDirection;
        varying vec3 vHaze;
        varying float vRisen;
        #define worldPoint (vHaze + cameraPosition)
        ${HORIZON_GLOW}
        ${AERIAL_GLSL}
        ${SKYLIGHT_GLSL}`
      )
      .replace("#include <lights_fragment_begin>", LIGHTS)
      .replace(
        "#include <aomap_fragment>",
        !isLit ? "" : `float skylight = mix(1.0, skylightAt(worldPoint), vRisen);
        reflectedLight.indirectDiffuse *= skylight;
        // Low, level reflections meet the buildings opposite instead of the sky.
        vec3 skylightRay = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
        float skylightMirror = skylightAt(worldPoint + skylightRay * vec3(2.2, 3.0, 2.2) * (0.6 + 0.4 * fract(sin(dot(floor(worldPoint.xz * 0.7), vec2(12.99, 78.23))) * 43758.5)));
        reflectedLight.indirectSpecular *= mix(1.0, 0.25 + 0.75 * skylightMirror, vRisen) * mix(0.5, 1.0, skylight);`
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        {
          float hazeDistance = length(vHaze);
          float hazeToSun = max(dot(vHaze / hazeDistance, uSunDirection), 0.0);
          vec3 hazeTint = mix(uHazeColor, uHazeSun, horizonGlow(hazeToSun, 0.0));
          // Air thins with height, so average it along the line of sight.
          float hazeFrom = cameraPosition.y / ${HAZE_HEIGHT.toFixed(1)};
          float hazeTo = max(worldPoint.y, 0.0) / ${HAZE_HEIGHT.toFixed(1)};
          float hazeSpan = hazeFrom - hazeTo;
          float hazeAir = abs(hazeSpan) < 0.01 ? exp(-hazeFrom) : (exp(-hazeTo) - exp(-hazeFrom)) / hazeSpan;
          float haze = 1.0 - exp(-pow(hazeDistance * uHazeDensity * 1.8 * hazeAir, 1.5));
          // Nothing is left of the ground by the time it meets the sky.
          haze = max(haze, smoothstep(180.0, 620.0, hazeDistance));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeTint, haze);
        }`
      );
  };
  material.customProgramCacheKey = () => `world-${key}-${rise}-${taper}`;
  return material;
}

/** Shadows have to taper with what casts them; they are drawn once it stands. */
export function createShadowMaterial(taper: boolean) {
  const material = new THREE.MeshDepthMaterial();
  if (!taper) return material;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aCityInfo;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${vertexRise("none", true)}`);
  };
  material.customProgramCacheKey = () => "world-shadow-taper";
  return material;
}
