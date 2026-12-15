import * as THREE from "three";

// Append directly to each spatial batch. This avoids building, rotating and
// subsequently merging a PlaneGeometry for every shoulder and painted stripe.
export function createRoadStrips(cellSize: number) {
  const cells = new Map<string, number[]>();
  function add(x1: number, z1: number, x2: number, z2: number, width: number, height: number, y: number, offset = 0) {
    const dx = x2 - x1, dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    if (length < 1) return false;
    const nx = -dz / length, nz = dx / length;
    const cx = (x1 + x2) / 2 + nx * offset, cz = (z1 + z2) / 2 + nz * offset;
    const key = Math.floor(cx / cellSize) + ":" + Math.floor(cz / cellSize);
    let points = cells.get(key);
    if (!points) cells.set(key, points = []);
    // Extend both ends by 40 cm to close joins. Preserve PlaneGeometry's winding.
    const ax = x1 - nz * .4, az = z1 + nx * .4;
    const bx = x2 + nz * .4, bz = z2 - nx * .4;
    const left = offset - width / 2, right = offset + width / 2;
    const top = y + height / 2;
    points.push(
      ax + nx * left, top, az + nz * left,
      bx + nx * left, top, bz + nz * left,
      ax + nx * right, top, az + nz * right,
      bx + nx * right, top, bz + nz * right,
    );
    return true;
  }

  function* batches() {
    for (const [key, points] of cells) {
      const count = points.length / 3;
      const normals = new Float32Array(count * 3);
      const uv = new Float32Array(count * 2);
      const indices = count >= 65536 ? new Uint32Array(count * 1.5) : new Uint16Array(count * 1.5);
      for (let v = 0; v < count; v += 4) {
        normals[v * 3 + 1] = normals[v * 3 + 4] = normals[v * 3 + 7] = normals[v * 3 + 10] = 1;
        uv.set([0, 1, 1, 1, 0, 0, 1, 0], v * 2);
        indices.set([v, v + 2, v + 1, v + 2, v + 3, v + 1], v * 1.5);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
      geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geometry.setIndex(new THREE.BufferAttribute(indices, 1));
      cells.delete(key);
      yield { key, geometry };
    }
  }
  return { add, batches };
}
