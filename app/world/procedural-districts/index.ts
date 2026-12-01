import * as THREE from "three";
import type { BuildingCollider } from "../colliders";
import type { OsmMapData } from "../types";
import { type ProceduralDistrictTile, proceduralTileDetailAt, setProceduralTileDetail, updateTileLeafCards } from "./tile-detail";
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
  const ctx = await createDistrictContext(scene, data, osmColliders, initialPosition, isCancelled);
  const {
    tileSize, visibilityRadius, tiles, colliders, unitBox, foliageGeometry, trunkGeometry,
    buildingMaterial, trunkMaterial, foliageMaterial, foliageCardGeometry, foliageCardMaterial,
    treePerchGrid, yieldIfNeeded, coreTileCoordinates, outerTileCoordinates,
  } = ctx;
  const buildOneTile = (tileX: number, tileZ: number) => buildDistrictTile(ctx, tileX, tileZ);

  let outerDisposed = false;
  const dispose = () => {
    outerDisposed = true;
    for (const tile of tiles) {
      scene.remove(tile.group);
      // Each tile's tree meshes own a small root-attribute geometry.
      for (const child of tile.group.children) {
        if (!(child instanceof THREE.InstancedMesh) || !child.geometry.getAttribute("bevTreeRoot")) continue;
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
    for (const { tileX, tileZ } of coreTileCoordinates) {
      if (isCancelled()) throw new DOMException("Map build cancelled", "AbortError");
      buildOneTile(tileX, tileZ);
      if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
    }
  } catch (error) {
    dispose();
    throw error;
  }

  const buildOuterTiles = async (
    onTileBuilt: (tile: ProceduralDistrictTile) => void,
    getAnchor: () => THREE.Vector3,
    shouldHold: () => boolean,
  ) => {
    let sliceDeadline = performance.now() + 3.5;
    let lastSortX = initialPosition.x;
    let lastSortZ = initialPosition.z;
    const yieldNextFrame = async () => {
      do {
        await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
        if (outerDisposed || isCancelled()) throw new DOMException("Map build cancelled", "AbortError");
      } while (shouldHold());
      sliceDeadline = performance.now() + 3.5;
    };
    if (shouldHold()) await yieldNextFrame();
    for (let idx = 0; idx < outerTileCoordinates.length; idx++) {
      if (outerDisposed || isCancelled()) return;
      const anchor = getAnchor();
      if (Math.hypot(anchor.x - lastSortX, anchor.z - lastSortZ) > 600) {
        lastSortX = anchor.x;
        lastSortZ = anchor.z;
        const remaining = outerTileCoordinates.slice(idx).sort((a, b) => (
          Math.hypot(a.tileX * tileSize - lastSortX, a.tileZ * tileSize - lastSortZ) -
          Math.hypot(b.tileX * tileSize - lastSortX, b.tileZ * tileSize - lastSortZ)
        ));
        outerTileCoordinates.splice(idx, remaining.length, ...remaining);
      }
      const { tileX, tileZ } = outerTileCoordinates[idx];
      const tile = buildOneTile(tileX, tileZ);
      if (tile) onTileBuilt(tile);
      if (performance.now() >= sliceDeadline || shouldHold()) {
        await yieldNextFrame();
      }
    }
  };

  const reveal = (anchor: THREE.Vector3) => {
    for (const tile of tiles) {
      setProceduralTileDetail(scene, tile, proceduralTileDetailAt(tile, anchor.x, anchor.z, visibilityRadius));
      updateTileLeafCards(tile, anchor.x, anchor.z);
    }
    scene.userData.proceduralDistrictTiles = tiles;
    scene.userData.proceduralTileVisibilityRadius = visibilityRadius;
    scene.userData.treePerchGrid = treePerchGrid;
  };
  return { colliders, reveal, dispose, buildOuterTiles };
}
