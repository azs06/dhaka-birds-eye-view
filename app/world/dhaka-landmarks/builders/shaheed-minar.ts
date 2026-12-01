import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildShaheedMinar(ctx: LandmarkBuildContext) {
  const {
    addBox, group, deepBrick, whiteStone, marble, recess, addCylinder, monumentRed, solid, addLandmarkTree,
    landmarkCanopy, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Central Shaheed Minar: a bowed "mother" frame and four "son" frames in
  // white, filled with fine black rods, before a red sun disc, on a maroon
  // dais at the south apex of a maroon plaza that fans out northward with
  // white radial lines and alpana circles. Local +Z is north (the front),
  // +X is west. The monument is drawn 1.3× true size so it reads from the air.
  const S = 1.3;
  const TERRACE = 2.1; // stepped terrace top: the plaza (0.5) plus 1.6 m
  // Raised terrace behind the steps, and the full-width stepped front with
  // white nosings, centre ramp and white end walls.
  const TERRACE_FRONT = 13;
  // Full width in front of the dais, narrowing behind it at the plaza's apex.
  addBox(group, [40, TERRACE, 9], [-2, TERRACE / 2, TERRACE_FRONT - 4.5], deepBrick);
  addBox(group, [31, TERRACE, 14], [0, TERRACE / 2, TERRACE_FRONT - 16], deepBrick);
  for (let step = 0; step < 6; step++) {
    const top = TERRACE - 0.27 * (step + 1);
    const z = TERRACE_FRONT + 0.45 + step * 0.9;
    addBox(group, [48, top, 0.9], [-2, top / 2, z], deepBrick);
    addBox(group, [48, 0.04, 0.22], [-2, top + 0.02, z + 0.34], whiteStone);
  }
  const ramp = addBox(group, [3.2, 0.5, Math.hypot(5.4, TERRACE - 0.5)], [0, (TERRACE + 0.5) / 2 + 0.06, TERRACE_FRONT + 2.7], marble);
  ramp.rotation.x = Math.atan2(TERRACE - 0.5, 5.4);
  for (const side of [-1, 1]) addBox(group, [0.8, TERRACE + 0.9, 6.6], [-2 + side * 24.4, (TERRACE + 0.9) / 2, TERRACE_FRONT + 2.6], whiteStone);
  // Plaza graphics: white radial lines fanning north and alpana circles.
  for (let line = -3; line <= 3; line++) {
    const angle = line * 0.17;
    const start = 19 / Math.cos(angle);
    const end = 50 / Math.cos(angle);
    const stripe = addBox(group, [0.45, 0.04, end - start], [Math.sin(angle) * (start + end) / 2, 0.52, Math.cos(angle) * (start + end) / 2], marble);
    stripe.rotation.y = angle;
  }
  const alpanaOuter = new THREE.RingGeometry(2.7, 3.4, 24);
  const alpanaInner = new THREE.RingGeometry(0.9, 1.7, 16);
  alpanaOuter.rotateX(-Math.PI / 2);
  alpanaInner.rotateX(-Math.PI / 2);
  for (const [ax, az] of [[0, 27], [-13, 31], [13, 31], [-9, 44], [9, 44], [-23, 46]] as const) {
    for (const ring of [alpanaOuter, alpanaInner]) {
      const mesh = new THREE.Mesh(ring, marble);
      mesh.position.set(ax, 0.56, az);
      group.add(mesh);
    }
  }
  // The monument itself, at true size inside a scaled holder.
  const monument = new THREE.Group();
  monument.position.set(0, TERRACE, 0);
  monument.scale.setScalar(S);
  group.add(monument);
  addBox(monument, [23, 0.5, 16], [0, 0.25, 1], deepBrick);
  const BASE = 0.5;
  const rods = (parent: THREE.Object3D, fromX: number, toX: number, count: number, bottom: number, length: number) => {
    for (let rod = 0; rod < count; rod++) {
      const x = fromX + ((toX - fromX) * (rod + 0.5)) / count;
      addBox(parent, [0.1, length, 0.1], [x, bottom + length / 2, 0], recess);
    }
  };
  // Mother: three posts and two bays rise 10 m, then the top 4.2 m bows
  // forward 30° to a cross-beam.
  const LEAN = 0.52;
  const BENT = 4.2;
  const STRAIGHT = 10;
  const MOTHER_Z = 3;
  const mother = new THREE.Group();
  mother.position.set(0, BASE, MOTHER_Z);
  monument.add(mother);
  const bowed = new THREE.Group();
  bowed.position.set(0, STRAIGHT, 0);
  bowed.rotation.x = LEAN;
  mother.add(bowed);
  for (const x of [-3.25, 0, 3.25]) {
    addBox(mother, [0.7, STRAIGHT + 0.2, 0.7], [x, (STRAIGHT + 0.2) / 2, 0], marble);
    addBox(bowed, [0.7, BENT, 0.7], [x, BENT / 2, 0], marble);
  }
  addBox(bowed, [7.9, 0.7, 0.7], [0, BENT - 0.35, 0], marble);
  addBox(mother, [7.9, 0.3, 0.9], [0, 0.15, 0], marble);
  for (const [fromX, toX] of [[-2.9, -0.35], [0.35, 2.9]] as const) {
    rods(mother, fromX, toX, 5, 0.3, STRAIGHT - 0.2);
    rods(bowed, fromX, toX, 5, 0, BENT - 0.7);
  }
  // Sons: single-bay frames in a shallow arc either side, turned inward.
  const son = (x: number, z: number, height: number, turn: number) => {
    const holder = new THREE.Group();
    holder.position.set(x, BASE, z);
    holder.rotation.y = turn;
    monument.add(holder);
    for (const side of [-1, 1]) addBox(holder, [0.65, height, 0.65], [side * 0.975, height / 2, 0], marble);
    addBox(holder, [2.6, 0.65, 0.65], [0, height - 0.325, 0], marble);
    addBox(holder, [2.6, 0.3, 0.85], [0, 0.15, 0], marble);
    rods(holder, -0.65, 0.65, 4, 0.3, height - 0.95);
  };
  for (const side of [-1, 1]) {
    son(side * 6, 2, 8.8, -side * 0.26);
    son(side * 9.5, 0.5, 6.8, -side * 0.44);
  }
  // The red sun, standing behind the mother frame and showing above it.
  const sun = addCylinder(monument, 4.25, 4.25, 0.5, [0, BASE + 9, -4], monumentRed, 32);
  sun.rotation.x = Math.PI / 2;
  // Two slim dark stays hold the disc up from behind.
  for (const side of [-1, 1]) addBox(monument, [0.25, 9, 0.25], [side * 1.6, BASE + 4.5, -4.45], recess);
  // Collision: the terrace, then a column for each frame.
  colliderTop = TERRACE + 0.9;
  const motherTop = TERRACE + S * (BASE + STRAIGHT + Math.cos(LEAN) * BENT);
  const motherReach = S * (MOTHER_Z + Math.sin(LEAN) * BENT);
  solid(0, S * MOTHER_Z, S * 4, motherTop - 0.6);
  solid(0, -S * 4, S * 4.3, TERRACE + S * (BASE + 13.25));
  for (const side of [-1, 1]) {
    solid(side * S * 6, S * 2, S * 1.6, TERRACE + S * (BASE + 8.8));
    solid(side * S * 9.5, S * 0.5, S * 1.6, TERRACE + S * (BASE + 6.8));
  }
  // Perch on the bowed cross-beam, where it is seen against the sky.
  perchTarget = [0, motherReach - S * 0.2];
  // Big rain trees on the unpaved ground along the plaza's east side, a
  // few on the west.
  for (const [tx, tz, radius] of [[-42, 8, 8], [-35, 27, 7.5], [-48, 36, 8.5], [-44, 56, 8], [40, 22, 7.5], [38, 46, 8], [18, 66, 7]] as const) {
    addLandmarkTree(group, tx, tz, radius, 7.5, landmarkCanopy);
  }
  // OSM plaza 941979151 runs ≈ 15 m south of the monument to ≈ 56 m north,
  // ≈ 37 m east to 31 m west: keep generic blocks off all of it.
  clearSite(-3, 20, 38, 38);
  return { colliderTop, perchTarget };
}
