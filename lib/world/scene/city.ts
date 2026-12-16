import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SceneColors } from "@/lib/theme/themes";
import { addWaterDetail } from "@/lib/world/scene/water";
import { worldChapters } from "@/lib/world/chapters";

/*
 * A stylised Manhattan, laid out along -z (north). Scale is compressed and
 * the geography simplified, but the reads are real: the avenue grid with long
 * east–west blocks, Broadway's diagonal, the angled downtown streets, Central
 * Park, the two rivers, and skyline clusters downtown and in Midtown.
 *
 * World axes: +x east, -z north. One unit is roughly one short block.
 */

type Vec2 = [number, number];

/** Island outline as [x, z], clockwise from the southern tip. */
const ISLAND: Vec2[] = [
  [-1, 16], [-5, 10.5], [-7.5, 3], [-8.8, -8], [-9.4, -40], [-9.4, -80],
  [-9, -120], [-7, -142], [-4, -158], [-1, -166], [2, -162], [4.5, -150],
  [7.5, -130], [9, -100], [9.6, -70], [9.4, -40], [10, -14], [11, -4],
  [9, 5], [5.5, 11], [2, 15.5],
];

/** Block centres between avenues (avenues sit at multiples of 2.4). */
const BLOCK_COLUMNS = [-8.4, -6, -3.6, -1.2, 1.2, 3.6, 6, 8.4];
const BLOCK_WIDTH = 1.7;
const STREET_PITCH = 0.9;
const BLOCK_DEPTH = 0.62;
const GRID_START_Z = -9;
const GRID_END_Z = -166;

const PARK = { xMin: -6.85, xMax: -0.35, zMin: -122, zMax: -80 };
const RESERVOIR = { x: -3.6, z: -104, rx: 2.3, rz: 3.6 };

/** Broadway: down the west side of downtown, then the long diagonal to the park. */
const BROADWAY: Vec2[] = [[-1, 14], [1.2, -18], [-7, -80]];

const DOWNTOWN_ANGLE = 0.4;
const DOWNTOWN_ORIGIN: Vec2 = [0, 4];

const SHORE_WEST = -16.5;
const SHORE_EAST = 15.5;

interface Landmark {
  x: number;
  z: number;
  clear: number;
}

const LANDMARKS: Landmark[] = [
  { x: -4.4, z: 6.5, clear: 1.1 }, // tapered downtown tower
  { x: 3.6, z: -46, clear: 1.0 }, // stepped Midtown tower with spire
];

const PENCIL_TOWERS = [
  { x: 1.2, z: -77.5, h: 14 },
  { x: 3.6, z: -77.8, h: 12.5 },
  { x: 6, z: -77.4, h: 15 },
];

/* -------------------------------------------------------------------------- */
/* Geometry helpers                                                           */
/* -------------------------------------------------------------------------- */

function insidePolygon(x: number, z: number, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distanceToPolyline(x: number, z: number, line: Vec2[]): number {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i += 1) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
  }
  return best;
}

function gaussian(x: number, z: number, cx: number, cz: number, sx: number, sz: number) {
  return Math.exp(-((x - cx) ** 2) / (2 * sx * sx) - ((z - cz) ** 2) / (2 * sz * sz));
}

/** Seeded PRNG so the skyline is the same on every visit. */
function createRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Height limit that keeps buildings below the camera's flight path, so the
 * camera never flies through a tower. Sampled from the same curves the
 * camera rig uses (desktop and mobile waypoints).
 */
function createFlightCeiling() {
  const buckets = new Map<number, THREE.Vector3[]>();
  const paths = [
    worldChapters.map((c) => new THREE.Vector3(...c.camera.position)),
    worldChapters.map((c) => new THREE.Vector3(...(c.camera.mobile ?? c.camera).position)),
  ];
  for (const points of paths) {
    const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.42);
    for (const p of curve.getSpacedPoints(600)) {
      const key = Math.round(p.z);
      const list = buckets.get(key) ?? [];
      list.push(p);
      buckets.set(key, list);
    }
  }
  return (x: number, z: number) => {
    let ceiling = Infinity;
    const key = Math.round(z);
    for (let k = key - 2; k <= key + 2; k += 1) {
      for (const p of buckets.get(k) ?? []) {
        if (Math.abs(p.x - x) < 2.6 && Math.abs(p.z - z) < 2) {
          ceiling = Math.min(ceiling, p.y - 1.8);
        }
      }
    }
    return ceiling;
  };
}

interface WindowUniforms {
  uCityWindow: { value: THREE.Color };
  uCityGlow: { value: number };
}

/**
 * Facades, in world space, for the instanced buildings and the landmarks:
 *
 * - Glass curtain walls (`glass` = 1): mirror-like panes between thin
 *   mullions, with an opaque spandrel band at each floor.
 * - Masonry (`glass` = 0): rough walls with punched windows of dark glass.
 * - Gravel roofs, and darker walls near the street (canyon shade).
 * - Lit windows (emissive), per building (`glow`) and overall (`uCityGlow`,
 *   rising towards dusk as the visitor scrolls).
 *
 * Window size varies a little per building so neighbours don't line up. Far
 * away, where the grid would shimmer, everything fades to its average.
 *
 * Instanced buildings pass `aCityInfo` = (glow, glass, top); plain meshes set the
 * CITY_GLASS define instead.
 */
function addFacadeDetail(material: THREE.MeshStandardMaterial, uniforms: WindowUniforms, glass = 0) {
  material.defines = { ...material.defines, CITY_GLASS: glass.toFixed(1) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vCityPos;
        varying float vCityWall;
        varying float vCityGlow;
        varying float vCityGlass;
        varying vec2 vCityScale;
        varying float vCityTop;
        #ifdef USE_INSTANCING
          attribute vec3 aCityInfo;
        #endif`
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 cityPos = vec4(transformed, 1.0);
        vec2 citySeed = vec2(0.5);
        #ifdef USE_INSTANCING
          cityPos = instanceMatrix * cityPos;
          vCityGlow = aCityInfo.x;
          vCityGlass = aCityInfo.y;
          vCityTop = aCityInfo.z;
          citySeed = fract(sin(vec2(
            dot(instanceMatrix[3].xz, vec2(12.9898, 78.233)),
            dot(instanceMatrix[3].xz, vec2(39.346, 11.135))
          )) * 43758.5453);
        #else
          vCityGlow = 0.6;
          vCityGlass = CITY_GLASS;
          vCityTop = 1000.0;
        #endif
        // Windows per unit across, and floors per unit up (one unit is about
        // 45 m, so roughly 3.3 m floors).
        vCityScale = vec2(11.0 + 4.0 * citySeed.x, 12.5 + 2.5 * citySeed.y);
        vCityPos = (modelMatrix * cityPos).xyz;
        vCityWall = 1.0 - abs(normal.y);`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vCityPos;
        varying float vCityWall;
        varying float vCityGlow;
        varying float vCityGlass;
        varying vec2 vCityScale;
        varying float vCityTop;
        uniform vec3 uCityWindow;
        uniform float uCityGlow;`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 cityCell = vec2((vCityPos.x + vCityPos.z) * vCityScale.x, vCityPos.y * vCityScale.y);
        vec2 cityF = fract(cityCell);
        vec2 cityW = fwidth(cityCell);
        float cityFade = 1.0 - smoothstep(0.25, 0.55, max(cityW.x, cityW.y));
        float cityWall = smoothstep(0.5, 0.9, vCityWall);

        // Masonry: a punched window in the middle of each bay.
        float cityPunched = smoothstep(0.24 - cityW.x, 0.24 + cityW.x, cityF.x)
          * (1.0 - smoothstep(0.76 - cityW.x, 0.76 + cityW.x, cityF.x))
          * smoothstep(0.28 - cityW.y, 0.28 + cityW.y, cityF.y)
          * (1.0 - smoothstep(0.82 - cityW.y, 0.82 + cityW.y, cityF.y));
        // Curtain wall: glass everywhere but the mullions and the spandrels.
        float cityCurtain = smoothstep(0.04, 0.04 + 2.0 * cityW.x, cityF.x)
          * (1.0 - smoothstep(0.96 - 2.0 * cityW.x, 0.96, cityF.x))
          * smoothstep(0.16, 0.16 + 2.0 * cityW.y, cityF.y);
        float cityGlassMask = mix(cityPunched, cityCurtain, vCityGlass);
        float cityCoverage = mix(0.3, 0.72, vCityGlass);
        cityGlassMask = mix(cityCoverage, cityGlassMask, cityFade);
        // Shopfronts: a band of glass along the street on masonry buildings.
        float cityShop = (1.0 - smoothstep(0.075, 0.085, vCityPos.y)) * smoothstep(0.012, 0.02, vCityPos.y);
        cityGlassMask = mix(cityGlassMask, 0.9, cityShop * (1.0 - vCityGlass));
        // Cornice (masonry) or parapet (glass) along the top of each building.
        float cityCrown = smoothstep(vCityTop - 0.06, vCityTop - 0.045, vCityPos.y);
        cityGlassMask *= (1.0 - cityCrown) * cityWall;

        vec3 cityBase = diffuseColor.rgb;
        // Punched windows: dark interiors. Curtain wall: the building's tint.
        vec3 cityPane = mix(vec3(0.05, 0.06, 0.07), cityBase * 0.9, vCityGlass);
        diffuseColor.rgb = mix(cityBase, cityPane, cityGlassMask);
        diffuseColor.rgb *= 1.0 + cityCrown * cityWall * mix(0.12, -0.25, vCityGlass);
        // Tar and gravel roofs, a little warmer on masonry buildings.
        vec3 cityRoof = mix(vec3(0.34, 0.33, 0.32), vec3(0.42, 0.41, 0.40), vCityGlass) * (0.8 + 0.4 * cityBase.r);
        diffuseColor.rgb = mix(diffuseColor.rgb, cityRoof, 1.0 - cityWall);
        // Canyon shade near the street.
        diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(0.0, 1.8, vCityPos.y));

        float cityRough = mix(mix(0.88, 0.55, vCityGlass), mix(0.22, 0.06, vCityGlass), cityGlassMask);
        cityRough = mix(cityRough, 0.95, 1.0 - cityWall);
        float cityMetal = mix(0.0, mix(0.35, 0.92, vCityGlass), cityGlassMask);

        // About a third of the windows are lit (fewer on curtain walls, where
        // the panes are bigger), starting a little above the street.
        float cityOn = step(mix(0.66, 0.72, vCityGlass),
          fract(sin(dot(floor(cityCell), vec2(12.9898, 78.233))) * 43758.5453));
        float cityLit = mix(0.12, cityOn, cityFade) * cityGlassMask
          * smoothstep(0.4, 0.9, vCityPos.y);`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = cityRough;`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = cityMetal;`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uCityWindow * (0.7 * uCityGlow * vCityGlow * cityLit);`
      );
  };
  material.customProgramCacheKey = () => `city-facade-${glass}`;
}

/*
 * Real-world facade colours. Each building gets one material when the city is
 * built (by district and height) and keeps it in every theme; the theme's
 * light and haze do the tinting.
 */
const MATERIALS = {
  // Curtain-wall tints: blue, grey-blue, green-grey and bronze glass.
  glass: ["#8FA6BA", "#7D93A6", "#98A9A6", "#A39484"],
  stone: ["#D9CDB6", "#C9B99C", "#E2D8C6", "#BFAE90"],
  brick: ["#9C5440", "#8A4A38", "#A8634A", "#93593F"],
  brownstone: ["#6E4A38", "#7D5644"],
} as const;

type MaterialKind = keyof typeof MATERIALS;

/** How lit each material's windows are (glass towers glow the most). */
const GLOW: Record<MaterialKind, number> = { glass: 1, stone: 0.55, brick: 0.3, brownstone: 0.3 };

/** The stepped Midtown tower and the bridges: limestone and granite. */
const LANDMARK_STONE = "#D3C5AA";
/** The tapered downtown tower: blue-grey glass. */
const LANDMARK_GLASS = "#9DB1C4";
const ASPHALT = "#5E5C5A";
const SIDEWALK = "#B3ADA4";
/** Wooden rooftop water tanks. */
const WATER_TOWER = "#6A4B36";
/** Bulkheads and mechanical units on the roofs. */
const ROOFTOP_UNIT = "#9C9993";
/** Spires, masts and bridge cables. */
const STEEL = "#A7ABB0";

/* -------------------------------------------------------------------------- */
/* City                                                                       */
/* -------------------------------------------------------------------------- */

export interface CityOptions {
  colors: SceneColors;
  isMobile: boolean;
  /** Cast and receive the sun's shadows. */
  shadows?: boolean;
}

export interface City {
  group: THREE.Group;
  setColors: (colors: SceneColors) => void;
  /** 0 = windows dark, 1 = dusk. */
  setWindowGlow: (level: number) => void;
  dispose: () => void;
}

interface Building {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  y: number;
  angle: number;
  kind: MaterialKind;
  /** Picks the shade within the material. */
  shade: number;
  /** Across the rivers: fades into the haze. */
  shore: boolean;
}

export function buildCity({ colors, isMobile, shadows = false }: CityOptions): City {
  const random = createRandom(1811); // 1811: the year the Manhattan grid was laid out
  // Separate stream for materials, so the layout (and skyline) above stays
  // exactly as it was.
  const materialRandom = createRandom(1913); // 1913: the Woolworth Building
  // And another for rooftop details and tree colours.
  const detailRandom = createRandom(1931); // 1931: the Empire State Building
  const ceiling = createFlightCeiling();
  const group = new THREE.Group();
  group.name = "city";
  const buildings: Building[] = [];
  /** Top of each building, for water towers and mechanical units. */
  const rooftops: Array<{ x: number; z: number; w: number; d: number; top: number; angle: number; kind: MaterialKind }> = [];
  const disposables: Array<THREE.BufferGeometry | THREE.Material> = [];

  const footprintInside = (x: number, z: number, w: number, d: number, angle: number) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (const [u, v] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
      if (!insidePolygon(x + u * c + v * s, z - u * s + v * c, ISLAND)) return false;
    }
    return true;
  };

  const nearLandmark = (x: number, z: number) =>
    LANDMARKS.some((l) => Math.hypot(x - l.x, z - l.z) < l.clear) ||
    PENCIL_TOWERS.some((p) => Math.abs(x - p.x) < 0.6 && Math.abs(z - p.z) < 0.5);

  /** Manhattan skyline profile: tall downtown and Midtown, low villages and Harlem. */
  const manhattanHeight = (x: number, z: number) => {
    const fidi = 9 * gaussian(x, z, -1.5, 5, 4.5, 5);
    const midtown = 10.5 * gaussian(x, z, 1, -54, 7, 12);
    let base = 1.0;
    if (z < -8 && z > -32) base = 0.75; // the Villages, SoHo, Chelsea
    if (z <= -80 && z >= -124) {
      const onParkEdge = x < PARK.xMin + 0.1 || (x > PARK.xMax - 0.1 && x < 2.5);
      base = onParkEdge ? 3.2 : 1.6;
    }
    if (z < -124) base = 0.95; // Harlem and above
    const cluster = fidi + midtown;
    const h = base * (0.65 + random() * 0.7) + cluster * (0.2 + 1.1 * random() ** 2.2);
    return Math.min(h, ceiling(x, z));
  };

  /**
   * Buildings used to draw a random grey "tone" (two draws) between their
   * height and their setbacks. The draws stay, unused, so the seeded layout
   * and skyline are unchanged.
   */
  const skipLegacyTone = () => {
    random();
    random();
  };

  /** Glass and limestone towers, limestone and brick mid-rise, brick and brownstone walk-ups. */
  const pickMaterial = (h: number): MaterialKind => {
    const r = materialRandom();
    if (h > 4) return r < 0.6 ? "glass" : "stone";
    if (h > 1.6) return r < 0.5 ? "stone" : r < 0.85 ? "brick" : "glass";
    return r < 0.45 ? "brick" : r < 0.7 ? "brownstone" : "stone";
  };

  /** Adds a building, splitting tall ones into setback tiers (all in one material). */
  const addBuilding = (x: number, z: number, w: number, d: number, h: number, angle: number, shore = false) => {
    if (h < 0.15) return;
    const look = { angle, kind: pickMaterial(h), shade: materialRandom(), shore };
    if (h > 3.6 && random() < 0.75) {
      const lower = h * (0.6 + random() * 0.15);
      buildings.push({ x, z, w, d, h: lower, y: 0, ...look });
      buildings.push({ x, z, w: w * 0.72, d: d * 0.8, h: h - lower, y: lower, ...look });
      if (!shore) rooftops.push({ x, z, w: w * 0.72, d: d * 0.8, top: h, angle, kind: look.kind });
      if (h > 7 && random() < 0.35) {
        buildings.push({ x, z, w: 0.06, d: 0.06, h: h * 0.12, y: h, ...look });
      }
      return;
    }
    buildings.push({ x, z, w, d, h, y: 0, ...look });
    if (!shore) rooftops.push({ x, z, w, d, top: h, angle, kind: look.kind });
  };

  // Downtown: an older, angled street pattern south of Houston Street.
  {
    const [ox, oz] = DOWNTOWN_ORIGIN;
    const c = Math.cos(DOWNTOWN_ANGLE);
    const s = Math.sin(DOWNTOWN_ANGLE);
    for (let i = -8; i <= 8; i += 1) {
      for (let j = -12; j <= 12; j += 1) {
        const u = i * 1.5;
        const v = j * 1.1;
        const lots = random() < 0.5 ? 1 : 2;
        for (let k = 0; k < lots; k += 1) {
          const lu = u + (lots === 1 ? 0 : (k - 0.5) * 0.6);
          const w = (lots === 1 ? 1.15 : 0.55) - 0.04;
          const x = ox + lu * c + v * s;
          const z = oz - lu * s + v * c;
          if (z < -7.2 || nearLandmark(x, z)) continue;
          if (distanceToPolyline(x, z, BROADWAY) < 0.35) continue;
          if (!footprintInside(x, z, w, 0.78, DOWNTOWN_ANGLE)) continue;
          const h = manhattanHeight(x, z);
          skipLegacyTone();
          addBuilding(x, z, w, 0.78, h, DOWNTOWN_ANGLE);
        }
      }
    }
  }

  // The 1811 grid: long east–west blocks between the avenues.
  for (let zc = GRID_START_Z; zc > GRID_END_Z; zc -= STREET_PITCH) {
    for (const cx of BLOCK_COLUMNS) {
      const inPark = cx > PARK.xMin && cx < PARK.xMax && zc < PARK.zMax && zc > PARK.zMin;
      if (inPark) continue;

      const lots = 1 + Math.floor(random() * 3);
      const weights = Array.from({ length: lots }, () => 0.6 + random());
      const total = weights.reduce((a, b) => a + b, 0);
      let cursor = cx - BLOCK_WIDTH / 2;
      const splitDepth = random() < 0.4;

      weights.forEach((weight) => {
        const lw = (weight / total) * BLOCK_WIDTH;
        const lx = cursor + lw / 2;
        cursor += lw;
        const depths = splitDepth
          ? [{ z: zc - BLOCK_DEPTH / 4, d: BLOCK_DEPTH / 2 - 0.03 }, { z: zc + BLOCK_DEPTH / 4, d: BLOCK_DEPTH / 2 - 0.03 }]
          : [{ z: zc, d: BLOCK_DEPTH }];
        for (const lot of depths) {
          if (distanceToPolyline(lx, lot.z, BROADWAY) < 0.38) continue;
          if (nearLandmark(lx, lot.z)) continue;
          if (!footprintInside(lx, lot.z, lw - 0.05, lot.d, 0)) continue;
          const h = manhattanHeight(lx, lot.z);
          skipLegacyTone();
          addBuilding(lx, lot.z, lw - 0.05, lot.d, h, 0);
        }
      });
    }
  }

  // Billionaires' Row: pencil-thin towers just south of the park.
  PENCIL_TOWERS.forEach((p, i) => {
    const look = { kind: i === 1 ? "stone" : "glass", shade: (i + 1) / 4, shore: false } as const;
    buildings.push({ x: p.x, z: p.z, w: 0.42, d: 0.42, h: Math.min(p.h, ceiling(p.x, p.z)), y: 0, angle: 0, ...look });
  });

  // New Jersey and Brooklyn/Queens: low-rise shores across the rivers.
  const shoreKeep = isMobile ? 0.28 : 0.5;
  for (const side of [-1, 1] as const) {
    const edge = side < 0 ? SHORE_WEST : SHORE_EAST;
    for (let z = 40; z > -190; z -= 1.1) {
      for (let off = 0.8; off < 26; off += 1.5) {
        if (random() > shoreKeep) continue;
        const x = edge + side * off;
        const cluster =
          side < 0
            ? 5 * gaussian(x, z, -20, 2, 3.5, 5) // Jersey City
            : 3 * gaussian(x, z, 19, 4, 3, 4) + 4 * gaussian(x, z, 17.5, -55, 2.5, 4); // Downtown Brooklyn, Long Island City
        const h = 0.25 + random() * 0.6 + cluster * random() ** 1.6;
        const w = 0.9 + random() * 0.3;
        const d = 0.6 + random() * 0.2;
        random(); // the legacy tone draw (see skipLegacyTone)
        addBuilding(x, z, w, d, h, 0, true);
      }
    }
  }

  /* ---------------------------- Instanced mesh ---------------------------- */

  const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  boxGeometry.translate(0, 0.5, 0);
  const windowUniforms: WindowUniforms = {
    uCityWindow: { value: new THREE.Color(colors.windows) },
    uCityGlow: { value: 0.4 },
  };
  const buildingMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.86, metalness: 0.02 });
  addFacadeDetail(buildingMat, windowUniforms);
  boxGeometry.setAttribute(
    "aCityInfo",
    new THREE.InstancedBufferAttribute(
      Float32Array.from(buildings.flatMap((b) => [
        (b.shore ? 0.35 : 1) * GLOW[b.kind] * (0.6 + 0.4 * b.shade),
        b.kind === "glass" ? 1 : 0,
        b.y + b.h,
      ])),
      3
    )
  );
  const city = new THREE.InstancedMesh(boxGeometry, buildingMat, buildings.length);
  city.frustumCulled = false;
  city.castShadow = shadows;
  city.receiveShadow = shadows;

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  buildings.forEach((b, i) => {
    position.set(b.x, b.y, b.z);
    quaternion.setFromAxisAngle(up, b.angle);
    scale.set(b.w, b.h, b.d);
    city.setMatrixAt(i, matrix.compose(position, quaternion, scale));
  });
  group.add(city);
  disposables.push(boxGeometry, buildingMat);

  /* ------------------------------ Landmarks ------------------------------- */

  const landmarkMat = new THREE.MeshStandardMaterial({ color: LANDMARK_STONE, roughness: 0.7, metalness: 0.05 });
  addFacadeDetail(landmarkMat, windowUniforms, 0);
  const landmarkGlassMat = new THREE.MeshStandardMaterial({ color: LANDMARK_GLASS, roughness: 0.2, metalness: 0.6 });
  addFacadeDetail(landmarkGlassMat, windowUniforms, 1);
  const steelMat = new THREE.MeshStandardMaterial({ color: STEEL, roughness: 0.35, metalness: 0.7 });
  disposables.push(landmarkMat, landmarkGlassMat, steelMat);

  const addMesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    group.add(mesh);
    disposables.push(geometry);
    return mesh;
  };

  // Tapered downtown tower: a square frustum with a spire.
  {
    const { x, z } = LANDMARKS[0];
    const h = Math.min(11.5, ceiling(x, z));
    const shaft = new THREE.CylinderGeometry(0.42, 0.85, h, 4, 1);
    shaft.rotateY(Math.PI / 4);
    shaft.translate(0, h / 2, 0);
    addMesh(shaft, landmarkGlassMat, x, 0, z);
    addMesh(new THREE.CylinderGeometry(0.025, 0.04, 2.2, 6).translate(0, 1.1, 0), steelMat, x, h, z);
  }

  // Stepped Midtown tower: wedding-cake setbacks and a spire.
  {
    const { x, z } = LANDMARKS[1];
    const tiers: Array<[number, number, number]> = [
      [1.3, 0.62, 1.4],
      [0.95, 0.55, 6.2],
      [0.66, 0.42, 1.2],
      [0.42, 0.32, 0.8],
    ];
    let y = 0;
    for (const [w, d, h] of tiers) {
      addMesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), landmarkMat, x, y, z);
      y += h;
    }
    addMesh(new THREE.CylinderGeometry(0.03, 0.09, 1.6, 8).translate(0, 0.8, 0), steelMat, x, y, z);
  }

  /* ---------------------------- Ground & water ---------------------------- */

  const landMat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
  const sidewalkMat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const parkMat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const waterMat = new THREE.MeshStandardMaterial({ roughness: 0.1, metalness: 0 });
  addWaterDetail(waterMat);
  disposables.push(landMat, sidewalkMat, parkMat, waterMat);

  const islandShape = new THREE.Shape(ISLAND.map(([x, z]) => new THREE.Vector2(x, -z)));
  const island = addMesh(new THREE.ShapeGeometry(islandShape).rotateX(-Math.PI / 2), landMat, 0, 0.02, 0);
  island.name = "manhattan";

  const shoreGeometry = new THREE.PlaneGeometry(60, 260).rotateX(-Math.PI / 2);
  addMesh(shoreGeometry, landMat, SHORE_WEST - 30, 0.02, -75);
  addMesh(shoreGeometry.clone(), landMat, SHORE_EAST + 30, 0.02, -75);

  const parkW = PARK.xMax - PARK.xMin;
  const parkD = PARK.zMax - PARK.zMin;
  addMesh(
    new THREE.PlaneGeometry(parkW, parkD).rotateX(-Math.PI / 2),
    parkMat,
    (PARK.xMin + PARK.xMax) / 2,
    0.03,
    (PARK.zMin + PARK.zMax) / 2
  );
  const reservoir = addMesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), waterMat, RESERVOIR.x, 0.04, RESERVOIR.z);
  reservoir.scale.set(RESERVOIR.rx, 1, RESERVOIR.rz);
  reservoir.castShadow = false;

  // Sidewalks: a kerb-high slab under every block, so the asphalt between
  // reads as streets and avenues. Broadway stays open.
  {
    const slabs: Array<{ x: number; z: number; w: number; d: number; angle: number }> = [];
    const consider = (x: number, z: number, w: number, d: number, angle: number) => {
      if (distanceToPolyline(x, z, BROADWAY) < 0.55) return;
      if (!footprintInside(x, z, w * 0.7, d * 0.7, angle)) return;
      slabs.push({ x, z, w, d, angle });
    };
    const [ox, oz] = DOWNTOWN_ORIGIN;
    const c = Math.cos(DOWNTOWN_ANGLE);
    const sn = Math.sin(DOWNTOWN_ANGLE);
    for (let i = -8; i <= 8; i += 1) {
      for (let j = -12; j <= 12; j += 1) {
        const x = ox + i * 1.5 * c + j * 1.1 * sn;
        const z = oz - i * 1.5 * sn + j * 1.1 * c;
        if (z >= -7.2) consider(x, z, 1.3, 0.92, DOWNTOWN_ANGLE);
      }
    }
    for (let zc = GRID_START_Z; zc > GRID_END_Z; zc -= STREET_PITCH) {
      for (const cx of BLOCK_COLUMNS) {
        const inPark = cx > PARK.xMin && cx < PARK.xMax && zc < PARK.zMax && zc > PARK.zMin;
        if (!inPark) consider(cx, zc, BLOCK_WIDTH + 0.12, BLOCK_DEPTH + 0.1, 0);
      }
    }
    const slabGeometry = new THREE.BoxGeometry(1, 0.04, 1).translate(0, 0.04, 0);
    const sidewalks = new THREE.InstancedMesh(slabGeometry, sidewalkMat, slabs.length);
    const slabMatrix = new THREE.Matrix4();
    slabs.forEach((slab, i) => {
      sidewalks.setMatrixAt(
        i,
        slabMatrix.compose(
          new THREE.Vector3(slab.x, 0, slab.z),
          new THREE.Quaternion().setFromAxisAngle(up, slab.angle),
          new THREE.Vector3(slab.w, 1, slab.d)
        )
      );
    });
    sidewalks.receiveShadow = shadows;
    group.add(sidewalks);
    disposables.push(slabGeometry);
  }

  // Rooftops: wooden water tanks on the older masonry buildings, and
  // bulkheads and mechanical units on most others.
  const rooftopMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05 });
  disposables.push(rooftopMat);
  {
    const tank = mergeGeometries([
      new THREE.CylinderGeometry(0.022, 0.022, 0.05, 6).translate(0, 0.025, 0), // stand
      new THREE.CylinderGeometry(0.05, 0.05, 0.08, 10).translate(0, 0.09, 0), // tank
      new THREE.ConeGeometry(0.056, 0.04, 10).translate(0, 0.15, 0), // conical roof
    ]);
    const unit = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    type Item = { x: number; z: number; y: number; sx: number; sy: number; sz: number; angle: number };
    const tanks: Item[] = [];
    const units: Item[] = [];
    const place = (r: (typeof rooftops)[number], spread: number) => {
      const u = (detailRandom() - 0.5) * r.w * spread;
      const v = (detailRandom() - 0.5) * r.d * spread;
      const c = Math.cos(r.angle);
      const sn = Math.sin(r.angle);
      return { x: r.x + u * c + v * sn, z: r.z - u * sn + v * c };
    };
    for (const r of rooftops) {
      if (r.w < 0.2) continue;
      if (r.kind !== "glass" && r.top > 0.5 && r.top < 3.4 && detailRandom() < 0.32) {
        const s = 0.85 + detailRandom() * 0.5;
        tanks.push({ ...place(r, 0.5), y: r.top, sx: s, sy: s, sz: s, angle: r.angle + detailRandom() });
      }
      const count = r.top > 3 ? 2 : detailRandom() < 0.5 ? 1 : 0;
      for (let k = 0; k < count; k += 1) {
        units.push({
          ...place(r, 0.45),
          y: r.top,
          sx: r.w * (0.18 + detailRandom() * 0.25),
          sy: 0.05 + detailRandom() * 0.09,
          sz: r.d * (0.18 + detailRandom() * 0.3),
          angle: r.angle,
        });
      }
    }
    const instance = (geometry: THREE.BufferGeometry, items: Item[], color: string) => {
      const mesh = new THREE.InstancedMesh(geometry, rooftopMat, items.length);
      const m = new THREE.Matrix4();
      const tone = new THREE.Color();
      items.forEach((item, i) => {
        mesh.setMatrixAt(
          i,
          m.compose(
            new THREE.Vector3(item.x, item.y, item.z),
            new THREE.Quaternion().setFromAxisAngle(up, item.angle),
            new THREE.Vector3(item.sx, item.sy, item.sz)
          )
        );
        mesh.setColorAt(i, tone.set(color).multiplyScalar(0.85 + detailRandom() * 0.3));
      });
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      group.add(mesh);
      disposables.push(geometry);
    };
    instance(tank, tanks, WATER_TOWER);
    instance(unit, units, ROOFTOP_UNIT);
  }

  // Trees: low faceted canopies across the park, clear of the reservoir and the Great Lawn.
  const treeGeometry = new THREE.IcosahedronGeometry(0.2, 0);
  const treeMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, flatShading: true });
  const treeCount = isMobile ? 420 : 900;
  const trees = new THREE.InstancedMesh(treeGeometry, treeMat, treeCount);
  let planted = 0;
  for (let attempt = 0; attempt < treeCount * 4 && planted < treeCount; attempt += 1) {
    const x = PARK.xMin + 0.2 + random() * (parkW - 0.4);
    const z = PARK.zMin + 0.2 + random() * (parkD - 0.4);
    const inReservoir = ((x - RESERVOIR.x) / (RESERVOIR.rx + 0.3)) ** 2 + ((z - RESERVOIR.z) / (RESERVOIR.rz + 0.3)) ** 2 < 1;
    const onLawn = Math.abs(x - RESERVOIR.x) < 1.5 && Math.abs(z - (RESERVOIR.z + 7.5)) < 2.6;
    if (inReservoir || onLawn) continue;
    const s = 0.7 + random() * 0.8;
    position.set(x, 0.14 * s, z);
    quaternion.setFromAxisAngle(up, random() * Math.PI);
    scale.set(s, s * 0.8, s);
    trees.setMatrixAt(planted, matrix.compose(position, quaternion, scale));
    planted += 1;
  }
  trees.count = planted;
  trees.castShadow = shadows;
  trees.receiveShadow = shadows;
  // Each tree a slightly different green (separate stream: placement is unchanged).
  const treeShades = Array.from({ length: planted }, () => [0.78 + detailRandom() * 0.4, detailRandom()] as const);
  group.add(trees);
  disposables.push(treeGeometry, treeMat);

  /* ------------------------------- Bridges -------------------------------- */

  const cableMat = new THREE.LineBasicMaterial({ color: STEEL, transparent: true, opacity: 0.8 });
  disposables.push(cableMat);

  const addBridge = (fromX: number, toX: number, z: number, towerH: number, inset: number, deckY: number) => {
    const xa = Math.min(fromX, toX);
    const xb = Math.max(fromX, toX);
    const span = xb - xa;
    addMesh(new THREE.BoxGeometry(span, 0.07, 0.42), landmarkMat, (xa + xb) / 2, deckY, z);
    const towers = [xa + inset, xb - inset];
    for (const tx of towers) {
      addMesh(new THREE.BoxGeometry(0.2, towerH, 0.5).translate(0, towerH / 2, 0), landmarkMat, tx, 0, z);
    }
    const points: THREE.Vector3[] = [];
    for (const side of [-0.18, 0.18]) {
      const path: THREE.Vector3[] = [new THREE.Vector3(xa, deckY, z + side), new THREE.Vector3(towers[0], towerH, z + side)];
      const steps = 16;
      for (let i = 1; i < steps; i += 1) {
        const t = i / steps;
        const sag = 1 - 4 * (t - 0.5) ** 2;
        path.push(new THREE.Vector3(towers[0] + (towers[1] - towers[0]) * t, towerH - (towerH - deckY - 0.2) * sag, z + side));
      }
      path.push(new THREE.Vector3(towers[1], towerH, z + side), new THREE.Vector3(xb, deckY, z + side));
      for (let i = 0; i < path.length - 1; i += 1) points.push(path[i], path[i + 1]);
    }
    const cables = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), cableMat);
    group.add(cables);
    disposables.push(cables.geometry);
  };

  addBridge(9.1, SHORE_EAST + 0.6, 3, 2.8, 1.6, 0.9); // across the East River, downtown
  addBridge(-5.7, SHORE_WEST - 0.6, -148, 4.2, 1.3, 1.4); // across the Hudson, uptown

  /* -------------------------------- Colour -------------------------------- */

  const paper = new THREE.Color();
  const haze = new THREE.Color();
  const tint = new THREE.Color();

  function setColors(palette: SceneColors) {
    paper.set(palette.paper);
    haze.set(palette.background);
    buildings.forEach((b, i) => {
      const shades = MATERIALS[b.kind];
      tint.set(shades[Math.floor(b.shade * shades.length) % shades.length]);
      // A touch of the theme's paper ties the materials to the palette; the
      // far shores fade into the haze.
      tint.lerp(paper, 0.05);
      if (b.shore) tint.lerp(haze, 0.35);
      city.setColorAt(i, tint);
    });
    if (city.instanceColor) city.instanceColor.needsUpdate = true;

    landmarkMat.color.set(LANDMARK_STONE).lerp(paper, 0.05);
    landmarkGlassMat.color.set(LANDMARK_GLASS);
    landMat.color.set(ASPHALT).lerp(paper, 0.05);
    sidewalkMat.color.set(SIDEWALK).lerp(paper, 0.08);
    parkMat.color.set(palette.park);
    const foliage = new THREE.Color(palette.foliage);
    const autumn = new THREE.Color(palette.foliage).lerp(new THREE.Color("#8A7A3C"), 0.45);
    treeShades.forEach(([shade, hue], i) => {
      trees.setColorAt(i, tint.copy(foliage).lerp(autumn, hue * 0.6).multiplyScalar(shade));
    });
    if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
    waterMat.color.set(palette.water);
    windowUniforms.uCityWindow.value.set(palette.windows);
  }

  function setWindowGlow(level: number) {
    windowUniforms.uCityGlow.value = level;
  }

  setColors(colors);

  return {
    group,
    setColors,
    setWindowGlow,
    dispose() {
      disposables.forEach((item) => item.dispose());
      city.dispose();
      trees.dispose();
    },
  };
}
