#!/usr/bin/env node
/*
 * Builds the aerial photographs that colour the 3D city's roofs, streets and
 * shores (public/world/aerial-*.avif).
 *
 *   node scripts/build-aerial.mjs   (downloads are cached)
 *
 * Sources (credited in the site footer and public/world/NOTICE.txt):
 * - "near": Manhattan, from New York City's 2016 orthoimagery (CC BY 4.0). It is
 *   a true orthophoto: towers don't lean, so roofs line up with footprints.
 * - "far": everything around it, from USGS/USDA NAIP (public domain).
 *
 * Both are turned to the world's axes, have their haze and shade evened out,
 * and have their trees turned to autumn. The rectangles they cover are repeated
 * in lib/world/scene/aerial.ts; keep the two in step.
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { unproject } from "./projection.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, "node_modules/.cache/aerial");
const OUT = join(ROOT, "public/world");
mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });

/** Metres, in the turned frame: left, top (north), width, height. */
const NEAR = { x: -1420, y: 4300, width: 5080, height: 15000, pixels: [2688, 7936] };
const FAR = { x: -14000, y: 15000, width: 28000, height: 30000, pixels: [2800, 3000] };

async function download(file, url) {
  const path = join(CACHE, file);
  if (existsSync(path)) return readFileSync(path);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const response = await fetch(url);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      writeFileSync(path, bytes);
      return bytes;
    } catch (error) {
      if (attempt === 4) throw new Error(`${url}: ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** attempt));
    }
  }
}

async function inParallel(items, limit, run) {
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < items.length) await run(items[next++]);
    })
  );
}

/** Web Mercator, as a fraction of the world. */
const mercator = (lon, lat) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
};

/** Resamples a source into the turned rectangle, averaging `taps`² samples a pixel. */
function resample(area, taps, sample) {
  const [w, h] = area.pixels;
  const out = new Uint8Array(w * h * 3);
  const rgb = [0, 0, 0];
  const total = [0, 0, 0];
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      total.fill(0);
      for (let a = 0; a < taps; a += 1) {
        for (let b = 0; b < taps; b += 1) {
          const x = area.x + ((i + (a + 0.5) / taps) / w) * area.width;
          const y = area.y - ((j + (b + 0.5) / taps) / h) * area.height;
          sample(...mercator(...unproject(x, y)), rgb);
          total[0] += rgb[0];
          total[1] += rgb[1];
          total[2] += rgb[2];
        }
      }
      const at = (j * w + i) * 3;
      for (let c = 0; c < 3; c += 1) out[at + c] = total[c] / taps ** 2;
    }
  }
  return out;
}

/* ------------------------------- Colour --------------------------------- */

const raw = (pixels) => ({ raw: { width: pixels[0], height: pixels[1], channels: 3 } });

/**
 * Evens out haze, exposure and shade between and within photographs (each
 * neighbourhood is pulled towards the same brightness), and turns trees to
 * autumn: dark greens become gold, lawns stay mostly green.
 */
async function grade(image, pixels, { blur, even, mean, gold, lawn }) {
  const [w, h] = pixels;
  const blurred = (shrink, radius) =>
    sharp(image, raw(pixels))
      .resize(Math.round(w / shrink), Math.round(h / shrink), { fit: "fill" })
      .blur(radius)
      .resize(w, h, { fit: "fill", kernel: "cubic" })
      .raw()
      .toBuffer();
  // The neighbourhood's brightness, the photograph's colour cast, and what is
  // smooth (lawns) as opposed to rough (trees).
  const [local, cast, close] = await Promise.all([blurred(8, blur), blurred(32, 12), blurred(2, 1.6)]);
  const luma = (list, i) => list[i] * 0.3 + list[i + 1] * 0.59 + list[i + 2] * 0.11;
  const out = Buffer.alloc(image.length);
  for (let i = 0; i < image.length; i += 3) {
    const light = luma(local, i);
    const tone = Math.max(20, luma(cast, i));
    let [r, g, b] = [image[i], image[i + 1], image[i + 2]];
    // Missing photographs are black: a neutral city grey instead.
    const missing = Math.max(0, Math.min(1, (38 - light) / 14));
    const gain = Math.min(2.2, (mean / Math.max(light, 20)) ** even);
    // Three quarters of the way to a neutral average colour.
    r *= gain * (0.25 + (0.75 * tone) / Math.max(20, cast[i]));
    g *= gain * (0.25 + (0.75 * tone) / Math.max(20, cast[i + 1]));
    b *= gain * (0.25 + (0.75 * tone) / Math.max(20, cast[i + 2]));
    let y = r * 0.3 + g * 0.59 + b * 0.11;
    const green = Math.max(0, Math.min(1, (g - Math.max(r * 1.01, b) - 1) / 8));
    // Lawns are smooth and lighter than the trees around them.
    const rough = Math.abs(luma(image, i) - luma(close, i));
    const isLawn = Math.max(0, Math.min(1, (luma(close, i) - lawn) / 9)) * Math.max(0, 1 - rough / 14);
    const leaf = green * gold * (1 - isLawn);
    // Lawns: the green the haze took from them.
    const turf = green * isLawn;
    r += (y * 0.86 - r) * turf;
    g += (y * 1.1 - g) * turf;
    b += (y * 0.5 - b) * turf;
    const lit = 30 + y * 1.1;
    r += (lit * 1.13 - r) * leaf;
    g += (lit * 0.93 - g) * leaf;
    b += (lit * 0.55 - b) * leaf;
    y = mean * 0.85;
    out[i] = Math.max(0, Math.min(255, r + (y - r) * missing));
    out[i + 1] = Math.max(0, Math.min(255, g + (y - g) * missing));
    out[i + 2] = Math.max(0, Math.min(255, b + (y - b) * missing));
  }
  return out;
}

async function write(name, image, pixels, scale, quality) {
  const path = join(OUT, `${name}.avif`);
  await sharp(image, raw(pixels))
    .resize(Math.round(pixels[0] * scale), Math.round(pixels[1] * scale))
    .avif({ quality, effort: 4 })
    .toFile(path);
  console.log(`  ${name}.avif: ${(statSync(path).size / 1024).toFixed(0)} KB`);
}

/* --------------------------------- Near --------------------------------- */

async function near() {
  const zoom = 17;
  const n = 2 ** zoom;
  // Which tiles the turned rectangle touches.
  const wanted = new Map();
  for (let y = 0; y <= 150; y += 1) {
    for (let x = 0; x <= 60; x += 1) {
      const [u, v] = mercator(...unproject(NEAR.x + (x / 60) * NEAR.width, NEAR.y - (y / 150) * NEAR.height));
      const [tx, ty] = [Math.floor(u * n), Math.floor(v * n)];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) wanted.set(`${tx + dx},${ty + dy}`, [tx + dx, ty + dy]);
    }
  }
  const tiles = new Map();
  await inParallel([...wanted], 12, async ([key, [x, y]]) => {
    const bytes = await download(
      `nyc2016-${zoom}-${x}-${y}.jpg`,
      `https://tiles.arcgis.com/tiles/yG5s3afENB5iO9fj/arcgis/rest/services/NYC_Orthos_2016/MapServer/tile/${zoom}/${y}/${x}`
    ).catch(() => null); // beyond the city's edge
    if (bytes) tiles.set(key, await sharp(bytes).removeAlpha().toColourspace("srgb").raw().toBuffer());
  });
  console.log(`  ${tiles.size} of ${wanted.size} tiles`);
  // One flat table: a string key for every sample would be slow.
  const xs = [...wanted.values()].map((t) => t[0]);
  const ys = [...wanted.values()].map((t) => t[1]);
  const [x0, y0] = [xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b))];
  const across = xs.reduce((a, b) => Math.max(a, b)) - x0 + 1;
  const table = [];
  for (const [key, tile] of tiles) {
    const [x, y] = key.split(",").map(Number);
    table[(y - y0) * across + x - x0] = tile;
  }
  const image = resample(NEAR, 2, (u, v, rgb) => {
    const px = Math.floor(u * n * 256);
    const py = Math.floor(v * n * 256);
    const tile = table[((py >> 8) - y0) * across + (px >> 8) - x0];
    const at = ((py & 255) * 256 + (px & 255)) * 3;
    for (let c = 0; c < 3; c += 1) rgb[c] = tile ? tile[at + c] : 0;
  });
  const graded = await grade(image, NEAR.pixels, { blur: 7, even: 0.45, mean: 118, gold: 0.85, lawn: 58 });
  await Promise.all([
    write("aerial-near", graded, NEAR.pixels, 1, 42),
    write("aerial-near-small", graded, NEAR.pixels, 0.5, 42),
  ]);
}

/* ---------------------------------- Far --------------------------------- */

async function far() {
  // Four sheets around the origin, each as large as the service allows.
  const corners = [];
  for (const fx of [0, 1]) for (const fy of [0, 1]) corners.push(mercator(...unproject(FAR.x + fx * FAR.width, FAR.y - fy * FAR.height)));
  const us = corners.map((c) => c[0]);
  const vs = corners.map((c) => c[1]);
  const [u0, v0] = [Math.min(...us), Math.min(...vs)];
  const size = Math.max(Math.max(...us) - u0, Math.max(...vs) - v0);
  const sheets = 3;
  const pixels = 2000;
  const world = 40075016.6856;
  const metres = (u, v) => [(u - 0.5) * world, (0.5 - v) * world];
  const loaded = [];
  await inParallel([...Array(sheets * sheets).keys()], 3, async (i) => {
    const [cx, cy] = [i % sheets, Math.floor(i / sheets)];
    const [left, top] = metres(u0 + (size * cx) / sheets, v0 + (size * cy) / sheets);
    const [right, bottom] = metres(u0 + (size * (cx + 1)) / sheets, v0 + (size * (cy + 1)) / sheets);
    const query = new URLSearchParams({
      bbox: [left, bottom, right, top].map((v) => v.toFixed(1)).join(","),
      bboxSR: "3857", imageSR: "3857", size: `${pixels},${pixels}`, format: "jpg", bandIds: "0,1,2", f: "image",
    });
    const bytes = await download(
      `naip-${sheets}-${pixels}-${i}.jpg`,
      `https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage?${query}`
    );
    loaded[i] = await sharp(bytes).removeAlpha().toColourspace("srgb").raw().toBuffer();
  });
  const span = sheets * pixels;
  const image = resample(FAR, 2, (u, v, rgb) => {
    const px = Math.min(span - 1, Math.max(0, Math.floor(((u - u0) / size) * span)));
    const py = Math.min(span - 1, Math.max(0, Math.floor(((v - v0) / size) * span)));
    const sheet = loaded[Math.floor(py / pixels) * sheets + Math.floor(px / pixels)];
    const at = ((py % pixels) * pixels + (px % pixels)) * 3;
    for (let c = 0; c < 3; c += 1) rgb[c] = sheet[at + c];
  });
  const graded = await grade(image, FAR.pixels, { blur: 9, even: 0.75, mean: 122, gold: 0.75, lawn: 999 });
  await Promise.all([
    write("aerial-far", graded, FAR.pixels, 1, 40),
    write("aerial-far-small", graded, FAR.pixels, 0.5, 40),
  ]);
}

const only = process.argv[2];
await Promise.all([only !== "far" && near(), only !== "near" && far()]);
