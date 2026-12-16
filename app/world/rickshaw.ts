import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// Local +X points towards the front wheel. Keep the wheelbase, rider and hood
// inside a single footprint so the traffic solver can use the same lane checks.
export const rickshaw = { length: 4, width: 2, height: 2.2, cabinHeight: 0.95 };

export function createRickshawGeometry() {
  const parts: THREE.BufferGeometry[] = [];
  const scratch = new THREE.Color();
  function add(
    raw: THREE.BufferGeometry,
    colorHex: number,
    x: number,
    y: number,
    z = 0,
    options: { paint?: number; roughness?: number; glow?: readonly [number, number, number] } = {},
  ) {
    const shape = raw.index ? raw.toNonIndexed() : raw;
    if (shape !== raw) raw.dispose();
    const vertices = shape.getAttribute("position").count;
    scratch.setHex(colorHex);
    const colors = new Float32Array(vertices * 3);
    const paint = new Float32Array(vertices);
    const rough = new Float32Array(vertices);
    const glow = new Float32Array(vertices * 3);
    const paintValue = options.paint ?? 0;
    const roughValue = options.roughness ?? 0.6;
    const [gr, gg, gb] = options.glow ?? [0, 0, 0];
    for (let i = 0; i < vertices; i++) {
      scratch.toArray(colors, i * 3);
      paint[i] = paintValue;
      rough[i] = roughValue;
      glow[i * 3] = gr;
      glow[i * 3 + 1] = gg;
      glow[i * 3 + 2] = gb;
    }
    shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    shape.setAttribute("aPaint", new THREE.BufferAttribute(paint, 1));
    shape.setAttribute("aRoughness", new THREE.BufferAttribute(rough, 1));
    shape.setAttribute("aGlow", new THREE.BufferAttribute(glow, 3));
    if (shape.getAttribute("uv")) shape.deleteAttribute("uv");
    parts.push(shape.translate(x, y, z));
  }

  const gold = 0xffc12d;
  const frame = 0x174d48;
  const rubber = { roughness: 0.92 };
  const metal = { roughness: 0.34 };
  const cloth = { roughness: 0.82 };
  const hoodPaint = { paint: 1, roughness: 0.78 };

  // Subtle under-axle shadow bar so the light frame feels grounded on sunlit asphalt.
  add(new THREE.BoxGeometry(2.5, 0.08, 1.35), 0x16181c, -0.1, -1.02, 0, rubber);
  for (const [x, z] of [[-1.12, -0.87], [-1.12, 0.87], [1.4, 0]]) {
    add(new THREE.TorusGeometry(0.47, 0.08, 6, 14), 0x202126, x, -0.55, z, rubber);
    add(new THREE.CylinderGeometry(0.41, 0.41, 0.05, 12).rotateX(Math.PI / 2), 0x8d9ca3, x, -0.55, z, metal);
    add(new THREE.CylinderGeometry(0.12, 0.12, 0.14, 8).rotateX(Math.PI / 2), 0x3a4247, x, -0.55, z, metal);
  }
  add(new THREE.BoxGeometry(2.8, 0.16, 0.18), frame, 0, -0.35, 0, metal);
  add(new THREE.BoxGeometry(0.12, 1.32, 0.12).rotateZ(0.2), frame, 1.27, 0.1, 0, metal);
  add(new THREE.BoxGeometry(0.12, 0.1, 0.94), gold, 1.14, 0.76, 0, metal);
  // Warm front headlamp on the fork.
  add(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 8).rotateZ(Math.PI / 2), 0xfff0c4, 1.42, 0.56, 0, {
    roughness: 0.15,
    glow: [0.9, 0.78, 0.42],
  });

  // Passenger bench, layered Dhaka rickshaw-art rear panel and striped folding hood.
  add(new THREE.BoxGeometry(1.6, 0.7, 1.54), 0x00936b, -1.02, 0, 0, { roughness: 0.52 });
  add(new THREE.BoxGeometry(0.14, 1.1, 1.72), 0xd82a46, -1.75, 0.79, 0, { roughness: 0.48 });
  add(new THREE.BoxGeometry(0.16, 0.3, 1.48), gold, -1.76, 0.88, 0, { roughness: 0.42 });
  add(new THREE.BoxGeometry(0.17, 0.16, 1.2), 0x008e78, -1.77, 0.88, 0, { roughness: 0.45 });
  add(new THREE.BoxGeometry(0.08, 0.16, 0.24), 0xd9252d, -1.84, 0.36, 0, {
    roughness: 0.2,
    glow: [0.85, 0.14, 0.08],
  });
  add(new THREE.BoxGeometry(1.48, 0.16, 1.76), gold, -1.03, 0.38, 0, { roughness: 0.42 });
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.1, 1, 0.1), frame, -0.36, 0.89, side * 0.88, metal);
  }
  // Main canopy takes per-instance paint; gold & teal piping bands keep Dhaka rickshaw contrast.
  add(
    new THREE.CylinderGeometry(0.96, 0.96, 1.32, 12, 1, false, 0, Math.PI)
      .rotateZ(Math.PI / 2).scale(1, 0.77, 1),
    0xffffff, -1.16, 1.25, 0, hoodPaint,
  );
  for (const [x, length, paint] of [[-0.42, 0.16, gold], [-0.24, 0.2, 0x008e78]]) {
    add(
      new THREE.CylinderGeometry(0.96, 0.96, length, 12, 1, false, 0, Math.PI)
        .rotateZ(Math.PI / 2).scale(1, 0.77, 1),
      paint, x, 1.25, 0, cloth,
    );
  }

  // The driver sits in front of the hood, leaning towards the handlebars.
  add(new THREE.BoxGeometry(0.44, 0.94, 0.58).rotateZ(-0.25), 0x2785c4, 0.44, 0.68, 0, cloth);
  add(new THREE.SphereGeometry(0.26, 8, 6), 0x975733, 0.61, 1.32, 0, { roughness: 0.78 });
  add(new THREE.CylinderGeometry(0.22, 0.27, 0.14, 8), 0xffedce, 0.61, 1.5, 0, cloth);
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.64, 0.14, 0.14).rotateZ(-0.35), 0x975733, 0.84, 0.88, side * 0.3, { roughness: 0.78 });
    add(new THREE.BoxGeometry(0.22, 0.71, 0.18).rotateZ(0.34), 0x283952, 0.48, -0.06, side * 0.18, cloth);
  }

  const geometry = mergeGeometries(parts, false)!;
  for (const part of parts) part.dispose();
  return geometry;
}

export function createRickshaws(capacity: number) {
  const geometry = createRickshawGeometry();
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true }), capacity);
  mesh.name = "Traffic pedal rickshaws";
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}
