import { createStreamPlan, tileKey } from "./stream-plan";
import { FLIGHT_EXTENT } from "../geo";
import * as THREE from "three";
import type { BuildingCollider } from "../colliders";
import type { OsmMapData } from "../types";
import { PROCEDURAL_FAR_RING_FACTOR, type ProceduralDistrictTile, proceduralTileDetailAt, setProceduralTileDetail, updateTileLeafCards } from "./tile-detail";
import { buildDistrictTile } from "./build-tile";
import { createDistrictContext } from "./context";

export {
  type ProceduralDistrictTile,
  proceduralTileDetailAt,
  setProceduralTileDetail,
  updateTileLeafCards,
} from "./tile-detail";

export async function addProceduralDistrictTiles(
  scene: THREE.Scene,
  data: OsmMapData,
  osmColliders: BuildingCollider[],
  initialPosition: THREE.Vector3,
  isCancelled: () => boolean,
) {
  const ctx = await createDistrictContext(scene, data, osmColliders, isCancelled);
  const {
    tileSize, visibilityRadius, tiles, colliders, unitBox, foliageGeometry, trunkGeometry,
    buildingMaterial, trunkMaterial, foliageMaterial, foliageCardGeometry, foliageCardMaterial,
    treePerchGrid, yieldIfNeeded,
  } = ctx;
  // Keep streaming tiles indexed even while detached. A long inspection jump
  // must retire the old visible set as well as populate the new square.
  const index = new Map<number, ProceduralDistrictTile>();
  const active = new Set<ProceduralDistrictTile>();
  const plan = createStreamPlan(tileSize, visibilityRadius * PROCEDURAL_FAR_RING_FACTOR, FLIGHT_EXTENT);
  const buildOneTile = (tileX: number, tileZ: number) => {
    const tile = buildDistrictTile(ctx, tileX, tileZ);
    plan.markBuilt(tileX, tileZ);
    if (tile) index.set(tileKey(tileX, tileZ), tile);
    return tile;
  };
  const reach = Math.ceil(visibilityRadius * PROCEDURAL_FAR_RING_FACTOR / tileSize);
  const refreshTile = (tile: ProceduralDistrictTile, anchor: THREE.Vector3) => {
    const detail = proceduralTileDetailAt(tile, anchor.x, anchor.z, visibilityRadius);
    const changed = tile.detail !== detail;
    if (changed) {
      if (detail === 0) active.delete(tile);
      else active.add(tile);
      setProceduralTileDetail(scene, tile, detail);
    }
    return updateTileLeafCards(tile, anchor.x, anchor.z) || changed;
  };
  const refresh = (anchor: THREE.Vector3) => {
    let changed = false;
    for (const tile of active) {
      if (refreshTile(tile, anchor)) changed = true;
    }
    const x = Math.round(anchor.x / tileSize), z = Math.round(anchor.z / tileSize);
    for (let i = x - reach; i <= x + reach; i++) {
      for (let j = z - reach; j <= z + reach; j++) {
        const tile = index.get(tileKey(i, j));
        if (tile && !tile.detail && proceduralTileDetailAt(tile, anchor.x, anchor.z, visibilityRadius)) {
          if (refreshTile(tile, anchor)) changed = true;
        }
      }
    }
    return changed;
  };

  let outerDisposed = false;
  const dispose = () => {
    outerDisposed = true;
    for (const tile of tiles) {
      scene.remove(tile.group);
      // Each tile's tree meshes own a small root-attribute geometry.
      for (const child of tile.group.children) {
        if (!(child instanceof THREE.InstancedMesh)) continue;
        child.dispose();
        if (!child.geometry.getAttribute("bevTreeRoot")) continue;
        const leafCards = child.userData.leafCards as { plain: THREE.BufferGeometry; cards: THREE.BufferGeometry } | null | undefined;
        if (leafCards) {
          leafCards.plain.dispose();
          leafCards.cards.dispose();
        } else {
          child.geometry.dispose();
        }
      }
    }
    unitBox.dispose();
    foliageGeometry.dispose();
    foliageCardGeometry?.dispose();
    foliageCardMaterial?.dispose();
    trunkGeometry.dispose();
    buildingMaterial.dispose();
    trunkMaterial.dispose();
    foliageMaterial.dispose();
  };

  // Teardown can land while the context is still being built, and a yield in
  // the loop below throws before the caller ever holds the disposer. Stop
  // before building anything further and release what this call created.
  try {
    plan.update(initialPosition, { x: 0, z: 0 }, null);
    for (let coord = plan.next(true); coord; coord = plan.next(true)) {
      if (isCancelled()) throw new DOMException("Map build cancelled", "AbortError");
      buildOneTile(coord.tileX, coord.tileZ);
      if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
    }
  } catch (error) {
    dispose();
    throw error;
  }

  // Run after rendering so the current frame's actual cost gates prefetch.
  // Even on overloaded frames, allow one nearby tile after a landmark jump.
  const buildOuterTiles = (
    bird: THREE.Vector3, forward: THREE.Vector3, inspection: THREE.Vector3 | null,
    frameStart: number, holdPrefetch: boolean,
    onTileBuilt: (tile: ProceduralDistrictTile) => void,
  ) => {
    if (outerDisposed || isCancelled()) return;
    plan.update(bird, forward, inspection);
    const start = performance.now();
    const deadline = Math.min(start + (holdPrefetch ? 3.5 : 2), frameStart + 11);
    const prefetch = !holdPrefetch && start < deadline;
    do {
      const coord = plan.next(prefetch);
      if (!coord) break;
      const tile = buildOneTile(coord.tileX, coord.tileZ);
      if (tile) onTileBuilt(tile);
    } while (performance.now() < deadline);
  };

  const reveal = (anchor: THREE.Vector3) => {
    refresh(anchor);
    scene.userData.proceduralDistrictTiles = tiles;
    scene.userData.proceduralTileVisibilityRadius = visibilityRadius;
    scene.userData.treePerchGrid = treePerchGrid;
  };
  return { colliders, reveal, refresh, refreshTile, dispose, buildOuterTiles };
}
