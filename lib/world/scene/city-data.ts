/*
 * Loads the real Manhattan built by scripts/build-city-data.mjs. Keep the two
 * files in step: the script writes the columns this one reads.
 *
 * World axes: +x east, -z north (along the avenues). One unit is 45 m.
 */

export const METRES_PER_UNIT = 45;
/** Heights are stretched a little, so the skyline keeps its drama from afar. */
export const HEIGHT_STRETCH = 1.25;

const DATA_URL = "/world/manhattan.bin";
const DATA_VERSION = 3;

/** Material kinds, in the order the build script numbers them. */
export const KINDS = ["glass", "stone", "brick", "brownstone", "plain"] as const;
export type MaterialKind = (typeof KINDS)[number];

export interface CityBoxes {
  count: number;
  x: Float32Array;
  z: Float32Array;
  w: Float32Array;
  d: Float32Array;
  bottom: Float32Array;
  top: Float32Array;
  /** Turn about the vertical axis, in radians. */
  turn: Float32Array;
  /** Size of the top relative to the bottom: 1 is a box, near 0 a spire. */
  taper: Float32Array;
  kind: Uint8Array;
  /** Across the rivers. */
  shore: Uint8Array;
  /** A flat roof with nothing standing on it. */
  openRoof: Uint8Array;
  /** Index into `palette`. */
  colour: Uint8Array;
}

/** Kinds of wall, as the build script numbers them. */
export const WALL = { windows: 0, blank: 1, hidden: 2 } as const;

/** Buildings with their real outline, from one height to another. */
export interface CityPrisms {
  count: number;
  bottom: Float32Array;
  top: Float32Array;
  kind: Uint8Array;
  /** Built since the aerial photographs were taken. */
  isNew: Uint8Array;
  openRoof: Uint8Array;
  colour: Uint8Array;
  /** 0–255, the same for every part of a building. */
  seed: Uint8Array;
  /** Rings (outline, then courtyards) of prism i: firstRing[i] to firstRing[i + 1]. */
  firstRing: Uint32Array;
  /** Points of ring r: firstPoint[r] to firstPoint[r + 1]. */
  firstPoint: Uint32Array;
  x: Float32Array;
  z: Float32Array;
  /** The wall from each point to the next in its ring. */
  wall: Uint8Array;
}

export type Outline = Array<[number, number]>;

export interface LandmarkSite {
  x: number;
  z: number;
  turn: number;
  /** Footprint relative to (x, z), in world units. */
  outline: Outline;
}

export interface BridgeSite {
  name: string;
  x: number;
  z: number;
  turn: number;
  /** Distance between the towers. */
  span: number;
  /** Length from mid-span to each end (backwards, forwards). */
  half: [number, number];
  tower: number;
  deck: number;
  width: number;
  stone: boolean;
}

export interface CityData {
  prisms: CityPrisms;
  boxes: CityBoxes;
  /** sRGB 0–255. */
  palette: Array<[number, number, number]>;
  trees: { x: Float32Array; z: Float32Array; inPark: Uint8Array };
  streets: { ax: Float32Array; az: Float32Array; bx: Float32Array; bz: Float32Array; width: Float32Array };
  manhattan: Outline[];
  shores: Outline[];
  parks: Outline[];
  water: Outline[];
  bridges: BridgeSite[];
  landmarks: Record<"oneWorldTrade" | "flatiron" | "liberty", LandmarkSite>;
}

interface Header {
  version: number;
  quant: { x0: number; y0: number; step: number; size: number; turns: number; fine: number };
  manhattanRings: number;
  palette: Array<[number, number, number]>;
  bridges: Array<Omit<BridgeSite, "z" | "stone"> & { y: number; stone?: boolean }>;
  landmarks: Record<keyof CityData["landmarks"], { x: number; y: number; turn: number; ring: Outline }>;
  layout: Record<string, ["u8" | "u16", number, number]>;
}

async function inflate(response: Response): Promise<ArrayBuffer> {
  const bytes = await response.arrayBuffer();
  const head = new Uint8Array(bytes, 0, 2);
  // Some hosts unpack gzip themselves; then there is nothing left to do.
  if (head[0] !== 0x1f || head[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

function decode(buffer: ArrayBuffer): CityData {
  const headerLength = new DataView(buffer).getUint32(0, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength))) as Header;
  if (header.version !== DATA_VERSION) throw new Error(`Unknown city data version ${header.version}`);
  const body = 4 + headerLength;
  const { x0, y0, step, size, turns, fine } = header.quant;
  const U = METRES_PER_UNIT;

  const bytes = (name: string) => {
    const [, offset, count] = header.layout[name];
    return new Uint8Array(buffer, body + offset, count);
  };
  /** 16-bit columns: all low bytes, then all high bytes. */
  const read = (name: string, map: (value: number) => number) => {
    const [type, offset, count] = header.layout[name];
    const raw = new Uint8Array(buffer, body + offset, type === "u16" ? count * 2 : count);
    const out = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      out[i] = map(type === "u16" ? raw[i] | (raw[count + i] << 8) : raw[i]);
    }
    return out;
  };
  const east = (v: number) => (x0 + v * step) / U;
  const south = (v: number) => -(y0 + v * step) / U;
  const length = (v: number) => (v * size) / U;
  const height = (v: number) => (v * size * HEIGHT_STRETCH) / U;

  const outlines = (name: string): Outline[] => {
    const lengths = read(`${name}Lengths`, (v) => v);
    const x = read(`${name}X`, east);
    const z = read(`${name}Y`, south);
    let cursor = 0;
    return Array.from(lengths, (count) => {
      const outline: Outline = [];
      for (let i = 0; i < count; i += 1) outline.push([x[cursor + i], z[cursor + i]]);
      cursor += count;
      return outline;
    });
  };

  /** Running totals, starting at 0. */
  const totals = (counts: Uint8Array) => {
    const out = new Uint32Array(counts.length + 1);
    counts.forEach((count, i) => {
      out[i + 1] = out[i] + count;
    });
    return out;
  };

  const prisms = (): CityPrisms => {
    const look = bytes("prismKind");
    const count = look.length;
    const firstRing = totals(bytes("prismRings"));
    const firstPoint = totals(bytes("ringLengths"));
    const x = read("pointDX", (v) => v - 32768);
    const z = read("pointDY", (v) => v - 32768);
    const startX = read("prismX", (v) => x0 + v * step);
    const startY = read("prismY", (v) => y0 + v * step);
    // Undo the point-to-point steps.
    for (let i = 0; i < count; i += 1) {
      let [px, py] = [0, 0];
      for (let p = firstPoint[firstRing[i]]; p < firstPoint[firstRing[i + 1]]; p += 1) {
        px += x[p];
        py += z[p];
        x[p] = (startX[i] + px * fine) / U;
        z[p] = -(startY[i] + py * fine) / U;
      }
    }
    return {
      count, firstRing, firstPoint, x, z,
      bottom: read("prismBottom", height),
      top: read("prismTop", height),
      kind: look.map((v) => v & 7),
      isNew: look.map((v) => (v >> 3) & 1),
      openRoof: look.map((v) => (v >> 4) & 1),
      colour: bytes("prismColour"),
      seed: bytes("prismSeed"),
      wall: bytes("pointWall"),
    };
  };

  const flags = bytes("boxKind");
  const land = outlines("land");

  return {
    prisms: prisms(),
    boxes: {
      count: flags.length,
      x: read("boxX", east),
      z: read("boxY", south),
      w: read("boxW", length),
      d: read("boxD", length),
      bottom: read("boxBottom", height),
      top: read("boxTop", height),
      turn: read("boxTurn", (v) => (v / turns) * (Math.PI / 2)),
      taper: read("boxTaper", (v) => v / 255),
      kind: flags.map((v) => v & 7),
      shore: flags.map((v) => (v >> 3) & 1),
      openRoof: flags.map((v) => (v >> 4) & 1),
      colour: bytes("boxColour"),
    },
    palette: header.palette,
    trees: { x: read("treeX", east), z: read("treeY", south), inPark: bytes("treePark") },
    streets: {
      ax: read("streetAX", east),
      az: read("streetAY", south),
      bx: read("streetBX", east),
      bz: read("streetBY", south),
      width: read("streetWidth", (v) => v / 4 / U),
    },
    manhattan: land.slice(0, header.manhattanRings),
    shores: land.slice(header.manhattanRings),
    parks: outlines("park"),
    water: outlines("water"),
    bridges: header.bridges.map(({ y, x, span, half, tower, deck, width, stone, ...rest }) => ({
      ...rest,
      x: x / U,
      z: -y / U,
      span: span / U,
      half: [half[0] / U, half[1] / U],
      tower: (tower * HEIGHT_STRETCH) / U,
      deck: (deck * HEIGHT_STRETCH) / U,
      width: width / U,
      stone: Boolean(stone),
    })),
    landmarks: Object.fromEntries(
      Object.entries(header.landmarks).map(([name, { x, y, turn, ring }]) => [
        name,
        { x: x / U, z: -y / U, turn, outline: ring.map(([px, py]) => [px / U, -py / U]) },
      ])
    ) as CityData["landmarks"],
  };
}

let pending: Promise<CityData> | null = null;

/** Downloads and decodes the city once; later calls share the result. */
export function loadCityData(): Promise<CityData> {
  pending ??= fetch(DATA_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`City data: HTTP ${response.status}`);
      return inflate(response);
    })
    .then(decode)
    .catch((error) => {
      pending = null; // allow another try on the next mount
      throw error;
    });
  return pending;
}
