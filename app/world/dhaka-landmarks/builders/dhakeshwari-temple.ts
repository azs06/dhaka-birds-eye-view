import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildDhakeshwariTemple(ctx: LandmarkBuildContext) {
  const {
    addBox, group, brickTrim, lawn, peach, monumentRed, pointedArch, archDark, addLathe, addCylinder, domeProfile,
    stoneStep, cream, roundArch, tileRoof, solidBox, addBeam, clearSite, solid,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Dhakeshwari National Temple: the postcard row of four identical Shiva
  // temples (OSM 989231329–332), cream-peach cellas under curvilinear
  // rekha spires banded in bright red, facing SSW across a brick
  // courtyard with two lawns; the main shrine with its squat banded dome
  // facing east into the flat-roofed nat-mandir pavilion; the long
  // red-roofed halls at the south tip; a cream wall with red trim round
  // it all. The green pond (OSM 337722335) is map water. Local +Z faces
  // SSW (199°), +X runs ESE along the temple row (109°).
  colliderTop = 7;
  // Brick courtyard east of the pond, and its two small lawns.
  addBox(group, [36, 0.12, 44.5], [10, 0.06, -10.25], brickTrim).castShadow = false;
  addBox(group, [26, 0.12, 15.5], [15, 0.06, 19.75], brickTrim).castShadow = false;
  for (const x of [-9, 1.5]) addBox(group, [8, 0.1, 9], [x, 0.17, -15], lawn).castShadow = false;
  // The four Shiva temples, built 1.4× so the row reads from the air.
  const row = new THREE.Group();
  row.position.set(-0.75, 0, -29.9);
  row.scale.setScalar(1.4);
  group.add(row);
  const SHIVA = [-6.95, -2.4, 2.25, 6.95];
  const spire: Array<[number, number]> = [[2.1, 4.0], [2.2, 4.9], [2.08, 5.8], [1.78, 6.6], [1.38, 7.4], [0.95, 8.1], [0.6, 8.7]];
  const SQRT2 = Math.SQRT2;
  for (const x of SHIVA) {
    addBox(row, [4.2, 4.0, 4.2], [x, 2.0, 0], peach);
    addBox(row, [4.5, 0.3, 4.5], [x, 0.15, 0], monumentRed);
    for (const px of [-1.95, 1.95]) addBox(row, [0.36, 3.6, 0.3], [x + px, 1.9, 2.1], monumentRed);
    addBox(row, [3.9, 0.3, 0.3], [x, 3.75, 2.12], monumentRed);
    const door = new THREE.Mesh(pointedArch(1.1, 2.3), archDark);
    door.position.set(x, 0.3, 2.13);
    row.add(door);
    // Rekha spire in banded tiers: cream courses with a red band proud
    // at the top of each, square in plan (a four-sided lathe, turned 45°).
    for (let tier = 0; tier < spire.length - 1; tier++) {
      const [r0, y0] = spire[tier];
      const [r1, y1] = spire[tier + 1];
      const split = y0 + (y1 - y0) * 0.72;
      const rSplit = r0 + (r1 - r0) * 0.72;
      addLathe(row, [[r0 * SQRT2, y0], [rSplit * SQRT2, split]], 4, [x, 0, 0], peach, true).rotation.y = Math.PI / 4;
      addLathe(row, [[rSplit * SQRT2 * 1.07, split], [r1 * SQRT2 * 1.07, y1], [r1 * SQRT2 * 0.98, y1]], 4, [x, 0, 0], monumentRed, true).rotation.y = Math.PI / 4;
    }
    addBox(row, [1.0, 0.25, 1.0], [x, 8.82, 0], peach);
    addCylinder(row, 0.62, 0.62, 0.35, [x, 9.1, 0], monumentRed, 8);
    // Trishul: a shaft, a crossbar low down, and three prongs (never a cross).
    addCylinder(row, 0.04, 0.06, 1.3, [x, 9.9, 0], archDark, 4);
    addBox(row, [0.62, 0.07, 0.07], [x, 10.05, 0], archDark);
    for (const px of [-0.28, 0.28]) addBox(row, [0.07, 0.42, 0.07], [x + px, 10.27, 0], archDark);
  }
  // The low wall that links the four cellas.
  addBox(row, [17.6, 2.6, 2.6], [0, 1.3, -0.4], peach);
  // Main shrine: a 9 m peach cella under a squat banded char-chala dome
  // and a red-and-cream crown turret, facing east (local +X) into the
  // nat-mandir.
  const SHRINE: [number, number] = [-4.2, 3.1];
  addBox(group, [9, 6, 9], [SHRINE[0], 3, SHRINE[1]], peach);
  addBox(group, [9.5, 0.6, 9.5], [SHRINE[0], 5.9, SHRINE[1]], monumentRed);
  addBox(group, [9.4, 0.5, 9.4], [SHRINE[0], 0.25, SHRINE[1]], monumentRed);
  const shrineDoor = new THREE.Mesh(pointedArch(2.4, 3.6), archDark);
  shrineDoor.position.set(SHRINE[0] + 4.53, 0.5, SHRINE[1]);
  shrineDoor.rotation.y = Math.PI / 2;
  group.add(shrineDoor);
  addLathe(group, domeProfile(4.5, 3.0, 0.06, 8), 8, [SHRINE[0], 6.2, SHRINE[1]], peach, true).rotation.y = Math.PI / 8;
  addCylinder(group, 4.6, 4.75, 0.5, [SHRINE[0], 6.9, SHRINE[1]], monumentRed, 8).rotation.y = Math.PI / 8;
  addCylinder(group, 3.55, 3.75, 0.45, [SHRINE[0], 8.0, SHRINE[1]], monumentRed, 8).rotation.y = Math.PI / 8;
  addBox(group, [2.2, 1.6, 2.2], [SHRINE[0], 9.6, SHRINE[1]], monumentRed);
  addBox(group, [1.4, 0.8, 1.4], [SHRINE[0], 10.8, SHRINE[1]], peach);
  addCylinder(group, 0.05, 0.07, 1.4, [SHRINE[0], 11.9, SHRINE[1]], archDark, 4);
  // Nat-mandir: an open hall with a flat brown concrete roof on columns
  // and cream arched gateways on its shrine side.
  const HALL_X = 15.5;
  const HALL_Z = -5;
  addBox(group, [17, 0.7, 38], [HALL_X, 6.3, HALL_Z], stoneStep);
  addBox(group, [17, 0.6, 38], [HALL_X, 0.3, HALL_Z], cream);
  for (const x of [HALL_X - 8, HALL_X + 8]) {
    for (let z = HALL_Z - 18; z <= HALL_Z + 18.1; z += 6) addBox(group, [0.7, 5.5, 0.7], [x, 3.4, z], cream);
  }
  for (const z of [HALL_Z - 8, HALL_Z + 8]) {
    addBox(group, [1.4, 5.4, 6], [HALL_X - 8.4, 3.3, z], cream);
    const arch = new THREE.Mesh(roundArch(3.2, 4.2), archDark);
    arch.position.set(HALL_X - 9.12, 0.6, z);
    arch.rotation.y = -Math.PI / 2;
    group.add(arch);
  }
  // The two long two-storey halls at the south tip, under red roofs.
  for (const [x, z, width, length] of [[7.5, 50, 11, 40], [19.5, 53, 10, 30]] as const) {
    addBox(group, [width, 7, length], [x, 3.5, z], cream);
    // Gabled tile roof: a triangular prism with flat faces.
    const gable = new THREE.Shape();
    gable.moveTo(-width / 2 - 0.4, 0);
    gable.lineTo(width / 2 + 0.4, 0);
    gable.lineTo(0, width * 0.32);
    gable.lineTo(-width / 2 - 0.4, 0);
    const roofGeometry = new THREE.ExtrudeGeometry(gable, { depth: length + 0.8, bevelEnabled: false, curveSegments: 1 });
    roofGeometry.translate(0, 0, -(length + 0.8) / 2);
    const roof = new THREE.Mesh(roofGeometry, tileRoof);
    roof.position.set(x, 7, z);
    roof.castShadow = true;
    group.add(roof);
    solidBox(x, z, width / 2, length / 2, 7 + width * 0.3);
  }
  // Cream compound wall with red coping along the OSM outline (way
  // 435104024); it runs just outside the pond's own edges.
  const wall: Array<[number, number]> = [
    [-4.7, 71.3], [2.2, 11.5], [-1.7, 11.7], [-4.8, 11.9], [-52.2, 24.1], [-65.3, -33.2], [-66.9, -38.5],
    [-22.7, -49.6], [-18.2, -33.8], [41.8, -31.8], [55.3, 25.7], [35.5, 30.9], [25.7, 51.6], [26.3, 63.6], [17.7, 76.2],
  ];
  wall.forEach(([ax, az], index) => {
    const [bx, bz] = wall[(index + 1) % wall.length];
    addBeam(group, [ax, 1.25, az], [bx, 1.25, bz], 0.5, 2.5, cream);
    addBeam(group, [ax, 2.6, az], [bx, 2.6, bz], 0.7, 0.25, monumentRed);
  });
  // Main gate on Dhakeshwari Road at the south tip: a pink arched gateway.
  const gate = new THREE.Group();
  gate.position.set(6.5, 0, 73.7);
  gate.rotation.y = Math.atan2(17.7 + 4.7, 76.2 - 71.3) - Math.PI / 2;
  group.add(gate);
  addBox(gate, [7.5, 7, 2.4], [0, 3.5, 0], peach);
  addBox(gate, [8, 0.7, 2.8], [0, 7.2, 0], monumentRed);
  addBox(gate, [2.2, 1.4, 2.2], [0, 8.2, 0], monumentRed);
  for (const z of [1.22, -1.22]) {
    const opening = new THREE.Mesh(pointedArch(3.2, 5), archDark);
    opening.position.set(0, 0, z);
    if (z < 0) opening.rotation.y = Math.PI;
    gate.add(opening);
  }
  clearSite(8, -6, 26, 32);
  clearSite(13, 52, 14, 26);
  solidBox(-0.75, -29.9, 15, 4, 14.4);
  solid(SHRINE[0], SHRINE[1], 4.8, 12.6);
  solidBox(HALL_X, HALL_Z, 8.5, 19, 6.7);
  perchTarget = [-0.75 + SHIVA[2] * 1.4, -29.9];
  return { colliderTop, perchTarget };
}
