import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildRamnaPark(ctx: LandmarkBuildContext) {
  const {
    addCylinder, group, plazaBrick, landmarkBark, addBeam, landmarkCanopy, landmarkLightCanopy, treeCrownGeo, solid,
    addBox, packedEarth, landmarkKrishnachura, addLandmarkTree, clearSite, landmark, brick, paleConcrete,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Ramna Park: Ramna Batamul, the huge old fig on the peninsula at the
  // inner corner of Ramna Lake where Pohela Boishakh is greeted, with one
  // long low limb sweeping out over its brick planter; the worn festival
  // lawn ESE of it; and the timber boardwalk along the lake shore with a
  // long flat footbridge across the west arm. The lake itself is map water.
  // Local +Z faces ESE (120°) toward the lawn.
  boundsCollider = false;
  addCylinder(group, 5, 5.2, 0.6, [0, 0.3, 0], plazaBrick, 14);
  addCylinder(group, 0.9, 1.4, 8.5, [0, 4.6, 0], landmarkBark, 8);
  for (const angle of [0.4, 1.9, 3.3, 4.8]) {
    addBeam(group, [Math.sin(angle) * 1.8, 0.6, Math.cos(angle) * 1.8], [Math.sin(angle) * 0.4, 3.2, Math.cos(angle) * 0.4], 0.7, 0.9, landmarkBark);
  }
  // Main limbs up into the crown, and the long near-horizontal limb.
  for (const [lx, ly, lz] of [[-5, 11, 4], [6, 11.5, -3], [3, 12, 6], [-4, 12, -5]] as const) {
    addBeam(group, [0, 7.5, 0], [lx, ly, lz], 0.6, 0.6, landmarkBark);
  }
  addBeam(group, [0.6, 3.6, 0.6], [6.5, 3.4, 5.2], 0.75, 0.75, landmarkBark);
  addBeam(group, [6.5, 3.4, 5.2], [11.4, 2.6, 8.6], 0.55, 0.55, landmarkBark);
  // A broad spreading dome of a crown, about 30 m across and 19 m tall —
  // twice the spread of any park tree round it — drooping low at the rim.
  for (const [bx, by, bz, r, sy, mat] of [
    [0, 13.2, 0, 13, 0.42, landmarkCanopy],
    [-6.4, 11.6, 4.6, 7.6, 0.6, landmarkLightCanopy],
    [7.2, 11.8, -3.8, 7.4, 0.6, landmarkCanopy],
    [3.4, 12.4, 6.6, 6.6, 0.62, landmarkLightCanopy],
    [-5.2, 12.2, -6.4, 6.8, 0.6, landmarkCanopy],
    [1.5, 15.5, -1, 6.2, 0.58, landmarkLightCanopy],
    [-9.6, 9.6, -1.2, 5.4, 0.58, landmarkLightCanopy],
    [0.6, 9.8, -10.2, 5.2, 0.58, landmarkLightCanopy],
    [10.8, 6.4, 8.2, 3.8, 0.62, landmarkLightCanopy],
    // The drooping skirt that carries the crown out to its full spread.
    [8.8, 9.2, -1.8, 5.0, 0.55, landmarkCanopy],
    [-8.7, 9.4, 1.7, 5.0, 0.55, landmarkCanopy],
    [-2.4, 9.0, 8.7, 5.0, 0.55, landmarkCanopy],
    [3.3, 9.2, -8.5, 5.0, 0.55, landmarkCanopy],
    [-6.7, 9.0, -6.4, 4.6, 0.55, landmarkLightCanopy],
    [6.4, 9.2, 6.7, 4.6, 0.55, landmarkLightCanopy],
  ] as const) {
    const crown = new THREE.Mesh(treeCrownGeo, mat);
    crown.position.set(bx * 1.12, by * 1.04, bz * 1.12);
    crown.scale.set(r * 1.12, r * sy * 1.08, r * 1.12);
    crown.castShadow = true;
    crown.receiveShadow = true;
    group.add(crown);
  }
  solid(0, 0, 14, 19.8);
  perchTarget = [0.01, 0];
  // The worn festival lawn, framed by the park's big rain trees.
  addBox(group, [35, 0.08, 30], [0, 0.04, 21], packedEarth).castShadow = false;
  for (const [tx, tz, r, h, mat] of [
    [-30, 24, 5.4, 6.8, landmarkCanopy],
    [30, 22, 5.2, 6.6, landmarkLightCanopy],
    [-22, 46, 5.0, 6.4, landmarkKrishnachura],
    [22, 46, 5.2, 6.6, landmarkCanopy],
  ] as const) {
    addLandmarkTree(group, tx, tz, r, h, mat);
  }
  clearSite(0, 12, 22, 36);
  // Park trees keep clear of the crown so it stands alone.
  clearSite(0, -4, 21, 20);
  // The shore boardwalk and the footbridge, in world axes (east +x, south
  // +z) about the tree: OSM 31664577's shoreline offset 1.4 m inland.
  const shore = new THREE.Group();
  shore.rotation.y = -landmark.heading;
  group.add(shore);
  const walk = (points: Array<[number, number]>, deckY: number, width: number) => {
    for (let index = 1; index < points.length; index++) {
      const [ax, az] = points[index - 1];
      const [bx, bz] = points[index];
      const length = Math.hypot(bx - ax, bz - az);
      const [nx, nz] = [-(bz - az) / length, (bx - ax) / length];
      addBeam(shore, [ax, deckY, az], [bx, deckY, bz], width, 0.3, brick, 1.2);
      for (const side of [-1, 1]) {
        const ox = nx * side * (width / 2 - 0.05);
        const oz = nz * side * (width / 2 - 0.05);
        addBeam(shore, [ax + ox, deckY + 0.6, az + oz], [bx + ox, deckY + 0.6, bz + oz], 0.1, 1.0, landmarkBark, 0.2);
      }
    }
  };
  walk([[66.5, 28.5], [55.3, 5.9], [49.1, -3.8], [43.3, -10.8], [29.9, -21], [9.4, -28.1], [-8.5, -29.5], [-21.3, -27.3],
    [-31.6, -21.3], [-36.6, -15.6], [-38.4, -9.8], [-38, 1], [-35.1, 19.6], [-32, 33.2]], 0.5, 3);
  walk([[-92.3, -266.1], [-40.2, -72.5], [-36, -64.2], [-31, -57.3], [-26.6, -54.3], [-17.7, -52.3], [3.3, -53.3], [20.6, -54],
    [47.8, -52.9], [70.1, -49.3], [98.2, -36.7]], 0.5, 3);
  // The long low footbridge across the west arm, on concrete piers.
  walk([[-58, -150], [-136, -150]], 1.4, 2.6);
  for (let x = -62; x >= -132; x -= 7) addBox(shore, [0.6, 1.3, 2.2], [x, 0.6, -150], paleConcrete);
  // Mukto Mancha, the small open-air stage north of the lake.
  addBox(shore, [12.6, 1.5, 11.3], [34.5, 0.75, -95], paleConcrete);
  return { perchTarget, boundsCollider };
}
