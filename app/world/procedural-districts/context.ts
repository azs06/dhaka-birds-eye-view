import * as THREE from "three";
import type { BuildingCollider } from "../colliders";
import { FLIGHT_EXTENT } from "../geo";
import type { OsmMapData } from "../types";
import { PROCEDURAL_FAR_RING_FACTOR, type ProceduralDistrictTile } from "./tile-detail";
import { buildSpatialIndex } from "./spatial-index";
import { createTileAssets } from "./tile-assets";

/** Tile coordinates nearest-first, split into the core built up front and the outer ring built later. */
export function planTileOrder(initialPosition: THREE.Vector3, tileSize: number, visibilityRadius: number) {
  const minTileX = Math.floor(-FLIGHT_EXTENT.x / tileSize);
  const maxTileX = Math.ceil(FLIGHT_EXTENT.x / tileSize);
  const minTileZ = Math.floor(-FLIGHT_EXTENT.z / tileSize);
  const maxTileZ = Math.ceil(FLIGHT_EXTENT.z / tileSize);

  const tileCoordinates: Array<{ tileX: number; tileZ: number }> = [];
  for (let tileX = minTileX; tileX <= maxTileX; tileX++) {
    for (let tileZ = minTileZ; tileZ <= maxTileZ; tileZ++) {
      tileCoordinates.push({ tileX, tileZ });
    }
  }
  tileCoordinates.sort((a, b) => (
    Math.hypot(a.tileX * tileSize - initialPosition.x, a.tileZ * tileSize - initialPosition.z) -
    Math.hypot(b.tileX * tileSize - initialPosition.x, b.tileZ * tileSize - initialPosition.z)
  ));

  const coreCutoff = visibilityRadius * PROCEDURAL_FAR_RING_FACTOR + tileSize;
  const coreTileCoordinates: Array<{ tileX: number; tileZ: number }> = [];
  const outerTileCoordinates: Array<{ tileX: number; tileZ: number }> = [];
  for (const coord of tileCoordinates) {
    const dist = Math.hypot(coord.tileX * tileSize - initialPosition.x, coord.tileZ * tileSize - initialPosition.z);
    if (dist <= coreCutoff) coreTileCoordinates.push(coord);
    else outerTileCoordinates.push(coord);
  }
  return { coreTileCoordinates, outerTileCoordinates };
}

/**
 * Everything `buildDistrictTile` and the tile lifecycle share. Nothing in here
 * is ever reassigned: the arrays, maps and scratch objects are mutated in place.
 */
export async function createDistrictContext(
  scene: THREE.Scene,
  data: OsmMapData,
  osmColliders: BuildingCollider[],
  initialPosition: THREE.Vector3,
  isCancelled: () => boolean,
) {
  const tileSize = 460;
  const visibilityRadius = 2_250;
  const tiles: ProceduralDistrictTile[] = [];
  const colliders: BuildingCollider[] = [];
  const assets = createTileAssets(scene);
  const spatial = await buildSpatialIndex(scene, data, osmColliders, isCancelled, tileSize);

  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const order = planTileOrder(initialPosition, tileSize, visibilityRadius);
  return {
    tileSize, visibilityRadius, tiles, colliders, matrix, quaternion, position, scale, ...assets,
    ...spatial, ...order,
  };
}

export type DistrictContext = Awaited<ReturnType<typeof createDistrictContext>>;
