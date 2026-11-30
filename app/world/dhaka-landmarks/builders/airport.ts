import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildAirport(ctx: LandmarkBuildContext) {
  const {
    addBox, group, lawn, paleConcrete, recess, whiteStone, ribbonGlass, silverPanel, roundArch, discPane, addCylinder,
    monumentRed, atriumGlass, addCone, solidTiles, solidBox, solid,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Hazrat Shahjalal International. Local +Z runs down runway 14/32 (bearing
  // 144°) and local +X points NE, across the airfield to the terminals; the
  // numbers come from OSM measured in this frame. The runway (way 13858653)
  // spans z -1370…1822, with grass infields, parallel taxiways and aprons;
  // Terminal 1/2 (way 143950720) is the long white Berger-era hall with
  // arched bays, porthole openings and a flat canopy on slender columns;
  // Terminal 3 (way 1172183216) is the vast pale roof with a grid of
  // skylights, piers toward the apron and a deep landside canopy.
  colliderTop = 1.5;
  perchTarget = [1170, 1060];
  const GROUND = -0.9; // world y = 0
  const RUNWAY_Z = 226;
  const RUNWAY_LENGTH = 3_192;
  // Grass infield (above park turf, below map water), shoulders, runway.
  addBox(group, [1_000, 0.1, 3_380], [40, GROUND + 0.33, 225], lawn).castShadow = false;
  addBox(group, [64, 0.2, RUNWAY_LENGTH + 60], [2.5, GROUND + 0.5, RUNWAY_Z], paleConcrete).castShadow = false;
  addBox(group, [45, 0.2, RUNWAY_LENGTH], [2.5, GROUND + 0.65, RUNWAY_Z], recess).castShadow = false;
  const markTop = GROUND + 0.78;
  for (let z = RUNWAY_Z - RUNWAY_LENGTH / 2 + 120; z < RUNWAY_Z + RUNWAY_LENGTH / 2 - 120; z += 60) {
    addBox(group, [0.9, 0.06, 30], [2.5, markTop, z], whiteStone);
  }
  for (const end of [-1, 1]) {
    const threshold = RUNWAY_Z + end * (RUNWAY_LENGTH / 2 - 14);
    for (let bar = -7; bar <= 7; bar++) {
      if (bar === 0) continue;
      addBox(group, [1.8, 0.06, 30], [2.5 + bar * 2.8, markTop, threshold], whiteStone);
    }
    for (const offset of [150, 300, 450]) {
      for (const side of [-1, 1]) addBox(group, [3, 0.06, 22], [2.5 + side * 9, markTop, RUNWAY_Z + end * (RUNWAY_LENGTH / 2 - offset)], whiteStone);
    }
  }
  // Parallel taxiways (east at x 552, west angling at x -430), the link
  // taxiways, the main apron in front of Terminal 1/2 and the west aprons.
  const pave = (x0: number, x1: number, z0: number, z1: number, y = GROUND + 0.38) => {
    const pad = addBox(group, [x1 - x0, 0.16, z1 - z0], [(x0 + x1) / 2, y, (z0 + z1) / 2], paleConcrete);
    pad.castShadow = false;
  };
  pave(541, 564, -1420, 1780);
  pave(-442, -419, -330, 1790);
  for (const z of [-1300, -400, 229, 900, 1745]) pave(34, 541, z - 11, z + 11, GROUND + 0.34);
  for (const z of [-300, 1100, 1760]) pave(-430, -30, z - 11, z + 11, GROUND + 0.34);
  pave(564, 868, -793, 775, GROUND + 0.42);
  pave(-472, -380, 97, 1064, GROUND + 0.42);
  pave(566, 1000, 776, 1440, GROUND + 0.42);
  // Landside forecourt and car parks between the terminals and Airport Road.
  pave(992, 1290, -70, 665);
  addBox(group, [18, 0.12, 735], [1003, GROUND + 0.5, 297], recess).castShadow = false;
  for (let z = -40; z < 650; z += 46) addBox(group, [236, 0.2, 6], [1158, GROUND + 0.52, z], lawn).castShadow = false;
  // Terminal 1/2: hall x 900…979, z -62…512, roof 16 m; a lower glazed
  // concourse and jet bridges airside.
  const T12 = { x0: 900, x1: 979, z0: -62, z1: 512, roof: 16 };
  addBox(group, [T12.x1 - T12.x0, T12.roof, T12.z1 - T12.z0], [(T12.x0 + T12.x1) / 2, T12.roof / 2 + GROUND, (T12.z0 + T12.z1) / 2], whiteStone);
  addBox(group, [T12.x1 - T12.x0 - 4, 0.2, T12.z1 - T12.z0 - 4], [(T12.x0 + T12.x1) / 2, T12.roof + GROUND + 0.1, (T12.z0 + T12.z1) / 2], paleConcrete);
  addBox(group, [36, 9, T12.z1 - T12.z0 - 30], [882, 4.5 + GROUND, (T12.z0 + T12.z1) / 2], ribbonGlass);
  addBox(group, [38, 0.8, T12.z1 - T12.z0 - 28], [882, 9.4 + GROUND, (T12.z0 + T12.z1) / 2], whiteStone);
  for (const z of [-45, 27, 103, 174, 246, 319, 393, 466]) {
    addBox(group, [36, 3.2, 3.6], [846, 5.5 + GROUND, z], silverPanel);
    addBox(group, [3, 4, 3], [830, 2 + GROUND, z], silverPanel);
  }
  // Landside arcade: shallow arch bays with porthole openings in the upper
  // storey, a glazed ground floor, and the deep flat canopy whose slender
  // white columns flare out at the top.
  const arch = roundArch(9.4, 7.2);
  const porthole = discPane(2.3, 16);
  addBox(group, [0.3, 4.4, T12.z1 - T12.z0 - 2], [T12.x1 + 0.1, 2.2 + GROUND, (T12.z0 + T12.z1) / 2], ribbonGlass);
  for (let z = T12.z0 + 7; z < T12.z1 - 4; z += 12) {
    const bay = new THREE.Mesh(arch, ribbonGlass);
    bay.position.set(T12.x1 + 0.08, 6 + GROUND, z);
    bay.rotation.y = Math.PI / 2;
    group.add(bay);
    const ring = new THREE.Mesh(porthole, whiteStone);
    ring.position.set(T12.x1 + 0.16, 7.6 + GROUND, z);
    ring.rotation.y = Math.PI / 2;
    group.add(ring);
    addCylinder(group, 1.4, 0.4, 3, [T12.x1 + 11, 10.9 + GROUND, z + 6], whiteStone, 8);
    addCylinder(group, 0.4, 0.4, 9.6, [T12.x1 + 11, 4.8 + GROUND, z + 6], whiteStone, 8);
  }
  addBox(group, [13, 1.1, T12.z1 - T12.z0 + 8], [T12.x1 + 6.5, 12.9 + GROUND, (T12.z0 + T12.z1) / 2], whiteStone);
  // The column heads flare into a continuous row of shallow white arches
  // under the canopy's outer edge: the terminal's signature from the curb.
  const canopyArch = new THREE.Shape();
  canopyArch.moveTo(-6, 0);
  canopyArch.lineTo(-6, 3.95);
  canopyArch.lineTo(6, 3.95);
  canopyArch.lineTo(6, 0);
  for (let step = 1; step < 10; step++) {
    const angle = (step / 10) * Math.PI;
    canopyArch.lineTo(6 * Math.cos(angle), 2.4 * Math.sin(angle));
  }
  canopyArch.lineTo(-6, 0);
  const canopyArchGeometry = new THREE.ExtrudeGeometry(canopyArch, { depth: 0.6, bevelEnabled: false });
  for (let z = T12.z0 + 19; z < T12.z1; z += 12) {
    const span = new THREE.Mesh(canopyArchGeometry, whiteStone);
    span.position.set(T12.x1 + 10.7, 8.6 + GROUND, z);
    span.rotation.y = Math.PI / 2;
    group.add(span);
  }
  addBox(group, [0.4, 1.4, 120], [T12.x1 + 0.4, T12.roof + 0.7 + GROUND, 300], monumentRed);
  // Control tower beside the concourse.
  addCylinder(group, 3.6, 4.6, 46, [866, 23 + GROUND, 47], paleConcrete, 10);
  addCylinder(group, 9, 5, 5, [866, 48.5 + GROUND, 47], whiteStone, 10);
  addCylinder(group, 9.6, 9, 5.2, [866, 53.6 + GROUND, 47], ribbonGlass, 10);
  addCylinder(group, 10.2, 10.2, 1, [866, 56.7 + GROUND, 47], whiteStone, 10);
  addCylinder(group, 0.4, 0.4, 9, [866, 61.7 + GROUND, 47], silverPanel, 4);
  // Terminal 3: glazed hall under one pale roof oversailing 5 m all round,
  // with a skylight grid and gentle ridges across the short axis, three
  // airside piers and a 15 m landside canopy on tall slim columns.
  const T3 = { x0: 1062, x1: 1286, z0: 702, z1: 1418, roof: 24 };
  const t3x = (T3.x0 + T3.x1) / 2;
  const t3z = (T3.z0 + T3.z1) / 2;
  addBox(group, [T3.x1 - T3.x0, T3.roof - 2, T3.z1 - T3.z0], [t3x, (T3.roof - 2) / 2 + GROUND, t3z], ribbonGlass);
  addBox(group, [T3.x1 - T3.x0 + 10, 2, T3.z1 - T3.z0 + 10], [t3x, T3.roof - 1 + GROUND, t3z], silverPanel);
  for (let z = T3.z0 + 30; z < T3.z1; z += 60) addBox(group, [T3.x1 - T3.x0 + 8, 1, 7], [t3x, T3.roof + 0.4 + GROUND, z], silverPanel);
  for (let x = T3.x0 + 12; x < T3.x1; x += 25) {
    for (let z = T3.z0 + 15; z < T3.z1; z += 25) {
      if ((z - T3.z0 - 30) % 60 > 50) continue;
      addBox(group, [3.2, 0.3, 3.2], [x, T3.roof + 0.05 + GROUND, z], atriumGlass);
    }
  }
  for (const z of [820, 1060, 1300]) {
    addBox(group, [62, 12, 30], [1031, 6 + GROUND, z], ribbonGlass);
    addBox(group, [64, 1.2, 32], [1031, 12.6 + GROUND, z], silverPanel);
  }
  addBox(group, [16, 1, T3.z1 - T3.z0 - 40], [T3.x1 + 13, 18.5 + GROUND, t3z], silverPanel);
  for (let z = T3.z0 + 30; z < T3.z1 - 20; z += 36) addCylinder(group, 0.5, 0.5, 18, [T3.x1 + 19, 9 + GROUND, z], whiteStone, 6);
  // Airliners at the Terminal 1/2 gates, one on the taxiway, one at T3.
  const addAirliner = (x: number, z: number, heading: number, livery: THREE.Material) => {
    const plane = new THREE.Group();
    plane.position.set(x, 3.7 + GROUND, z);
    plane.rotation.y = heading;
    group.add(plane);
    const fuselage = addCylinder(plane, 2.2, 2.2, 34, [0, 0, 0], whiteStone, 10);
    fuselage.rotation.x = Math.PI / 2;
    const nose = addCone(plane, 2.2, 6, [0, 0, 20], whiteStone, 10);
    nose.rotation.x = Math.PI / 2;
    const tail = addCone(plane, 2.2, 9, [0, 0.6, -21.5], whiteStone, 10);
    tail.rotation.x = -Math.PI / 2;
    for (const side of [-1, 1]) {
      const wing = addBox(plane, [20, 0.5, 5.4], [side * 11, -0.6, -1.5], whiteStone);
      wing.rotation.y = side * 0.42;
      const engine = addCylinder(plane, 1.1, 1.1, 4.6, [side * 7.4, -1.9, 1.6], silverPanel, 8);
      engine.rotation.x = Math.PI / 2;
      const stabiliser = addBox(plane, [7.6, 0.4, 3], [side * 4.2, 1, -21.5], whiteStone);
      stabiliser.rotation.y = side * 0.4;
    }
    const fin = addBox(plane, [0.5, 8, 5.6], [0, 4.6, -21.5], livery);
    fin.rotation.x = -0.5;
  };
  for (const [index, z] of [-45, 103, 246, 393].entries()) addAirliner(800, z, Math.PI / 2, index % 2 ? ribbonGlass : monumentRed);
  addAirliner(552, 620, 0, monumentRed);
  addAirliner(972, 1060, Math.PI / 2, ribbonGlass);
  // The terminals, the T1/T2 concourse and canopy, and the T3 piers and
  // oversailing roof, tiled in their own turned frame.
  solidTiles(T12.x0, T12.x1, T12.z0, T12.z1, T12.roof + GROUND, 26);
  solidTiles(T12.x1, T12.x1 + 13, T12.z0 - 4, T12.z1 + 4, 13.5 + GROUND, 26);
  solidTiles(864, 900, T12.z0 + 15, T12.z1 - 15, 9.8 + GROUND, 26);
  solidTiles(T3.x0 - 5, T3.x1 + 5, T3.z0 - 5, T3.z1 + 5, T3.roof + GROUND, 40);
  solidTiles(T3.x1 + 5, T3.x1 + 21, T3.z0 + 20, T3.z1 - 20, 19 + GROUND, 30);
  for (const z of [820, 1060, 1300]) solidBox(1031, z, 32, 16, 13.2 + GROUND);
  solid(866, 47, 8, 57 + GROUND);
  return { colliderTop, perchTarget };
}
