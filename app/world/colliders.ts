import * as THREE from "three";
import { createMainThreadYielder } from "../lib/scheduling";

export type BuildingCollider = {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  top: number;
  /** Landmark colliders only: clear ground procedural plots keep from it, in metres. */
  gap?: number;
};
// Top of a landmark "clearing" collider: well below DIVE_FLOOR - 5.5 so the
// bird's `y < top + 5.5` strike test never fires even during a water dive,
// keeping it strictly for blocking generic buildings and trees on plazas/lawns.
export const LANDMARK_CLEARING_TOP = -20;
export type Perch = {
  position: THREE.Vector3;
  label: string;
  heading: number;
  kind?: "landmark" | "tree";
  /** Floating ring above this perch, so the approach target can be lit up. */
  marker?: THREE.Group;
};
export const COLLISION_CELL_SIZE = 180;

export function buildColliderGrid(colliders: BuildingCollider[]) {
  const grid = new Map<string, BuildingCollider[]>();
  for (const collider of colliders) {
    const minX = Math.floor((collider.x - collider.halfWidth) / COLLISION_CELL_SIZE);
    const maxX = Math.floor((collider.x + collider.halfWidth) / COLLISION_CELL_SIZE);
    const minZ = Math.floor((collider.z - collider.halfDepth) / COLLISION_CELL_SIZE);
    const maxZ = Math.floor((collider.z + collider.halfDepth) / COLLISION_CELL_SIZE);
    for (let cellX = minX; cellX <= maxX; cellX++) {
      for (let cellZ = minZ; cellZ <= maxZ; cellZ++) {
        const key = `${cellX}:${cellZ}`;
        const entries = grid.get(key);
        if (entries) entries.push(collider);
        else grid.set(key, [collider]);
      }
    }
  }
  return grid;
}

export function insertColliderIntoGrid(grid: Map<string, BuildingCollider[]>, collider: BuildingCollider) {
  const minX = Math.floor((collider.x - collider.halfWidth) / COLLISION_CELL_SIZE);
  const maxX = Math.floor((collider.x + collider.halfWidth) / COLLISION_CELL_SIZE);
  const minZ = Math.floor((collider.z - collider.halfDepth) / COLLISION_CELL_SIZE);
  const maxZ = Math.floor((collider.z + collider.halfDepth) / COLLISION_CELL_SIZE);
  for (let cellX = minX; cellX <= maxX; cellX++) {
    for (let cellZ = minZ; cellZ <= maxZ; cellZ++) {
      const key = `${cellX}:${cellZ}`;
      const entries = grid.get(key);
      if (entries) entries.push(collider);
      else grid.set(key, [collider]);
    }
  }
}

export async function buildColliderGridAsync(colliders: BuildingCollider[], isCancelled: () => boolean) {
  const grid = new Map<string, BuildingCollider[]>();
  const yieldIfNeeded = createMainThreadYielder(10);
  for (const collider of colliders) {
    insertColliderIntoGrid(grid, collider);
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
  return grid;
}

export function collisionCandidates(grid: Map<string, BuildingCollider[]>, x: number, z: number) {
  return grid.get(`${Math.floor(x / COLLISION_CELL_SIZE)}:${Math.floor(z / COLLISION_CELL_SIZE)}`) ?? [];
}
