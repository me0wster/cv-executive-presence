import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SceneColors } from "@/lib/theme/themes";
import { buildBlock, createRoofMaterial, createWallQuad, GLASS_FLAG, GLOW } from "@/lib/world/scene/buildings";
import { KINDS, METRES_PER_UNIT, type CityData, type Outline } from "@/lib/world/scene/city-data";
import { createDetail, gradedSizes, shuffled } from "@/lib/world/scene/detail";
import {
  applyWorldEffects,
  createShadowMaterial,
  type RiseMode,
  type WorldUniforms,
} from "@/lib/world/scene/effects";
import { createFacadeMaterial, createWallShadowMaterial, type WindowUniforms } from "@/lib/world/scene/facade";
import { buildLandmarks } from "@/lib/world/scene/landmarks";
import { createRandom } from "@/lib/world/scene/random";
import { createBoat, createCar, createWake, placeBoats, placeCars, type Placement } from "@/lib/world/scene/traffic";
import { createWaterMaterial } from "@/lib/world/scene/water";
import { flightCurve } from "@/lib/world/camera-rig";
import { worldChapters } from "@/lib/world/chapters";

/*
 * Manhattan as it is: about 50,000 real buildings around the real shoreline,
 * from the data built by scripts/build-city-data.mjs. This file turns that
 * data into meshes and adds what the data doesn't have (rooftop tanks and
 * machinery, the shapes of trees, traffic).
 *
 * Buildings near the flight path have their real outline (buildings.ts);
 * distant ones, spires and pitched roofs are instanced boxes. Everything is cut
 * into blocks from south to north, so what is off screen is skipped.
 */

/** Length of one block of instances along the island. */
const BLOCK = 40;
/** Shorter on phones, which draw less of the far ones (detail.ts). */
const MOBILE_BLOCK = 20;
/** Buildings are drawn before the ground, so what they hide is never shaded. */
const BUILDINGS_FIRST = -3;
/** On phones, trees beyond this are drawn with a plainer crown. */
const PLAIN_TREES = 45;
/** Heights of the flat ground layers, lowest first. */
const LAYER = { land: 0.03, park: 0.042, street: 0.052, water: 0.062 };

/** Real-world colours that stay the same in every theme; its light and haze do the tinting. */
const LANDMARK_STONE = "#CFC3AC";
const LANDMARK_GLASS = "#8FA9C0";
const GRANITE = "#A89B88";
const COPPER = "#86AE9C";
const STEEL = "#A7ABB0";
const ASPHALT = "#4A4948";
const SIDEWALK = "#8F8B84";
const SHORE_LAND = "#7C7871";
const WATER_TANK = "#6A4B36";
const ROOFTOP_UNIT = "#9C9993";
/** Autumn, mixed into the theme's foliage. */
const AUTUMN = ["#B08C48", "#9E6A35", "#BCA05C", "#87803F"];

/** Lets the page breathe during the build: a long task would freeze it. */
export const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * The camera's flight path, desktop and mobile. Narrow screens also sit up to
 * 8.2 units further back than this (see fitAspect in camera-rig.ts).
 */
function createFlightPath() {
  const buckets = new Map<number, THREE.Vector3[]>();
  const paths = [
    worldChapters.map((c) => c.camera.position),
    worldChapters.map((c) => (c.camera.mobile ?? c.camera).position),
  ];
  for (const points of paths) {
    for (const p of flightCurve(points).getSpacedPoints(900)) {
      const key = Math.round(p.z);
      const list = buckets.get(key) ?? [];
      list.push(p);
      buckets.set(key, list);
    }
  }
  return {
    /** Height limit that keeps the camera from ever flying through a tower. */
    ceiling(x: number, z: number) {
      let limit = Infinity;
      const key = Math.round(z);
      for (let k = key - 2; k <= key + 2; k += 1) {
        for (const p of buckets.get(k) ?? []) {
          if (Math.abs(p.x - x) < 2 && Math.abs(p.z - z) < 2) limit = Math.min(limit, p.y - 1.4);
        }
      }
      return limit;
    },
    /** Sideways distance to the path (Infinity beyond its ends). */
    distance(x: number, z: number) {
      let best = Infinity;
      for (const p of buckets.get(Math.round(z)) ?? []) best = Math.min(best, Math.abs(p.x - x));
      return best;
    },
  };
}

interface CityOptions {
  data: CityData;
  colors: SceneColors;
  uniforms: WorldUniforms;
  isMobile: boolean;
  /** Cast and receive the sun's shadows. */
  shadows: boolean;
}

export interface City {
  group: THREE.Group;
  setColors: (colors: SceneColors) => void;
  /** 0 = windows dark, 1 = dusk. */
  setWindowGlow: (level: number) => void;
  /** Phones only: leaves out what is too small to see from the camera. */
  setDetail: (camera: THREE.Vector3, quality: number) => void;
  dispose: () => void;
}

const UP = new THREE.Vector3(0, 1, 0);

/** Whether a point is on a building's roof (and not over a courtyard). */
function insidePrism({ firstRing, firstPoint, x, z }: CityData["prisms"], i: number, px: number, pz: number) {
  let hit = false;
  for (let r = firstRing[i]; r < firstRing[i + 1]; r += 1) {
    for (let p = firstPoint[r], q = firstPoint[r + 1] - 1; p < firstPoint[r + 1]; q = p, p += 1) {
      if (z[p] > pz !== z[q] > pz && px < ((x[q] - x[p]) * (pz - z[p])) / (z[q] - z[p]) + x[p]) hit = !hit;
    }
  }
  return hit;
}

/**
 * A crown standing on its origin, so it grows from the ground: several clumps
 * close up, a single one further off.
 */
function createCanopy(shape: "round" | "simple" | "plain") {
  const clump = (radius: number, x: number, y: number, z: number) => {
    const sphere = shape === "plain" ? new THREE.OctahedronGeometry(radius, 0) : new THREE.IcosahedronGeometry(radius, 0);
    const at = sphere.getAttribute("position");
    const normal = sphere.getAttribute("normal");
    // Rounded shading, on few triangles.
    for (let i = 0; i < at.count; i += 1) normal.setXYZ(i, at.getX(i) / radius, at.getY(i) / radius, at.getZ(i) / radius);
    return sphere.rotateY(x * 40).translate(x, y, z);
  };
  if (shape === "simple") return clump(0.15, 0, 0.14, 0);
  // Fewer sides hold less, so a little wider.
  if (shape === "plain") return clump(0.18, 0, 0.14, 0);
  return mergeGeometries([
    clump(0.105, 0.01, 0.19, 0),
    clump(0.085, 0.085, 0.13, 0.03),
    clump(0.09, -0.07, 0.14, 0.05),
    clump(0.08, -0.01, 0.12, -0.09),
    clump(0.07, 0.02, 0.1, 0.1),
  ]);
}

const DETAIL_NOISE = /* glsl */ `
  float detailHash(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float detailNoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    vec2 e = vec2(0.0, 1.0);
    return mix(
      mix(mix(detailHash(i), detailHash(i + e.yxx), f.x), mix(detailHash(i + e.xyx), detailHash(i + e.yyx), f.x), f.y),
      mix(mix(detailHash(i + e.xxy), detailHash(i + e.yxy), f.x), mix(detailHash(i + e.xyy), detailHash(i + e.yyy), f.x), f.y),
      f.z
    );
  }
`;

/** Crowns of leaves: clumps with dark gaps between them, darker underneath. */
function createTreeMaterial(uniforms: WorldUniforms) {
  return applyWorldEffects(new THREE.MeshStandardMaterial({ roughness: 1 }), {
    uniforms,
    rise: "up",
    key: "tree",
    extend(shader) {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vCrown;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCrown = position.y / 0.3;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying float vCrown;\n${DETAIL_NOISE}`)
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          float leafNear = 1.0 - smoothstep(0.6, 2.2, length(fwidth(worldPoint)) * 24.0);
          float leaves = mix(0.5, detailNoise(worldPoint * 22.0) * 0.6 + detailNoise(worldPoint * 60.0) * 0.4, leafNear);
          diffuseColor.rgb *= (0.25 + 1.5 * leaves) * mix(0.35, 1.05, smoothstep(0.1, 0.85, vCrown));`
        )
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
          normal = normalize(normal + (vec3(detailNoise(worldPoint * 41.0), detailNoise(worldPoint * 43.0 + 9.0), 0.5) - 0.5) * 2.2 * leafNear);`
        );
    },
  });
}

/** Asphalt over the photograph's streets, sharper than it is: lanes and crossings. */
function createStreetMaterial(uniforms: WorldUniforms) {
  const metre = (1 / METRES_PER_UNIT).toFixed(5);
  return applyWorldEffects(new THREE.MeshStandardMaterial({ color: ASPHALT, roughness: 0.92 }), {
    uniforms,
    rise: "along",
    key: "street",
    extend(shader) {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec4 vStreet;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          {
            // Metres along and across, then the street's length and width.
            vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)) / ${metre};
            vStreet = vec4((position.xz + 0.5) * size, size);
          }`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec4 vStreet;")
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          {
            vec3 photo = aerialAt(worldPoint.xz, 0.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, photo, 0.45), uAerial);
            vec2 px = fwidth(vStreet.xy);
            float ends = min(vStreet.x, vStreet.z - vStreet.x) - vStreet.w * 0.4;
            // Dashed lines every 3.3 m.
            float lanes = max(2.0, floor(vStreet.w / 3.3));
            float lane = abs(fract(vStreet.y / vStreet.w * lanes + 0.5) - 0.5) * vStreet.w / lanes;
            float inner = step(vStreet.w / lanes * 0.5, vStreet.y) * step(vStreet.y, vStreet.w - vStreet.w / lanes * 0.5);
            float dash = smoothstep(0.55 + px.x * 0.1, 0.55 - px.x * 0.1, abs(fract(vStreet.x / 9.0) - 0.5) * 2.0);
            float line = clamp((0.09 + px.y * 0.5 - lane) / max(px.y, 0.01), 0.0, 1.0) * min(1.0, 0.18 / max(px.y, 0.01)) * dash * inner * step(6.0, ends);
            // Crossings: bars along the street, near each end of the block.
            float bars = mix(0.5, smoothstep(0.3 - px.y * 0.4, 0.3 + px.y * 0.4, abs(fract(vStreet.y / 1.3) - 0.5)), 1.0 - smoothstep(0.4, 1.0, px.y / 1.3));
            float crossing = bars * step(1.0, ends) * step(ends, 4.6) * step(24.0, vStreet.z);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.71, 0.68), clamp(line + crossing, 0.0, 1.0) * 0.75);
          }`
        );
    },
  });
}

export async function buildCity({ data, colors, uniforms, isMobile, shadows }: CityOptions): Promise<City> {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(item: T) => {
    disposables.push(item);
    return item;
  };
  const flight = createFlightPath();
  const detail = createDetail();
  const block = isMobile ? MOBILE_BLOCK : BLOCK;
  const random = createRandom(1811); // 1811: the year the Manhattan grid was laid out
  const surface = (parameters: THREE.MeshStandardMaterialParameters, key = "surface", rise: RiseMode = "none") =>
    keep(applyWorldEffects(new THREE.MeshStandardMaterial(parameters), { uniforms, rise, key }));

  const shadowOfBoxes = keep(createShadowMaterial(true));
  const shadowOfWalls = keep(createWallShadowMaterial());

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();
  const compose = (x: number, y: number, z: number, turn: number, sx: number, sy: number, sz: number) =>
    matrix.compose(position.set(x, y, z), quaternion.setFromAxisAngle(UP, turn), scale.set(sx, sy, sz));

  /** Groups items by block along the island. */
  const byBlock = (z: ArrayLike<number>, use: (i: number) => boolean) => {
    const blocks = new Map<number, number[]>();
    for (let i = 0; i < z.length; i += 1) {
      if (!use(i)) continue;
      const key = Math.floor(z[i] / block);
      const list = blocks.get(key);
      if (list) list.push(i);
      else blocks.set(key, [i]);
    }
    return [...blocks.values()];
  };
  /** Thins an instanced mesh with distance. Its items must be largest first. */
  const thin = (mesh: THREE.InstancedMesh, sizes: ArrayLike<number>, onShow?: (distance: number) => void) => {
    if (!isMobile) return;
    mesh.computeBoundingBox();
    detail.add({
      bounds: mesh.boundingBox!,
      sizes,
      show: (count, distance) => {
        mesh.count = count;
        onShow?.(distance);
      },
    });
  };

  /* ------------------------------ Buildings ------------------------------- */

  await nextTask();
  const { boxes, prisms } = data;
  const windows: WindowUniforms & { uCityPaper: { value: THREE.Color } } = {
    uCityPaper: { value: new THREE.Color(colors.paper) },
    uCityWindow: { value: new THREE.Color(colors.windows) },
    uCityGlow: { value: 0.4 },
  };
  const palette = data.palette.map(([r, g, b]) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace));

  // Real outlines. `sites` keeps what rooftops need to know about each.
  const middles = { x: new Float32Array(prisms.count), z: new Float32Array(prisms.count), size: new Float32Array(prisms.count) };
  const prismTops = new Float32Array(prisms.count);
  for (let i = 0; i < prisms.count; i += 1) {
    const start = prisms.firstPoint[prisms.firstRing[i]];
    const end = prisms.firstPoint[prisms.firstRing[i] + 1];
    let [cx, cz, area] = [0, 0, 0];
    for (let p = start, q = end - 1; p < end; q = p, p += 1) {
      cx += prisms.x[p] / (end - start);
      cz += prisms.z[p] / (end - start);
      area += (prisms.x[q] * prisms.z[p] - prisms.x[p] * prisms.z[q]) / 2;
    }
    middles.x[i] = cx;
    middles.z[i] = cz;
    middles.size[i] = Math.abs(area);
    prismTops[i] = Math.min(prisms.top[i], flight.ceiling(cx, cz));
  }
  await nextTask();
  {
    const wallMat = keep(createFacadeMaterial(uniforms, windows, { form: "walls" }));
    const roofMat = keep(createRoofMaterial(uniforms));
    const quad = keep(createWallQuad());
    // Phones skip small buildings, except near the flight path.
    const drawn = (i: number) =>
      prismTops[i] > prisms.bottom[i] + 0.02 &&
      (!isMobile || middles.size[i] > 0.16 || prismTops[i] > 1 || flight.distance(middles.x[i], middles.z[i]) < 13);
    const size = (i: number) => Math.max(prismTops[i], Math.sqrt(middles.size[i]) * 0.35);
    for (const items of byBlock(middles.z, drawn)) {
      if (isMobile) items.sort((a, b) => size(b) - size(a));
      const { walls, roofs, show } = buildBlock(prisms, items, prismTops, LAYER.land, quad, (i) => {
        const kind = KINDS[prisms.kind[i]];
        const seed = prisms.seed[i] / 255;
        const shade = 0.86 + ((seed * 7.7) % 1) * 0.26; // neighbours of the same material differ a little
        const [r, g, b] = data.palette[prisms.colour[i]];
        return {
          colour: [Math.min(255, r * shade), Math.min(255, g * shade), Math.min(255, b * shade)],
          seed,
          glow: GLOW[kind],
          glass: GLASS_FLAG[kind],
        };
      });
      for (const [geometry, material] of [[walls, wallMat], [roofs, roofMat]] as const) {
        const mesh = new THREE.Mesh(keep(geometry), material);
        mesh.castShadow = shadows;
        mesh.receiveShadow = shadows;
        if (geometry === walls) mesh.customDepthMaterial = shadowOfWalls;
        mesh.renderOrder = BUILDINGS_FIRST;
        group.add(mesh);
      }
      if (isMobile) detail.add({ bounds: walls.boundingBox!, sizes: items.map(size), show });
      await nextTask();
    }
  }

  // Boxes.
  const facade = keep(createFacadeMaterial(uniforms, windows, { form: "boxes" }));
  const unitBox = keep(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));

  const tops = new Float32Array(boxes.count);
  for (let i = 0; i < boxes.count; i += 1) {
    tops[i] = boxes.shore[i] ? boxes.top[i] : Math.min(boxes.top[i], flight.ceiling(boxes.x[i], boxes.z[i]));
  }
  // Phones skip small buildings, except near the flight path.
  const drawn = (i: number) =>
    tops[i] > boxes.bottom[i] + 0.02 &&
    (!isMobile ||
      boxes.w[i] * boxes.d[i] > (boxes.shore[i] ? 0.3 : 0.1) ||
      tops[i] > 0.9 ||
      (!boxes.shore[i] && flight.distance(boxes.x[i], boxes.z[i]) < 14));

  const boxSize = (i: number) => Math.max(tops[i], Math.sqrt(boxes.w[i] * boxes.d[i]) * 0.35);
  const cityBlocks: Array<{ mesh: THREE.InstancedMesh; items: number[]; shade: Float32Array }> = [];
  for (const shore of [0, 1]) {
    for (const items of byBlock(boxes.z, (i) => boxes.shore[i] === shore && drawn(i))) {
      if (isMobile) items.sort((a, b) => boxSize(b) - boxSize(a));
      // Shares the box itself; only the per-building data differs.
      const geometry = new THREE.BufferGeometry();
      geometry.setIndex(unitBox.index);
      for (const name of ["position", "normal", "uv"]) geometry.setAttribute(name, unitBox.getAttribute(name));
      const info = new Float32Array(items.length * 4);
      const shade = new Float32Array(items.length);
      const mesh = new THREE.InstancedMesh(geometry, facade, items.length);
      items.forEach((i, n) => {
        const kind = KINDS[boxes.kind[i]];
        const base = boxes.bottom[i];
        mesh.setMatrixAt(
          n,
          compose(boxes.x[i], LAYER.land + base, boxes.z[i], boxes.turn[i], boxes.w[i], tops[i] - base, boxes.d[i])
        );
        // Neighbours of the same material differ a little.
        shade[n] = 0.88 + random() * 0.24;
        info[n * 4] = (shore ? 0.35 : 1) * GLOW[kind] * (0.6 + random() * 0.4);
        info[n * 4 + 1] = GLASS_FLAG[kind];
        info[n * 4 + 2] = LAYER.land + tops[i];
        info[n * 4 + 3] = boxes.taper[i];
      });
      geometry.setAttribute("aCityInfo", new THREE.InstancedBufferAttribute(info, 4));
      // Lets off-screen blocks be culled.
      mesh.computeBoundingSphere();
      mesh.castShadow = shadows && !shore;
      mesh.receiveShadow = shadows;
      mesh.customDepthMaterial = shadowOfBoxes;
      mesh.renderOrder = BUILDINGS_FIRST;
      thin(mesh, items.map(boxSize));
      group.add(mesh);
      keep(geometry);
      keep(mesh);
      cityBlocks.push({ mesh, items, shade });
      await nextTask();
    }
  }

  /* ------------------------------ Landmarks ------------------------------- */

  const stoneFacade = keep(createFacadeMaterial(uniforms, windows, { form: "mesh", glass: 0 }));
  stoneFacade.color.set(LANDMARK_STONE);
  const glassFacade = keep(createFacadeMaterial(uniforms, windows, { form: "mesh", glass: 1 }));
  glassFacade.color.set(LANDMARK_GLASS);
  const landmarks = buildLandmarks(
    data,
    {
      stoneFacade,
      glassFacade,
      granite: surface({ color: GRANITE, roughness: 0.9 }, "solid", "up"),
      steel: surface({ color: STEEL, roughness: 0.45, metalness: 0.5 }, "solid", "up"),
      copper: surface({ color: COPPER, roughness: 0.8 }, "solid", "up"),
      cable: keep(
        applyWorldEffects(new THREE.LineBasicMaterial({ color: STEEL, transparent: true, opacity: 0.6 }), {
          uniforms,
          rise: "up",
          key: "cable",
        })
      ),
    },
    shadows
  );
  landmarks.group.position.y = LAYER.land;
  group.add(landmarks.group);
  keep(landmarks);

  /* --------------------------- Ground and water ---------------------------- */

  /** Ground that shows the aerial photograph once it has loaded. */
  const photographed = (color: string) =>
    keep(
      applyWorldEffects(new THREE.MeshStandardMaterial({ color, roughness: 0.96 }), {
        uniforms,
        key: "ground",
        extend(shader) {
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <color_fragment>",
            "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, aerialAt(worldPoint.xz, 0.0), uAerial * 0.96);"
          );
        },
      })
    );
  const landMat = photographed(SIDEWALK);
  const shoreMat = photographed(SHORE_LAND);
  const parkMat = photographed(colors.park);
  const streetMat = keep(createStreetMaterial(uniforms));
  const waterMat = keep(createWaterMaterial(colors.water, uniforms));

  const addGround = (outlines: Outline[], material: THREE.Material, y: number, order = 0) => {
    const shapes = outlines.map((outline) => new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z))));
    const mesh = new THREE.Mesh(keep(new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2)), material);
    mesh.position.y = y;
    mesh.renderOrder = order;
    mesh.receiveShadow = shadows;
    group.add(mesh);
  };
  // Park outlines can reach out over the water (Hudson River Park takes in the
  // river itself), so Manhattan's land is drawn first, marks the stencil buffer,
  // and parks are only painted on those marks.
  landMat.stencilWrite = parkMat.stencilWrite = true;
  landMat.stencilRef = parkMat.stencilRef = 1;
  landMat.stencilZPass = THREE.ReplaceStencilOp;
  parkMat.stencilFunc = THREE.EqualStencilFunc;
  addGround(data.manhattan, landMat, LAYER.land, -2);
  addGround(data.shores, shoreMat, LAYER.land);
  await nextTask();
  addGround(data.parks, parkMat, LAYER.park, -1);
  addGround(data.water, waterMat, LAYER.water);

  {
    const { ax, az, bx, bz, width } = data.streets;
    const strip = keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
    const mesh = keep(new THREE.InstancedMesh(strip, streetMat, ax.length));
    for (let i = 0; i < ax.length; i += 1) {
      const dx = bx[i] - ax[i];
      const dz = bz[i] - az[i];
      // A little longer than the segment, so corners close up.
      const length = Math.hypot(dx, dz) + width[i] * 0.8;
      mesh.setMatrixAt(
        i,
        compose((ax[i] + bx[i]) / 2, LAYER.street, (az[i] + bz[i]) / 2, Math.atan2(-dz, dx), length, 1, width[i])
      );
    }
    mesh.receiveShadow = shadows;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  await nextTask();

  /* ------------------------------- Rooftops ------------------------------- */

  // Wooden water tanks on the older masonry buildings, bulkheads and machinery
  // on most others. Only near the flight path: they are too small to see beyond.
  {
    const tank = keep(
      mergeGeometries([
        new THREE.CylinderGeometry(0.036, 0.036, 0.09, 6).translate(0, 0.045, 0), // stand
        new THREE.CylinderGeometry(0.06, 0.06, 0.1, 10).translate(0, 0.14, 0), // tank
        new THREE.ConeGeometry(0.066, 0.045, 10).translate(0, 0.212, 0), // conical roof
      ])
    );
    const rooftopMat = surface({ roughness: 0.85, metalness: 0.05 }, "solid", "up");
    type Item = { x: number; y: number; z: number; turn: number; sx: number; sy: number; sz: number };
    const tanks: Item[] = [];
    const units: Item[] = [];
    const reach = isMobile ? 9 : 20;
    for (let i = 0; i < prisms.count; i += 1) {
      if (!prisms.openRoof[i] || flight.distance(middles.x[i], middles.z[i]) > reach) continue;
      const side = Math.sqrt(middles.size[i]);
      // Along the building's longest wall, somewhere inside its outline.
      const start = prisms.firstPoint[prisms.firstRing[i]];
      const end = prisms.firstPoint[prisms.firstRing[i] + 1];
      let turn = 0;
      let longest = 0;
      for (let p = start, q = end - 1; p < end; q = p, p += 1) {
        const [dx, dz] = [prisms.x[p] - prisms.x[q], prisms.z[p] - prisms.z[q]];
        if (Math.hypot(dx, dz) > longest) {
          longest = Math.hypot(dx, dz);
          turn = Math.atan2(-dz, dx);
        }
      }
      const place = (margin: number) => {
        for (let tries = 0; tries < 6; tries += 1) {
          const x = middles.x[i] + (random() - 0.5) * side * 0.8;
          const z = middles.z[i] + (random() - 0.5) * side * 0.8;
          const fits = [[0, 0], [margin, margin], [-margin, margin], [margin, -margin], [-margin, -margin]].every(([a, b]) =>
            insidePrism(prisms, i, x + a, z + b)
          );
          if (fits) return { x, y: LAYER.land + prismTops[i] - 0.022, z, turn };
        }
        return null;
      };
      const masonry = GLASS_FLAG[KINDS[prisms.kind[i]]] === 0;
      if (masonry && prismTops[i] > 0.45 && prismTops[i] < 3 && side > 0.25 && random() < 0.34) {
        const s = 0.8 + random() * 0.4;
        const at = place(0.08);
        if (at) tanks.push({ ...at, sx: s, sy: s, sz: s });
      }
      // Stair and lift bulkheads, then machinery.
      const count = Math.min(5, Math.floor(middles.size[i] * 5 + random() * 1.6));
      for (let k = 0; k < count; k += 1) {
        const size = Math.min(0.34, side * (0.1 + random() * 0.16));
        const at = place(size * 0.6);
        if (at) units.push({ ...at, sx: size, sy: 0.04 + random() * 0.07, sz: size * (0.5 + random() * 0.6) });
      }
    }
    for (const [geometry, items, colour] of [[tank, tanks, WATER_TANK], [unitBox, units, ROOFTOP_UNIT]] as const) {
      // How big each looks; tanks stand out more than their size.
      const size = (item: Item) => (geometry === tank ? item.sx * 0.25 : item.sx);
      const all = byBlock(items.map((item) => item.z), () => true);
      for (const indices of all) {
        const placed = indices.map((i) => items[i]);
        if (isMobile) placed.sort((a, b) => size(b) - size(a));
        const mesh = keep(new THREE.InstancedMesh(geometry, rooftopMat, placed.length));
        placed.forEach((item, n) => {
          mesh.setMatrixAt(n, compose(item.x, item.y, item.z, item.turn, item.sx, item.sy, item.sz));
          mesh.setColorAt(n, tint.set(colour).multiplyScalar(0.65 + random() * 0.5));
        });
        mesh.castShadow = shadows;
        mesh.receiveShadow = shadows;
        mesh.computeBoundingSphere();
        thin(mesh, placed.map(size));
        group.add(mesh);
      }
    }
  }
  await nextTask();

  /* -------------------------------- Traffic ------------------------------- */

  {
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, placements: Placement[], painted = true) => {
      const mesh = keep(new THREE.InstancedMesh(keep(geometry), material, placements.length));
      placements.forEach(({ matrix: at, colour }, n) => {
        mesh.setMatrixAt(n, at);
        if (painted) mesh.setColorAt(n, tint.set(colour));
      });
      mesh.receiveShadow = shadows;
      mesh.computeBoundingSphere();
      group.add(mesh);
      return mesh;
    };
    const paint = surface({ roughness: 0.35, metalness: 0.2, vertexColors: true }, "paint", "up");
    const reach = isMobile ? 6 : 15;
    const cars = placeCars(data, LAYER.street, (x, z) => flight.distance(x, z) < reach);
    const byLength = new Map<number, Placement[]>();
    for (const car of cars) {
      const key = Math.floor(car.matrix.elements[14] / block);
      const list = byLength.get(key);
      if (list) list.push(car);
      else byLength.set(key, [car]);
    }
    const car = createCar();
    for (const placements of byLength.values()) {
      if (isMobile) thin(add(car, paint, shuffled(placements)), gradedSizes(placements.length, 0.25));
      else add(car, paint, placements);
    }
    const boats = placeBoats(0.01);
    add(createBoat(), paint, boats);
    const foam = keep(
      applyWorldEffects(new THREE.MeshStandardMaterial({ color: "#F4F8F8", roughness: 1, transparent: true, depthWrite: false }), {
        uniforms,
        key: "wake",
        extend(shader) {
          shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec2 vWake;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWake = uv;");
          shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nvarying vec2 vWake;")
            .replace(
              "#include <color_fragment>",
              `#include <color_fragment>
              // Two arms spreading from the stern, and churned water between.
              float wakeSide = abs(vWake.y - 0.5) * 2.0;
              float wakeArm = 0.12 + vWake.x * 0.8;
              float wakeFoam = exp(-pow((wakeSide - wakeArm) / 0.07, 2.0)) + 0.8 * exp(-pow(wakeSide / 0.14, 2.0));
              wakeFoam *= 0.75 + 0.25 * sin(vWake.x * 170.0 + wakeSide * 23.0);
              diffuseColor.a = clamp(wakeFoam, 0.0, 1.0) * pow(1.0 - vWake.x, 1.6) * 0.62 * smoothstep(0.0, 0.03, vWake.x);`
            );
        },
      })
    );
    add(createWake(), foam, boats, false).receiveShadow = false;
  }
  await nextTask();

  /* --------------------------------- Trees -------------------------------- */

  const treeMat = keep(createTreeMaterial(uniforms));
  const treeBlocks: Array<{ mesh: THREE.InstancedMesh; looks: Array<[hue: number, mix: number, shade: number]> }> = [];
  {
    // Rounder crowns near the flight path, simple ones beyond.
    const [round, simple, plain] = [keep(createCanopy("round")), keep(createCanopy("simple")), keep(createCanopy("plain"))];
    const { x, z, inPark } = data.trees;
    const planted = (i: number) => !isMobile || i % 3 === 0;
    for (const inBlock of byBlock(z, planted)) {
      // Phones: the parks first, as they are what is seen from afar.
      const park = shuffled(inBlock.filter((i) => inPark[i]));
      const street = shuffled(inBlock.filter((i) => !inPark[i]));
      const items = isMobile ? [...park, ...street] : inBlock;
      const isClose = (i: number) => !isMobile && flight.distance(x[i], z[i]) < 18;
      for (const [canopy, trees] of [[round, items.filter(isClose)], [simple, items.filter((i) => !isClose(i))]] as const) {
        if (trees.length === 0) continue;
        const mesh = keep(new THREE.InstancedMesh(canopy, treeMat, trees.length));
        const looks: Array<[number, number, number]> = [];
        trees.forEach((i, n) => {
          const s = ((inPark[i] ? 0.55 : 0.42) + random() ** 2 * (inPark[i] ? 0.75 : 0.35)) * (isMobile && inPark[i] ? 1.35 : 1);
          mesh.setMatrixAt(n, compose(x[i], LAYER.land, z[i], random() * Math.PI * 2, s, s * (0.85 + random() * 0.4), s * (0.85 + random() * 0.3)));
          // Most have turned; whole groves turn together.
          const grove = 0.5 + 0.5 * Math.sin(x[i] * 1.3 + Math.sin(z[i] * 0.9) * 2) * Math.cos(z[i] * 1.1);
          looks.push([Math.floor(random() * AUTUMN.length), Math.min(1, 0.05 + grove * 0.5 + random() * 0.55), 0.72 + random() * 0.4]);
        });
        mesh.computeBoundingSphere();
        mesh.castShadow = shadows;
        mesh.receiveShadow = shadows;
        thin(mesh, [...gradedSizes(park.length, 1.2), ...gradedSizes(street.length, 0.35)], (distance) => {
          mesh.geometry = distance > PLAIN_TREES ? plain : simple;
        });
        group.add(mesh);
        treeBlocks.push({ mesh, looks });
      }
    }
  }

  /* -------------------------------- Colour -------------------------------- */

  const autumn = AUTUMN.map((colour) => new THREE.Color(colour));
  const paper = new THREE.Color();
  const haze = new THREE.Color();
  const foliage = new THREE.Color();

  function setColors(next: SceneColors) {
    paper.set(next.paper);
    haze.set(next.background);
    foliage.set(next.foliage);
    for (const { mesh, items, shade } of cityBlocks) {
      items.forEach((i, n) => {
        tint.copy(palette[boxes.colour[i]]).multiplyScalar(shade[n]);
        // A touch of the theme's paper ties the materials to the palette; the
        // far shores are quieter, so the eye stays on Manhattan.
        tint.lerp(paper, 0.05);
        if (boxes.shore[i]) tint.lerp(haze, 0.25);
        mesh.setColorAt(n, tint);
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    for (const { mesh, looks } of treeBlocks) {
      looks.forEach(([hue, mix, shade], n) => {
        mesh.setColorAt(n, tint.copy(foliage).lerp(autumn[hue], mix).multiplyScalar(shade));
      });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    landMat.color.set(SIDEWALK).lerp(paper, 0.08);
    shoreMat.color.set(SHORE_LAND).lerp(haze, 0.15);
    parkMat.color.set(next.park).lerp(autumn[2], 0.25);
    waterMat.color.set(next.water);
    windows.uCityWindow.value.set(next.windows);
    windows.uCityPaper.value.set(next.paper);
  }

  return {
    group,
    setColors,
    setWindowGlow(level) {
      windows.uCityGlow.value = level;
    },
    setDetail: detail.update,
    dispose() {
      disposables.forEach((item) => item.dispose());
    },
  };
}
