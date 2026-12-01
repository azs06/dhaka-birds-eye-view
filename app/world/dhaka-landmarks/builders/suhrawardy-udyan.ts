import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildSuhrawardyUdyan(ctx: LandmarkBuildContext) {
  const {
    addBox, group, paleConcrete, beaconGlass, addArcSlab, concrete, addCylinder, water, boardConcrete, terracotta,
    plantGrey, solid, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Swadhinata Stambha: a 50 m square glass shaft with its steel lattice
  // showing through, at the south end of the Museum of Independence's roof
  // plaza. The plaza is a pale stone deck between the arms of the lake (map
  // water), with a round pool, rows of skylights, a long relief wall down
  // its east edge and broad steps down to the park at the north end.
  // Local +Z runs NNW up the plaza; local -X is east. Shikha Chirantan, the
  // eternal flame, stands 242 m up the same axis and is not modelled here.
  const DECK = 2.2;
  colliderTop = DECK;
  // Land on the cap frame beside the mast.
  perchTarget = [2.2, 2.2];
  // The deck (OSM 259718868): x -20.5…18.5, from 20 m south of the tower to
  // the head of the steps.
  addBox(group, [39, DECK + 0.9, 153], [-1, (DECK - 0.9) / 2, 56.5], paleConcrete);
  for (let step = 0; step < 8; step++) {
    const stepTop = DECK - ((step + 1) * DECK) / 9;
    addBox(group, [39, stepTop + 0.9, 1.5], [-1, (stepTop - 0.9) / 2, 133.75 + step * 1.5], paleConcrete);
  }
  // Pairs of square skylights over the galleries below.
  for (let row = 0; row < 9; row++) {
    const z = 18 + row * 12.5;
    if (Math.abs(z - 70) < 12) continue;
    for (const x of [-15, -11.6, -3, 0.4, 9, 12.4]) addBox(group, [2.6, 0.12, 1.6], [x, DECK + 0.02, z], beaconGlass);
  }
  // The round pool in a stepped rim, on the axis north of the tower.
  addArcSlab(group, 8.6, 10.2, 0, Math.PI * 2, DECK, 0.1, concrete, 28).position.set(-1, DECK, 70);
  addCylinder(group, 8.6, 8.6, 0.08, [-1, DECK + 0.02, 70], water, 28);
  // Relief wall (OSM 947680219): grey board-marked concrete, its plaza face
  // carrying a terracotta relief with a ragged lower edge.
  addBox(group, [3, DECK + 6.9, 127], [-22.5, (DECK + 5.1) / 2, 85.5], boardConcrete);
  for (let panel = 0; panel < 16; panel++) {
    const bottom = DECK + 1.6 + ((panel * 7) % 5) * 0.45;
    const relief = addBox(group, [0.2, DECK + 5.6 - bottom, 7.94], [-20.92, (DECK + 5.6 + bottom) / 2, 25.97 + panel * 7.94], terracotta);
    relief.castShadow = false;
  }
  // The stambha: plinth, glass shaft, the steel frame outside the glass
  // (corner posts, a ring and a cross-brace on every face every 4 m), cap
  // frame and mast.
  const SHAFT_BASE = DECK + 1;
  const SHAFT = 50;
  addBox(group, [11.4, 1, 10.4], [0, DECK + 0.5, 0], concrete);
  addBox(group, [7, SHAFT, 7], [0, SHAFT_BASE + SHAFT / 2, 0], beaconGlass);
  for (const cx of [-1, 1]) {
    for (const cz of [-1, 1]) addBox(group, [0.42, SHAFT, 0.42], [cx * 3.52, SHAFT_BASE + SHAFT / 2, cz * 3.52], plantGrey);
  }
  const PANEL = 4;
  const brace = Math.hypot(7, PANEL);
  const braceAngle = Math.atan2(PANEL, 7);
  for (let y = SHAFT_BASE; y < SHAFT_BASE + SHAFT - 0.1; y += PANEL) {
    for (let face = 0; face < 4; face++) {
      const face1 = new THREE.Group();
      face1.rotation.y = (face * Math.PI) / 2;
      group.add(face1);
      addBox(face1, [7.1, 0.22, 0.14], [0, y, 3.56], plantGrey);
      for (const sign of [-1, 1]) {
        const bar = addBox(face1, [brace, 0.14, 0.1], [0, y + PANEL / 2, 3.55], plantGrey);
        bar.rotation.z = sign * braceAngle;
      }
    }
  }
  addBox(group, [7.4, 0.7, 7.4], [0, SHAFT_BASE + SHAFT + 0.35, 0], plantGrey);
  addCylinder(group, 0.1, 0.16, 5, [0, SHAFT_BASE + SHAFT + 3.2, 0], plantGrey, 5);
  solid(0, 0, 4.2, SHAFT_BASE + SHAFT + 0.7);
  clearSite(-2, 62, 23, 86);
  return { colliderTop, perchTarget };
}
