import * as THREE from "three";
import type { BuildingCollider } from "../colliders";
import type { OsmMapData } from "../types";
import { unregisterWorldSector } from "../world-sectors";
import { type ProceduralDistrictTile, proceduralTileDetailAt, setProceduralTileDetail, updateTileLeafCards } from "./tile-detail";
import { buildDistrictTile } from "./build-tile";
import { createDistrictContext } from "./context";
import { createTileSlicePacer } from "./slice-pacer";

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
      scene.remove(tile.sector.object);
      unregisterWorldSector(scene, tile.sector);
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
    // Outer tiles share the main thread with the frame loop; the pacer sizes
    // each frame's share from how the frames are really arriving.
    const pacer = createTileSlicePacer();
    let lastSortX = initialPosition.x;
    let lastSortZ = initialPosition.z;
    const yieldNextFrame = async () => {
      do {
        const timestamp = await new Promise<number>((resolve) => window.requestAnimationFrame(resolve));
        if (outerDisposed || isCancelled()) throw new DOMException("Map build cancelled", "AbortError");
        pacer.startFrame(timestamp);
      } while (shouldHold());
    };
    if (shouldHold()) await yieldNextFrame();
    for (let idx = 0; idx < outerTileCoordinates.length; idx++) {
      if (outerDisposed || isCancelled()) return;
      while (!pacer.canStart()) await yieldNextFrame();
      const workStart = performance.now();
      const anchor = getAnchor();
      if (Math.hypot(anchor.x - lastSortX, anchor.z - lastSortZ) > 600) {
        lastSortX = anchor.x;
        lastSortZ = anchor.z;
        // Each tile's distance is worked out once rather than twice per
        // comparison; the sort is stable, so the order is the same.
        const remaining = outerTileCoordinates.slice(idx).map((coord) => ({
          coord,
          distance: Math.hypot(coord.tileX * tileSize - lastSortX, coord.tileZ * tileSize - lastSortZ),
        }));
        remaining.sort((a, b) => a.distance - b.distance);
        outerTileCoordinates.splice(idx, remaining.length, ...remaining.map((entry) => entry.coord));
      }
      const { tileX, tileZ } = outerTileCoordinates[idx];
      const tile = buildOneTile(tileX, tileZ);
      if (tile) onTileBuilt(tile);
      // Registering the tile (colliders, detail) runs in the same slice, so
      // it is charged with the build.
      pacer.spend(performance.now() - workStart, tile !== null);
      if (shouldHold()) await yieldNextFrame();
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
  /**
   * One never-drawn mesh per shape a tile mesh is drawn in, for shader
   * warm-up: what three keys a program on (instanced, with per-instance
   * colour, these materials and geometries, casting) matches buildTile's
   * meshes, in both crown states, so every tile variant compiles before any
   * tile is attached or wears leaf cards. Nothing here owns GPU resources.
   */
  const warmUpSamples = () => {
    const sample = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.InstancedMesh(geometry, material, 0);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(0), 3);
      mesh.castShadow = true;
      return mesh;
    };
    const samples = [
      sample(unitBox, buildingMaterial),
      sample(trunkGeometry, trunkMaterial),
      sample(foliageGeometry, foliageMaterial),
    ];
    if (foliageCardGeometry && foliageCardMaterial) samples.push(sample(foliageCardGeometry, foliageCardMaterial));
    return samples;
  };
  return { colliders, reveal, dispose, buildOuterTiles, warmUpSamples };
}
