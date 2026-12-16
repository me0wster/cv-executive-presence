import * as THREE from "three";
import type { SceneColors } from "@/lib/theme/themes";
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
 * Faint window grid, ground-level darkening and lit windows, in world space.
 * Instanced buildings carry a per-building `aCityGlow` (how lit it is); the
 * overall level (`uCityGlow`) rises as the visitor scrolls towards dusk.
 */
function addFacadeDetail(material: THREE.MeshStandardMaterial, uniforms: WindowUniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vCityPos;
        varying float vCityWall;
        varying float vCityGlow;
        #ifdef USE_INSTANCING
          attribute float aCityGlow;
        #endif`
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 cityPos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cityPos = instanceMatrix * cityPos;
          vCityGlow = aCityGlow;
        #else
          vCityGlow = 0.5;
        #endif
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
        uniform vec3 uCityWindow;
        uniform float uCityGlow;`
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec2 cityCell = vec2((vCityPos.x + vCityPos.z) * 5.0, vCityPos.y * 5.0);
        vec2 cityF = fract(cityCell);
        vec2 cityW = fwidth(cityCell);
        float cityWin = smoothstep(0.22 - cityW.x, 0.22 + cityW.x, cityF.x)
          * (1.0 - smoothstep(0.78 - cityW.x, 0.78 + cityW.x, cityF.x))
          * smoothstep(0.3 - cityW.y, 0.3 + cityW.y, cityF.y)
          * (1.0 - smoothstep(0.8 - cityW.y, 0.8 + cityW.y, cityF.y));
        float cityFade = 1.0 - smoothstep(0.25, 0.55, max(cityW.x, cityW.y));
        diffuseColor.rgb *= 1.0 - 0.13 * cityWin * cityFade * vCityWall;
        diffuseColor.rgb *= mix(0.8, 1.0, smoothstep(0.0, 2.5, vCityPos.y));
        // About a third of the windows are lit. Far away, where the grid
        // fades out, use their average so towers keep a soft glow.
        vec2 cityId = floor(cityCell);
        float cityOn = step(0.66, fract(sin(dot(cityId, vec2(12.9898, 78.233))) * 43758.5453));
        float cityLit = mix(0.1, cityOn * cityWin, cityFade) * vCityWall
          * smoothstep(0.4, 0.9, vCityPos.y);`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uCityWindow * (uCityGlow * vCityGlow * cityLit);`
      );
  };
  material.customProgramCacheKey = () => "city-facade";
}

/*
 * Real-world facade colours. Each building gets one material when the city is
 * built (by district and height) and keeps it in every theme; the theme's
 * light and haze do the tinting.
 */
const MATERIALS = {
  glass: ["#7F9DBB", "#93AECB", "#6788AA", "#A6BDD3"],
  stone: ["#E9DDC8", "#D8C6A6", "#F0E7D8", "#CDB892"],
  brick: ["#B35F43", "#9A4F3B", "#C0744F", "#A8654A"],
  brownstone: ["#80543F", "#916450"],
} as const;

type MaterialKind = keyof typeof MATERIALS;

/** How lit each material's windows are (glass towers glow the most). */
const GLOW: Record<MaterialKind, number> = { glass: 1, stone: 0.55, brick: 0.3, brownstone: 0.3 };

/** Landmarks, bridges: limestone. */
const LANDMARK_STONE = "#D9CBB0";

/* -------------------------------------------------------------------------- */
/* City                                                                       */
/* -------------------------------------------------------------------------- */

export interface CityOptions {
  colors: SceneColors;
  isMobile: boolean;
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

export function buildCity({ colors, isMobile }: CityOptions): City {
  const random = createRandom(1811); // 1811: the year the Manhattan grid was laid out
  // Separate stream for materials, so the layout (and skyline) above stays
  // exactly as it was.
  const materialRandom = createRandom(1913); // 1913: the Woolworth Building
  const ceiling = createFlightCeiling();
  const group = new THREE.Group();
  group.name = "city";
  const buildings: Building[] = [];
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
      if (h > 7 && random() < 0.35) {
        buildings.push({ x, z, w: 0.06, d: 0.06, h: h * 0.12, y: h, ...look });
      }
      return;
    }
    buildings.push({ x, z, w, d, h, y: 0, ...look });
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
    "aCityGlow",
    new THREE.InstancedBufferAttribute(
      Float32Array.from(buildings, (b) => (b.shore ? 0.35 : 1) * GLOW[b.kind] * (0.6 + 0.4 * b.shade)),
      1
    )
  );
  const city = new THREE.InstancedMesh(boxGeometry, buildingMat, buildings.length);
  city.frustumCulled = false;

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
  addFacadeDetail(landmarkMat, windowUniforms);
  const accentMat = new THREE.MeshStandardMaterial({ color: colors.accent, roughness: 0.4, metalness: 0.2 });
  disposables.push(landmarkMat, accentMat);

  const addMesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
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
    addMesh(shaft, landmarkMat, x, 0, z);
    addMesh(new THREE.CylinderGeometry(0.025, 0.04, 2.2, 6).translate(0, 1.1, 0), accentMat, x, h, z);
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
    addMesh(new THREE.CylinderGeometry(0.03, 0.09, 1.6, 8).translate(0, 0.8, 0), accentMat, x, y, z);
  }

  /* ---------------------------- Ground & water ---------------------------- */

  const landMat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  const parkMat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const waterMat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.05 });
  disposables.push(landMat, parkMat, waterMat);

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

  // Trees: low faceted canopies across the park, clear of the reservoir and the Great Lawn.
  const treeGeometry = new THREE.IcosahedronGeometry(0.2, 0);
  const treeMat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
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
  group.add(trees);
  disposables.push(treeGeometry, treeMat);

  /* ------------------------------- Bridges -------------------------------- */

  const cableMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.7 });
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
      tint.lerp(paper, 0.1);
      if (b.shore) tint.lerp(haze, 0.45);
      city.setColorAt(i, tint);
    });
    if (city.instanceColor) city.instanceColor.needsUpdate = true;

    landmarkMat.color.set(LANDMARK_STONE).lerp(paper, 0.1);
    accentMat.color.set(palette.accent);
    cableMat.color.set(palette.accent);
    landMat.color.set(palette.floor).lerp(paper, 0.4);
    parkMat.color.set(palette.park);
    treeMat.color.set(palette.foliage);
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
