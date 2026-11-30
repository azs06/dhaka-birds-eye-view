import type { LandmarkBuildContext } from "../context";

export function buildParliament(ctx: LandmarkBuildContext) {
  const {
    anchor, slab, marble, boardConcrete, discPane, trianglePane, rectPane, walls, addOnWall, group, recess,
    addCylinder, addBox, plazaRed, plazaBrick, addLandmarkTree, landmarkCanopy, clearSite,
  } = ctx;
  // Kahn's citadel is three concentric rings the OSM outlines already carry:
  // a 34 m ring of office blocks, a 42 m star of light wells, and the 46 m
  // octagonal assembly chamber. What makes it read from the air is the
  // finish: marble pour lines on grey concrete, giant geometric openings in
  // the outer walls, grey roof terraces, and the two plazas it stands
  // between: red brick to the south, white marble to the north.
  const CITADEL = 24448328;
  const STAR = 443036732;
  const CHAMBER = 443037035;
  const citadel = anchor(CITADEL);
  const chamber = anchor(CHAMBER);

  // Marble inlay at every pour line.
  for (const [osmId, wallTop] of [[CITADEL, 34], [STAR, 42], [CHAMBER, 46]] as const) {
    for (let y = 3.2; y < wallTop - 1; y += 3.2) slab(osmId, y, 0.26, 1.003, marble);
  }
  // From the air the roofscape is grey board-marked concrete inside white
  // marble parapet bands; only the South Plaza is red brick.
  slab(CITADEL, 34, 1.2, 1.004, marble);
  slab(CITADEL, 35.2, 0.08, 0.962, boardConcrete);
  slab(STAR, 42, 1.0, 1.004, marble);
  slab(STAR, 43, 0.08, 0.95, boardConcrete);
  slab(CHAMBER, 46, 1.0, 1.004, marble);
  slab(CHAMBER, 47, 0.08, 0.94, boardConcrete);

  // The giant openings. One to each flat wall of the outer blocks, sized to
  // the wall: circles on the long entrance and lounge faces, and circles
  // alternating with triangles round the diamond-set office blocks.
  const circleLarge = discPane(8.6);
  const circleLargeTrim = discPane(9.6);
  const circleSmall = discPane(5.6);
  const circleSmallTrim = discPane(6.3);
  const triangle = trianglePane(11.5, 15);
  const triangleTrim = trianglePane(13.3, 16.6);
  const slot = rectPane(2.2, 9);
  walls(CITADEL).forEach((edge, index) => {
    const middle = edge.length / 2;
    if (edge.length >= 26) {
      addOnWall(group, edge, middle, 6.4, circleLargeTrim, marble, 0.16);
      addOnWall(group, edge, middle, 7.4, circleLarge, recess, 0.28);
    } else if (edge.length >= 15.5) {
      if (index % 2 === 0) {
        addOnWall(group, edge, middle, 9.3, circleSmallTrim, marble, 0.16);
        addOnWall(group, edge, middle, 10, circleSmall, recess, 0.28);
        addOnWall(group, edge, middle, 23.5, slot, recess, 0.28);
      } else {
        addOnWall(group, edge, middle, 7.2, triangleTrim, marble, 0.16);
        addOnWall(group, edge, middle, 8, triangle, recess, 0.28);
      }
    } else if (edge.length >= 11) {
      addOnWall(group, edge, middle, 6, rectPane(2.4, 22), recess, 0.28);
    }
  });
  // Tall light slits between the folds of the star.
  const slit = rectPane(1.5, 30);
  for (const edge of walls(STAR)) {
    if (edge.length >= 9) addOnWall(group, edge, edge.length / 2, 8, slit, recess, 0.28);
  }

  if (chamber) {
    const radius = Math.min(chamber.width, chamber.depth) * 0.5;
    // There is no dome: the chamber roof is a white umbrella disc that
    // barely breaks the parapet line (top ≈ 1 m above it).
    addCylinder(group, radius * 0.62, radius * 0.64, 0.9, [chamber.x, 47.55, chamber.z], marble, 16);
    for (let slotIndex = 0; slotIndex < 8; slotIndex++) {
      const angle = (slotIndex / 8) * Math.PI * 2 + Math.PI / 8;
      const court = addBox(group, [5.4, 0.3, 2.6], [chamber.x + Math.cos(angle) * radius * 0.8, 47.1, chamber.z + Math.sin(angle) * radius * 0.8], recess);
      court.rotation.y = -angle + Math.PI / 2;
    }
  }

  if (citadel) {
    const southEdge = citadel.z + citadel.depth / 2;
    const northEdge = citadel.z - citadel.depth / 2;
    const cx = citadel.x;
    // South Plaza: a bright red-brick deck ≈ 170 × 120 m, 20 m south of the
    // building across the moat. The north 40 % is a raised upper deck with a
    // white grid and rows of skylight boxes; the south 60 % is a lower deck
    // of three big flat red planes, with darker ramps down both sides.
    const plazaNorth = southEdge + 20;
    const UPPER = 48;
    const LOWER = 72;
    const upperZ = plazaNorth + UPPER / 2;
    const lowerZ = plazaNorth + UPPER + LOWER / 2;
    addBox(group, [170, 2.6, UPPER], [cx, 1.3, upperZ], plazaRed);
    addBox(group, [146, 1.3, LOWER], [cx, 0.65, lowerZ], plazaRed);
    for (const side of [-1, 1]) {
      // Side ramps falling from the upper deck to the street.
      const ramp = addBox(group, [12, 0.8, Math.hypot(LOWER, 2.2)], [cx + side * 79, 1.1, lowerZ], plazaBrick);
      ramp.rotation.x = Math.atan2(2.2, LOWER);
      addBox(group, [1, 1.6, LOWER + UPPER], [cx + side * 85.5, 0.8, plazaNorth + (UPPER + LOWER) / 2], plazaBrick);
    }
    // Upper deck grid and skylights; lower deck split into three planes.
    for (const offset of [-56, 0, 56]) addBox(group, [0.7, 0.1, UPPER - 2], [cx + offset, 2.65, upperZ], marble);
    addBox(group, [168, 0.1, 0.7], [cx, 2.65, upperZ], marble);
    for (const offset of [-24, 24]) addBox(group, [0.7, 0.1, LOWER - 2], [cx + offset, 1.35, lowerZ], marble);
    for (let row = 0; row < 2; row++) {
      for (let column = 0; column < 9; column++) {
        addBox(group, [2.6, 1.4, 2.6], [cx - 72 + column * 18, 3.3, plazaNorth + 12 + row * 24], marble);
      }
    }
    // A single narrow brick causeway across the moat to the south towers.
    addBox(group, [8, 2.4, 26], [cx, 1.2, southEdge + 7], plazaBrick);
    // Tree lines along the avenues that flank the plaza.
    for (const side of [-1, 1]) {
      for (let index = 0; index < 8; index++) addLandmarkTree(group, cx + side * 102, plazaNorth + 6 + index * 16, 4.4, 5.6, landmarkCanopy);
    }
    // Presidential Plaza to the north: white marble round a red-brick centre.
    addBox(group, [96, 1.2, 70], [cx, 0.6, northEdge - 36], marble);
    addBox(group, [52, 0.2, 40], [cx, 1.3, northEdge - 38], plazaRed);
    // Keep both plazas free of generic blocks and park trees; the lawns
    // round them are DHAKA_PARKS ellipses, the moat is map water.
    clearSite(cx, plazaNorth + (UPPER + LOWER) / 2, 92, (UPPER + LOWER) / 2 + 6);
    clearSite(cx, northEdge - 36, 52, 40);
  }
}
