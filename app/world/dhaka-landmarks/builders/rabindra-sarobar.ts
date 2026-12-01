import type { LandmarkBuildContext } from "../context";

export function buildRabindraSarobar(ctx: LandmarkBuildContext) {
  const {
    addCylinder, group, redBrick, addBox, concrete, marble, addArcSlab, lawn, packedEarth, monumentRed, solid,
    addLandmarkTree, landmarkCanopy, addPalm,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Rabindra Sarobar: a sunken open-air amphitheatre on the west shore of
  // Dhanmondi Lake. Grass-and-step tiers wrap ~215° round a small round
  // stage; a curved six-column colonnade with a red beam stands between the
  // stage and the water. Local +Z faces the audience (WNW), the lake is -Z.
  colliderTop = 3.8;
  perchTarget = [0, -7];
  // OSM seating fan 983581387: bearings 19° → west → 166°, i.e. local
  // -99° → +114° from +Z, open toward the lake.
  const FAN_START = -1.73;
  const FAN_LENGTH = 3.72;
  const PATH_TOP = 0.2;
  // Brick ring path round the stage, running on to a parapet at the shore.
  addCylinder(group, 9.5, 9.5, PATH_TOP, [0, PATH_TOP / 2, 0], redBrick, 32);
  addBox(group, [22, 0.18, 2.6], [0, 0.09, -10.4], redBrick);
  addBox(group, [22, 0.8, 0.4], [0, 0.4, -11.7], concrete);
  // Stage: Ø13.6 m drum 0.9 m up, on one step ring.
  addCylinder(group, 7.7, 7.7, 0.45, [0, PATH_TOP + 0.225, 0], concrete, 32);
  addCylinder(group, 6.8, 6.8, 0.9, [0, PATH_TOP + 0.45, 0], marble, 32);
  // Five tier bands, each two 0.36 m concrete risers and a 2 m grass tread,
  // with pale radial aisles cutting through them.
  for (let band = 0; band < 5; band++) {
    const radius = 9.5 + band * 2.9;
    const riserTop = PATH_TOP + 0.36 * (band * 2 + 1);
    const treadTop = PATH_TOP + 0.36 * (band * 2 + 2);
    addArcSlab(group, radius, radius + 0.45, FAN_START, FAN_LENGTH, 0, riserTop, concrete, 28);
    addArcSlab(group, radius + 0.45, radius + 2.9, FAN_START, FAN_LENGTH, 0, treadTop, concrete, 28);
    addArcSlab(group, radius + 0.95, radius + 2.9, FAN_START, FAN_LENGTH, treadTop, 0.05, lawn, 28);
    for (let aisle = 0; aisle < 5; aisle++) {
      const theta = FAN_START + (FAN_LENGTH * (aisle + 0.5)) / 5;
      const mid = radius + 1.45;
      const step = addBox(group, [1.6, treadTop + 0.07, 2.9], [Math.sin(theta) * mid, (treadTop + 0.07) / 2, Math.cos(theta) * mid], marble);
      step.rotation.y = theta;
    }
  }
  // Grass berm stepping down from the top tier to a brick retaining wall,
  // then the earth footpath under the trees.
  for (const [inner, outer, terraceTop] of [[24, 27.5, 3.45], [27.5, 31, 2.7], [31, 34, 1.9]] as const) {
    addArcSlab(group, inner, outer, FAN_START, FAN_LENGTH, 0, terraceTop, lawn, 28);
  }
  addArcSlab(group, 34, 34.6, FAN_START, FAN_LENGTH, 0, 2.15, redBrick, 28);
  addArcSlab(group, 34.6, 38, FAN_START - 0.05, FAN_LENGTH + 0.1, 0, 0.14, packedEarth, 28);
  // The signature: six white columns on a curved bench, carrying one
  // continuous red beam, on the lake side of the stage.
  const ARC_START = 2.217;
  const ARC_LENGTH = 1.85;
  addArcSlab(group, 6.6, 7.4, ARC_START - 0.06, ARC_LENGTH + 0.12, PATH_TOP, 1.05, marble, 12);
  for (let column = 0; column < 6; column++) {
    const theta = ARC_START + (ARC_LENGTH * column) / 5;
    addCylinder(group, 0.28, 0.3, 4.2, [Math.sin(theta) * 7, PATH_TOP + 1.05 + 2.1, Math.cos(theta) * 7], marble, 10);
  }
  addArcSlab(group, 6.55, 7.45, ARC_START - 0.04, ARC_LENGTH + 0.08, PATH_TOP + 5.25, 1.05, monumentRed, 12);
  solid(0, -6, 5, 5.5);
  // Big rain trees and figs ring the bowl; on the south side (local +X)
  // their crowns overhang the upper tiers. Coconut palms by the stage.
  for (let index = 0; index < 12; index++) {
    const theta = -1.95 + index * 0.37;
    const radius = 43 + (index % 3) * 2.5;
    addLandmarkTree(group, Math.sin(theta) * radius, Math.cos(theta) * radius, 7 + (index % 2), 7.4, landmarkCanopy);
  }
  for (const [tx, tz, radius] of [[31, 6, 8], [26, -9, 7], [34, 19, 7.5]] as const) addLandmarkTree(group, tx, tz, radius, 8, landmarkCanopy);
  addPalm(group, 11.5, -8.6, 10.5, 0.1, 0.4);
  addPalm(group, 14.6, -6.2, 9, 0.14, -0.6);
  addPalm(group, 8.4, -11, 11.5, 0.08, 2.2);
  return { colliderTop, perchTarget };
}
