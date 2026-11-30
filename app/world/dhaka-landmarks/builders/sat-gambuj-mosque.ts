import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildSatGambujMosque(ctx: LandmarkBuildContext) {
  const {
    group, addBox, concrete, brickTrim, salmon, solidBox, pointedArch, archDark, addCylinder, addLathe, domeProfile,
    terracotta, addFinial, solid, lawn, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Sat Gambuj (Seven-Domed) Mosque, Mohammadpur (Mughal, c. 1680): a
  // salmon-pink limewashed prayer hall with three weathered bulbous domes
  // in a north–south row and four two-storey octagonal corner kiosks under
  // ribbed domes, on a raised plinth with a gate on the east axis and the
  // Eidgah lawn beyond. OSM 1560283156 is 15.7 × 22.6 m; built at 1.5× so it
  // reads beside the madrasa blocks. Local +Z faces east (89°), +X north.
  const S = 1.5;
  const PLINTH = 2.6;
  const WALL = 7.5;
  const m = new THREE.Group();
  m.scale.setScalar(S);
  group.add(m);
  colliderTop = (PLINTH + WALL) * S;
  // Plinth with its east terrace, steps and the gate pavilion.
  addBox(m, [26, PLINTH, 22], [0, PLINTH / 2, 3], concrete);
  addBox(m, [26.4, 0.35, 22.4], [0, PLINTH - 0.12, 3], concrete);
  addBox(m, [26.5, 0.5, 22.5], [0, PLINTH - 0.7, 3], brickTrim);
  for (let step = 0; step < 4; step++) {
    addBox(m, [6, PLINTH - step * 0.62, 1], [0, (PLINTH - step * 0.62) / 2, 14.5 + step], concrete);
  }
  addBox(m, [5, 4.6, 3], [0, PLINTH + 2.3, 12], salmon);
  solidBox(0, 12 * S, 2.5 * S, 1.5 * S, (PLINTH + 5.9) * S);
  addBox(m, [5.6, 0.7, 3.4], [0, PLINTH + 4.9, 12], brickTrim);
  for (const x of [-2.3, -1.15, 0, 1.15, 2.3]) addBox(m, [0.5, 0.6, 0.3], [x, PLINTH + 5.55, 13.5], brickTrim);
  for (const z of [10.48, 13.52]) {
    const gate = new THREE.Mesh(pointedArch(2.2, 3.4), archDark);
    gate.position.set(0, PLINTH, z);
    if (z < 12) gate.rotation.y = Math.PI;
    m.add(gate);
  }
  // Prayer hall: 17.7 m north–south by 8.2 m, crenellated parapet.
  const HALL_X = 17.7;
  const HALL_Z = 8.2;
  addBox(m, [HALL_X, WALL, HALL_Z], [0, PLINTH + WALL / 2, 0], salmon);
  addBox(m, [HALL_X + 0.4, 0.5, HALL_Z + 0.4], [0, PLINTH + WALL - 0.9, 0], brickTrim);
  addBox(m, [HALL_X + 0.3, 0.7, HALL_Z + 0.3], [0, PLINTH + 0.35, 0], brickTrim);
  for (let x = -HALL_X / 2 + 0.6; x <= HALL_X / 2 - 0.5; x += 1.15) {
    for (const z of [-HALL_Z / 2 + 0.15, HALL_Z / 2 - 0.15]) addBox(m, [0.55, 0.6, 0.3], [x, PLINTH + WALL + 0.3, z], brickTrim);
  }
  for (let z = -HALL_Z / 2 + 0.7; z <= HALL_Z / 2 - 0.6; z += 1.15) {
    for (const x of [-HALL_X / 2 + 0.15, HALL_X / 2 - 0.15]) addBox(m, [0.3, 0.6, 0.55], [x, PLINTH + WALL + 0.3, z], brickTrim);
  }
  // East facade: three pointed doorways in recessed frames (the middle one
  // larger) between shallow blind-arch panels; blind arches on the back.
  for (const [x, width, height] of [[-5.5, 1.9, 3.6], [0, 2.4, 4.4], [5.5, 1.9, 3.6]] as const) {
    addBox(m, [width + 1.4, height + 1.6, 0.25], [x, PLINTH + (height + 1.6) / 2, HALL_Z / 2 + 0.1], brickTrim);
    const door = new THREE.Mesh(pointedArch(width, height), archDark);
    door.position.set(x, PLINTH + 0.2, HALL_Z / 2 + 0.26);
    m.add(door);
  }
  for (const x of [-7.6, -3.2, 3.2, 7.6]) {
    for (const [z, ry] of [[HALL_Z / 2 + 0.06, 0], [-HALL_Z / 2 - 0.06, Math.PI]] as const) {
      for (const y of [1.2, 4.4]) {
        const blind = new THREE.Mesh(pointedArch(1.3, 2.4), brickTrim);
        blind.position.set(x, PLINTH + y, z);
        blind.rotation.y = ry;
        m.add(blind);
      }
    }
  }
  // Three bulbous domes on short octagonal drums with merlon rings.
  const roof = PLINTH + WALL;
  for (const [x, radius, rise] of [[-5.5, 2.5, 3.4], [0, 3.0, 4.3], [5.5, 2.5, 3.4]] as const) {
    addCylinder(m, radius + 0.15, radius + 0.25, 1.1, [x, roof + 0.55, 0], salmon, 8);
    addCylinder(m, radius + 0.35, radius + 0.35, 0.4, [x, roof + 1.25, 0], brickTrim, 8);
    addLathe(m, domeProfile(radius, rise, 0.1, 9), 12, [x, roof + 1.4, 0], terracotta);
    addFinial(m, [x, roof + 1.25 + rise, 0], radius * 0.28, terracotta);
    solid(x * S, 0, radius * S, (roof + 1.4 + rise) * S);
  }
  // Four hollow two-storey octagonal kiosks at the corners, projecting
  // past the walls, with arched openings, a cornice, a merlon ring and a
  // ribbed dome.
  const KIOSK = 2.15;
  const KIOSK_TOP = 9.2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [x, z] = [sx * (HALL_X / 2 + 0.6), sz * (HALL_Z / 2 + 0.6)];
      addCylinder(m, KIOSK, KIOSK, KIOSK_TOP, [x, PLINTH + KIOSK_TOP / 2, z], salmon, 8).rotation.y = Math.PI / 8;
      addCylinder(m, KIOSK + 0.35, KIOSK + 0.2, 0.45, [x, PLINTH + 5.4, z], brickTrim, 8).rotation.y = Math.PI / 8;
      addCylinder(m, KIOSK + 0.2, KIOSK + 0.2, 0.7, [x, PLINTH + KIOSK_TOP + 0.35, z], brickTrim, 8).rotation.y = Math.PI / 8;
      for (let face = 0; face < 8; face++) {
        const angle = (face / 8) * Math.PI * 2;
        for (const [y, h] of [[1.2, 2.8], [6.2, 2.2]] as const) {
          const opening = new THREE.Mesh(pointedArch(0.95, h), archDark);
          opening.position.set(x + Math.sin(angle) * (KIOSK * 0.93 + 0.05), PLINTH + y, z + Math.cos(angle) * (KIOSK * 0.93 + 0.05));
          opening.rotation.y = angle;
          m.add(opening);
        }
      }
      addLathe(m, domeProfile(1.8, 2.5, 0.08, 7), 8, [x, PLINTH + KIOSK_TOP + 0.7, z], terracotta, true);
      addFinial(m, [x, PLINTH + KIOSK_TOP + 3.1, z], 0.38, terracotta);
      solid(x * S, z * S, KIOSK * S, (PLINTH + KIOSK_TOP + 3.3) * S);
    }
  }
  // The Eidgah lawn east of the gate, kept open.
  addBox(group, [60, 0.12, 78], [0, 0.06, 72], lawn).castShadow = false;
  clearSite(0, 4, 21, 19);
  clearSite(0, 70, 31, 40);
  perchTarget = [0.01, 0];
  return { colliderTop, perchTarget };
}
