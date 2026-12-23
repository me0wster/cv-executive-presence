#!/usr/bin/env node
/*
 * Builds public/world/manhattan.bin, the real Manhattan the 3D scene draws.
 *
 *   node scripts/build-city-data.mjs            (downloads are cached)
 *   node scripts/build-city-data.mjs --refresh  (download everything again)
 *
 * Sources (credited in the site footer and public/world/NOTICE.txt):
 * - NYC Open Data: building footprints, borough boundaries, street
 *   centrelines, street tree census, landmark façade materials.
 * - OpenStreetMap (ODbL): tower setbacks and colours, parks, park water, and
 *   New Jersey's shore and buildings.
 *
 * Buildings the camera passes become prisms: their real outline, courtyards
 * included, from one height to another. Each wall knows whether it has windows,
 * is a blank party wall, or is hidden by the building next door. Distant
 * buildings, spires and pitched roofs are boxes: a position, a size, a turn, a
 * bottom and top and a taper. The decoder is lib/world/scene/city-data.ts; keep the two in step.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { project } from "./projection.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, "node_modules/.cache/city-data");
const OUT = join(ROOT, "public/world/manhattan.bin");
const REFRESH = process.argv.includes("--refresh");

/* -------------------------------------------------------------------------- */
/* Extent, in the turned frame of projection.mjs                              */
/* -------------------------------------------------------------------------- */

const FEET = 0.3048;

/** Everything outside this is dropped (metres, in the turned frame). */
const EXTENT = { x0: -9000, x1: 9000, y0: -16000, y1: 16000 };

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function cached(name, request) {
  mkdirSync(CACHE, { recursive: true });
  const key = createHash("sha1").update(request.key).digest("hex").slice(0, 10);
  const file = join(CACHE, `${name}-${key}.json`);
  if (!REFRESH && existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  for (let attempt = 0; attempt < 5; attempt += 1) {
    process.stdout.write(`  downloading ${name}…`);
    try {
      const response = await request.run();
      const text = await response.text();
      const json = JSON.parse(text);
      if (!response.ok) throw new Error(text.slice(0, 300));
      // Overpass answers 200 with whatever it has when a query times out.
      if (json.remark?.includes("runtime error")) throw new Error(json.remark);
      writeFileSync(file, text);
      console.log(` ${(text.length / 1e6).toFixed(1)} MB`);
      return json;
    } catch (error) {
      const wait = 8 * 2 ** attempt;
      const last = attempt === 4;
      console.log(` failed (${String(error.message).slice(0, 80)})${last ? "" : `, retrying in ${wait}s`}`);
      if (!last) await sleep(wait * 1000);
    }
  }
  throw new Error(`Could not download ${name}`);
}

function nycOpenData(name, id, params, format = "json") {
  const url = `https://data.cityofnewyork.us/resource/${id}.${format}?${new URLSearchParams(params)}`;
  return cached(name, { key: url, run: () => fetch(url) });
}

async function overpass(name, query) {
  const result = await cached(name, {
    key: query,
    run: () =>
      fetch("https://overpass-api.de/api/interpreter", {
        method: "POST",
        headers: { "User-Agent": "build-city-data/1.0" },
        body: new URLSearchParams({ data: query }),
      }),
  });
  return result.elements;
}

function signedArea(ring) {
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    sum += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return sum / 2;
}
const area = (ring) => Math.abs(signedArea(ring));

function inside(x, y, ring) {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

function bounds(ring) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [x, y] of ring) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, x1, y0, y1 };
}

function centroid(ring) {
  const a = signedArea(ring);
  if (Math.abs(a) < 0.01) return ring[0];
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const cross = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    cx += (ring[j][0] + ring[i][0]) * cross;
    cy += (ring[j][1] + ring[i][1]) * cross;
  }
  return [cx / (6 * a), cy / (6 * a)];
}

/** Douglas–Peucker. */
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const [bx, by] = points[b];
    const length = Math.hypot(bx - ax, by - ay);
    let worst = 0;
    let index = -1;
    for (let i = a + 1; i < b; i += 1) {
      const [x, y] = points[i];
      const d =
        length > 1
          ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length
          : Math.hypot(x - ax, y - ay);
      if (d > worst) {
        worst = d;
        index = i;
      }
    }
    if (worst > tolerance) {
      keep[index] = 1;
      stack.push([a, index], [index, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Keeps the part of a ring where (axis value - at) * side >= 0. */
function clip(ring, axis, at, side) {
  const out = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const a = ring[j];
    const b = ring[i];
    const da = (a[axis] - at) * side;
    const db = (b[axis] - at) * side;
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    if (db >= 0) out.push(b);
  }
  return out;
}

/** Convex hull (monotone chain). */
function hull(ring) {
  const points = [...ring].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2], out[out.length - 1]];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(points), ...half(points.reverse())];
}

const boxArea = (b) => (b.x1 - b.x0) * (b.y1 - b.y0);

/** The turn at which the ring's bounding box is smallest (0–90°). */
function bestTurn(ring) {
  let best = { size: Infinity, turn: 0 };
  const tried = new Set();
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const dx = ring[i][0] - ring[j][0];
    const dy = ring[i][1] - ring[j][1];
    if (Math.hypot(dx, dy) < 2) continue;
    let turn = Math.atan2(dy, dx) % (Math.PI / 2);
    if (turn < 0) turn += Math.PI / 2;
    const key = Math.round(turn * 200);
    if (tried.has(key)) continue;
    tried.add(key);
    const size = boxArea(bounds(rotate(ring, -turn)));
    if (size < best.size) best = { size, turn };
  }
  return best.turn;
}

function rotate(ring, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return ring.map(([x, y]) => [x * c - y * s, x * s + y * c]);
}

/**
 * Covers a footprint with rectangles that all share one turn. L-, U- and
 * wedge-shaped footprints are cut where it saves the most empty space.
 */
function toRectangles(ring, maxCuts) {
  const turn = bestTurn(ring);
  const pieces = [];
  const split = (piece, cuts) => {
    const box = bounds(piece);
    const size = boxArea(box);
    const filled = area(piece);
    // Drops slivers left by the cuts. A whole part this small is a real spire.
    if (filled < (cuts < maxCuts ? 4 : 0.1)) return;
    if (cuts > 0 && filled / size < 0.82 && filled > 120) {
      let best = null;
      for (const axis of [0, 1]) {
        const lo = axis === 0 ? box.x0 : box.y0;
        const hi = axis === 0 ? box.x1 : box.y1;
        for (let f = 0.1; f < 0.95; f += 0.1) {
          const at = lo + (hi - lo) * f;
          const a = clip(piece, axis, at, 1);
          const b = clip(piece, axis, at, -1);
          if (a.length < 3 || b.length < 3) continue;
          const cost = boxArea(bounds(a)) + boxArea(bounds(b));
          if (!best || cost < best.cost) best = { cost, a, b };
        }
      }
      if (best && best.cost < size * 0.92) {
        split(best.a, cuts - 1);
        split(best.b, cuts - 1);
        return;
      }
    }
    // What is still not a rectangle shrinks to the footprint's true area, so
    // it never spills over the street.
    const shrink = Math.sqrt(Math.min(1, filled / size));
    const cx = (box.x0 + box.x1) / 2;
    const cy = (box.y0 + box.y1) / 2;
    const [[x, y]] = rotate([[cx, cy]], turn);
    pieces.push({ x, y, w: (box.x1 - box.x0) * shrink, d: (box.y1 - box.y0) * shrink, turn });
  };
  split(rotate(ring, -turn), maxCuts);
  return pieces;
}

/** Looks up which polygon a point is in. */
class PolygonIndex {
  constructor(items, cell = 60) {
    this.cell = cell;
    this.cells = new Map();
    for (const item of items) {
      const b = bounds(item.ring);
      for (let i = Math.floor(b.x0 / cell); i <= Math.floor(b.x1 / cell); i += 1) {
        for (let j = Math.floor(b.y0 / cell); j <= Math.floor(b.y1 / cell); j += 1) {
          const key = `${i},${j}`;
          if (!this.cells.has(key)) this.cells.set(key, []);
          this.cells.get(key).push(item);
        }
      }
    }
  }
  find(x, y) {
    const list = this.cells.get(`${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`);
    return list?.find((item) => inside(x, y, item.ring));
  }
}

const inExtent = ([x, y]) => x > EXTENT.x0 && x < EXTENT.x1 && y > EXTENT.y0 && y < EXTENT.y1;

function largestRing(geometry) {
  if (!geometry) return null;
  const rings =
    geometry.type === "MultiPolygon"
      ? geometry.coordinates.map((polygon) => polygon[0])
      : [geometry.coordinates[0]];
  return rings
    .map((ring) => ring.map(([lon, lat]) => project(lon, lat)))
    .reduce((a, b) => (area(a) >= area(b) ? a : b));
}

/** A footprint's courtyards. */
function courtyards(geometry, outer) {
  const polygons = geometry.type === "MultiPolygon" ? geometry.coordinates : [geometry.coordinates];
  return polygons
    .flatMap((polygon) => polygon.slice(1))
    .map((ring) => ring.map(([lon, lat]) => project(lon, lat)))
    .filter((ring) => area(ring) > 25 && inside(...ring[0], outer));
}

const wayRing = (way) => way.geometry.map((p) => project(p.lon, p.lat));

/**
 * Joins OSM ways end to end into as few lines as possible. With `flip`, a way
 * may be turned round to fit (coastlines must not be: their direction says
 * which side is land).
 */
function stitch(lines, flip = false) {
  const key = (p) => `${p.lat.toFixed(7)},${p.lon.toFixed(7)}`;
  const open = lines.map((line) => [...line]);
  const result = [];
  while (open.length) {
    let line = open.pop();
    let grown = true;
    while (grown) {
      grown = false;
      for (let i = 0; i < open.length; i += 1) {
        const other = open[i];
        if (key(other[0]) === key(line[line.length - 1])) line = [...line, ...other.slice(1)];
        else if (key(other[other.length - 1]) === key(line[0])) line = [...other, ...line.slice(1)];
        else if (flip && key(other[other.length - 1]) === key(line[line.length - 1])) line = [...line, ...other.reverse().slice(1)];
        else if (flip && key(other[0]) === key(line[0])) line = [...other.reverse(), ...line.slice(1)];
        else continue;
        open.splice(i, 1);
        grown = true;
        break;
      }
    }
    result.push(line);
  }
  return result;
}

/** The outer rings of a way or multipolygon relation. */
function outerRings(element) {
  if (element.type === "way") return [wayRing(element)];
  const outers = element.members.filter((m) => m.role === "outer" && m.geometry).map((m) => m.geometry);
  return stitch(outers, true).map((line) => line.map((p) => project(p.lon, p.lat)));
}

const KIND = { glass: 0, stone: 1, brick: 2, brownstone: 3, plain: 4 };

/** Used where no colour is recorded. */
const COLOURS = {
  glass: ["#8FA6BA", "#7D93A6", "#98A9A6", "#6F8799", "#A39484", "#5F7486"],
  stone: ["#D9CDB6", "#C9B99C", "#E2D8C6", "#BFAE90", "#CFC8BA"],
  brick: ["#8F5B4A", "#7F5041", "#9A6850", "#8A6350", "#AE8F74", "#74503F"],
  brownstone: ["#6B4E40", "#7A5B4B", "#645047"],
  plain: ["#A7ABB0"],
};

const NAMED = {
  black: "#2B2D30", white: "#EDEBE6", beige: "#D8CDB4", brown: "#7A5640", gray: "#8C8E90",
  grey: "#8C8E90", lightgray: "#C4C5C6", lightgrey: "#C4C5C6", darkgray: "#5E6164", darkgrey: "#5E6164",
  silver: "#B4B8BC", red: "#94473A", maroon: "#6B3229", tan: "#C6AE8B", lightblue: "#9DB6C6",
  blue: "#6D8CA6", darkblue: "#41566C", green: "#6B8A7A", darkgreen: "#4B6457", yellow: "#C9B06A",
  orange: "#B4704A", pink: "#C9A398", cream: "#E6DCC2", ivory: "#E9E3D2", tomato: "#A5553F",
  sienna: "#96573A", brickred: "#94473A", lightbrown: "#A98A6C", gold: "#B8964F", darkred: "#72322A",
};

function parseColour(value) {
  if (!value) return null;
  const text = value.trim().toLowerCase().replace(/[\s_-]/g, "");
  if (/^#[0-9a-f]{6}$/.test(text)) return text;
  if (/^#[0-9a-f]{3}$/.test(text)) return `#${[...text.slice(1)].map((c) => c + c).join("")}`;
  return NAMED[text] ?? null;
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Keeps recorded colours believable in sunlight: nothing pure black, white or neon. */
function tameColour(hex) {
  const c = rgb(hex);
  const mean = (c[0] + c[1] + c[2]) / 3;
  return c.map((v) => Math.round(Math.min(232, Math.max(34, mean + (v - mean) * 0.85))));
}

/** A repeatable 0–1 value from a number, so rebuilding gives the same city. */
function hash(seed, salt) {
  let t = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function kindFromLandmark(material = "") {
  const m = material.toLowerCase();
  if (m.includes("brownstone")) return "brownstone";
  if (/buff|tan|white|yellow|roman/.test(m) && m.includes("brick")) return "stone";
  if (m.includes("brick")) return "brick";
  if (/glass|curtain/.test(m)) return "glass";
  if (/stone|iron|marble|granite|stucco|terra|concrete|masonry/.test(m)) return "stone";
  return null;
}

function kindFromTags(tags, colour) {
  const m = (tags["building:material"] ?? tags["building:facade:material"] ?? "").toLowerCase();
  if (m.includes("glass")) return "glass";
  if (m.includes("brick")) {
    // Light brick reads as stone from the air.
    if (colour && Math.min(...rgb(colour)) > 150) return "stone";
    return "brick";
  }
  if (/metal|copper|steel/.test(m)) return "plain";
  if (/concrete|stone|marble|masonry|plaster|stucco/.test(m)) return "stone";
  return null;
}

/** A likely material, from the building's height and year. */
function guessKind(h, year, seed, size = 0) {
  const r = hash(seed, 1);
  // Big, low and old: museums, stations and libraries.
  if (size > 6000 && h < 45 && year < 1950) return "stone";
  if (h > 45) {
    if (year > 1955) return r < 0.62 ? "glass" : r < 0.88 ? "stone" : "brick";
    return r < 0.68 ? "stone" : "brick";
  }
  if (h > 24) return year > 1985 && r < 0.3 ? "glass" : r < 0.42 ? "brick" : "stone";
  return r < 0.48 ? "brick" : r < 0.66 ? "brownstone" : "stone";
}

/* -------------------------------------------------------------------------- */
/* Build                                                                      */
/* -------------------------------------------------------------------------- */

console.log("NYC Open Data");
const manhattan = await nycOpenData(
  "footprints-manhattan",
  "5zhs-2jue",
  {
    $select: "the_geom,bin,height_roof,construction_year",
    $where: "bin between 1000000 and 1999999",
    $limit: "80000",
  },
  "geojson"
);
const outer = await nycOpenData(
  "footprints-outer",
  "5zhs-2jue",
  {
    $select: "the_geom,bin,height_roof,construction_year",
    $where:
      "bin between 2000000 and 4999999 and within_box(the_geom,40.85,-74.03,40.665,-73.90) and (shape_area > 2600 or height_roof > 60)",
    $limit: "60000",
  },
  "geojson"
);
const boroughs = await nycOpenData("boroughs", "gthc-hcne", { $limit: "10" }, "geojson");
const streetLines = await nycOpenData(
  "centrelines",
  "inkn-q76z",
  {
    $select: "the_geom,streetwidth,rw_type",
    $where: "boroughcode='1' and rw_type in ('1','2','3','9')",
    $limit: "30000",
  },
  "geojson"
);
const census = await nycOpenData("street-trees", "uvpi-gqnh", {
  $select: "latitude,longitude,tree_dbh",
  $where: "borocode='1' and status='Alive' and tree_dbh >= 7",
  $order: "tree_id",
  $limit: "80000",
});
const landmarkMaterials = await nycOpenData("landmark-materials", "gpmc-yuvp", {
  $select: "bin,mat_prim",
  $where: "borough='MN'",
  $limit: "60000",
});

console.log("OpenStreetMap");
const MANHATTAN_BBOX = "40.698,-74.022,40.882,-73.905";
const parts = await overpass(
  "building-parts",
  `[out:json][timeout:150];way["building:part"](${MANHATTAN_BBOX});out tags geom qt;`
);
const coloured = await overpass(
  "building-colours",
  `[out:json][timeout:120];(way["building"]["building:colour"](${MANHATTAN_BBOX});way["building"]["building:material"](${MANHATTAN_BBOX}););out tags center qt;`
);
const green = await overpass(
  "parks",
  `[out:json][timeout:120];(way["leisure"="park"](${MANHATTAN_BBOX});relation["leisure"="park"](${MANHATTAN_BBOX});way["natural"="water"](40.764,-73.983,40.801,-73.948);relation["natural"="water"](40.764,-73.983,40.801,-73.948);way["leisure"="pitch"](40.764,-73.983,40.801,-73.948);way["landuse"="grass"](40.764,-73.983,40.801,-73.948););out geom;`
);
const coast = await overpass(
  "coastline",
  `[out:json][timeout:120];way["natural"="coastline"](40.63,-74.12,40.95,-73.89);out geom;`
);
// Hudson County and the Palisades: a strip along the river, larger buildings only.
const NEW_JERSEY =
  "40.690 -74.075 40.690 -74.030 40.735 -74.024 40.768 -74.010 40.820 -73.972 40.856 -73.955 40.862 -73.985 40.775 -74.050 40.730 -74.075";
const jersey = await overpass(
  "new-jersey",
  `[out:json][timeout:170];way["building"](poly:"${NEW_JERSEY}")(if:length()>62);out tags geom qt;`
);

console.log("Building the city");

/* ---------- Footprints ---------- */

const footprints = [];
for (const [features, shore] of [[manhattan.features, false], [outer.features, true]]) {
  for (const { geometry, properties } of features) {
    const h = Number(properties.height_roof) * FEET;
    const ring = largestRing(geometry);
    if (!ring || !(h >= 3)) continue;
    const size = area(ring);
    if (size < 40 || !inExtent(ring[0])) continue;
    footprints.push({
      ring,
      holes: shore ? [] : courtyards(geometry, ring),
      h,
      size,
      shore,
      bin: Number(properties.bin),
      year: Number(properties.construction_year) || 1910,
      parts: [],
    });
  }
}
const index = new PolygonIndex(footprints);

const materialByBin = new Map(landmarkMaterials.map((row) => [Number(row.bin), kindFromLandmark(row.mat_prim)]));

for (const element of coloured) {
  const footprint = element.center && index.find(...project(element.center.lon, element.center.lat));
  if (footprint) footprint.tags = element.tags;
}

const metres = (value) => {
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return NaN;
  return /'|ft/.test(value) ? n * FEET : n;
};

const looseParts = [];
for (const way of parts) {
  const { tags } = way;
  if (!way.geometry || way.geometry.length < 4) continue;
  const top = metres(tags.height) || metres(tags["building:levels"]) * 3.6;
  const bottom = metres(tags.min_height) || metres(tags["building:min_level"]) * 3.6 || 0;
  const ring = wayRing(way);
  const size = area(ring);
  const spire = tags["roof:shape"] === "pyramidal" && top - bottom > 15;
  if (!(top > 3) || (!spire && (top - bottom < 2.5 || size < 14))) continue;
  const part = { ring, size, top, bottom, tags, id: way.id };
  const owner = index.find(...centroid(ring));
  if (owner) owner.parts.push(part);
  else looseParts.push(part);
}

/* ---------- Boxes ---------- */

const boxes = [];
const prisms = [];
const FLAG = { shore: 8, roof: 16, isNew: 8 };

function pickColour(kind, recorded, seed) {
  if (recorded) return tameColour(recorded);
  const list = COLOURS[kind];
  return rgb(list[Math.floor(hash(seed, 2) * list.length)]);
}

function addBox(piece, bottom, top, look, extra = {}) {
  boxes.push({
    x: piece.x,
    y: piece.y,
    w: Math.max(0.6, piece.w),
    d: Math.max(0.6, piece.d),
    turn: piece.turn,
    bottom,
    top,
    taper: 1,
    roof: false,
    ...look,
    ...extra,
  });
}

const WALL = { windows: 0, blank: 1, hidden: 2 };

/** Every footprint (other than `self`) that a point is in. */
function neighbour(x, y, self) {
  const list = index.cells.get(`${Math.floor(x / index.cell)},${Math.floor(y / index.cell)}`) ?? [];
  return list.find((item) => item !== self && inside(x, y, item.ring));
}

/** Open, clean and turning the given way (1 anticlockwise, -1 clockwise). */
function tidy(ring, way, tolerance) {
  // Start from a corner: simplifying keeps the first point.
  let corner = 0;
  const [cx, cy] = centroid(ring);
  ring.forEach(([x, y], i) => {
    if (Math.hypot(x - cx, y - cy) > Math.hypot(ring[corner][0] - cx, ring[corner][1] - cy)) corner = i;
  });
  const closed = ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1];
  const open = closed ? ring.slice(0, -1) : ring;
  corner %= open.length;
  const turned = [...open.slice(corner), ...open.slice(0, corner), open[corner]];
  const points = simplify(turned, tolerance).slice(0, -1);
  return Math.sign(signedArea(points)) === way ? points : points.reverse();
}

function addPrism(rings, bottom, top, look, { self = null, roof = false } = {}) {
  const tolerance = top > 60 ? 0.6 : 0.9;
  const tidied = rings
    .map((ring, i) => tidy(ring, i === 0 ? 1 : -1, tolerance))
    .filter((ring, i) => i === 0 || ring.length >= 3)
    .map((ring) => ring.slice(0, 255));
  if (tidied[0].length < 3 || top - bottom < 0.5) return;
  const walls = tidied.map((ring) =>
    ring.map(([ax, ay], i) => {
      const [bx, by] = ring[(i + 1) % ring.length];
      const length = Math.hypot(bx - ax, by - ay) || 1;
      let covered = 0;
      let hidden = 0;
      for (const t of [0.12, 0.5, 0.88]) {
        const x = ax + (bx - ax) * t + ((by - ay) / length) * 1.3;
        const y = ay + (by - ay) * t - ((bx - ax) / length) * 1.3;
        const other = neighbour(x, y, self);
        if (!other) continue;
        covered += 1;
        // Surveyed neighbours may be lower than their recorded height here.
        if (!other.parts.length && other.h >= top - 0.4 && bottom < 1) hidden += 1;
      }
      return hidden === 3 ? WALL.hidden : covered >= 2 && bottom < 30 && top < 75 ? WALL.blank : WALL.windows;
    })
  );
  prisms.push({ seed: self?.bin ?? Math.round(tidied[0][0][0] * 10), rings: tidied, walls, bottom, top, roof, isNew: (self?.year ?? 0) > 2014, ...look });
}

function addPart(part, base) {
  const { tags, top, bottom, ring } = part;
  const recorded = parseColour(tags["building:colour"]) ?? base.recorded;
  const kind = kindFromTags(tags, recorded) ?? base.kind;
  const look = { kind, colour: pickColour(kind, recorded, base.seed), shore: base.shore };
  const shape = tags["roof:shape"];
  let roofHeight = 0;
  let taper = 1;
  if (/pyramidal|dome|onion|cone|round|hipped/.test(shape ?? "")) {
    const { x0, x1, y0, y1 } = bounds(ring);
    roofHeight = Math.min(top - bottom, metres(tags["roof:height"]) || Math.min(x1 - x0, y1 - y0) * 0.45);
    taper = shape === "pyramidal" || shape === "cone" ? 0.04 : shape === "hipped" ? 0.35 : 0.5;
  }
  const wallTop = top - roofHeight;
  if (wallTop - bottom > 1) {
    addPrism([ring], bottom, wallTop, look, { self: base.self, roof: roofHeight === 0 && part.size > 150 });
  }
  for (const piece of toRectangles(ring, 2)) {
    if (roofHeight > 1) {
      const roofColour = parseColour(tags["roof:colour"]);
      addBox(piece, wallTop, top, {
        ...look,
        kind: "plain",
        colour: roofColour ? tameColour(roofColour) : look.colour,
      }, { taper });
    }
  }
}

let withParts = 0;
for (const f of footprints) {
  const seed = f.bin;
  const recorded = parseColour(f.tags?.["building:colour"]);
  const kind =
    (f.tags && kindFromTags(f.tags, recorded)) ?? materialByBin.get(f.bin) ?? guessKind(f.h, f.year, seed, f.size);
  const base = { kind, recorded, seed, shore: f.shore, self: f };
  const look = { kind, colour: pickColour(kind, recorded, seed), shore: f.shore };

  // Surveyed parts replace the plain block when they cover most of it.
  const grounded = f.parts.filter((p) => p.bottom < 12).reduce((sum, p) => sum + p.size, 0);
  if (grounded > f.size * 0.6) {
    withParts += 1;
    f.parts.forEach((part) => addPart(part, base));
    continue;
  }
  // Or only the tower was surveyed: put it on a podium of the whole footprint.
  if (f.parts.length && Math.max(...f.parts.map((p) => p.top)) > f.h * 0.8) {
    withParts += 1;
    const raised = f.parts.map((p) => p.bottom).filter((v) => v > 8 && v < 50);
    const podium = raised.length ? Math.min(...raised) : Math.min(24, ...f.parts.map((p) => p.top * 0.8));
    addPrism([f.ring, ...f.holes], 0, podium, look, { self: f });
    f.parts.forEach((part) => addPart(part, base));
    continue;
  }
  f.parts.filter((part) => part.top > f.h + 3).forEach((part) => addPart(part, base));

  // Harlem and the far shores are only ever seen from a distance.
  const [, north] = f.ring[0];
  const distant = f.shore || north > 4200;
  if (distant && f.size < 90 && f.h < 20) continue;
  if (distant) {
    for (const piece of toRectangles(f.ring, 0)) addBox(piece, 0, f.h, look);
    continue;
  }

  const rings = [f.ring, ...f.holes];
  const largest = toRectangles(f.ring, 2).reduce((a, b) => (a.w * a.d >= b.w * b.d ? a : b), { w: 0, d: 0 });
  const small = Math.min(largest.w, largest.d) < 14;
  // Upper storeys follow the outline where it is simple, and otherwise stand on
  // its largest wing.
  const simple = f.holes.length === 0 && f.size > 0.86 * area(hull(f.ring));
  const setBack = (scale, bottom, top, options) => {
    if (simple) {
      const [cx, cy] = centroid(f.ring);
      addPrism([f.ring.map(([x, y]) => [cx + (x - cx) * scale, cy + (y - cy) * scale])], bottom, top, look, { self: f, ...options });
    } else {
      addBox({ ...largest, w: largest.w * scale, d: largest.d * scale }, bottom, top, look, options);
    }
  };
  if (f.h > 48 && f.year > 1915 && f.year < 1962 && !small) {
    // The 1916 zoning law's setbacks, where nobody has surveyed the real ones.
    const a = f.h * (0.52 + hash(seed, 4) * 0.14);
    const b = f.h * (0.78 + hash(seed, 5) * 0.08);
    addPrism(rings, 0, a, look, { self: f });
    setBack(0.81, a, b);
    setBack(0.58, b, f.h, { roof: true });
  } else if (f.h > 60 && !small) {
    // Later towers: a set-back mechanical floor on top.
    addPrism(rings, 0, f.h - 7, look, { self: f });
    setBack(0.7, f.h - 7, f.h);
  } else {
    addPrism(rings, 0, f.h, look, { self: f, roof: f.size > 90 });
  }
}

/* ---------- Land ---------- */

const landRings = [];
for (const { geometry, properties } of boroughs.features) {
  const isManhattan = /manhattan/i.test(properties.boroname ?? "");
  for (const polygon of geometry.coordinates) {
    const ring = polygon[0].map(([lon, lat]) => project(lon, lat));
    if (area(ring) < 6000) continue;
    const b = bounds(ring);
    if (b.x1 < EXTENT.x0 || b.x0 > EXTENT.x1 * 2 || b.y1 < EXTENT.y0 || b.y0 > EXTENT.y1) continue;
    landRings.push({ points: simplify(ring, isManhattan ? 5 : 14), manhattan: isManhattan });
  }
}
const onManhattan = new PolygonIndex(landRings.filter((l) => l.manhattan).map((l) => ({ ring: l.points })), 400);

for (const part of looseParts) {
  const [x, y] = centroid(part.ring);
  if (!onManhattan.find(x, y)) continue;
  addPart(part, { kind: guessKind(part.top, 1990, part.id), recorded: null, seed: part.id, shore: false });
}

// New Jersey: the mainland coastline (land is on its left), closed off to the west.
{
  const lines = stitch(coast.map((way) => way.geometry));
  const hoboken = { lat: 40.7359802, lon: -74.0268477 };
  const line = lines.find((l) => l.some((p) => Math.abs(p.lat - hoboken.lat) < 1e-6 && Math.abs(p.lon - hoboken.lon) < 1e-6));
  if (!line) throw new Error("New Jersey's coastline was not found");
  const shore = simplify(line.map((p) => project(p.lon, p.lat)), 12);
  // The stretch that faces Manhattan, from the Kill van Kull to the north.
  let facing = shore.filter(([, y]) => y > -13500 && y < 17000);
  // Where the tidal Hudson ends, the coastline jumps east across it and runs
  // back down the far bank. New Jersey stops at that jump.
  const crossing = facing.findIndex((p, i) => i > 0 && p[0] - facing[i - 1][0] > 1000);
  if (crossing < 0) throw new Error("The coastline's crossing of the Hudson was not found");
  facing = facing.slice(0, crossing);
  const first = facing[0];
  const last = facing[facing.length - 1];
  const west = -16000;
  landRings.push({
    points: [...facing, [west, last[1]], [west, first[1]]],
    manhattan: false,
  });
}
let jerseyCount = 0;
for (const way of jersey) {
  if (!way.geometry || way.geometry.length < 4) continue;
  const ring = wayRing(way);
  const size = area(ring);
  const { tags } = way;
  const h = metres(tags.height) || metres(tags["building:levels"]) * 3.3 || 8 + hash(way.id, 6) * 5;
  if (!inExtent(ring[0]) || (size < 230 && h < 25)) continue;
  const recorded = parseColour(tags["building:colour"]);
  const kind = kindFromTags(tags, recorded) ?? guessKind(h, h > 45 ? 1995 : 1920, way.id);
  const look = { kind, colour: pickColour(kind, recorded, way.id), shore: true };
  for (const piece of toRectangles(ring, 0)) addBox(piece, 0, h, look);
  jerseyCount += 1;
}

/* ---------- Parks, water and trees ---------- */

const parkRings = [];
const waterRings = [];
const clearings = [];
for (const element of green) {
  const { tags } = element;
  for (const ring of outerRings(element)) {
    if (ring.length < 4) continue;
    const size = area(ring);
    if (tags.leisure === "park" && size > 2500) {
      const [x, y] = centroid(ring);
      if (onManhattan.find(x, y)) parkRings.push({ points: simplify(ring, 4), size, name: tags.name });
    } else if (tags.natural === "water" && size > 600) {
      waterRings.push({ points: simplify(ring, 2.5), name: tags.name, river: tags.water === "river" });
    } else if ((tags.leisure === "pitch" || tags.landuse === "grass") && size > 1800) {
      clearings.push({ ring });
    }
  }
}
const central = parkRings.reduce((a, b) => (a.size > b.size ? a : b));
console.log(`  largest park: ${central.name}; water: ${waterRings.map((w) => w.name).filter(Boolean).join(", ")}`);

const trees = [];
{
  const clear = new PolygonIndex([...clearings, ...waterRings.map((w) => ({ ring: w.points }))]);
  let serial = 1;
  for (const park of parkRings) {
    const b = bounds(park.points);
    const wanted = Math.min(15000, Math.round(park.size / (park === central ? 190 : b.y0 > 2600 ? 1400 : 420)));
    let planted = 0;
    for (let tries = 0; tries < wanted * 5 && planted < wanted; tries += 1) {
      serial += 1;
      const x = b.x0 + hash(serial, 7) * (b.x1 - b.x0);
      const y = b.y0 + hash(serial, 8) * (b.y1 - b.y0);
      // Some parks take in open water, so trees also need land under them.
      if (!inside(x, y, park.points) || !onManhattan.find(x, y) || clear.find(x, y) || index.find(x, y)) continue;
      trees.push([x, y, 1]);
      planted += 1;
    }
  }
  // Street trees where they really stand: a quarter of them where the camera
  // passes over, fewer uptown.
  census.forEach((tree, i) => {
    const [x, y] = project(Number(tree.longitude), Number(tree.latitude));
    const keep = y < 2600 ? 0.24 : 0.05;
    if (hash(i, 9) < keep) trees.push([x, y, 0]);
  });
}

/* ---------- Streets ---------- */

const streets = [];
for (const { geometry, properties } of streetLines.features) {
  const width = (Number(properties.streetwidth) || 32) * FEET;
  const lines = geometry.type === "MultiLineString" ? geometry.coordinates : [geometry.coordinates];
  for (const line of lines) {
    const points = simplify(line.map(([lon, lat]) => project(lon, lat)), 3);
    for (let i = 1; i < points.length; i += 1) {
      const [a, b] = [points[i - 1], points[i]];
      // Streets are flat, so stretches that bridge the water are left out.
      if (!onManhattan.find((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 4) streets.push([...a, ...b, width]);
    }
  }
}

/* ---------- Bridges and landmarks (placed by hand from public figures) ---------- */

/** Mid-span, a point towards the far end, main span, half-length, tower and deck heights (m). */
const bridges = [
  { name: "Brooklyn Bridge", mid: [-73.99667, 40.70594], to: [-73.99192, 40.70218], span: 486, half: [780, 640], tower: 84, deck: 40, width: 26, stone: true },
  { name: "Manhattan Bridge", mid: [-73.99069, 40.70735], to: [-73.98755, 40.70098], span: 448, half: [820, 760], tower: 102, deck: 41, width: 36 },
  { name: "Williamsburg Bridge", mid: [-73.97236, 40.71375], to: [-73.96160, 40.71025], span: 488, half: [1000, 960], tower: 94, deck: 41, width: 36 },
  { name: "Queensboro Bridge", mid: [-73.95430, 40.75690], to: [-73.94065, 40.75078], span: 360, half: [640, 900], tower: 106, deck: 41, width: 30 },
  { name: "George Washington Bridge", mid: [-73.95270, 40.85170], to: [-73.96295, 40.85403], span: 1067, half: [1300, 1300], tower: 184, deck: 65, width: 36 },
].map(({ mid, to, ...rest }) => {
  const [x, y] = project(...mid);
  const [tx, ty] = project(...to);
  return { ...rest, x: Math.round(x), y: Math.round(y), turn: Number(Math.atan2(ty - y, tx - x).toFixed(4)) };
});

/** These are modelled in landmarks.ts, from their real position, turn and outline. */
const landmark = (lon, lat) => {
  const [x, y] = project(lon, lat);
  const ring = index.find(x, y)?.ring;
  if (!ring) throw new Error(`No footprint found for the landmark at ${lon}, ${lat}`);
  const [cx, cy] = centroid(ring);
  return {
    x: Math.round(cx * 10) / 10,
    y: Math.round(cy * 10) / 10,
    turn: Number(bestTurn(ring).toFixed(4)),
    ring: simplify(ring, 1.5).slice(0, -1).map(([px, py]) => [Number((px - cx).toFixed(1)), Number((py - cy).toFixed(1))]),
  };
};
const landmarks = {
  oneWorldTrade: landmark(-74.01317, 40.71301),
  flatiron: landmark(-73.98969, 40.74106),
  liberty: landmark(-74.04447, 40.68925),
};

/** Makes room for the buildings landmarks.ts models. */
const clearOfLandmarks = (x, y, top) => {
  const near = (at, reach) => Math.hypot(x - at.x, y - at.y) < reach;
  return !(near(landmarks.oneWorldTrade, top > 60 ? 52 : 34) || near(landmarks.flatiron, 26) || near(landmarks.liberty, 70));
};
const finalBoxes = boxes.filter((box) => box.top - box.bottom >= 0.5 && clearOfLandmarks(box.x, box.y, box.top));
const finalPrisms = prisms
  .map((prism) => ({ ...prism, at: centroid(prism.rings[0]) }))
  .filter((prism) => clearOfLandmarks(...prism.at, prism.top));

/* -------------------------------------------------------------------------- */
/* Pack                                                                       */
/* -------------------------------------------------------------------------- */

// Neighbours next to each other: compresses better.
const order = (y, x) => Math.floor(-y / 150) * 100000 + x;
finalBoxes.sort((a, b) => order(a.y, a.x) - order(b.y, b.x));
finalPrisms.sort((a, b) => order(a.at[1], a.at[0]) - order(b.at[1], b.at[0]));
trees.sort((a, b) => order(a[1], a[0]) - order(b[1], b[0]));
streets.sort((a, b) => order(a[1], a[0]) - order(b[1], b[0]));

const QUANT = { x0: -17000, y0: -18000, step: 0.6, size: 0.5, turns: 128, fine: 0.25 };
const qx = (x) => Math.max(0, Math.min(65535, Math.round((x - QUANT.x0) / QUANT.step)));
const qy = (y) => Math.max(0, Math.min(65535, Math.round((y - QUANT.y0) / QUANT.step)));
const u16 = (list) => ({ type: "u16", data: Uint16Array.from(list, (v) => Math.max(0, Math.min(65535, Math.round(v)))) });
const u8 = (list) => ({ type: "u8", data: Uint8Array.from(list, (v) => Math.max(0, Math.min(255, Math.round(v)))) });
const ringColumns = (rings) => ({
  lengths: u16(rings.map((r) => r.points.length)),
  x: u16(rings.flatMap((r) => r.points.map((p) => qx(p[0])))),
  y: u16(rings.flatMap((r) => r.points.map((p) => qy(p[1])))),
});

const colourKey = (c) => c.join(",");

/** Reduces the city's colours to 256, merging the rarest into their nearest. */
const palette = (() => {
  const counts = new Map();
  for (const { colour } of [...finalBoxes, ...finalPrisms]) counts.set(colourKey(colour), (counts.get(colourKey(colour)) ?? 0) + 1);
  const ranked = [...counts].sort((a, b) => b[1] - a[1]).map(([key]) => key.split(",").map(Number));
  const colours = ranked.slice(0, 256);
  const lookup = new Map();
  for (const colour of ranked) {
    let best = 0;
    let distance = Infinity;
    colours.forEach((c, i) => {
      const d = (c[0] - colour[0]) ** 2 + (c[1] - colour[1]) ** 2 + (c[2] - colour[2]) ** 2;
      if (d < distance) {
        distance = d;
        best = i;
      }
    });
    lookup.set(colourKey(colour), best);
  }
  return { colours, lookup };
})();

landRings.sort((a, b) => Number(b.manhattan) - Number(a.manhattan));
const land = ringColumns(landRings);
const park = ringColumns(parkRings);
// Lakes and ponds only. The rivers are the harbour floor showing between the
// land outlines; drawn on top, their shapes covered the piers.
const water = ringColumns(waterRings.filter((w) => !w.river));

// Outlines: the first point of each prism, then steps from point to point.
const outline = { x: [], y: [], dx: [], dy: [], lengths: [], walls: [] };
const steps = (v) => Math.round(v / QUANT.fine);
for (const { rings, walls } of finalPrisms) {
  const [x, y] = [qx(rings[0][0][0]), qy(rings[0][0][1])];
  outline.x.push(x);
  outline.y.push(y);
  // In fine steps, rounded from the true position, so errors don't add up.
  let [px, py] = [0, 0];
  const [ox, oy] = [QUANT.x0 + x * QUANT.step, QUANT.y0 + y * QUANT.step];
  rings.forEach((ring, r) => {
    outline.lengths.push(ring.length);
    ring.forEach((point, i) => {
      const [nx, ny] = [steps(point[0] - ox), steps(point[1] - oy)];
      outline.dx.push(nx - px + 32768);
      outline.dy.push(ny - py + 32768);
      outline.walls.push(walls[r][i]);
      [px, py] = [nx, ny];
    });
  });
}

const columns = {
  prismX: u16(outline.x),
  prismY: u16(outline.y),
  prismRings: u8(finalPrisms.map((p) => p.rings.length)),
  prismBottom: u16(finalPrisms.map((p) => p.bottom / QUANT.size)),
  prismTop: u16(finalPrisms.map((p) => p.top / QUANT.size)),
  prismKind: u8(finalPrisms.map((p) => KIND[p.kind] + (p.isNew ? FLAG.isNew : 0) + (p.roof ? FLAG.roof : 0))),
  prismColour: u8(finalPrisms.map((p) => palette.lookup.get(colourKey(p.colour)))),
  // The same for every part of a building, so a tower's windows line up.
  prismSeed: u8(finalPrisms.map((p) => hash(p.seed, 12) * 255)),
  ringLengths: u8(outline.lengths),
  pointDX: u16(outline.dx),
  pointDY: u16(outline.dy),
  pointWall: u8(outline.walls),
  boxX: u16(finalBoxes.map((b) => qx(b.x))),
  boxY: u16(finalBoxes.map((b) => qy(b.y))),
  boxW: u16(finalBoxes.map((b) => b.w / QUANT.size)),
  boxD: u16(finalBoxes.map((b) => b.d / QUANT.size)),
  boxBottom: u16(finalBoxes.map((b) => b.bottom / QUANT.size)),
  boxTop: u16(finalBoxes.map((b) => b.top / QUANT.size)),
  boxTurn: u8(finalBoxes.map((b) => (b.turn / (Math.PI / 2)) * QUANT.turns)),
  boxTaper: u8(finalBoxes.map((b) => b.taper * 255)),
  boxKind: u8(finalBoxes.map((b) => KIND[b.kind] + (b.shore ? FLAG.shore : 0) + (b.roof ? FLAG.roof : 0))),
  boxColour: u8(finalBoxes.map((b) => palette.lookup.get(colourKey(b.colour)))),
  treeX: u16(trees.map((t) => qx(t[0]))),
  treeY: u16(trees.map((t) => qy(t[1]))),
  treePark: u8(trees.map((t) => t[2])),
  streetAX: u16(streets.map((s) => qx(s[0]))),
  streetAY: u16(streets.map((s) => qy(s[1]))),
  streetBX: u16(streets.map((s) => qx(s[2]))),
  streetBY: u16(streets.map((s) => qy(s[3]))),
  streetWidth: u8(streets.map((s) => s[4] * 4)),
  landLengths: land.lengths, landX: land.x, landY: land.y,
  parkLengths: park.lengths, parkX: park.x, parkY: park.y,
  waterLengths: water.lengths, waterX: water.x, waterY: water.y,
};

// 16-bit columns are stored as all low bytes, then all high bytes: neighbours
// share their high bytes, which gzip then squeezes out.
const chunks = [];
const layout = {};
let offset = 0;
for (const [name, { type, data }] of Object.entries(columns)) {
  let bytes = data;
  if (type === "u16") {
    bytes = new Uint8Array(data.length * 2);
    data.forEach((v, i) => {
      bytes[i] = v & 255;
      bytes[data.length + i] = v >> 8;
    });
  }
  layout[name] = [type, offset, data.length];
  chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  offset += bytes.byteLength;
}
const header = Buffer.from(
  JSON.stringify({
    version: 3,
    quant: QUANT,
    manhattanRings: landRings.filter((l) => l.manhattan).length,
    palette: palette.colours,
    bridges,
    landmarks,
    layout,
  })
);
const length = Buffer.alloc(4);
length.writeUInt32LE(header.length);
const packed = gzipSync(Buffer.concat([length, header, ...chunks]), { level: 9 });
writeFileSync(OUT, packed);

console.log(`  ${footprints.length} footprints, ${withParts} of them with surveyed parts; ${jerseyCount} in New Jersey`);
const wallCounts = Object.entries(WALL).map(([name, v]) => `${outline.walls.filter((w) => w === v).length} ${name}`);
console.log(`  ${finalPrisms.length} prisms, walls: ${wallCounts.join(", ")}`);
console.log(`  ${finalBoxes.length} boxes, ${streets.length} street segments, ${trees.length} trees`);
console.log(`  ${landRings.length} land outlines (${land.x.data.length} points), ${parkRings.length} parks`);
console.log(`  ${OUT.replace(`${ROOT}/`, "")}: ${(packed.length / 1024).toFixed(0)} KB`);
