import * as THREE from "three";

type Point = [number, number, number];

// Local +Z is forward. Stream only the active prefix of each buffer, regardless
// of the number of roofs or shoreline samples in the map.
export function createLifeBatch(parent: THREE.Group, capacity: number, lines = false) {
  const geometry = new THREE.BufferGeometry();
  const attribute = () => new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const positions = attribute(), colors = attribute();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("color", colors);
  const mesh = lines
    ? new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .46, depthWrite: false }))
    : new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.frustumCulled = false;
  mesh.visible = false;
  parent.add(mesh);
  const palette = new Map<number, THREE.Color>();
  let count = 0, x = 0, y = 0, z = 0, cos = 1, sin = 0, scale = 1;
  function pose(px: number, py: number, pz: number, yaw = 0, size = 1) {
    x = px; y = py; z = pz;
    cos = Math.cos(yaw) * size;
    sin = Math.sin(yaw) * size;
    scale = size;
  }
  function vertex([u, v, w]: Point, tint: number) {
    let color = palette.get(tint);
    if (!color) {
      color = new THREE.Color(tint);
      palette.set(tint, color);
    }
    positions.setXYZ(count, x + cos * u + sin * w, y + scale * v, z - sin * u + cos * w);
    colors.setXYZ(count++, color.r, color.g, color.b);
  }
  function face(color: number, a: Point, b: Point, c: Point, d?: Point) {
    if (count + (d ? 6 : 3) > capacity) return;
    vertex(a, color); vertex(b, color); vertex(c, color);
    if (d) { vertex(a, color); vertex(c, color); vertex(d, color); }
  }
  function line(color: number, a: Point, b: Point) {
    if (count + 2 > capacity) return;
    vertex(a, color); vertex(b, color);
  }
  function finish(light: number) {
    mesh.visible = count > 0;
    mesh.material.color.setScalar(light);
    geometry.setDrawRange(0, count);
    for (const attr of [positions, colors]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * 3);
      attr.needsUpdate = count > 0;
    }
    count = 0;
  }
  return { pose, face, line, finish };
}

export type LifeBatch = ReturnType<typeof createLifeBatch>;
