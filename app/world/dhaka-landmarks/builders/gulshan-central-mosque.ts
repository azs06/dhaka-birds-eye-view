import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildGulshanCentralMosque(ctx: LandmarkBuildContext) {
  const {
    addBox, group, whiteStone, concrete, shapeGeometry, roundArch, rectPane, recess, paleConcrete, lawn, addPalm,
    addCylinder, addLathe, addCone, solid, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Gulshan Central Mosque & Eidgah (Azad Masjid): a white two-storey hall
  // famous for its folded-plate facade, a row of tapering fins whose
  // points rise above the roof as a sawtooth crest, dark trapezoid windows
  // between them over a ground-floor arcade of round arches. A separate
  // white arched loggia runs along the forecourt, palms line it, and the
  // Eidgah lawn opens to the east. The minaret with its saucer balcony
  // and pine-cone lantern stands at the south end. Local +Z faces east
  // (the front), +X points north.
  colliderTop = 13.2;
  const HX = 30;
  const HZ = 20;
  addBox(group, [HX * 2, 13, HZ * 2], [0, 6.5, 0], whiteStone);
  addBox(group, [HX * 2 - 2, 0.2, HZ * 2 - 2], [0, 13.05, 0], concrete);
  // The plain stair tower at the north end of the facade.
  addBox(group, [6, 16.5, 9], [HX - 3, 8.25, HZ - 5], whiteStone);
  const BAY = 5.5;
  const fin = new THREE.Shape();
  fin.moveTo(-0.35, 4.6);
  fin.lineTo(0.35, 4.6);
  fin.lineTo(1.35, 13);
  fin.lineTo(0, 17.6);
  fin.lineTo(-1.35, 13);
  fin.lineTo(-0.35, 4.6);
  const finGeometry = new THREE.ExtrudeGeometry(fin, { depth: 1.9, bevelEnabled: false });
  const trapezoid = new THREE.Shape();
  trapezoid.moveTo(-1.1, 0);
  trapezoid.lineTo(1.1, 0);
  trapezoid.lineTo(1.5, 3);
  trapezoid.lineTo(-1.5, 3);
  trapezoid.lineTo(-1.1, 0);
  const trapezoidGeometry = shapeGeometry(trapezoid, 1);
  const arcadeArch = roundArch(4.4, 4.9);
  const upperArch = rectPane(2.6, 1.5);
  for (let bay = 0; bay <= 10; bay++) {
    const x = -HX + 2.5 + bay * BAY;
    const finMesh = new THREE.Mesh(finGeometry, whiteStone);
    finMesh.position.set(x - BAY / 2, 0, HZ - 0.4);
    group.add(finMesh);
    if (bay === 10) {
      const last = new THREE.Mesh(finGeometry, whiteStone);
      last.position.set(x + BAY / 2, 0, HZ - 0.4);
      group.add(last);
    }
    for (const [geometry, y] of [[arcadeArch, 0.3], [trapezoidGeometry, 6.2], [upperArch, 10.6]] as const) {
      const pane = new THREE.Mesh(geometry, recess);
      pane.position.set(x, y, HZ + 0.12);
      group.add(pane);
    }
  }
  // The loggia: two arched screens under a flat roof along the forecourt,
  // with a return at the south end beside the minaret.
  const archScreen = (length: number, height: number, span: number) => {
    const shape = new THREE.Shape();
    shape.moveTo(-length / 2, -0.3);
    shape.lineTo(length / 2, -0.3);
    shape.lineTo(length / 2, height);
    shape.lineTo(-length / 2, height);
    shape.lineTo(-length / 2, -0.3);
    const count = Math.max(1, Math.floor(length / (span + 1.4)));
    const pitch = length / count;
    for (let index = 0; index < count; index++) {
      const cx = -length / 2 + pitch * (index + 0.5);
      const hole = new THREE.Path();
      hole.moveTo(cx - span / 2, 0);
      hole.lineTo(cx + span / 2, 0);
      hole.lineTo(cx + span / 2, height - span / 2 - 0.7);
      hole.absarc(cx, height - span / 2 - 0.7, span / 2, 0, Math.PI, false);
      hole.lineTo(cx - span / 2, 0);
      shape.holes.push(hole);
    }
    return new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false, curveSegments: 6 });
  };
  const LOGGIA_Z = 31;
  const LOGGIA_FROM = -50;
  const LOGGIA_TO = 36;
  const loggiaLength = LOGGIA_TO - LOGGIA_FROM;
  const front = archScreen(loggiaLength, 4.6, 5.6);
  for (const z of [LOGGIA_Z + 5.4, LOGGIA_Z - 0.6]) {
    const screen = new THREE.Mesh(front, whiteStone);
    screen.position.set((LOGGIA_FROM + LOGGIA_TO) / 2, 0, z);
    group.add(screen);
  }
  addBox(group, [loggiaLength + 0.6, 0.8, 6.8], [(LOGGIA_FROM + LOGGIA_TO) / 2, 4.9, LOGGIA_Z + 2.7], whiteStone);
  const returnLength = LOGGIA_Z - (HZ - 2);
  const roofLength = returnLength - 0.7;
  const side = archScreen(returnLength, 4.6, 5.6);
  for (const x of [LOGGIA_FROM, LOGGIA_FROM + 6]) {
    const screen = new THREE.Mesh(side, whiteStone);
    screen.rotation.y = Math.PI / 2;
    screen.position.set(x - 0.3, 0, (HZ - 2 + LOGGIA_Z) / 2);
    group.add(screen);
  }
  addBox(group, [6.8, 0.8, roofLength], [LOGGIA_FROM + 3, 4.9, HZ - 2 + roofLength / 2], whiteStone);
  // Paved forecourt, the Eidgah lawn and the palms along the loggia.
  addBox(group, [LOGGIA_TO - LOGGIA_FROM + 8, 0.1, LOGGIA_Z - HZ + 8], [(LOGGIA_FROM + LOGGIA_TO) / 2, 0.05, (HZ + LOGGIA_Z + 6) / 2], paleConcrete).castShadow = false;
  addBox(group, [88, 0.08, 114], [-12, 0.04, 98], lawn).castShadow = false;
  for (let x = -42; x <= 30; x += 9) addPalm(group, x + 2, LOGGIA_Z + 10, 10.5, 0.05, x * 0.37);
  // Minaret: a faceted shaft tapering from 3 m to 1.5 m, a saucer
  // balcony, a short neck, a fluted pine-cone lantern and a spire.
  const MX = -HX - 4;
  const MZ = 12;
  addCylinder(group, 1.5, 3, 19.5, [MX, 9.75, MZ], whiteStone, 8);
  addLathe(group, [[0.6, 0], [3.4, 0.5], [3.7, 1.1], [3.1, 1.6], [1.5, 1.8]], 16, [MX, 19.4, MZ], whiteStone);
  addCylinder(group, 1.25, 1.35, 3.6, [MX, 22.8, MZ], whiteStone, 8);
  addLathe(group, [[1.3, 0], [2.3, 0.9], [2.4, 2.4], [1.3, 3.9], [0.3, 5.2]], 8, [MX, 24.4, MZ], whiteStone, true);
  addCone(group, 0.35, 3.2, [MX, 31.2, MZ], whiteStone, 6);
  solid(MX, MZ, 1.6, 32.8);
  solid(HX - 3, HZ - 5, 4.5, 16.6);
  clearSite(-12, 98, 44, 58);
  clearSite((LOGGIA_FROM + LOGGIA_TO) / 2, (HZ + LOGGIA_Z + 6) / 2, (LOGGIA_TO - LOGGIA_FROM) / 2 + 4, (LOGGIA_Z - HZ + 8) / 2);
  // The perch is on the saucer balcony, beside the shaft.
  perchTarget = [MX + 2.9, MZ];
  return { colliderTop, perchTarget };
}
