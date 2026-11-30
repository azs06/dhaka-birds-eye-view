import * as THREE from "three";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildPmOffice(ctx: LandmarkBuildContext) {
  const {
    lawn, addBox, group, whiteStone, addQuads, paleConcrete, rectPane, archDark, recess, bronze, trianglePane,
    discPane, accent, addCylinder, silverPanel, clearSite, solidBox,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Prime Minister's Office, Tejgaon (the old Sangsad Bhaban; OSM
  // 571232877). A long white two-storey block, long axis N–S, whose
  // central portico faces west over the formal lawns: four square white
  // columns under a broad, shallow white gable with a dark-wood fascia and
  // the state emblem, flanked by white wall piers. The wings carry green
  // hipped metal roofs; tall flagpoles line the forecourt. The full plan
  // was not surveyed, so the courtyards are an estimate. Local +Z faces
  // west, +X south.
  const H = 10;
  const roofGreen = lawn;
  // Front and back ranges joined by three cross wings round two courts.
  const blocks: Array<[number, number, number, number]> = [
    [-55, 55, 6, 20], [-55, 55, -20, -8], [-55, -43, -8, 6], [-6, 6, -8, 6], [43, 55, -8, 6],
  ];
  for (const [x0, x1, z0, z1] of blocks) addBox(group, [x1 - x0, H, z1 - z0], [(x0 + x1) / 2, H / 2, (z0 + z1) / 2], whiteStone);
  // A hipped roof (ridge along X) over a rectangle, with eaves.
  const hipRoof = (x0: number, x1: number, z0: number, z1: number, rise: number) => {
    const e = 0.7;
    const ax = x0 - e, bx = x1 + e, az = z0 - e, bz = z1 + e;
    const halfD = (bz - az) / 2;
    const midZ = (az + bz) / 2;
    const r1: QuadPoint = [ax + halfD, H + rise, midZ];
    const r2: QuadPoint = [bx - halfD, H + rise, midZ];
    addQuads(group, [
      [[ax, H, bz], [bx, H, bz], r2, r1, [0, 1, 1]],
      [[ax, H, az], [bx, H, az], r2, r1, [0, 1, -1]],
      [[ax, H, az], [ax, H, bz], r1, r1, [-1, 1, 0]],
      [[bx, H, az], [bx, H, bz], r2, r2, [1, 1, 0]],
    ], roofGreen);
  };
  hipRoof(-55, -15, 6, 20, 2.6);
  hipRoof(15, 55, 6, 20, 2.6);
  hipRoof(-55, 55, -20, -8, 2.4);
  // The flat-roofed centre of the front range behind the portico, with a parapet.
  for (const [x, z, w, d] of [[0, 20, 30, 0.5], [0, 6, 30, 0.5], [-15, 13, 0.5, 14], [15, 13, 0.5, 14]] as const) {
    addBox(group, [w, 0.9, d], [x, H + 0.45, z], whiteStone);
  }
  addBox(group, [29, 0.08, 13], [0, H + 0.04, 13], paleConcrete);
  // Window strips on the west front, both storeys.
  const windowPane = rectPane(1.6, 2.4);
  for (let bay = 0; bay < 26; bay++) {
    const x = -52 + bay * 4.16;
    if (Math.abs(x) < 12) continue;
    for (const y of [1.4, 6.0]) {
      const pane = new THREE.Mesh(windowPane, archDark);
      pane.position.set(x, y, 20.03);
      group.add(pane);
    }
  }
  // The portico.
  const PZ = 20;
  for (const side of [-1, 1]) addBox(group, [2.6, 8.2, 10], [side * 10.4, 4.1, PZ + 5], whiteStone);
  for (const x of [-6.6, -2.2, 2.2, 6.6]) addBox(group, [1.1, 7.6, 1.1], [x, 3.8, PZ + 8.6], whiteStone);
  const doorway = new THREE.Mesh(rectPane(16, 6.4), recess);
  doorway.position.set(0, 0, PZ + 0.03);
  group.add(doorway);
  const SLOPE = Math.atan2(3.2, 11.5);
  addBox(group, [23.4, 0.8, 0.9], [0, 7.95, PZ + 10.4], bronze);
  const tympanum = new THREE.Mesh(trianglePane(22, 3.2), whiteStone);
  tympanum.position.set(0, 8.35, PZ + 10.0);
  group.add(tympanum);
  for (const side of [-1, 1]) {
    const roof = addBox(group, [12.2, 0.9, 12.4], [side * 5.75, 8.35 + 1.6 + 0.45, PZ + 5.2], whiteStone);
    roof.rotation.z = -side * SLOPE;
    const fascia = addBox(group, [12.0, 0.5, 0.5], [side * 5.75, 8.35 + 1.6 - 0.15, PZ + 10.55], bronze);
    fascia.rotation.z = -side * SLOPE;
  }
  const emblem = new THREE.Mesh(discPane(0.75, 14), accent);
  emblem.position.set(0, 8.75, PZ + 10.05);
  group.add(emblem);
  // Flagpoles along the forecourt.
  for (const side of [-1, 1]) {
    for (let pole = 0; pole < 5; pole++) addCylinder(group, 0.1, 0.14, 15, [side * (16 + pole * 3.6), 7.5, PZ + 13], silverPanel, 5);
  }
  addBox(group, [44, 0.1, 22], [0, 0.05, PZ + 22], paleConcrete);
  clearSite(0, PZ + 22, 22, 11);
  solidBox(0, PZ + 5.2, 11.8, 6.2, 12.2);
  // The walled compound's lawns round the block stay open.
  clearSite(0, 0, 72, 36);
  colliderTop = H + 2.6;
  perchTarget = [0, PZ + 5.2];
  return { colliderTop, perchTarget };
}
