import * as THREE from "three";
import type { MapPoint } from "../world/types";

export const clamp = THREE.MathUtils.clamp;

/**
 * Separating-axis test for two yawed rectangles on the ground plane. Each is a
 * centre, the cos/sin of its yaw (local X runs along (cos, -sin) in world x/z,
 * as THREE's Y rotation maps it) and half extents; `gap` is the clear space
 * required between them.
 */
export function orientedRectsOverlap(
  ax: number, az: number, aCos: number, aSin: number, aHalfWidth: number, aHalfDepth: number,
  bx: number, bz: number, bCos: number, bSin: number, bHalfWidth: number, bHalfDepth: number,
  gap: number,
) {
  const dx = bx - ax;
  const dz = bz - az;
  const parallel = Math.abs(aCos * bCos + aSin * bSin);
  const cross = Math.abs(aCos * bSin - aSin * bCos);
  if (Math.abs(dx * aCos - dz * aSin) >= aHalfWidth + bHalfWidth * parallel + bHalfDepth * cross + gap) return false;
  if (Math.abs(dx * aSin + dz * aCos) >= aHalfDepth + bHalfWidth * cross + bHalfDepth * parallel + gap) return false;
  if (Math.abs(dx * bCos - dz * bSin) >= bHalfWidth + aHalfWidth * parallel + aHalfDepth * cross + gap) return false;
  if (Math.abs(dx * bSin + dz * bCos) >= bHalfDepth + aHalfWidth * cross + aHalfDepth * parallel + gap) return false;
  return true;
}

export function polygonArea2D(points: MapPoint[]) {
  let area = 0;
  for (let index = 0; index < points.length; index++) {
    const [x1, z1] = points[index];
    const [x2, z2] = points[(index + 1) % points.length];
    area += x1 * z2 - x2 * z1;
  }
  return Math.abs(area) * 0.5;
}

export function smoothRange(value: number, start: number, end: number) {
  const amount = clamp((value - start) / Math.max(end - start, Number.EPSILON), 0, 1);
  return amount * amount * (3 - 2 * amount);
}

export function seededRandom(seed = 713) {
  let value = seed;
  if (Number.isInteger(seed) && seed >= 0 && seed < 2147483647) {
    // The same Park–Miller step, value × 16807 mod (2³¹ − 1), done in 32-bit
    // integer pieces (Carta's method): the double `%` below compiles to a
    // slow fmod call, and district tiles draw millions of numbers as they
    // stream in. Every state stays in [0, 2³¹ − 1), so the sequence is
    // identical, number for number.
    return () => {
      let low = 16807 * (value & 0xffff);
      const high = 16807 * (value >>> 16);
      low += (high & 0x7fff) << 16;
      low += high >>> 15;
      if (low > 0x7fffffff) low -= 0x7fffffff;
      value = low;
      return (value - 1) / 2147483646;
    };
  }
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

export function coordinateRandom(tileX: number, tileZ: number) {
  const seed = Math.abs(Math.imul(tileX + 4099, 73_856_093) ^ Math.imul(tileZ - 8191, 19_349_663)) || 1;
  return seededRandom(seed % 2_147_483_647);
}

// Large outlines (rivers, lakes: hundreds to thousands of points) are tested
// thousands of times while tiles build, so each gets its edges sorted into
// bands along z once. A query then walks only the edges that can cross its
// scanline; the per-edge test is the same, so the answer is unchanged.
const POLYGON_BAND_MIN_POINTS = 24;
type PolygonBands = { minZ: number; maxZ: number; scale: number; bands: Uint32Array[] };
const polygonBandCache = new WeakMap<MapPoint[], PolygonBands>();

function polygonBands(points: MapPoint[]): PolygonBands {
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const point of points) {
    if (point[1] < minZ) minZ = point[1];
    if (point[1] > maxZ) maxZ = point[1];
  }
  const count = Math.max(1, Math.min(512, points.length >> 2));
  const scale = maxZ > minZ ? count / (maxZ - minZ) : 0;
  const bandOf = (z: number) => Math.max(0, Math.min(count - 1, Math.floor((z - minZ) * scale)));
  const lists: number[][] = Array.from({ length: count }, () => []);
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
    const z1 = points[index][1];
    const z2 = points[previous][1];
    const last = bandOf(Math.max(z1, z2));
    for (let band = bandOf(Math.min(z1, z2)); band <= last; band++) lists[band].push(index);
  }
  return { minZ, maxZ, scale, bands: lists.map((list) => Uint32Array.from(list)) };
}

export function pointInPolygon(x: number, z: number, points: MapPoint[]) {
  let inside = false;
  if (points.length >= POLYGON_BAND_MIN_POINTS) {
    let index = polygonBandCache.get(points);
    if (!index) polygonBandCache.set(points, index = polygonBands(points));
    // Outside the outline's z range no edge straddles the scanline.
    if (!(z >= index.minZ && z < index.maxZ)) return false;
    const band = index.bands[Math.max(0, Math.min(index.bands.length - 1, Math.floor((z - index.minZ) * index.scale)))];
    for (let i = 0; i < band.length; i++) {
      const current = band[i];
      const [x1, z1] = points[current];
      const [x2, z2] = points[current === 0 ? points.length - 1 : current - 1];
      const intersects = ((z1 > z) !== (z2 > z)) && x < ((x2 - x1) * (z - z1)) / ((z2 - z1) || Number.EPSILON) + x1;
      if (intersects) inside = !inside;
    }
    return inside;
  }
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index++) {
    const [x1, z1] = points[index];
    const [x2, z2] = points[previous];
    const intersects = ((z1 > z) !== (z2 > z)) && x < ((x2 - x1) * (z - z1)) / ((z2 - z1) || Number.EPSILON) + x1;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function distanceToSegmentSquared(x: number, z: number, x1: number, z1: number, x2: number, z2: number) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lengthSquared = dx * dx + dz * dz;
  const amount = lengthSquared === 0 ? 0 : clamp(((x - x1) * dx + (z - z1) * dz) / lengthSquared, 0, 1);
  const closestX = x1 + dx * amount;
  const closestZ = z1 + dz * amount;
  return (x - closestX) ** 2 + (z - closestZ) ** 2;
}
