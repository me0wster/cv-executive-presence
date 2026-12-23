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
 * What a facade is drawn on:
 *
 * - "walls": buildings with their real outline, one instance per wall
 *   (buildings.ts).
 * - "boxes": instanced boxes; `aCityInfo` = (glow, glass, top, taper).
 * - "mesh": landmarks, which give the bay and floor at each corner as `uv`.
 *
 * `glass` is 1 for curtain walls, 0 for masonry and -1 for plain surfaces.
 */
export type FacadeForm = "walls" | "boxes" | "mesh";

const HASH = /* glsl */ `
  float cityHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float cityNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(cityHash(i), cityHash(i + vec2(1.0, 0.0)), f.x),
               mix(cityHash(i + vec2(0.0, 1.0)), cityHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

const VARYINGS = /* glsl */ `
  varying vec2 vCityCell;
  varying vec2 vCitySeed;
  varying vec4 vCityInfo;
  varying float vCityHeight;
  varying float vCityWall;
  varying vec3 vCityTint;
`;

const BAYS = (width: string) =>
  `max(1.0, floor(${width} * ${BAYS_PER_UNIT.toFixed(2)} * (0.8 + 0.4 * vCitySeed.x) + 0.5))`;
const FLOORS = `${FLOORS_PER_UNIT.toFixed(2)} * (0.92 + 0.16 * vCitySeed.y)`;

/** One wall: from `aWall.xy` to `aWall.zw`, `aSpan.x` to `aSpan.y` high. */
export const WALL_ATTRIBUTES = /* glsl */ `
  attribute vec4 aWall;
  attribute vec4 aSpan;
`;
const WALL_POSITION = "vec3(mix(aWall.x, aWall.z, position.x), mix(aSpan.x, aSpan.y, position.y), mix(aWall.y, aWall.w, position.x))";

const VERTEX: Record<FacadeForm, string> = {
  walls: /* glsl */ `
    transformed = ${WALL_POSITION};
    vCityHeight = transformed.y;
    vCityWall = 1.0;
    vCitySeed = vec2(aLook.a, fract(aLook.a * 57.31));
    vCityInfo = vec4(aFacade.x, aFacade.y * 2.0 - 1.0, aSpan.y, aFacade.z);
    // Palette colours are sRGB.
    vCityTint = pow(aLook.rgb, vec3(2.2));
    vCityTint = mix(mix(vec3(dot(vCityTint, vec3(0.3, 0.59, 0.11))), vCityTint, 0.8), uCityPaper, 0.04);
    vCityCell = vec2(
      position.x * ${BAYS("distance(aWall.xy, aWall.zw)")} + floor(vCitySeed.y * 90.0) + float(gl_InstanceID % 41) * 7.0,
      transformed.y * ${FLOORS}
    );
    transformed.y *= risenAt(aSpan.zw, 0.0);
  `,
  boxes: /* glsl */ `
    vCityWall = 1.0 - abs(normal.y);
    vCityTint = vec3(1.0);
    vCityInfo = vec4(aCityInfo.xyz, 0.0);
    vCitySeed = fract(sin(vec2(
      dot(instanceMatrix[3].xz, vec2(12.9898, 78.233)),
      dot(instanceMatrix[3].xz, vec2(39.346, 11.135))
    )) * 43758.5453);
    bool cityEnd = abs(normal.x) > 0.5;
    float cityWidth = length(cityEnd ? instanceMatrix[2].xyz : instanceMatrix[0].xyz);
    vCityHeight = instanceMatrix[3].y + position.y * instanceMatrix[1].y;
    vCityCell = vec2(
      ((cityEnd ? position.z : position.x) + 0.5) * ${BAYS("cityWidth")} + floor(vCitySeed.y * 90.0) + (cityEnd ? 37.0 : 0.0),
      vCityHeight * ${FLOORS}
    );
  `,
  mesh: /* glsl */ `
    vCityWall = 1.0 - abs(normal.y);
    vCityTint = vec3(1.0);
    vCityInfo = vec4(0.7, GLASS, 1000.0, 0.0);
    vCitySeed = vec2(0.5);
    vCityHeight = position.y;
    vCityCell = uv;
  `,
};

/**
 * Facades, drawn in the shader:
 *
 * - Masonry with punched windows whose size, pairing and spacing differ from
 *   building to building; string courses, weathering, shopfronts, a cornice.
 *   Some post-war blocks have ribbon windows instead.
 * - Glass curtain walls: panes that each reflect the sky a little differently,
 *   between mullions, with a spandrel band at each floor.
 * - Blank party walls, where a building stands above its neighbour.
 * - Roofs from the aerial photographs.
 *
 * Every wall holds a whole number of window bays, whatever way it faces. Far
 * away, where the grid would shimmer, everything fades to its average.
 */
export function createFacadeMaterial(
  uniforms: WorldUniforms,
  windows: WindowUniforms & { uCityPaper: { value: THREE.Color } },
  { form, glass = 0 }: { form: FacadeForm; glass?: number }
) {
  const material = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    // Walls stand a little above the roof, so their backs show as parapets.
    side: form === "walls" ? THREE.DoubleSide : THREE.FrontSide,
  });
  return applyWorldEffects(material, {
    uniforms,
    rise: form === "walls" ? "custom" : "up",
    taper: form === "boxes",
    key: `facade-${form}-${glass}`,
    extend(shader) {
      Object.assign(shader.uniforms, windows);
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform vec3 uCityPaper;
          ${form === "boxes" ? "attribute vec4 aCityInfo;" : ""}
          ${form === "walls" ? `${WALL_ATTRIBUTES} attribute vec4 aLook; attribute vec4 aFacade;` : ""}
          ${VARYINGS}`
        )
        .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX[form].replace("GLASS", glass.toFixed(1))}`);
      if (form === "walls") {
        shader.vertexShader = shader.vertexShader.replace(
          "#include <beginnormal_vertex>",
          "vec3 objectNormal = normalize(vec3(aWall.y - aWall.w, 0.0, aWall.z - aWall.x));"
        );
      }
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          ${VARYINGS}
          uniform vec3 uCityWindow;
          uniform float uCityGlow;
          ${HASH}`
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          diffuseColor.rgb *= vCityTint;
          float cityGlass = max(vCityInfo.y, 0.0);
          float cityOutside = gl_FrontFacing ? 1.0 : 0.0;
          float cityHasWindows = step(-0.5, vCityInfo.y) * cityOutside;
          float cityWall = smoothstep(0.3, 0.7, vCityWall);
          vec2 cityF = fract(vCityCell);
          vec2 cityPane2 = floor(vCityCell);
          vec2 cityW = max(fwidth(vCityCell), vec2(0.001));
          float cityFade = 1.0 - smoothstep(0.3, 0.75, max(cityW.x, cityW.y));
          float cityKeyA = fract(vCitySeed.x * 7.13 + vCitySeed.y);
          float cityKeyB = fract(vCitySeed.x * 23.7);

          // Masonry: a punched window in each bay, or a ribbon along the floor.
          float cityRibbon = step(0.9, cityKeyA);
          float citySide = mix(mix(0.2, 0.33, cityKeyB), -1.0, cityRibbon);
          float citySill = mix(0.24, 0.36, fract(vCitySeed.y * 13.0));
          float cityHead = mix(0.76, 0.88, fract(vCitySeed.y * 31.0));
          float cityPunched = smoothstep(citySide - cityW.x, citySide + cityW.x, cityF.x)
            * (1.0 - smoothstep(1.0 - citySide - cityW.x, 1.0 - citySide + cityW.x, cityF.x))
            * smoothstep(citySill - cityW.y, citySill + cityW.y, cityF.y)
            * (1.0 - smoothstep(cityHead - cityW.y, cityHead + cityW.y, cityF.y));
          // Some windows come in pairs, with a pier or a sash between them.
          float cityPier = mix(0.02, 0.07, step(0.55, cityKeyB));
          cityPunched *= smoothstep(cityPier - cityW.x, cityPier + cityW.x, abs(cityF.x - 0.5));
          float cityPunchedMean = (1.0 - 2.0 * max(citySide, 0.0) - 2.0 * cityPier) * (cityHead - citySill);

          // Curtain wall: glass between mullions, over a spandrel.
          float cityFin = mix(0.035, 0.1, step(0.6, cityKeyB));
          float citySpandrel = mix(0.12, 0.34, fract(vCitySeed.y * 5.0));
          float cityCurtain = smoothstep(cityFin, cityFin + 2.0 * cityW.x, cityF.x)
            * (1.0 - smoothstep(1.0 - cityFin - 2.0 * cityW.x, 1.0 - cityFin, cityF.x))
            * smoothstep(citySpandrel, citySpandrel + 2.0 * cityW.y, cityF.y);
          float cityCurtainMean = (1.0 - 2.0 * cityFin) * (1.0 - citySpandrel);

          float cityGlassMask = mix(
            mix(cityPunchedMean, cityPunched, cityFade),
            mix(cityCurtainMean, cityCurtain, cityFade),
            cityGlass
          );
          // Party walls are blank, but for the odd window cut later.
          float cityOdd = step(0.93, cityHash(vec2(cityPane2.x, vCitySeed.x * 90.0))) * cityFade;
          cityGlassMask *= mix(1.0, cityOdd, vCityInfo.w);
          // Shopfronts: a band of glass along the street on masonry buildings.
          float cityShop = (1.0 - smoothstep(0.095, 0.105, vCityHeight)) * smoothstep(0.045, 0.055, vCityHeight) * (1.0 - vCityInfo.w);
          cityGlassMask = mix(cityGlassMask, 0.8, cityShop * (1.0 - cityGlass));
          // Cornice (masonry) or parapet (glass) along the top of each building.
          float cityCrown = smoothstep(vCityInfo.z - 0.045, vCityInfo.z - 0.035, vCityHeight) * cityHasWindows;
          cityGlassMask *= (1.0 - cityCrown) * cityWall * cityHasWindows;

          vec3 cityBase = diffuseColor.rgb;
          // Weathering: patches, streaks below the cornice, and courses of
          // stone every few floors.
          float cityStain = cityNoise(vec2(vCityCell.x * 0.9, vCityCell.y * 0.13) + vCitySeed * 40.0);
          float cityPatch = cityNoise(vCityCell * 0.23 + vCitySeed * 90.0);
          float cityWear = 0.78 + 0.26 * cityStain + 0.18 * cityPatch;
          float cityCourse = step(0.45, cityKeyA) * step(fract(cityPane2.y / 4.0), 0.1) * (1.0 - smoothstep(0.08, 0.08 + 2.0 * cityW.y, cityF.y)) * cityFade;
          cityBase *= mix(cityWear, 1.0, cityGlass) * (1.0 + 0.16 * cityCourse * (1.0 - cityGlass));
          // Party walls were built of the cheapest brick to hand.
          cityBase = mix(cityBase, mix(cityBase, vec3(0.27, 0.2, 0.165), 0.55), vCityInfo.w * cityWall * (1.0 - cityGlass));

          // Each window: a dark room, or a blind drawn part of the way.
          float cityRoom = cityHash(cityPane2 + vCitySeed * 50.0);
          float cityBlind = step(0.62, cityRoom) * step(mix(0.85, 0.4, fract(cityRoom * 17.0)), cityF.y) * cityFade;
          vec3 cityDark = mix(vec3(0.03, 0.036, 0.045), vec3(0.32, 0.3, 0.26), cityBlind * 0.8);
          vec3 cityPane = mix(cityDark, cityBase * (0.72 + 0.4 * mix(0.5, cityRoom, cityFade)), cityGlass);
          diffuseColor.rgb = mix(cityBase * mix(1.0, 0.62, cityGlass), cityPane, cityGlassMask);
          diffuseColor.rgb *= 1.0 + cityCrown * cityWall * mix(0.16, -0.25, cityGlass);

          // Roofs: photographed. Until the picture is there, or on what was
          // built since: membrane, gravel or tar.
          vec3 cityRoof = vCitySeed.x < 0.4 ? vec3(0.5, 0.49, 0.47)
            : vCitySeed.x < 0.75 ? vec3(0.3, 0.29, 0.28)
            : vec3(0.15, 0.15, 0.16);
          cityRoof = mix(cityRoof, aerialAt(worldPoint.xz, 0.0) * 1.15, uAerial);
          diffuseColor.rgb = mix(diffuseColor.rgb, cityRoof, (1.0 - cityWall) * step(-0.5, vCityInfo.y));
          // The back of a parapet.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.28, 0.26), (1.0 - cityOutside));

          float cityRough = mix(mix(0.92, 0.5, cityGlass), mix(0.16, 0.07, cityGlass), cityGlassMask);
          cityRough = mix(cityRough, 0.95, (1.0 - cityWall) * cityHasWindows);
          cityRough = mix(0.6, cityRough, max(cityHasWindows, 1.0 - cityOutside));
          float cityMetal = mix(0.2, mix(0.0, mix(0.25, 0.85, cityGlass), cityGlassMask), max(cityHasWindows, 1.0 - cityOutside));

          // A few rooms have their lights on.
          float cityOn = step(0.9, cityHash(cityPane2.yx + 7.0));
          float cityLit = mix(0.08, cityOn, cityFade) * cityGlassMask * smoothstep(0.08, 0.3, vCityHeight);`
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = cityRough;")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = cityMetal;")
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          // No two panes hang quite true, so each mirrors its own bit of sky.
          {
            vec2 cityTilt = vec2(cityHash(cityPane2 + 3.0), cityHash(cityPane2.yx + 11.0)) - 0.5;
            normal = normalize(normal + vec3(cityTilt * vec2(0.09, 0.07), 0.0) * cityGlassMask * cityFade);
          }`
        )
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += uCityWindow * (0.1 * uCityGlow * vCityInfo.x * cityLit);`
        );
    },
  });
}

/** Draws the walls of buildings.ts into the shadow map. */
export function createWallShadowMaterial() {
  const material = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${WALL_ATTRIBUTES}`)
      .replace("#include <begin_vertex>", `vec3 transformed = ${WALL_POSITION};`);
  };
  material.customProgramCacheKey = () => "world-shadow-walls";
  return material;
}
