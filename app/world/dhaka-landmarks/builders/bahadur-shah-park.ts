import * as THREE from "three";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildBahadurShahPark(ctx: LandmarkBuildContext) {
  const {
    addBox, group, concrete, addCylinder, packedEarth, whiteStone, addBeam, addLathe, domeProfile, addFinial, solid,
    clearSite, roofTerrace, addCone, toLocal, addSweptBox, recess,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  // Bahadur Shah Park, Old Dhaka: a 101 × 53 m oval of dense old trees
  // inside an iron railing, ringed by a roundabout (OSM way 34339923; the
  // canopy is its DHAKA_PARKS row). The group sits on the 1857 Sepoy
  // memorial (OSM 948448576) in the north half: a white pavilion on a
  // grey plinth, a tall pointed arch in each face between chamfered corner
  // piers with granite skirts, the piers leaning in above the cornice to
  // a tapering spire capped by a small dome. The pink-grey Hafizullah
  // obelisk stands 30 m south. Heading 0: local +Z is south.
  colliderTop = 11.2;
  const PLINTH = 1.2;
  addBox(group, [13, PLINTH, 13], [0, PLINTH / 2, 0], concrete);
  for (let side = 0; side < 4; side++) {
    const angle = (side * Math.PI) / 2;
    const step = addBox(group, [5, 0.45, 1.6], [Math.sin(angle) * 7.2, 0.22, Math.cos(angle) * 7.2], concrete);
    step.rotation.y = angle;
  }
  // Packed-earth ground round the plinth, where the trees thin out.
  addCylinder(group, 11, 11, 0.06, [0, 0.03, 0], packedEarth, 18);
  // Four arched faces: a wall with a tall pointed opening cut from it.
  const ARCH_W = 5.6;
  const ARCH_H = 8.2;
  const WALL_H = 9.6;
  const face = new THREE.Shape();
  const half = ARCH_W / 2;
  const spring = ARCH_H - ARCH_W * 0.72;
  face.moveTo(-5.2, 0);
  face.lineTo(-half, 0);
  face.lineTo(-half, spring);
  face.quadraticCurveTo(-half, ARCH_H - ARCH_W * 0.2, 0, ARCH_H);
  face.quadraticCurveTo(half, ARCH_H - ARCH_W * 0.2, half, spring);
  face.lineTo(half, 0);
  face.lineTo(5.2, 0);
  face.lineTo(5.2, WALL_H);
  face.lineTo(-5.2, WALL_H);
  face.lineTo(-5.2, 0);
  const faceGeometry = new THREE.ExtrudeGeometry(face, { depth: 0.9, bevelEnabled: false, curveSegments: 6 });
  faceGeometry.translate(0, 0, -0.45);
  for (let side = 0; side < 4; side++) {
    const angle = (side * Math.PI) / 2;
    const wall = new THREE.Mesh(faceGeometry, whiteStone);
    wall.position.set(Math.sin(angle) * 4.55, PLINTH, Math.cos(angle) * 4.55);
    wall.rotation.y = angle;
    group.add(wall);
  }
  // Chamfered corner piers with their grey granite skirts, rising past
  // the cornice and leaning in as the ribs of the spire.
  for (const cx of [-1, 1]) {
    for (const cz of [-1, 1]) {
      addCylinder(group, 1.25, 1.35, WALL_H + 0.8, [cx * 4.7, PLINTH + (WALL_H + 0.8) / 2, cz * 4.7], whiteStone, 8);
      addCylinder(group, 1.5, 1.5, 1.5, [cx * 4.7, PLINTH + 0.75, cz * 4.7], concrete, 8);
      addBeam(group, [cx * 4.6, PLINTH + WALL_H + 0.6, cz * 4.6], [cx * 1.15, PLINTH + 15.2, cz * 1.15], 1.0, 1.0, whiteStone, 0.6);
    }
  }
  addBox(group, [10.8, 0.6, 10.8], [0, PLINTH + WALL_H + 0.3, 0], whiteStone);
  // The tapering spire, nearly round in plan as seen from the air, its
  // small dome and finial.
  addCylinder(group, 1.5, 4.5, 5.2, [0, PLINTH + WALL_H + 0.6 + 2.6, 0], whiteStone, 8);
  addCylinder(group, 1.7, 1.7, 0.4, [0, PLINTH + 15.6, 0], whiteStone, 8);
  addLathe(group, domeProfile(1.55, 1.7, 0.1, 7), 10, [0, PLINTH + 15.8, 0], whiteStone);
  addFinial(group, [0, PLINTH + 17.4, 0], 0.4, whiteStone);
  solid(0, 0, 2.2, PLINTH + 18.4);
  clearSite(0, 0, 11, 11);
  // The Khawja Hafizullah obelisk.
  const OBZ = 30;
  addBox(group, [2.6, 1.1, 2.6], [0, 0.55, OBZ], concrete);
  addBox(group, [1.6, 0.8, 1.6], [0, 1.5, OBZ], roofTerrace);
  const shaft = addCylinder(group, 0.42, 0.78, 5.2, [0, 1.9 + 2.6, OBZ], roofTerrace, 4);
  shaft.rotation.y = Math.PI / 4;
  const tip = addCone(group, 0.42, 0.7, [0, 7.85, OBZ], roofTerrace, 4);
  tip.rotation.y = Math.PI / 4;
  solid(0, OBZ, 1.4, 8.2);
  clearSite(0, OBZ, 4, 4);
  // The iron railing round the oval.
  const oval = ([
    [23.7096093, 90.4121417], [23.7096654, 90.4122219], [23.7096842, 90.4123056], [23.7096508, 90.4124704],
    [23.7095872, 90.4125449], [23.7094792, 90.4126069], [23.7094064, 90.4126228], [23.709255, 90.4126106],
    [23.7090742, 90.4125763], [23.7089328, 90.412542], [23.708807, 90.4124905], [23.7087677, 90.4123875],
    [23.7087677, 90.4123102], [23.7087992, 90.41219], [23.7088542, 90.4121128], [23.708972, 90.4120871],
    [23.7091685, 90.4120956], [23.7094593, 90.4121042],
  ] as const).map(([lat, lon]) => toLocal(lat, lon));
  addSweptBox(group, [...oval, oval[0]].map(([x, z]) => [x, 1.3, z] as QuadPoint), 0.06, 1.3, recess);
  addSweptBox(group, [...oval, oval[0]].map(([x, z]) => [x, 0.35, z] as QuadPoint), 0.25, 0.35, concrete);
  return { colliderTop };
}
