import type { LandmarkBuildContext } from "../context";

export function buildSonargaonHotel(ctx: LandmarkBuildContext) {
  const {
    addBox, group, darkGlass, roseBeige, roofGrey, solidBox, paleConcrete, water, addPalm, clearSite, lawn,
    addLandmarkTree, landmarkLightCanopy,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Pan Pacific Sonargaon, Karwan Bazar (OSM way 32562242): a long,
  // low, dusty pink-beige ten-storey room slab running ENE (70°) along
  // the south side of a podium wedge. Both long faces are a sawtooth of
  // deep balcony trays between angled fins over dark glass; the blank end
  // walls carry a projecting central pier and the hotel name on the roof
  // cornice, with a glazed roof lounge at the WSW end. The podium courts
  // open to the NNW, the pool court in the notch; the garden is on
  // the south. Local +Z faces NNW (340°), +X runs WSW along the slab.
  boundsCollider = false;
  const X0 = -72;
  const X1 = 51;
  const Z0 = -38.6;
  const Z1 = -18.6;
  const ZM = (Z0 + Z1) / 2;
  const H = 33;
  const FLOOR = 3.3;
  // Glazed core, the balcony trays at every floor, and the end walls.
  addBox(group, [X1 - X0 - 3, H, Z1 - Z0 - 4], [(X0 + X1) / 2, H / 2, ZM], darkGlass);
  for (let floor = 1; floor <= 9; floor++) {
    addBox(group, [X1 - X0 - 5, 0.7, Z1 - Z0], [(X0 + X1) / 2, floor * FLOOR, ZM], roseBeige);
  }
  // Angled fins between the bays turn each face into a sawtooth.
  for (const side of [-1, 1]) {
    for (let bay = 0; bay < 15; bay++) {
      const x = X0 + 5.6 + bay * 8.0;
      const fin = addBox(group, [0.6, H - FLOOR + 0.4, 3.0], [x, FLOOR + (H - FLOOR) / 2, ZM + side * (Z1 - Z0 - 2.6) / 2], roseBeige);
      fin.rotation.y = side * 0.6;
    }
  }
  for (const [x, sign] of [[X1 - 1.5, 1], [X0 + 1.5, -1]] as const) {
    // The end wall, its edges stepping in by floor.
    addBox(group, [3, H, Z1 - Z0 - 3], [x, H / 2, ZM], roseBeige);
    for (let floor = 0; floor < 10; floor++) {
      if (floor % 2) continue;
      for (const edge of [-1, 1]) addBox(group, [3, FLOOR, 1.5], [x, floor * FLOOR + FLOOR / 2, ZM + edge * (Z1 - Z0 - 1.5) / 2], roseBeige);
    }
    addBox(group, [1.3, H + 2, 5.2], [x + sign * 2.1, (H + 2) / 2, ZM], roseBeige);
    addBox(group, [0.18, 0.8, 12], [x + sign * 2.15, H + 0.75, ZM], darkGlass);
  }
  addBox(group, [X1 - X0 + 1, 1.4, Z1 - Z0 + 1], [(X0 + X1) / 2, H + 0.7, ZM], roseBeige);
  addBox(group, [X1 - X0 - 2, 0.1, Z1 - Z0 - 2], [(X0 + X1) / 2, H + 1.42, ZM], roofGrey);
  addBox(group, [16, 3.2, 12], [38, H + 3.0, ZM], darkGlass);
  addBox(group, [16.6, 0.3, 12.6], [38, H + 4.75, ZM], roseBeige);
  addBox(group, [8, 2.6, 6], [-20, H + 2.7, ZM], roofGrey);
  // Podium blocks round the forecourt notch, and the 24 m east wing.
  const podium: Array<[number, number, number, number, number]> = [
    [25.5, X1 - 0.5, Z1 - 1, 27, 10], [-8, 25.5, Z1 - 1, -9.6, 10], [-54, -8, Z1 - 1, 27, 10], [X0 + 0.5, -54, Z1 - 1, 27, 24],
  ];
  for (const [x0, x1, z0, z1, top] of podium) {
    addBox(group, [x1 - x0, top, z1 - z0], [(x0 + x1) / 2, top / 2, (z0 + z1) / 2], roseBeige);
    for (let y = 3.4; y < top - 1; y += FLOOR) {
      addBox(group, [x1 - x0 + 0.2, 1.3, z1 - z0 + 0.2], [(x0 + x1) / 2, y + 0.65, (z0 + z1) / 2], darkGlass);
    }
    addBox(group, [x1 - x0 - 1.2, 0.1, z1 - z0 - 1.2], [(x0 + x1) / 2, top + 0.05, (z0 + z1) / 2], roofGrey);
    solidBox((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, top);
  }
  for (let part = 0; part < 4; part++) {
    const length = (X1 - X0) / 4;
    solidBox(X0 + length * (part + 0.5), ZM, length / 2, (Z1 - Z0) / 2, H + 1.4);
  }
  // The pool court in the podium notch (map water OSM 948448048, which
  // this deck would hide, so the pool is redrawn on it), its palms, and
  // the porte-cochère on the north face of the east podium.
  addBox(group, [33.6, 0.1, 37], [8.75, 0.05, 8.7], paleConcrete);
  addBox(group, [24, 0.1, 18], [8.5, 0.12, 5.5], water);
  for (let palm = 0; palm < 6; palm++) addPalm(group, -5 + (palm % 3) * 13.6, palm < 3 ? -7.2 : 18.5, 9 + (palm % 2) * 2, 0.08, palm * 1.1);
  clearSite(8.75, 12, 16.5, 21);
  addBox(group, [16, 0.8, 9], [-32, 6.2, 31.5], roseBeige);
  for (const [px, pz] of [[-39, 35], [-25, 35]] as const) addBox(group, [0.9, 5.8, 0.9], [px, 2.9, pz], roseBeige);
  addBox(group, [30, 0.1, 16], [-32, 0.05, 35], paleConcrete);
  clearSite(-32, 35, 15, 8);
  // The garden on the south, under old trees and palms.
  addBox(group, [120, 0.1, 40], [-10, 0.05, Z0 - 21], lawn);
  clearSite(-10, Z0 - 21, 60, 20);
  for (let tree = 0; tree < 9; tree++) {
    const x = -64 + tree * 12.5 + (tree % 2) * 3;
    addLandmarkTree(group, x, Z0 - 12 - (tree % 3) * 9, 4.2, 5.4, landmarkLightCanopy);
  }
  for (let palm = 0; palm < 6; palm++) addPalm(group, -40 + palm * 15, Z0 - 31 - (palm % 2) * 3, 10 + (palm % 3), 0.08, palm * 1.3);
  perchTarget = [X1 - 1.5, ZM];
  return { perchTarget, boundsCollider };
}
