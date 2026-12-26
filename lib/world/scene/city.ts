import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { SceneColors } from "@/lib/theme/themes";
import { KINDS, type CityData, type MaterialKind, type Outline } from "@/lib/world/scene/city-data";
import {
  applyWorldEffects,
  createRisingDepthMaterial,
  type WorldUniforms,
} from "@/lib/world/scene/effects";
import { createFacadeMaterial, type WindowUniforms } from "@/lib/world/scene/facade";
import { buildLandmarks } from "@/lib/world/scene/landmarks";
import { createWaterMaterial } from "@/lib/world/scene/water";
import { worldChapters } from "@/lib/world/chapters";

/*
 * Manhattan as it is: about 50,000 real buildings around the real shoreline,
 * from the data built by scripts/build-city-data.mjs. This file turns that
 * data into meshes and adds what the data doesn't have (rooftop tanks and
 * machinery, theme tinting).
 *
 * Buildings are boxes, drawn as instanced meshes cut into blocks from south to
 * north, so what is behind the camera or outside the shadow area is skipped.
 */

/** Length of one block of instances along the island. */
const BLOCK = 40;
/** Heights of the flat ground layers, lowest first. */
const LAYER = { land: 0.03, park: 0.042, street: 0.052, water: 0.062 };

/** How lit each material's windows are (glass towers glow the most). */
const GLOW: Record<MaterialKind, number> = { glass: 1, stone: 0.6, brick: 0.4, brownstone: 0.4, plain: 0 };
const GLASS_FLAG: Record<MaterialKind, number> = { glass: 1, stone: 0, brick: 0, brownstone: 0, plain: -1 };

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
const AUTUMN = ["#B98632", "#A9672E", "#8A7A3C"];

/** Seeded, so details are the same on every visit. */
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

/** Lets the page breathe during the build: a long task would freeze it. */
const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The camera's flight path (desktop and mobile), as the camera rig flies it. */
function createFlightPath() {
  const buckets = new Map<number, THREE.Vector3[]>();
  const paths = [
    worldChapters.map((c) => new THREE.Vector3(...c.camera.position)),
    worldChapters.map((c) => new THREE.Vector3(...(c.camera.mobile ?? c.camera).position)),
  ];
  for (const points of paths) {
    const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.42);
    for (const p of curve.getSpacedPoints(900)) {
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

export interface CityOptions {
  data: CityData;
  colors: SceneColors;
  uniforms: WorldUniforms;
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

const UP = new THREE.Vector3(0, 1, 0);

export async function buildCity({ data, colors, uniforms, isMobile, shadows = false }: CityOptions): Promise<City> {
  const group = new THREE.Group();
  group.name = "city";
  const disposables: Array<{ dispose: () => void }> = [];
  const keep = <T extends { dispose: () => void }>(item: T) => {
    disposables.push(item);
    return item;
  };
  const flight = createFlightPath();
  const random = createRandom(1811); // 1811: the year the Manhattan grid was laid out
  const surface = (parameters: THREE.MeshStandardMaterialParameters, key = "surface", rise: "none" | "up" | "along" = "none") =>
    keep(applyWorldEffects(new THREE.MeshStandardMaterial(parameters), { uniforms, rise, key }));

  const depthBoxes = keep(createRisingDepthMaterial(uniforms, true));
  const depthPlain = keep(createRisingDepthMaterial(uniforms, false));

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();
  const compose = (x: number, y: number, z: number, turn: number, sx: number, sy: number, sz: number) =>
    matrix.compose(position.set(x, y, z), quaternion.setFromAxisAngle(UP, turn), scale.set(sx, sy, sz));

  /** Groups items by block along the island. */
  const byBlock = (count: number, z: ArrayLike<number>, use: (i: number) => boolean) => {
    const blocks = new Map<number, number[]>();
    for (let i = 0; i < count; i += 1) {
      if (!use(i)) continue;
      const key = Math.floor(z[i] / BLOCK);
      const list = blocks.get(key);
      if (list) list.push(i);
      else blocks.set(key, [i]);
    }
    return [...blocks.values()];
  };

  /* ------------------------------ Buildings ------------------------------- */

  const { boxes } = data;
  const windows: WindowUniforms = {
    uCityWindow: { value: new THREE.Color(colors.windows) },
    uCityGlow: { value: 0.4 },
  };
  const facade = keep(createFacadeMaterial(uniforms, windows, { instanced: true }));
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

  const cityBlocks: Array<{ mesh: THREE.InstancedMesh; items: number[]; shade: Float32Array }> = [];
  for (const shore of [0, 1]) {
    for (const items of byBlock(boxes.count, boxes.z, (i) => boxes.shore[i] === shore && drawn(i))) {
      // Shares the box itself; only the per-building data differs.
      const geometry = new THREE.BufferGeometry();
      geometry.setIndex(unitBox.index);
      for (const name of ["position", "normal", "uv"]) geometry.setAttribute(name, unitBox.getAttribute(name));
      const info = new Float32Array(items.length * 4);
      const shade = new Float32Array(items.length);
      const mesh = new THREE.InstancedMesh(geometry, facade, items.length);
      const bounds = new THREE.Box3();
      items.forEach((i, n) => {
        const kind = KINDS[boxes.kind[i]];
        const base = boxes.bottom[i];
        mesh.setMatrixAt(
          n,
          compose(boxes.x[i], LAYER.land + base, boxes.z[i], boxes.turn[i], boxes.w[i], tops[i] - base, boxes.d[i])
        );
        const reach = Math.max(boxes.w[i], boxes.d[i]);
        bounds.expandByPoint(position.set(boxes.x[i] - reach, 0, boxes.z[i] - reach));
        bounds.expandByPoint(position.set(boxes.x[i] + reach, tops[i], boxes.z[i] + reach));
        // Neighbours of the same material differ a little.
        shade[n] = 0.88 + random() * 0.24;
        info[n * 4] = (shore ? 0.35 : 1) * GLOW[kind] * (0.6 + random() * 0.4);
        info[n * 4 + 1] = GLASS_FLAG[kind];
        info[n * 4 + 2] = LAYER.land + tops[i];
        info[n * 4 + 3] = boxes.taper[i];
      });
      geometry.setAttribute("aCityInfo", new THREE.InstancedBufferAttribute(info, 4));
      mesh.boundingBox = bounds;
      mesh.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
      mesh.castShadow = shadows && !shore;
      mesh.receiveShadow = shadows;
      mesh.customDepthMaterial = depthBoxes;
      group.add(mesh);
      keep(geometry);
      keep(mesh);
      cityBlocks.push({ mesh, items, shade });
      await nextTask();
    }
  }

  /* ------------------------------ Landmarks ------------------------------- */

  const stoneFacade = keep(createFacadeMaterial(uniforms, windows, { instanced: false, glass: 0 }));
  stoneFacade.color.set(LANDMARK_STONE);
  const glassFacade = keep(createFacadeMaterial(uniforms, windows, { instanced: false, glass: 1 }));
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
      depth: depthPlain,
    },
    shadows
  );
  group.add(landmarks.group);
  keep(landmarks);

  /* --------------------------- Ground and water ---------------------------- */

  const landMat = surface({ color: SIDEWALK, roughness: 0.95 });
  const shoreMat = surface({ color: SHORE_LAND, roughness: 0.95 });
  const parkMat = surface({ color: colors.park, roughness: 1 });
  const streetMat = surface({ color: ASPHALT, roughness: 0.92 }, "street", "along");
  const waterMat = keep(createWaterMaterial(colors.water, uniforms));

  const addGround = (outlines: Outline[], material: THREE.Material, y: number, order = 0) => {
    if (outlines.length === 0) return;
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
    for (let i = 0; i < boxes.count; i += 1) {
      if (!boxes.openRoof[i] || flight.distance(boxes.x[i], boxes.z[i]) > reach) continue;
      const [w, d, turn] = [boxes.w[i], boxes.d[i], boxes.turn[i]];
      const place = (spread: number) => {
        const u = (random() - 0.5) * w * spread;
        const v = (random() - 0.5) * d * spread;
        const c = Math.cos(turn);
        const s = Math.sin(turn);
        return { x: boxes.x[i] + u * c + v * s, y: LAYER.land + tops[i], z: boxes.z[i] - u * s + v * c, turn };
      };
      const masonry = GLASS_FLAG[KINDS[boxes.kind[i]]] === 0;
      if (masonry && tops[i] > 0.45 && tops[i] < 3 && Math.min(w, d) > 0.2 && random() < 0.3) {
        const s = 0.8 + random() * 0.4;
        tanks.push({ ...place(0.5), sx: s, sy: s, sz: s });
      }
      const count = Math.min(3, Math.floor(w * d * 3 + random() * 1.4));
      for (let k = 0; k < count; k += 1) {
        units.push({
          ...place(0.6),
          sx: Math.min(0.5, w * (0.12 + random() * 0.22)),
          sy: 0.05 + random() * 0.07,
          sz: Math.min(0.5, d * (0.12 + random() * 0.22)),
        });
      }
    }
    for (const [geometry, items, colour] of [[tank, tanks, WATER_TANK], [unitBox, units, ROOFTOP_UNIT]] as const) {
      const mesh = keep(new THREE.InstancedMesh(geometry, rooftopMat, items.length));
      items.forEach((item, n) => {
        mesh.setMatrixAt(n, compose(item.x, item.y, item.z, item.turn, item.sx, item.sy, item.sz));
        mesh.setColorAt(n, tint.set(colour).multiplyScalar(0.8 + random() * 0.4));
      });
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      mesh.customDepthMaterial = depthPlain;
      mesh.frustumCulled = false;
      group.add(mesh);
    }
  }
  await nextTask();

  /* --------------------------------- Trees -------------------------------- */

  const treeMat = surface({ roughness: 0.95, flatShading: true }, "tree", "up");
  const treeBlocks: Array<{ mesh: THREE.InstancedMesh; looks: Array<[hue: number, mix: number, shade: number]> }> = [];
  {
    // Stands on its origin, so it grows from the ground.
    const canopy = keep(new THREE.IcosahedronGeometry(0.16, 0).translate(0, 0.13, 0));
    const { x, z, inPark } = data.trees;
    const planted = (i: number) => !isMobile || i % 3 === 0;
    for (const items of byBlock(x.length, z, planted)) {
      const mesh = keep(new THREE.InstancedMesh(canopy, treeMat, items.length));
      const looks: Array<[number, number, number]> = [];
      items.forEach((i, n) => {
        const s = (inPark[i] ? 0.7 : 0.42) + random() * (inPark[i] ? 0.6 : 0.3);
        mesh.setMatrixAt(n, compose(x[i], LAYER.land, z[i], random() * Math.PI, s, s * (0.8 + random() * 0.4), s));
        const turned = random();
        looks.push([Math.floor(random() * AUTUMN.length), turned < 0.45 ? turned * 0.4 : 0.35 + turned * 0.55, 0.75 + random() * 0.45]);
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      mesh.customDepthMaterial = depthPlain;
      group.add(mesh);
      treeBlocks.push({ mesh, looks });
    }
  }

  /* -------------------------------- Colour -------------------------------- */

  const palette = data.palette.map(([r, g, b]) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace));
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
    streetMat.color.set(ASPHALT).lerp(paper, 0.03);
    parkMat.color.set(next.park).lerp(autumn[2], 0.25);
    waterMat.color.set(next.water);
    windows.uCityWindow.value.set(next.windows);
  }

  setColors(colors);

  return {
    group,
    setColors,
    setWindowGlow(level) {
      windows.uCityGlow.value = level;
    },
    dispose() {
      disposables.forEach((item) => item.dispose());
    },
  };
}
