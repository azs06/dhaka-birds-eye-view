import { DECK_HALF as HALF, deckY } from "../../hatirjheel-deck";
import { waterSky } from "../../water";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildHatirjheelBridge(ctx: LandmarkBuildContext) {
  const {
    addSweptBox, group, paleConcrete, roofGrey, whiteStone, concrete, plantGrey, addBeam, addBox, solid, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Hatirjheel's signature bridge (OSM way 444229773, 193 m): a straight
  // pale deck low over the lake, crowned by four pairs of white concrete
  // arch ribs that spring from the deck edges, lean in over the road and
  // are tied by short struts at the crown, so side-on they read as a wave
  // with the main arch tallest. From the NW end the spans are 30, 55, 40
  // and 35 m. Local +Z runs down the axis to the SE (138°), +X is NE.
  boundsCollider = false;
  const DX = 3.5;
  const c = Math.cos(group.rotation.y);
  const sn = Math.sin(group.rotation.y);
  waterSky.uWaterBridge.value.set(group.position.x + DX * c, group.position.z - DX * sn, c, sn);
  const along = (dx: number, lift = 0): QuadPoint[] => {
    const path: QuadPoint[] = [];
    for (const s of [-HALF, -64, 64, HALF]) path.push([DX + dx, deckY(s) + lift, s]);
    return path;
  };
  const EDGE = 10.4;
  addSweptBox(group, along(0), 13.4, 0.88, paleConcrete);
  addSweptBox(group, along(0, 0.07), 8, 0.4, roofGrey);
  addSweptBox(group, along(0, 0.3), 0.5, 0.6, whiteStone);
  for (const side of [-1, 1]) {
    addSweptBox(group, along(side * 11.7, 0.25), 1.5, 0.5, concrete);
    addSweptBox(group, along(side * 13.25, 1.15), 0.12, 1.1, plantGrey);
  }
  // Crossheads take the load at the arch springings. The darker footings
  // straddle the waterline so the supports meet their reflections.
  for (const s of [-80, -50, 5, 45, 80]) {
    const underside = deckY(s) - 0.84;
    addBox(group, [26, 0.64, 3.6], [DX, underside - 0.3, s], concrete);
    for (const side of [-1, 1]) {
      const x = DX + side * EDGE;
      addBox(group, [2.6, underside + 1, 3], [x, (underside - 1) / 2, s], paleConcrete);
      addBox(group, [3.2, 1.05, 3.7], [x, -0.38, s], plantGrey);
    }
  }
  // Arch pairs: [start, end, rise] along the axis (lake water spans ±78 m).
  const ARCHES: Array<[number, number, number]> = [[-80, -50, 10], [-50, 5, 18], [5, 45, 13], [45, 80, 11]];
  const CROWN_GAP = 3;
  const SEGMENTS = 12;
  const ribPoint = (s0: number, s1: number, rise: number, side: number, t: number): QuadPoint => {
    const s = s0 + (s1 - s0) * t;
    const h = rise * Math.sin(Math.PI * t);
    return [DX + side * (EDGE - ((EDGE - CROWN_GAP) * h) / rise), deckY(s) + h, s];
  };
  for (const [s0, s1, rise] of ARCHES) {
    for (const side of [-1, 1]) {
      for (let step = 0; step < SEGMENTS; step++) {
        addBeam(group, ribPoint(s0, s1, rise, side, step / SEGMENTS), ribPoint(s0, s1, rise, side, (step + 1) / SEGMENTS), 1.3, 1.1, whiteStone, 0.7);
      }
      // Springing blocks where the ribs land on the deck edge.
      addBox(group, [2.2, 1.4, 3.2], [DX + side * EDGE, deckY(s0) + 0.7, s0], whiteStone);
      if (s1 === 80) addBox(group, [2.2, 1.4, 3.2], [DX + side * EDGE, deckY(s1) + 0.7, s1], whiteStone);
    }
    // Crown struts tie the two ribs where they lean closest.
    const struts = rise > 15 ? [0.3, 0.4, 0.5, 0.6, 0.7] : [0.36, 0.5, 0.64];
    for (const t of struts) addBeam(group, ribPoint(s0, s1, rise, -1, t), ribPoint(s0, s1, rise, 1, t), 0.8, 0.8, whiteStone);
    // Hangers every 5 m down to the deck edges, on the main span only.
    if (rise > 15) {
      for (let s = s0 + 5; s < s1 - 2; s += 5) {
        const t = (s - s0) / (s1 - s0);
        for (const side of [-1, 1]) {
          const top = ribPoint(s0, s1, rise, side, t);
          addBeam(group, top, [DX + side * EDGE, deckY(s) + 0.4, s], 0.16, 0.16, plantGrey);
        }
      }
    }
    solid(DX, (s0 + s1) / 2, 4, deckY((s0 + s1) / 2) + rise + 0.7);
  }
  // The deck the bird can stand on, in short square columns along it.
  for (let s = -HALF + 6; s <= HALF - 5; s += 12) solid(DX, s, 12, deckY(s));
  // Keep generic blocks off both landings.
  for (const end of [-1, 1]) clearSite(DX, end * (HALF + 14), 16, 15);
  perchTarget = [DX, -22.5];
  return { perchTarget, boundsCollider };
}
