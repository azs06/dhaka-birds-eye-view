import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildHussainiDalan(ctx: LandmarkBuildContext) {
  const {
    toLocal, group, addBox, whiteStone, paleConcrete, roundArch, seatGreen, addCylinder, addLathe, domeProfile,
    carnivalBlue, addFinial, solid, monumentRed, solidBox, brickTrim, packedEarth, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Hussaini Dalan, the Shia imambara (OSM 234106448, 32 × 22 m): a
  // brilliant white raised hall standing straight out of its tank on the
  // south, with a recessed loggia of six tall Tuscan columns in front of
  // green arched windows, an octagonal tower with a blue-tiled dome at
  // each end of the south front, two slender white onion-domed corner
  // turrets behind them and a red-and-white toothed parapet. The tank
  // (OSM 234069504) is drawn from the map's water; only its red coping is
  // built here. A big earth forecourt opens to the north. Local +Z faces
  // south over the tank; the table point sits on the tank's north bank.
  boundsCollider = false;
  const [, hallZ] = toLocal(23.722405, 90.397979);
  const hall = new THREE.Group();
  hall.position.set(0, 0, hallZ);
  group.add(hall);
  const FRONT = 11;
  // Plinth storey, recessed upper hall and the side bays either side of
  // the loggia.
  addBox(hall, [32, 3.6, 22], [0, 1.8, 0], whiteStone);
  addBox(hall, [32, 8.4, 19], [0, 7.8, -1.5], whiteStone);
  for (const side of [-1, 1]) addBox(hall, [8, 8.4, 3.2], [side * 12, 7.8, FRONT - 1.6], whiteStone);
  addBox(hall, [33, 0.5, 23], [0, 3.85, 0], whiteStone);
  addBox(hall, [33, 0.7, 23], [0, 12.2, 0], whiteStone);
  addBox(hall, [30, 0.12, 20.4], [0, 12.6, -0.2], paleConcrete).castShadow = false;
  // Plinth-storey doors and the north entrance stair.
  const door = roundArch(1.6, 2.6);
  for (let x = -13.5; x <= 13.5; x += 4.5) {
    const mesh = new THREE.Mesh(door, seatGreen);
    mesh.position.set(x, 0.1, FRONT + 0.03);
    hall.add(mesh);
  }
  for (let step = 0; step < 5; step++) addBox(hall, [12, 3.6 - step * 0.72, 1.1], [0, (3.6 - step * 0.72) / 2, -11.55 - step * 1.1], paleConcrete);
  // The loggia: a balustraded floor, six columns, the entablature, and the
  // green-glazed arched windows on the recessed wall behind.
  addBox(hall, [16, 1, 0.3], [0, 4.6, FRONT - 0.3], whiteStone);
  for (let index = 0; index < 6; index++) {
    const x = -6.5 + index * 2.6;
    addCylinder(hall, 0.42, 0.5, 7, [x, 7.6, FRONT - 0.9], whiteStone, 10);
    addBox(hall, [1.1, 0.4, 1.1], [x, 4.3, FRONT - 0.9], whiteStone);
  }
  addBox(hall, [16.4, 1.1, 1.6], [0, 11.5, FRONT - 0.9], whiteStone);
  // The shaded back wall of the loggia.
  addBox(hall, [16, 7.2, 0.1], [0, 7.8, FRONT - 3], paleConcrete);
  const tallArch = roundArch(1.9, 4.4);
  for (let index = 0; index < 5; index++) {
    const mesh = new THREE.Mesh(tallArch, seatGreen);
    mesh.position.set(-5.2 + index * 2.6, 5.2, FRONT - 2.92);
    hall.add(mesh);
  }
  // Side-bay windows, two storeys.
  for (const side of [-1, 1]) {
    for (const y of [4.6, 8.4]) {
      const mesh = new THREE.Mesh(roundArch(1.2, 2.4), seatGreen);
      mesh.position.set(side * 10.2, y, FRONT + 0.03);
      hall.add(mesh);
    }
  }
  // Octagonal end towers with their blue-tiled domes.
  for (const side of [-1, 1]) {
    const tx = side * 13.6;
    const tz = FRONT - 1.4;
    addCylinder(hall, 3.2, 3.2, 12.4, [tx, 6.2, tz], whiteStone, 8).rotation.y = Math.PI / 8;
    addCylinder(hall, 3.55, 3.55, 0.45, [tx, 4.1, tz], whiteStone, 8).rotation.y = Math.PI / 8;
    addCylinder(hall, 3.6, 3.6, 0.6, [tx, 12.5, tz], whiteStone, 8).rotation.y = Math.PI / 8;
    for (let face = 0; face < 8; face++) {
      const angle = (face / 8) * Math.PI * 2;
      for (const y of [5.2, 8.6]) {
        const mesh = new THREE.Mesh(roundArch(1, 2), seatGreen);
        mesh.position.set(tx + Math.sin(angle) * 3.02, y, tz + Math.cos(angle) * 3.02);
        mesh.rotation.y = angle;
        hall.add(mesh);
      }
    }
    addCylinder(hall, 2.5, 2.6, 0.8, [tx, 13.2, tz], whiteStone, 12);
    addLathe(hall, domeProfile(2.6, 3.1, 0.12, 8), 12, [tx, 13.6, tz], carnivalBlue);
    addFinial(hall, [tx, 16.5, tz], 0.55, whiteStone);
    // The slender corner turret behind it.
    const cz = FRONT - 7.5;
    const cx = side * 15.2;
    addCylinder(hall, 1.25, 1.25, 4, [cx, 14.4, cz], whiteStone, 8);
    addCylinder(hall, 1.5, 1.5, 0.35, [cx, 16.5, cz], whiteStone, 8);
    addLathe(hall, domeProfile(1.3, 2.1, 0.22, 7), 10, [cx, 16.65, cz], whiteStone);
    addFinial(hall, [cx, 18.6, cz], 0.4, whiteStone);
    solid(tx, hallZ + tz, 3.6, 16.8);
    solid(cx, hallZ + cz, 1.6, 18.8);
  }
  // The red-and-white toothed parapet strip on the south and side walls.
  for (let x = -16; x <= 16; x += 0.9) addBox(hall, [0.45, 0.55, 0.35], [x, 12.8, FRONT + 0.4], monumentRed);
  for (const side of [-1, 1]) for (let z = -11; z <= 10; z += 0.9) addBox(hall, [0.35, 0.55, 0.45], [side * 16.5, 12.8, z], monumentRed);
  solidBox(0, hallZ, 16.5, 11.2, 13.2);
  // The ledge between the hall and the tank, and the tank's red-tile
  // coping and low railing round the water drawn from the map.
  const [tankW, tankN] = toLocal(23.7222568, 90.3978562);
  const [tankE, tankS] = toLocal(23.7219, 90.3981537);
  addBox(group, [tankE - tankW + 2, 0.3, tankN - hallZ - FRONT], [(tankE + tankW) / 2, 0.15, (hallZ + FRONT + tankN) / 2], paleConcrete);
  const rimY = 0.2;
  addBox(group, [tankE - tankW + 3, 0.5, 1.4], [(tankE + tankW) / 2, rimY, tankS + 0.7], brickTrim);
  for (const x of [tankW - 0.7, tankE + 0.7]) addBox(group, [1.4, 0.5, tankS - tankN + 1.4], [x, rimY, (tankN + tankS) / 2], brickTrim);
  // The walled earth forecourt to the north.
  addBox(group, [64, 0.1, 62], [-6, 0.05, hallZ - 11 - 33], packedEarth).castShadow = false;
  clearSite(-6, hallZ - 44, 34, 33);
  clearSite(0, hallZ, 19, 13);
  clearSite((tankE + tankW) / 2, (tankN + tankS) / 2, (tankE - tankW) / 2 + 3, (tankS - tankN) / 2 + 3);
  // The east blue dome.
  perchTarget = [13.6, hallZ + FRONT - 1.4];
  return { perchTarget, boundsCollider };
}
