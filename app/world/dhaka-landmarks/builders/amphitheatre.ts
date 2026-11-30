import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildAmphitheatre(ctx: LandmarkBuildContext) {
  const {
    group, addCylinder, recess, monumentRed, addArcSlab, paleConcrete, plazaBrick, addBox, roofGrey, salmon,
    silverPanel, solid, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Hatirjheel Amphitheatre: an open red stage disk at the lake tip, three
  // separate raked fans of maroon seats on steel V-piers over the water, a
  // big fan of pink paved terraces on the shore side, and a covered ramp up
  // from the plaza. Local +Z points east (the audience faces the stage and
  // the open lake), local +X points north. Water is at local y ≈ -0.4.
  const DECK = 3;
  colliderTop = DECK + 0.6;
  perchTarget = [-6, 18];
  // Everything radiates from the stage centre (the round lobe of OSM 1065574904).
  const bowl = new THREE.Group();
  bowl.position.set(-6, 0, 18);
  group.add(bowl);
  // Stage: coral-red disk on a black plinth band, a pale concrete apron, a
  // black parapet on the water side.
  addCylinder(bowl, 9.6, 9.6, 1.1, [0, DECK - 0.05, 0], recess, 36);
  addCylinder(bowl, 9.5, 9.5, 0.12, [0, DECK + 0.54, 0], monumentRed, 36);
  addArcSlab(bowl, 9.6, 13, 0, Math.PI * 2, DECK - 0.6, 0.6, paleConcrete, 36);
  addArcSlab(bowl, 12.6, 13, -1.75, 3.5, DECK, 1.1, recess, 20);
  // A seat fan: rows of maroon benches rising away from the stage, each row
  // a stepped slab with its own underside (so water shows below), a light
  // grey stair aisle down the middle, and steel V-piers to the lake bed.
  const fan = (start: number, length: number, inner: number, outer: number, rise: number, overWater: boolean) => {
    const rows = Math.round((outer - inner) / 2.2);
    const depth = (outer - inner) / rows;
    const step = rise / rows;
    for (let row = 0; row < rows; row++) {
      const rowTop = DECK + step * (row + 1);
      const r = inner + row * depth;
      addArcSlab(bowl, r, r + depth, start, length, rowTop - step - 0.7, step + 0.7, plazaBrick, 10);
      addArcSlab(bowl, r, r + depth, start + length / 2 - 0.03, 0.06, rowTop - 0.3, 0.36, paleConcrete, 1);
    }
    // Back rail and side cheeks.
    addArcSlab(bowl, outer, outer + 0.5, start, length, DECK + rise - 0.6, 1.7, recess, 10);
    if (!overWater) return;
    for (const theta of [start + 0.05, start + length / 2, start + length - 0.05]) {
      for (const along of [0.3, 0.65, 0.95]) {
        const r = inner + (outer - inner) * along;
        const underside = DECK + rise * along - 0.9;
        for (const lean of [-0.32, 0.32]) {
          const strut = addBox(bowl, [0.45, underside + 0.6, 0.45], [Math.sin(theta) * r, (underside - 0.6) / 2, Math.cos(theta) * r], roofGrey);
          strut.rotation.set(0, theta, lean, "YXZ");
        }
      }
    }
  };
  fan(3.7, 0.92, 13, 37, 9.5, true); // the steep separate fan to the south
  fan(2.76, 0.86, 13, 35, 8.6, true); // the main centre fan, facing east
  fan(0.95, 0.9, 13, 30, 4.4, true); // the low fan wrapping the north side
  // Pink paved terraces stepping up from the stage to the shore road.
  for (let terrace = 0; terrace < 8; terrace++) {
    const r = 13 + terrace * 5.2;
    const terraceTop = DECK + 0.5 * (terrace + 1);
    addArcSlab(bowl, r, r + 5.2, 1.93, 0.75, terraceTop - 1.2, 1.2, salmon, 10);
    addArcSlab(bowl, r, r + 0.35, 1.93, 0.75, terraceTop, 0.06, paleConcrete, 10);
  }
  // Plaza on the shore behind the fans, and the shore piers under the stage.
  addArcSlab(bowl, 38, 60, 2.05, 1.0, -0.9, 1.05, salmon, 12);
  for (let pier = 0; pier < 8; pier++) {
    const theta = (pier / 8) * Math.PI * 2;
    for (const lean of [-0.3, 0.3]) {
      const strut = addBox(bowl, [0.5, DECK + 0.5, 0.5], [Math.sin(theta) * 8, (DECK - 0.8) / 2, Math.cos(theta) * 8], roofGrey);
      strut.rotation.set(0, theta, lean, "YXZ");
    }
  }
  // Covered ramp sweeping along the shore from the plaza up to the top of the
  // terraces: a stepped walkway under a run of pale roof panels on posts.
  for (let segment = 0; segment < 10; segment++) {
    const start = 2.2 + segment * 0.11;
    const walkTop = DECK + 4.6 - segment * 0.75;
    addArcSlab(bowl, 50, 54, start, 0.11, walkTop - 0.6, 0.6, paleConcrete, 2);
    addArcSlab(bowl, 49.4, 54.6, start + 0.01, 0.09, walkTop + 3.4, 0.25, silverPanel, 2);
    const post = start + 0.055;
    addCylinder(bowl, 0.18, 0.18, walkTop + 3.5, [Math.sin(post) * 54.3, (walkTop + 3.5) / 2 - 0.4, Math.cos(post) * 54.3], roofGrey, 5);
  }
  solid(-27, 5, 10, DECK + 9.5);
  solid(-8, -7, 11, DECK + 8.6);
  solid(16, 22, 8, DECK + 4.4);
  clearSite(-3, -14, 42, 46);
  return { colliderTop, perchTarget };
}
