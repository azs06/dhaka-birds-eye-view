import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createMainThreadYielder } from "../lib/scheduling";
import { createWorldSector, type WorldSector } from "./world-sectors";

// Side of the square map cells that static world geometry is merged into.
const WORLD_MESH_CELL_SIZE = 2400;

/**
 * One culling sector per map cell under a shared parent, created the first
 * time a batch lands in the cell. Every layer merged through the same cells
 * (water, each road tier, buildings) shares its cell's sector, so a cell out
 * of view hides all of its layers with one test. The caller fits and
 * registers the sectors once every layer is in (see world-sectors.ts).
 */
export class MeshBatchCells {
  readonly sectors = new Map<string, WorldSector>();
  readonly parent: THREE.Object3D;
  readonly name: string;

  constructor(parent: THREE.Object3D, name: string) {
    this.parent = parent;
    this.name = name;
  }

  groupFor(key: string) {
    let sector = this.sectors.get(key);
    if (!sector) {
      sector = createWorldSector(`${this.name} ${key}`);
      this.sectors.set(key, sector);
      this.parent.add(sector.object);
    }
    return sector.object;
  }
}

// Merge static world geometry into one mesh per map cell. Merging by cell rather
// than by arrival order is what lets the renderer cull: each mesh's bounds are a
// compact patch of the city, so everything behind the camera or past the far
// plane is skipped instead of the whole map being submitted every frame.
// Given MeshBatchCells, each cell's mesh goes into that cell's sector.
export async function mergeIntoMeshBatches(
  group: THREE.Object3D | MeshBatchCells,
  geometries: THREE.BufferGeometry[],
  material: THREE.Material,
  name: string,
  isCancelled: () => boolean,
  shadows = false,
) {
  if (geometries.length === 0) return;
  const yieldIfNeeded = createMainThreadYielder();
  const cells = new Map<string, THREE.BufferGeometry[]>();
  for (const geometry of geometries) {
    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const key = `${Math.floor((box.min.x + box.max.x) / 2 / WORLD_MESH_CELL_SIZE)}:${Math.floor((box.min.z + box.max.z) / 2 / WORLD_MESH_CELL_SIZE)}`;
    const cell = cells.get(key);
    if (cell) cell.push(geometry);
    else cells.set(key, [geometry]);
  }
  for (const [key, batch] of cells) {
    const merged = mergeGeometries(batch, false);
    batch.forEach((geometry) => geometry.dispose());
    if (merged) {
      const mesh = new THREE.Mesh(merged, material);
      mesh.name = `${name} ${key}`;
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      // The world never moves, so skip recomposing its matrix every frame.
      mesh.matrixAutoUpdate = false;
      (group instanceof MeshBatchCells ? group.groupFor(key) : group).add(mesh);
    }
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
}
