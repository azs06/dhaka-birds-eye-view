import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createMainThreadYielder } from "../lib/scheduling";

// Side of the square map cells that static world geometry is merged into.
export const WORLD_MESH_CELL_SIZE = 2400;

// Merge static world geometry into one mesh per map cell. Merging by cell rather
// than by arrival order is what lets the renderer cull: each mesh's bounds are a
// compact patch of the city, so everything behind the camera or past the far
// plane is skipped instead of the whole map being submitted every frame.
export async function mergeIntoMeshBatches(
  group: THREE.Object3D,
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
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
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
      group.add(mesh);
    }
    if (yieldIfNeeded.due()) await yieldIfNeeded(isCancelled);
  }
}
