import * as THREE from "three";
import type { CityData } from "@/lib/world/scene/city-data";

/*
 * How much sky each point can see. Streets between towers are dark because
 * the towers hide the sky; this works that out from the average height of
 * what is built around a point, near by and further off, which is baked into a
 * small texture when the city loads.
 */

const CELL = 0.3;
const AREA = { x: -42, z: -105, width: 134, depth: 350 };
/** Heights are stored as √(height / this). */
const MAX_HEIGHT = 12;

export interface SkylightUniforms {
  uSkyline: { value: THREE.Texture };
  uSkylineArea: { value: THREE.Vector4 };
}

export function createSkylightUniforms(): SkylightUniforms {
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  return {
    uSkyline: { value: blank },
    uSkylineArea: { value: new THREE.Vector4(AREA.x, AREA.z, AREA.width, AREA.depth) },
  };
}

/** `skylightAt(position)`: 1 under open sky, near 0 at the foot of a canyon. */
export const SKYLIGHT_GLSL = /* glsl */ `
  uniform sampler2D uSkyline;
  uniform vec4 uSkylineArea;
  float skylightAt(vec3 position) {
    vec2 uv = (position.xz - uSkylineArea.xy) / uSkylineArea.zw;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
    vec2 skyline = texture2D(uSkyline, uv).rg;
    skyline *= skyline * ${MAX_HEIGHT.toFixed(1)};
    vec2 above = max(skyline - position.y, 0.0) / vec2(0.75, 2.4);
    return 1.0 / (1.0 + 1.5 * above.x + 0.9 * above.y);
  }
`;

function blur(source: Float32Array, columns: number, rows: number, radius: number) {
  // Two box blurs each way: close to a Gaussian.
  let from = source;
  for (let pass = 0; pass < 2; pass += 1) {
    for (const [step, length, lines, jump] of [
      [1, columns, rows, columns],
      [columns, rows, columns, 1],
    ]) {
      const to = new Float32Array(from.length);
      for (let line = 0; line < lines; line += 1) {
        const start = line * jump;
        let sum = 0;
        for (let i = -radius; i < length; i += 1) {
          if (i + radius < length) sum += from[start + (i + radius) * step];
          if (i - radius - 1 >= 0) sum -= from[start + (i - radius - 1) * step];
          if (i >= 0) to[start + i * step] = sum / (2 * radius + 1);
        }
      }
      from = to;
    }
  }
  return from;
}

export function bakeSkyline({ prisms, boxes }: CityData) {
  const columns = Math.round(AREA.width / CELL);
  const rows = Math.round(AREA.depth / CELL);
  const heights = new Float32Array(columns * rows);
  /** Spreads a building's volume evenly over the cells it touches. */
  const add = (x0: number, x1: number, z0: number, z1: number, volume: number) => {
    const [i0, i1] = [Math.floor((x0 - AREA.x) / CELL), Math.floor((x1 - AREA.x) / CELL)];
    const [j0, j1] = [Math.floor((z0 - AREA.z) / CELL), Math.floor((z1 - AREA.z) / CELL)];
    if (i0 < 0 || j0 < 0 || i1 >= columns || j1 >= rows) return;
    const each = volume / ((i1 - i0 + 1) * (j1 - j0 + 1) * CELL * CELL);
    for (let j = j0; j <= j1; j += 1) for (let i = i0; i <= i1; i += 1) heights[j * columns + i] += each;
  };
  for (let n = 0; n < prisms.count; n += 1) {
    let [x0, x1, z0, z1, area] = [Infinity, -Infinity, Infinity, -Infinity, 0];
    const start = prisms.firstPoint[prisms.firstRing[n]];
    const end = prisms.firstPoint[prisms.firstRing[n] + 1];
    for (let p = start, q = end - 1; p < end; q = p, p += 1) {
      const [x, z] = [prisms.x[p], prisms.z[p]];
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
      area += (prisms.x[q] * z - x * prisms.z[q]) / 2;
    }
    add(x0, x1, z0, z1, Math.abs(area) * (prisms.top[n] - prisms.bottom[n]));
  }
  for (let n = 0; n < boxes.count; n += 1) {
    const reach = (boxes.w[n] + boxes.d[n]) / 4;
    add(boxes.x[n] - reach, boxes.x[n] + reach, boxes.z[n] - reach, boxes.z[n] + reach, boxes.w[n] * boxes.d[n] * (boxes.top[n] - boxes.bottom[n]));
  }
  const near = blur(heights, columns, rows, 1);
  const wide = blur(near, columns, rows, 6);
  const pixels = new Uint8Array(columns * rows * 4);
  const encode = (h: number) => Math.min(255, Math.sqrt(h / MAX_HEIGHT) * 255);
  for (let i = 0; i < near.length; i += 1) {
    pixels[i * 4] = encode(near[i]);
    pixels[i * 4 + 1] = encode(wide[i]);
  }
  const texture = new THREE.DataTexture(pixels, columns, rows);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}
