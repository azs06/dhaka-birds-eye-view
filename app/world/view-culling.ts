import * as THREE from "three";

/** One set of world-space planes for all CPU visibility decisions this frame. */
export function createViewFrustum() {
  const projection = new THREE.Matrix4();
  const frustum = new THREE.Frustum();
  return (camera: THREE.Camera) => {
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    return frustum.setFromProjectionMatrix(projection, camera.coordinateSystem, camera.reversedDepth);
  };
}

// The horizon shader clips instances by centre, then raises them through a
// transition band. Only omit a whole cell when even its far corner is inside.
export function insideClearance(box: THREE.Box3, anchor: THREE.Vector2, radius: number) {
  const dx = Math.max(Math.abs(box.min.x - anchor.x), Math.abs(box.max.x - anchor.x));
  const dz = Math.max(Math.abs(box.min.z - anchor.y), Math.abs(box.max.z - anchor.y));
  return dx * dx + dz * dz < radius * radius;
}
