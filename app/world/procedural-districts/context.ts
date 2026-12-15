import * as THREE from "three";
import type { BuildingCollider } from "../colliders";
import type { OsmMapData } from "../types";
import type { ProceduralDistrictTile } from "./tile-detail";
import { buildSpatialIndex } from "./spatial-index";
import { createTileAssets } from "./tile-assets";

/**
 * Everything `buildDistrictTile` and the tile lifecycle share. Nothing in here
 * is ever reassigned: the arrays, maps and scratch objects are mutated in place.
 */
export async function createDistrictContext(
  scene: THREE.Scene,
  data: OsmMapData,
  osmColliders: BuildingCollider[],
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
  return {
    tileSize, visibilityRadius, tiles, colliders, matrix, quaternion, position, scale, ...assets,
    ...spatial,
  };
}

export type DistrictContext = Awaited<ReturnType<typeof createDistrictContext>>;
