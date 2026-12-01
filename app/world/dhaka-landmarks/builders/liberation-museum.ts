import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildLiberationMuseum(ctx: LandmarkBuildContext) {
  const {
    addBox, group, paleConcrete, ribbonGlass, atriumGlass, boardConcrete, roofGrey, recess, monumentRed, addCylinder,
    addCone, whiteStone, solid, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Liberation War Museum (Agargaon): a monolithic board-marked grey
  // concrete box whose nearly blank upper floors cantilever over a dark,
  // recessed ground floor. Short dark steel "war-scar" rods stick out of the
  // main face at angles; red Bengali lettering runs high on it; a long
  // canopy on round columns shelters the entrance with a fighter jet hung
  // under it; a row of white flagpoles lines the roof; a glazed bridge with
  // steel X-trusses projects on the right over a lower wing. Behind a sunken
  // court stands the bulkier rear block (OSM 499002486). Local +Z is the
  // front (ENE, unconfirmed), +X is the right-hand side seen from the front.
  const TOP = 24;
  colliderTop = TOP;
  perchTarget = [-4, 6];
  // Forecourt paving and the main bar (OSM 478326295, 63 × 19 m).
  addBox(group, [76, 0.3, 18], [4, 0.15, 18], paleConcrete).castShadow = false;
  addBox(group, [59, 8, 15.6], [0, 4, -1.6], ribbonGlass);
  addBox(group, [58, 2, 0.2], [0, 2.2, 6.25], atriumGlass);
  addBox(group, [62.6, TOP - 8, 20.4], [0, 8 + (TOP - 8) / 2, 0.8], boardConcrete);
  addBox(group, [62.6, 1, 2], [0, TOP - 0.5, 11], boardConcrete);
  // Board-mark joints: faint horizontal lines every 1.2 m on the front.
  for (let y = 9.2; y < TOP - 1; y += 2.4) addBox(group, [62.4, 0.08, 0.06], [0, y, 11.02], roofGrey);
  // The war-scar rods, staggered across the upper face.
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 6; column++) {
      const x = -26 + column * 10 + (row % 2) * 5;
      if (x > 28) continue;
      const rod = addBox(group, [3, 0.28, 0.5], [x, 11 + row * 3.2, 11.2], recess);
      rod.rotation.z = ((row + column) % 3 === 0 ? -1 : 1) * 0.55;
      rod.rotation.y = 0.35;
    }
  }
  addBox(group, [17, 2.6, 0.2], [-15, TOP - 3.6, 11.08], monumentRed);
  // Entrance canopy beam on round columns, red lettering on its fascia, and
  // the suspended fighter.
  addBox(group, [42, 1.1, 8], [-6, 8.2, 14.6], boardConcrete);
  addBox(group, [16, 0.6, 0.12], [-12, 8.2, 18.65], monumentRed);
  for (let x = -24; x <= 12; x += 9) addCylinder(group, 0.45, 0.45, 7.7, [x, 3.85, 17.4], boardConcrete, 8);
  const jet = new THREE.Group();
  jet.position.set(-4, 5.4, 14.4);
  group.add(jet);
  addCylinder(jet, 0.55, 0.75, 9, [0, 0, 0], roofGrey, 6).rotation.z = Math.PI / 2;
  addCone(jet, 0.55, 2.4, [-5.7, 0, 0], roofGrey, 6).rotation.z = Math.PI / 2;
  const wing = new THREE.Shape();
  wing.moveTo(-1.5, 0);
  wing.lineTo(3, 4.4);
  wing.lineTo(3.6, 4.4);
  wing.lineTo(3.4, -4.4);
  wing.lineTo(3, -4.4);
  wing.lineTo(-1.5, 0);
  const wingMesh = new THREE.Mesh(new THREE.ShapeGeometry(wing, 1), roofGrey);
  wingMesh.rotation.x = -Math.PI / 2;
  jet.add(wingMesh);
  addBox(jet, [1.6, 2, 0.15], [3.6, 1.1, 0], roofGrey);
  // Roof flagpoles.
  for (let x = -27; x <= 27; x += 6) addCylinder(group, 0.1, 0.14, 10, [x, TOP + 5, 9.6], whiteStone, 4);
  // Right side: the lower wing and the glazed truss bridge above it.
  addBox(group, [16, 9, 12], [39, 4.5, -6], boardConcrete);
  addBox(group, [20, 7, 9], [41, 12.5, 3], ribbonGlass);
  addBox(group, [21, 0.8, 9.6], [41, 16.4, 3], boardConcrete);
  addBox(group, [21, 0.8, 9.6], [41, 8.6, 3], boardConcrete);
  for (let bay = 0; bay < 3; bay++) {
    for (const sign of [-1, 1]) {
      const truss = addBox(group, [8.4, 0.35, 0.35], [34.3 + bay * 6.7, 12.5, 7.7], roofGrey);
      truss.rotation.z = sign * 0.78;
    }
  }
  // The rear block across the sunken court.
  addBox(group, [60, 18, 40], [0, 9, -36.5], boardConcrete);
  addBox(group, [56, 0.2, 36], [0, 18.1, -36.5], roofGrey);
  addBox(group, [61, 3, 41], [0, 1.5, -36.5], ribbonGlass);
  solid(-14, -36, 16, 18);
  solid(14, -36, 16, 18);
  solid(41, 0, 9, 17);
  clearSite(4, -18, 38, 46);
  return { colliderTop, perchTarget };
}
