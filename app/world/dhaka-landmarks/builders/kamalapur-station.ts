import * as THREE from "three";
import { LANDMARK_CLEARING_TOP } from "../../colliders";
import type { LandmarkBuildContext } from "../context";

export function buildKamalapurStation(ctx: LandmarkBuildContext) {
  const {
    addBox, group, paleConcrete, ribbonGlass, addCylinder, cream, addBeam, boardConcrete, landmark, roofGrey, bronze,
    stationCream, colliders, whiteStone,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  // Kamalapur Railway Station (1968): a square of 36 umbrella shells on a
  // 7 × 7 grid of slender columns. From above it is a diamond lattice of
  // grey pyramidal shells with a zigzag edge; from the forecourt, a row of
  // tall white pointed scallops. The shops and halls sit well inside under
  // it, and four long cream platform canopies run 440 m north. Local +Z
  // faces the west forecourt, local +X south.
  const ROOF_Y = 13.4;
  const PITCH = 14;
  colliderTop = 17.5;
  addBox(group, [64, 9, 64], [0, 4.5, 0], paleConcrete);
  addBox(group, [64.6, 3.8, 64.6], [0, 2.1, 0], ribbonGlass);
  for (let i = -3; i <= 3; i++) {
    for (let j = -3; j <= 3; j++) {
      const [cx, cz] = [i * PITCH, j * PITCH];
      addCylinder(group, 0.5, 0.62, ROOF_Y, [cx, ROOF_Y / 2, cz], cream, 8);
      if (Math.abs(i) < 3 && Math.abs(j) < 3) continue;
      // The outer columns fork into ribbed arms under the shell edges.
      for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (Math.abs(cx + ax * 4.2) > 42 || Math.abs(cz + az * 4.2) > 42) continue;
        addBeam(group, [cx, 8.4, cz], [cx + ax * 4.2, ROOF_Y, cz + az * 4.2], 0.45, 0.45, cream);
      }
    }
  }
  // Each facade bay is a tall pointed scallop: the turned-up edge of a shell.
  const spandrel = new THREE.Shape();
  spandrel.moveTo(-7, 0);
  spandrel.lineTo(-6.5, 0);
  spandrel.quadraticCurveTo(-6.5, 4.5, 0, 5.5);
  spandrel.quadraticCurveTo(6.5, 4.5, 6.5, 0);
  spandrel.lineTo(7, 0);
  spandrel.lineTo(7, 6.2);
  spandrel.lineTo(-7, 6.2);
  spandrel.lineTo(-7, 0);
  const spandrelGeometry = new THREE.ExtrudeGeometry(spandrel, { depth: 0.5, bevelEnabled: false, curveSegments: 6 });
  for (let side = 0; side < 4; side++) {
    const face = new THREE.Group();
    face.rotation.y = side * Math.PI / 2;
    group.add(face);
    for (let bay = -3; bay < 3; bay++) {
      const mesh = new THREE.Mesh(spandrelGeometry, cream);
      mesh.position.set(bay * PITCH + 7, ROOF_Y - 6.2, 41.1);
      face.add(mesh);
    }
  }
  // The shell soffit, then the diamond lattice: 8 × 8 pyramids with 7 × 7
  // set in their gaps, corners pointing N/S/E/W, tips forming the zigzag edge.
  addBox(group, [83, 0.8, 83], [0, ROOF_Y + 0.4, 0], cream);
  const SHELL = 10.5;
  const pyramid = new THREE.ConeGeometry(SHELL / 2, 3.4, 4, 1, true).toNonIndexed();
  pyramid.computeVertexNormals();
  for (const count of [8, 7]) {
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < count; j++) {
        const shell = new THREE.Mesh(pyramid, boardConcrete);
        shell.position.set((i - (count - 1) / 2) * SHELL, ROOF_Y + 0.8 + 1.7, (j - (count - 1) / 2) * SHELL);
        group.add(shell);
      }
    }
  }
  // Platforms, tracks and canopies in world axes (east +x, south +z), from
  // the headhouse's north edge to lat 23.7367.
  const yard = new THREE.Group();
  yard.rotation.y = -landmark.heading;
  group.add(yard);
  const YARD_MID = -284;
  const YARD_LENGTH = 486;
  addBox(yard, [114, 0.3, YARD_LENGTH], [29, 0.15, YARD_MID], roofGrey).castShadow = false;
  const PLATFORMS: Array<[number, number]> = [[-16.3, 14], [14.3, 12], [40.8, 12], [69.3, 12]];
  // Each track reads from the air as a dark steel-and-sleeper strip on the ballast.
  for (const x of [-4.5, 3.5, 24, 31, 51, 59, 80]) {
    addBox(yard, [2.6, 0.2, YARD_LENGTH], [x, 0.4, YARD_MID], bronze).castShadow = false;
  }
  const CANOPY_MID = -279;
  const CANOPY_LENGTH = 470;
  const vault = new THREE.CylinderGeometry(1.7, 1.7, 7.4, 6, 1, true, -Math.PI / 2, Math.PI);
  vault.rotateX(-Math.PI / 2);
  vault.scale(1, 0.7, 1);
  for (const [x, width] of PLATFORMS) {
    addBox(yard, [width, 0.9, 476], [x, 0.75, -282], paleConcrete);
    addBox(yard, [width - 2, 0.5, CANOPY_LENGTH], [x, 6.25, CANOPY_MID], stationCream);
    for (let z = -50; z >= -510; z -= 16) addBox(yard, [0.7, 4.9, 0.7], [x, 3.65, z], stationCream);
    for (let z = -48.5; z >= -510; z -= 9) {
      const hump = new THREE.Mesh(vault, boardConcrete);
      hump.position.set(x, 6.5, z);
      yard.add(hump);
    }
    colliders.push({ x: group.position.x + x, z: group.position.z + CANOPY_MID, halfWidth: width / 2 - 1, halfDepth: CANOPY_LENGTH / 2, top: 7.7 + group.position.y });
  }
  // The white footbridge over the yard, 120 m north of the headhouse.
  addBox(yard, [130, 0.8, 3.6], [28, 8.4, -161], whiteStone);
  for (const side of [-1.7, 1.7]) addBox(yard, [130, 1.1, 0.25], [28, 9.35, -161 + side], whiteStone);
  for (const x of [-30, -16.3, 14.3, 40.8, 69.3, 90]) addBox(yard, [0.9, 7.7, 0.9], [x, 4.15, -161], whiteStone);
  colliders.push({ x: group.position.x + 28, z: group.position.z - 161, halfWidth: 65, halfDepth: 2, top: 9.9 + group.position.y });
  // Keep the yard and the west forecourt free of generic blocks.
  colliders.push({ x: group.position.x + 29, z: group.position.z + YARD_MID, halfWidth: 60, halfDepth: YARD_LENGTH / 2 + 4, top: LANDMARK_CLEARING_TOP });
  colliders.push({ x: group.position.x - 52, z: group.position.z, halfWidth: 12, halfDepth: 46, top: LANDMARK_CLEARING_TOP });
  return { colliderTop };
}
