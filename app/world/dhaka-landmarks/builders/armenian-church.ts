import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildArmenianChurch(ctx: LandmarkBuildContext) {
  const {
    addBox, group, stationCream, cream, concrete, roundArch, archDark, rectPane, addCylinder, discPane, bronze,
    addLathe, solid, clearSite, whiteStone, addLandmarkTree, landmarkLightCanopy, addPalm,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Armenian Church of the Holy Resurrection, Armanitola (1781; OSM
  // 243376194, 31 × 16 m, long axis 98°). An ochre flat-roofed nave behind
  // a balustraded parapet, with low round-arched verandahs down both long
  // sides. The west door is under the bell tower: a square base, an
  // octagonal open belfry and a pointed octagonal spire with an oculus and
  // a cross, about 22 m. The east end is a round apse crowned by a curved
  // Baroque scroll gable with an oculus. A walled yard of flat white
  // grave slabs lies south and west. Local +Z faces west (278°), +X south.
  const WALL = 9;
  const HW = 5.5;
  const ZW = 14;
  const ZE = -11;
  const MID = (ZW + ZE) / 2;
  const LEN = ZW - ZE;
  addBox(group, [HW * 2, WALL, LEN], [0, WALL / 2, MID], stationCream);
  addBox(group, [HW * 2 + 0.5, 0.45, LEN + 0.5], [0, WALL + 0.05, MID], cream);
  addBox(group, [HW * 2 - 0.4, 0.12, LEN - 0.4], [0, WALL + 0.31, MID], concrete);
  // A balustrade: top rail, plinth rail and baluster blocks between
  // pedestals, along a rectangle in this group's frame.
  const balustrade = (x0: number, x1: number, z0: number, z1: number, y: number) => {
    for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]] as const) {
      const length = Math.hypot(bx - ax, bz - az);
      const yaw = Math.atan2(bx - ax, bz - az);
      const top = addBox(group, [0.42, 0.16, length + 0.42], [(ax + bx) / 2, y + 0.92, (az + bz) / 2], cream);
      top.rotation.y = yaw;
      const base = addBox(group, [0.36, 0.14, length], [(ax + bx) / 2, y + 0.07, (az + bz) / 2], cream);
      base.rotation.y = yaw;
      const count = Math.round(length / 0.75);
      for (let index = 1; index < count; index++) {
        const t = index / count;
        const pedestal = index % 5 === 0;
        const post = addBox(group, pedestal ? [0.5, 0.86, 0.5] : [0.2, 0.7, 0.2], [ax + (bx - ax) * t, y + (pedestal ? 0.5 : 0.49), az + (bz - az) * t], pedestal ? cream : stationCream);
        post.rotation.y = yaw;
      }
    }
  };
  balustrade(-HW, HW, ZE, ZW, WALL + 0.37);
  // Round-arched verandahs down both long sides, their own balustrades on top.
  const arch = roundArch(1.7, 3.3);
  for (const side of [-1, 1]) {
    addBox(group, [2.6, 5, LEN - 3], [side * (HW + 1.3), 2.5, MID - 0.5], stationCream);
    addBox(group, [2.9, 0.3, LEN - 2.7], [side * (HW + 1.35), 5.12, MID - 0.5], cream);
    for (let bay = 0; bay < 8; bay++) {
      const z = ZE + 2.4 + bay * 2.65;
      const pane = new THREE.Mesh(arch, archDark);
      pane.position.set(side * (HW + 2.62), 0.3, z);
      pane.rotation.y = side * Math.PI / 2;
      group.add(pane);
    }
    balustrade(side > 0 ? HW + 0.1 : -HW - 2.75, side > 0 ? HW + 2.75 : -HW - 0.1, ZE + 1.25, ZW - 2.25, 5.27);
    // Tall windows in the nave wall above the verandah roof.
    for (let bay = 0; bay < 5; bay++) {
      const pane = new THREE.Mesh(rectPane(1.2, 2.2), archDark);
      pane.position.set(side * (HW + 0.03), 5.9, ZE + 3.5 + bay * 4.4);
      pane.rotation.y = side * Math.PI / 2;
      group.add(pane);
    }
  }
  // The round east apse, and its scroll gable with the oculus and cross.
  const APSE_Z = ZE - 0.6;
  addCylinder(group, 4.6, 4.6, 8.8, [0, 4.4, APSE_Z], stationCream, 14);
  addCylinder(group, 4.85, 4.85, 0.4, [0, 9.0, APSE_Z], cream, 14);
  const gable = new THREE.Shape();
  gable.moveTo(-4.4, 0);
  gable.lineTo(-4.4, 0.5);
  gable.quadraticCurveTo(-2.3, 0.6, -2.0, 2.3);
  gable.quadraticCurveTo(-1.9, 3.0, -1.3, 3.3);
  gable.quadraticCurveTo(-1.0, 4.3, 0, 4.4);
  gable.quadraticCurveTo(1.0, 4.3, 1.3, 3.3);
  gable.quadraticCurveTo(1.9, 3.0, 2.0, 2.3);
  gable.quadraticCurveTo(2.3, 0.6, 4.4, 0.5);
  gable.lineTo(4.4, 0);
  gable.lineTo(-4.4, 0);
  const gableGeometry = new THREE.ExtrudeGeometry(gable, { depth: 0.8, bevelEnabled: false, curveSegments: 5 });
  gableGeometry.translate(0, 0, -0.4);
  const GABLE_Z = APSE_Z - 1.2;
  const gableMesh = new THREE.Mesh(gableGeometry, stationCream);
  gableMesh.position.set(0, 9.2, GABLE_Z);
  group.add(gableMesh);
  const ring = new THREE.Mesh(discPane(1.15, 14), cream);
  ring.position.set(0, 9.2 + 0.6, GABLE_Z - 0.46);
  ring.rotation.y = Math.PI;
  group.add(ring);
  const oculus = new THREE.Mesh(discPane(0.75, 12), archDark);
  oculus.position.set(0, 9.2 + 1.0, GABLE_Z - 0.52);
  oculus.rotation.y = Math.PI;
  group.add(oculus);
  addBox(group, [0.22, 1.7, 0.22], [0, 9.2 + 4.4 + 0.85, GABLE_Z], bronze);
  addBox(group, [1.0, 0.2, 0.22], [0, 9.2 + 4.4 + 1.2, GABLE_Z], bronze);
  // The west bell tower: square base over the door, octagonal belfry,
  // pointed octagonal spire, oculus and cross.
  const TZ = ZW - 2.6;
  addBox(group, [6, 12, 6], [0, 6, TZ + 0.4], stationCream);
  addBox(group, [6.5, 0.45, 6.5], [0, 12.1, TZ + 0.4], cream);
  const door = new THREE.Mesh(roundArch(2.2, 4), archDark);
  door.position.set(0, 0.2, TZ + 3.43);
  group.add(door);
  const loft = new THREE.Mesh(roundArch(1.8, 3), archDark);
  loft.position.set(0, 7.2, TZ + 3.43);
  group.add(loft);
  const belfry = addCylinder(group, 2.6, 2.6, 3.8, [0, 12.3 + 1.9, TZ + 0.4], stationCream, 8);
  belfry.rotation.y = -Math.PI / 8;
  const opening = roundArch(1.1, 2.5);
  for (let faceIndex = 0; faceIndex < 8; faceIndex += 2) {
    const angle = (faceIndex * Math.PI) / 4;
    const pane = new THREE.Mesh(opening, archDark);
    pane.position.set(Math.sin(angle) * 2.43, 12.9, TZ + 0.4 + Math.cos(angle) * 2.43);
    pane.rotation.y = angle;
    group.add(pane);
  }
  const cornice = addCylinder(group, 2.95, 2.95, 0.4, [0, 16.3, TZ + 0.4], cream, 8);
  cornice.rotation.y = -Math.PI / 8;
  const spire = addLathe(group, [[2.55, 0], [2.6, 1.4], [2.3, 3.0], [1.6, 4.5], [0.7, 5.6], [0.06, 6.1]], 8, [0, 16.5, TZ + 0.4], cream, true);
  spire.rotation.y = -Math.PI / 8;
  const spireEye = new THREE.Mesh(discPane(0.45, 10), archDark);
  spireEye.position.set(0, 18.0, TZ + 0.4 + 2.42);
  spireEye.rotation.x = -0.12;
  group.add(spireEye);
  addBox(group, [0.2, 1.8, 0.2], [0, 22.6 + 0.9, TZ + 0.4], bronze);
  addBox(group, [0.95, 0.2, 0.2], [0, 22.6 + 1.25, TZ + 0.4], bronze);
  solid(0, TZ + 0.4, 3.3, 22.6);
  colliderTop = WALL + 1.3;
  perchTarget = [0, TZ + 0.4];
  // The walled graveyard: paving, rows of flat white slabs, a low white
  // wall, and its trees and palms.
  const YARD: Array<[number, number, number, number]> = [[8.6, 22, -12, 21], [-8, 8.6, 15, 21]];
  for (const [x0, x1, z0, z1] of YARD) {
    addBox(group, [x1 - x0, 0.1, z1 - z0], [(x0 + x1) / 2, 0.05, (z0 + z1) / 2], concrete);
    clearSite((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2);
  }
  for (const [ax, az, bx, bz] of [[22, -12, 22, 21], [22, 21, -8, 21], [-8, 21, -8, 15], [8.6, -12, 22, -12]] as const) {
    const length = Math.hypot(bx - ax, bz - az);
    const wall = addBox(group, [0.35, 1.8, length], [(ax + bx) / 2, 0.9, (az + bz) / 2], whiteStone);
    wall.rotation.y = Math.atan2(bx - ax, bz - az);
  }
  for (let row = 0; row < 4; row++) {
    for (let slot = 0; slot < 7; slot++) {
      const z = -9 + slot * 3.3 + (row % 2) * 0.6;
      const x = 10.5 + row * 2.6;
      if (z > 15 && x < 13) continue;
      addBox(group, [1.2, 0.35, 2.2], [x, 0.27, z], (row + slot) % 3 === 0 ? bronze : whiteStone);
    }
  }
  for (let slot = 0; slot < 5; slot++) addBox(group, [2.2, 0.35, 1.2], [-5 + slot * 2.6, 0.27, 18.2], slot % 2 ? whiteStone : bronze);
  addLandmarkTree(group, 19, -6, 4.4, 5.6, landmarkLightCanopy);
  addLandmarkTree(group, 18.5, 14, 4.8, 6.0, landmarkLightCanopy);
  addPalm(group, 12, 19, 11, 0.1, 0.6);
  addPalm(group, 20.5, 4, 10, 0.12, 2.2);
  return { colliderTop, perchTarget };
}
