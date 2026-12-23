/*
 * The map projection both build scripts share: metres around `ORIGIN`, turned
 * so Manhattan's avenues run along +y (north).
 */
export const ORIGIN = { lat: 40.7831, lon: -73.9712 };
const GRID_TURN = (29 * Math.PI) / 180;
const M_LON = Math.cos((ORIGIN.lat * Math.PI) / 180) * 111320;
const M_LAT = 111132;
const COS = Math.cos(GRID_TURN);
const SIN = Math.sin(GRID_TURN);

export function project(lon, lat) {
  const e = (lon - ORIGIN.lon) * M_LON;
  const n = (lat - ORIGIN.lat) * M_LAT;
  return [e * COS - n * SIN, e * SIN + n * COS];
}

export function unproject(x, y) {
  const e = x * COS + y * SIN;
  const n = -x * SIN + y * COS;
  return [ORIGIN.lon + e / M_LON, ORIGIN.lat + n / M_LAT];
}
