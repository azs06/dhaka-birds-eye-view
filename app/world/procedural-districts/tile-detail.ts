import * as THREE from "three";
import type { BuildingCollider } from "../colliders";
import { forgetSectorUploads } from "../sector-uploads";
import { registerWorldSector, unregisterWorldSector, type WorldSector } from "../world-sectors";

export type ProceduralDistrictTile = {
  group: THREE.Group;
  /** Culling sector wrapping `group`; it is what joins and leaves the scene. */
  sector: WorldSector;
  centerX: number;
  centerZ: number;
  colliders: BuildingCollider[];
  /** The tile's single building mesh, which alone stays drawn in the far ring. */
  buildings: THREE.InstancedMesh | null;
  /** 0 hidden, 1 far ring (buildings only, no shadows), 2 full detail. */
  detail: 0 | 1 | 2;
};

// District tiles within the visibility radius draw everything; a far ring out
// to ~3.24 km keeps only the tile's single building mesh (no trees, no shadows)
// and hands off smoothly into the outer Greater Dhaka horizon mass beyond 3.08 km.
export const PROCEDURAL_FAR_RING_FACTOR = 1.44;

export function proceduralTileDetailAt(
  tile: ProceduralDistrictTile,
  x: number,
  z: number,
  visibilityRadius: number,
): 0 | 1 | 2 {
  const distanceSquared = (tile.centerX - x) ** 2 + (tile.centerZ - z) ** 2;
  const nearThreshold = tile.detail === 2 ? visibilityRadius + 45 : visibilityRadius;
  if (distanceSquared < nearThreshold ** 2) return 2;
  const farBase = visibilityRadius * PROCEDURAL_FAR_RING_FACTOR;
  const farThreshold = tile.detail >= 1 ? farBase + 45 : farBase;
  if (tile.buildings && distanceSquared < farThreshold ** 2) return 1;
  return 0;
}

export type TileLeafCards = {
  plain: THREE.BufferGeometry;
  cards: THREE.BufferGeometry;
  plainMaterial: THREE.Material;
  cardMaterial: THREE.Material;
  on: boolean;
};
// Tiles whose centre is this close to the bird draw leaf-card crowns; the
// gap between the two radii stops a tile flicking back and forth.
const LEAF_CARD_ON_RADIUS = 700;
const LEAF_CARD_OFF_RADIUS = 820;

/** Swaps a tile's crowns between leaf cards and plain clusters; true if it changed. */
export function updateTileLeafCards(tile: ProceduralDistrictTile, x: number, z: number) {
  let changed = false;
  const distance = Math.hypot(tile.centerX - x, tile.centerZ - z);
  for (const child of tile.group.children) {
    const leafCards = child.userData.leafCards as TileLeafCards | null | undefined;
    if (!leafCards || !(child instanceof THREE.InstancedMesh)) continue;
    const on = tile.detail === 2 && distance < (leafCards.on ? LEAF_CARD_OFF_RADIUS : LEAF_CARD_ON_RADIUS);
    if (on === leafCards.on) continue;
    leafCards.on = on;
    child.geometry = on ? leafCards.cards : leafCards.plain;
    child.material = on ? leafCards.cardMaterial : leafCards.plainMaterial;
    changed = true;
  }
  return changed;
}

export function setProceduralTileDetail(scene: THREE.Scene, tile: ProceduralDistrictTile, detail: 0 | 1 | 2) {
  tile.detail = detail;
  tile.group.visible = detail > 0;
  // Only attached tiles are culled: thousands are built, a few hundred shown.
  // The wrapper's matrices were sealed at build time against the scene's
  // identity frame, so re-attaching needs no matrix work.
  if (detail > 0) {
    scene.add(tile.sector.object);
    registerWorldSector(scene, tile.sector);
  } else {
    scene.remove(tile.sector.object);
    unregisterWorldSector(scene, tile.sector);
  }
  for (const child of tile.group.children) child.visible = detail === 2 || child === tile.buildings;
  // Its trees join the buildings: their buffers still need uploading.
  if (detail === 2) forgetSectorUploads(tile.sector);
  // The sector was fitted with the tile at full detail, when its buildings and
  // trees cast. In the far ring nothing in it casts, so it must not be held
  // visible for shadow passes: off-camera far tiles would be visited and
  // their buildings drawn into the main view's list for nothing.
  const sectorData = tile.sector.object.userData as { castsAtFullDetail?: boolean };
  sectorData.castsAtFullDetail ??= tile.sector.castsShadow;
  tile.sector.castsShadow = detail === 2 && sectorData.castsAtFullDetail;
  if (tile.buildings) {
    tile.buildings.castShadow = detail === 2;
    // Stair heads, tanks and tin sheets follow the buildings in the instance list.
    tile.buildings.count = detail === 2
      ? tile.buildings.instanceMatrix.count
      : tile.buildings.userData.buildingCount as number;
  }
}
