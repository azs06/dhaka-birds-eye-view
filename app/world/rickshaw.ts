import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Local +X points towards the front wheel. Keep the wheelbase, rider and hood
// inside a single footprint so the traffic solver can use the same lane checks.
export const rickshaw = { length: 4, width: 2, height: 2.2, cabinHeight: 0.95 };

export function createRickshaws(capacity: number) {
  const parts: THREE.BufferGeometry[] = [];
  function add(shape: THREE.BufferGeometry, paint: number, x: number, y: number, z = 0) {
    const tint = new THREE.Color(paint);
    const vertices = shape.getAttribute("position").count;
    const colors = new Float32Array(vertices * 3);
    for (let i = 0; i < vertices; i++) tint.toArray(colors, i * 3);
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    parts.push(shape.translate(x, y, z));
  }

  const gold = 0xffc12d;
  const frame = 0x174d48;
  for (const [x, z] of [[-1.12, -0.87], [-1.12, 0.87], [1.4, 0]]) {
    add(new THREE.TorusGeometry(0.47, 0.08, 5, 12), 0x242329, x, -0.55, z);
    add(new THREE.CylinderGeometry(0.41, 0.41, 0.05, 10).rotateX(Math.PI / 2), 0x849399, x, -0.55, z);
  }
  add(new THREE.BoxGeometry(2.8, 0.16, 0.18), frame, 0, -0.35);
  add(new THREE.BoxGeometry(0.12, 1.32, 0.12).rotateZ(0.2), frame, 1.27, 0.1);
  add(new THREE.BoxGeometry(0.12, 0.1, 0.94), gold, 1.14, 0.76);

  // Passenger bench, painted rear panel and striped folding hood.
  add(new THREE.BoxGeometry(1.6, 0.7, 1.54), 0x00936b, -1.02, 0);
  add(new THREE.BoxGeometry(0.14, 1.1, 1.72), 0xd82a46, -1.75, 0.79);
  add(new THREE.BoxGeometry(1.48, 0.16, 1.76), gold, -1.03, 0.38);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.1, 1, 0.1), frame, -0.36, 0.89, side * 0.88);
  }
  for (const [x, length, paint] of [[-1.16, 1.32, 0xec2841], [-0.42, 0.16, gold], [-0.24, 0.2, 0x008e78]]) {
    add(new THREE.CylinderGeometry(0.96, 0.96, length, 10, 1, false, 0, Math.PI)
      .rotateZ(Math.PI / 2).scale(1, 0.77, 1), paint, x, 1.25);
  }

  // The driver sits in front of the hood, leaning towards the handlebars.
  add(new THREE.BoxGeometry(0.44, 0.94, 0.58).rotateZ(-0.25), 0x2785c4, 0.44, 0.68);
  add(new THREE.SphereGeometry(0.26, 8, 5), 0x975733, 0.61, 1.32);
  add(new THREE.CylinderGeometry(0.22, 0.27, 0.14, 8), 0xffedce, 0.61, 1.5);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.64, 0.14, 0.14).rotateZ(-0.35), 0x975733, 0.84, 0.88, side * 0.3);
    add(new THREE.BoxGeometry(0.22, 0.71, 0.18).rotateZ(0.34), 0x283952, 0.48, -0.06, side * 0.18);
  }

  const geometry = mergeGeometries(parts, false)!;
  for (const part of parts) part.dispose();
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true }), capacity);
  mesh.name = "Traffic pedal rickshaws";
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}
