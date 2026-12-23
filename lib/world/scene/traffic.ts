import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { METRES_PER_UNIT, type CityData } from "@/lib/world/scene/city-data";
import { createRandom } from "@/lib/world/scene/random";

/*
 * Cars on the streets and boats on the water: not data, but without them the
 * city looks deserted. They stand still, so the scene can stop drawing when
 * nothing else moves.
 */

const m = (metres: number) => metres / METRES_PER_UNIT;

export interface Placement {
  matrix: THREE.Matrix4;
  colour: string;
}

const PAINT = ["#D8D9DA", "#D8D9DA", "#A9ACB0", "#6D7176", "#1E2022", "#1E2022", "#26282B", "#26364F", "#6E2320"];
const TAXI = "#E9AE1C";

/** A car: body and cabin, with dark glass baked in as vertex colour. */
export function createCar() {
  const part = (w: number, h: number, d: number, x: number, y: number, shade: number) => {
    const box = new THREE.BoxGeometry(m(w), m(h), m(d)).translate(m(x), m(y + h / 2), 0);
    const colours = new Float32Array(box.getAttribute("position").count * 3).fill(shade);
    // The roof of the cabin is painted like the body.
    const normals = box.getAttribute("normal");
    for (let i = 0; i < normals.count; i += 1) if (normals.getY(i) > 0.5) colours.fill(1, i * 3, i * 3 + 3);
    return box.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  };
  return mergeGeometries([part(4.7, 1.1, 1.9, 0, 0.2, 1), part(2.4, 0.85, 1.7, -0.2, 1.3, 0.08)]);
}

const matrixAt = (x: number, y: number, z: number, turn: number, scale = 1, long = 1) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
    new THREE.Vector3(scale * long, scale, scale)
  );

/** Cars parked along the kerbs and spread over the lanes, where `near` says so. */
export function placeCars({ streets }: CityData, ground: number, near: (x: number, z: number) => boolean): Placement[] {
  const random = createRandom(1908); // 1908: the Model T
  const placements: Placement[] = [];
  const { ax, az, bx, bz, width } = streets;
  for (let i = 0; i < ax.length; i += 1) {
    if (!near((ax[i] + bx[i]) / 2, (az[i] + bz[i]) / 2)) continue;
    const [dx, dz] = [bx[i] - ax[i], bz[i] - az[i]];
    const length = Math.hypot(dx, dz);
    const turn = Math.atan2(-dz, dx);
    const lanes = Math.max(3, Math.floor((width[i] * METRES_PER_UNIT) / 3));
    for (let lane = 0; lane < lanes; lane += 1) {
      const parked = lane === 0 || lane === lanes - 1;
      const across = ((lane + 0.5) / lanes - 0.5) * (width[i] - m(0.6));
      // Clear of the crossings at each end.
      for (let at = m(11) + random() * m(6); at < length - m(11); at += parked ? m(6 + random() * 5) : m(9 + random() ** 2 * 60)) {
        if (parked && random() < 0.18) continue;
        const t = at / length;
        const van = random() < 0.12;
        const taxi = !parked && !van && random() < 0.3;
        placements.push({
          matrix: matrixAt(
            ax[i] + dx * t + (-dz / length) * across,
            ground,
            az[i] + dz * t + (dx / length) * across,
            turn + (random() < 0.5 ? Math.PI : 0),
            van ? 1.35 : 1,
            van ? 1.1 : 0.94 + random() * 0.12
          ),
          colour: taxi ? TAXI : van ? "#E4E4E2" : PAINT[Math.floor(random() * PAINT.length)],
        });
      }
    }
  }
  return placements;
}

/** Hull, cabin and wake of a harbour boat, 1 unit = its length. */
export function createBoat() {
  const paint = (geometry: THREE.BufferGeometry, shade: number) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const count = flat.getAttribute("position").count;
    flat.deleteAttribute("uv");
    return flat.setAttribute("color", new THREE.BufferAttribute(new Float32Array(count * 3).fill(shade), 3));
  };
  const outline = new THREE.Shape([
    new THREE.Vector2(-0.5, -0.11), new THREE.Vector2(0.25, -0.12), new THREE.Vector2(0.5, 0),
    new THREE.Vector2(0.25, 0.12), new THREE.Vector2(-0.5, 0.11),
  ]);
  const hull = new THREE.ExtrudeGeometry(outline, { depth: 0.07, bevelEnabled: false }).rotateX(-Math.PI / 2);
  return mergeGeometries([
    paint(hull, 0.9),
    paint(new THREE.BoxGeometry(0.62, 0.06, 0.17).translate(-0.08, 0.1, 0), 1),
    paint(new THREE.BoxGeometry(0.4, 0.05, 0.13).translate(-0.06, 0.15, 0), 1),
    paint(new THREE.BoxGeometry(0.06, 0.07, 0.05).translate(-0.12, 0.2, 0), 0.25),
  ]);
}

/** Foam spreading behind the boat: `uv.x` runs back from the stern. */
export function createWake() {
  const wake = new THREE.PlaneGeometry(5, 1, 1, 1).rotateX(-Math.PI / 2).translate(-2.1, 0, 0);
  const uv = wake.getAttribute("uv");
  for (let i = 0; i < uv.count; i += 1) uv.setX(i, 1 - uv.getX(i));
  return wake;
}

/** Position (x, z), heading in degrees (0 = east, 90 = north), length in metres, colour. */
const FLEET: Array<[number, number, number, number, string]> = [
  [15, 207, 118, 94, "#D9722B"], // the Staten Island Ferry
  [-9, 190, 95, 34, "#F1F1EE"],
  [2, 214, 74, 42, "#F1F1EE"],
  [-16, 166, 88, 40, "#E8ECEE"],
  [-6, 222, 160, 26, "#F1F1EE"],
  [-24, 208, 40, 60, "#8E3B2E"],
  [-13, 132, -92, 38, "#F1F1EE"],
  [-22, 108, 91, 30, "#F1F1EE"],
  [-30, 60, -88, 48, "#3C5063"],
  [-34, 18, 94, 26, "#F1F1EE"],
  [22, 201, 30, 24, "#F1F1EE"],
];

export function placeBoats(water: number): Placement[] {
  return FLEET.map(([x, z, heading, length, colour]) => ({
    matrix: matrixAt(x, water, z, (heading * Math.PI) / 180, m(length)),
    colour,
  }));
}
