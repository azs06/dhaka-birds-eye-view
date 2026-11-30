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
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

export function coordinateRandom(tileX: number, tileZ: number) {
  const seed = Math.abs(Math.imul(tileX + 4099, 73_856_093) ^ Math.imul(tileZ - 8191, 19_349_663)) || 1;
  return seededRandom(seed % 2_147_483_647);
}

export function pointInPolygon(x: number, z: number, points: MapPoint[]) {
  let inside = false;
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
