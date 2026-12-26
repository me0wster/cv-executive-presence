import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  HEIGHT_STRETCH,
  METRES_PER_UNIT,
  type BridgeSite,
  type CityData,
  type LandmarkSite,
  type Outline,
} from "@/lib/world/scene/city-data";
import { BAYS_PER_UNIT, FLOORS_PER_UNIT } from "@/lib/world/scene/facade";

/*
 * Landmarks whose shape boxes can't give: One World Trade Center's twisting
 * facets, the Flatiron's wedge, the Statue of Liberty and the bridges. Each
 * stands on its real site. (The Empire State and Chrysler Buildings come from
 * surveyed parts in the city data, spires included.)
 */

const across = (metres: number) => metres / METRES_PER_UNIT;
const up = (metres: number) => (metres * HEIGHT_STRETCH) / METRES_PER_UNIT;

type Point = [number, number, number];

/** Collects flat triangles, with window bays and floors as `uv`. */
class FacetBuilder {
  private positions: number[] = [];
  private uvs: number[] = [];

  triangle(a: Point, b: Point, c: Point, middle: Point, along: Point) {
    for (const p of [a, b, c]) {
      this.positions.push(...p);
      const u = (p[0] - middle[0]) * along[0] + (p[2] - middle[2]) * along[2];
      this.uvs.push(u * BAYS_PER_UNIT + 40, p[1] * FLOORS_PER_UNIT);
    }
  }

  /** A wall between two corners, from one height to another. */
  wall(a: [number, number], b: [number, number], y0: number, y1: number) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const along: Point = [(b[0] - a[0]) / length, 0, (b[1] - a[1]) / length];
    const origin: Point = [a[0], 0, a[1]];
    this.triangle([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], origin, along);
    this.triangle([a[0], y0, a[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], origin, along);
  }

  cap(outline: Outline, y: number) {
    const contour = outline.map(([x, z]) => new THREE.Vector2(x, z));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const at = (n: number): Point => [outline[n][0], y, outline[n][1]];
      const [a, b, c] = [at(i), at(j), at(k)];
      const upward = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
      this.triangle(a, upward ? b : c, upward ? c : b, a, [1, 0, 0]);
    }
  }

  build() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.computeVertexNormals();
    return geometry;
  }
}

/** Corners in the order that makes walls face outwards. */
function outwards(outline: Outline): Outline {
  const area = THREE.ShapeUtils.area(outline.map(([x, z]) => new THREE.Vector2(x, z)));
  return area > 0 ? [...outline].reverse() : outline;
}

/**
 * One World Trade Center: a square base, then eight tall triangles that turn
 * the square through 45° on the way up.
 */
function oneWorldTrade() {
  const facets = new FacetBuilder();
  const half = across(31);
  const base: Outline = [[-half, half], [half, half], [half, -half], [-half, -half]];
  const top: Outline = [[0, half], [half, 0], [0, -half], [-half, 0]];
  const y0 = up(57);
  const y1 = up(417);
  for (let i = 0; i < 4; i += 1) {
    const a = base[i];
    const b = base[(i + 1) % 4];
    const over = top[i];
    const next = top[(i + 1) % 4];
    facets.wall(a, b, 0, y0);
    // Above each side: a triangle narrowing to a point on the roof…
    const side = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const alongSide: Point = [(b[0] - a[0]) / side, 0, (b[1] - a[1]) / side];
    facets.triangle([a[0], y0, a[1]], [b[0], y0, b[1]], [over[0], y1, over[1]], [over[0], 0, over[1]], alongSide);
    // …and above each corner, one widening from it.
    const edge = Math.hypot(next[0] - over[0], next[1] - over[1]);
    const alongEdge: Point = [(next[0] - over[0]) / edge, 0, (next[1] - over[1]) / edge];
    facets.triangle([b[0], y0, b[1]], [next[0], y1, next[1]], [over[0], y1, over[1]], [b[0], 0, b[1]], alongEdge);
  }
  facets.cap(top, y1);
  const spire = mergeGeometries([
    new THREE.CylinderGeometry(across(19), across(19), up(6), 24).translate(0, up(420), 0),
    new THREE.CylinderGeometry(across(0.9), across(2.6), up(119), 8).translate(0, up(481), 0),
  ]);
  return { shaft: facets.build(), spire };
}

/** The Flatiron: its real footprint, with a cornice that stands proud. */
function flatiron({ outline }: LandmarkSite) {
  const facets = new FacetBuilder();
  const corners = outwards(outline);
  const grown: Outline = corners.map(([x, z]) => [x * 1.06, z * 1.06]);
  const height = up(83);
  const cornice = up(87);
  corners.forEach((corner, i) => {
    facets.wall(corner, corners[(i + 1) % corners.length], 0, height);
    facets.wall(grown[i], grown[(i + 1) % grown.length], height - up(1), cornice);
  });
  facets.cap(grown, cornice);
  return facets.build();
}

function liberty(site: LandmarkSite) {
  const shape = new THREE.Shape(site.outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  const fort = new THREE.ExtrudeGeometry(shape, { depth: up(11), bevelEnabled: false }).rotateX(-Math.PI / 2);
  const block = (w: number, y0: number, y1: number, topScale: number) =>
    new THREE.CylinderGeometry(across(w * topScale) / Math.SQRT2, across(w) / Math.SQRT2, up(y1 - y0), 4)
      .rotateY(Math.PI / 4)
      .translate(0, up((y0 + y1) / 2), 0);
  const stone = mergeGeometries([fort, block(30, 11, 20, 0.9).toNonIndexed(), block(20, 20, 47, 0.7).toNonIndexed()]);

  const y = (metres: number) => up(47 + metres);
  const arm = new THREE.CylinderGeometry(across(1.1), across(1.6), up(15), 7)
    .rotateZ(0.16)
    .translate(-across(4.2), y(35), 0);
  const copper = mergeGeometries([
    new THREE.CylinderGeometry(across(3.4), across(6.4), up(27), 10).translate(0, y(13.5), 0), // robe
    new THREE.CylinderGeometry(across(2), across(3.6), up(5), 10).translate(0, y(29), 0), // shoulders
    new THREE.SphereGeometry(across(2.3), 10, 8).scale(1, 1.25, 1).translate(0, y(34), 0), // head
    new THREE.CylinderGeometry(across(4), across(2.2), up(1.2), 7).translate(0, y(36), 0), // crown
    new THREE.BoxGeometry(across(2.4), up(7), across(4.2)).translate(across(4.2), y(24), across(1)), // tablet
    arm,
    new THREE.CylinderGeometry(across(1.9), across(0.8), up(2.5), 8).translate(-across(5.6), y(43.6), 0), // torch
  ]);
  const flame = new THREE.SphereGeometry(across(1.5), 8, 6).scale(1, 1.5, 1).translate(-across(5.6), y(46), 0);
  return { stone, copper, flame };
}

/* --------------------------------- Bridges -------------------------------- */

function bridge(site: BridgeSite) {
  const { span, half, tower, deck, width, stone } = site;
  const solids: THREE.BufferGeometry[] = [];
  const lines: number[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
    solids.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  const line = (a: Point, b: Point) => lines.push(...a, ...b);
  const thickness = across(stone ? 4 : 7);
  const landing = up(6);
  /** The roadway: level between the towers, then ramping down to the streets. */
  const deckAt = (x: number) => {
    const past = Math.max(0, Math.abs(x) - span * 0.72);
    const run = (x < 0 ? half[0] : half[1]) - span * 0.72;
    return deck - (deck - landing) * Math.min(1, past / Math.max(run, 0.1));
  };

  const pieces = 26;
  for (let i = 0; i < pieces; i += 1) {
    const x0 = -half[0] + ((half[0] + half[1]) * i) / pieces;
    const x1 = -half[0] + ((half[0] + half[1]) * (i + 1)) / pieces;
    const y0 = deckAt(x0);
    const y1 = deckAt(x1);
    solids.push(
      new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) * 1.01, thickness, width)
        .rotateZ(Math.atan2(y1 - y0, x1 - x0))
        .translate((x0 + x1) / 2, (y0 + y1) / 2, 0)
    );
    // Approach viaducts stand on piers.
    if (Math.abs(x0) > span * 0.8) box(across(4), y0, width * 0.7, x0, y0 / 2, 0);
  }

  for (const x of [-span / 2, span / 2]) {
    if (stone) {
      // Brooklyn Bridge: three granite piers with two arched openings.
      const depth = across(14);
      for (const z of [-0.42, 0, 0.42]) box(depth, tower, width * 0.2, x, tower / 2, width * z);
      box(depth, deck, width * 1.05, x, deck / 2, 0);
      box(depth, tower * 0.16, width * 1.05, x, tower * 0.92, 0);
      box(depth * 1.15, tower * 0.03, width * 1.15, x, tower, 0);
    } else {
      const leg = across(7);
      for (const z of [-0.46, 0.46]) box(leg, tower, leg, x, tower / 2, width * z);
      for (const y of [0.45, 0.72, 0.97]) box(leg * 0.7, tower * 0.045, width, x, tower * y, 0);
    }
  }

  const back = Math.min(half[0], span * 0.95);
  const ahead = Math.min(half[1], span * 0.95);
  for (const side of [-0.46, 0.46]) {
    const z = width * side;
    const cable = (x: number) => {
      if (Math.abs(x) <= span / 2) {
        const t = (2 * x) / span;
        return deck + thickness + (tower - deck - thickness) * t * t;
      }
      const end = x < 0 ? back : ahead;
      const t = (Math.abs(x) - span / 2) / (end - span / 2);
      return tower + (deckAt(x < 0 ? -end : end) - tower) * t - (tower - deck) * 0.35 * t * (1 - t);
    };
    const steps = 72;
    for (let i = 0; i < steps; i += 1) {
      const x0 = -back + ((back + ahead) * i) / steps;
      const x1 = -back + ((back + ahead) * (i + 1)) / steps;
      line([x0, cable(x0), z], [x1, cable(x1), z]);
      line([x1, cable(x1), z], [x1, deckAt(x1), z]);
    }
  }
  const cables = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
  return { solid: mergeGeometries(solids), cables };
}

/* ---------------------------------- Build --------------------------------- */

export interface LandmarkMaterials {
  glassFacade: THREE.Material;
  stoneFacade: THREE.Material;
  granite: THREE.Material;
  steel: THREE.Material;
  copper: THREE.Material;
  cable: THREE.LineBasicMaterial;
  depth: THREE.Material;
}

export function buildLandmarks(data: CityData, materials: LandmarkMaterials, shadows: boolean) {
  const group = new THREE.Group();
  group.name = "landmarks";
  const geometries: THREE.BufferGeometry[] = [];

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, site: { x: number; z: number; turn?: number }) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(site.x, 0.03, site.z);
    mesh.rotation.y = site.turn ?? 0;
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.customDepthMaterial = materials.depth;
    group.add(mesh);
    geometries.push(geometry);
  };

  const { oneWorldTrade: wtc, flatiron: wedge, liberty: island } = data.landmarks;
  const tower = oneWorldTrade();
  add(tower.shaft, materials.glassFacade, wtc);
  add(tower.spire, materials.steel, wtc);
  add(flatiron(wedge), materials.stoneFacade, { x: wedge.x, z: wedge.z });
  const statue = liberty(island);
  add(statue.stone, materials.granite, { x: island.x, z: island.z });
  // She faces south-east, down the harbour.
  add(statue.copper, materials.copper, { x: island.x, z: island.z, turn: 0.6 });
  add(statue.flame, materials.steel, { x: island.x, z: island.z, turn: 0.6 });

  for (const site of data.bridges) {
    const { solid, cables } = bridge(site);
    add(solid, site.stone ? materials.granite : materials.steel, site);
    const lines = new THREE.LineSegments(cables, materials.cable);
    lines.position.set(site.x, 0.03, site.z);
    lines.rotation.y = site.turn;
    group.add(lines);
    geometries.push(cables);
  }

  return { group, dispose: () => geometries.forEach((geometry) => geometry.dispose()) };
}
