import * as THREE from "three";
import { clamp } from "../../../lib/math";
import { LANDMARK_CLEARING_TOP } from "../../colliders";
import type { LandmarkBuildContext } from "../context";

export function buildMilitaryMuseum(ctx: LandmarkBuildContext) {
  const {
    landmark, group, cosH, sinH, colliders, whiteStone, addGeodesicDome, skyGlass, geodesicFrame, addBox, recess,
    poolTurquoise, addBeam, addCone, paleConcrete, addArcSlab, addCylinder, landmarkCanopy, addLandmarkTree, solid,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Bangabandhu Military Museum (Bijoy Sarani, 2022): a long, almost
  // windowless hall clad in white stone tiles, its roofline sloping up to
  // sharp prow corners, with two triangulated geodesic glass domes set
  // into it: the big one (Ø 24 m) opens north onto a turquoise reflecting
  // pool with a fountain ring, the small one (Ø 15 m) sits between the
  // hall and the round west annex. A deep stone canopy shelters the
  // entrance east of the big dome, with seating steps down to the pool;
  // an open-air amphitheatre lies south. Plan from OSM 1317835190/91/92/93
  // (relation 18084981) and pool way 1317835195, in metres east (e) and
  // north (n) of the hall centroid. Authored in a world-axis child group
  // so (e, n) map straight to (x, -z). Novo Theatre, 190 m east, is its
  // own landmark.
  boundsCollider = false;
  const site = new THREE.Group();
  site.rotation.y = -landmark.heading;
  group.add(site);
  const plan = (e: number, n: number): [number, number] => [e * cosH + n * sinH, e * sinH - n * cosH];
  const worldBox = (e0: number, e1: number, n0: number, n1: number, boxTop: number) => {
    colliders.push({
      x: group.position.x + (e0 + e1) / 2,
      z: group.position.z - (n0 + n1) / 2,
      halfWidth: (e1 - e0) / 2,
      halfDepth: (n1 - n0) / 2,
      top: boxTop + group.position.y,
    });
  };
  // Extrude an (e, n) outline and lift its roof by `roof(e, n)`, so the
  // parapet slopes and the hall reads as tilted stone planes.
  const stoneMass = (outline: Array<[number, number]>, roof: (e: number, n: number) => number) => {
    const shape = new THREE.Shape();
    outline.forEach(([e, n], index) => (index ? shape.lineTo(e, n) : shape.moveTo(e, n)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 1 });
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.getAttribute("position");
    for (let index = 0; index < position.count; index++) {
      if (position.getY(index) > 0.5) position.setY(index, roof(position.getX(index), -position.getZ(index)));
    }
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, whiteStone);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    site.add(mesh);
  };
  const ramp = (value: number, from: number, to: number) => clamp((value - from) / (to - from), 0, 1);
  // The hall, with the big dome's footprint cut out of its north side.
  stoneMass([
    [-60.1, 3.3], [-55.5, 9.7], [-57.5, 10.9], [-55.7, 21.1], [-52.7, 20.4], [-53.8, 23.2], [-43.8, 31.8], [-37.7, 25.2],
    [-40.7, 22.6], [-42.7, 19.3], [-43.6, 15.5], [-43.2, 11.7], [-41.6, 8.1], [-39, 5.2], [-35.6, 3.3], [-31.8, 2.5],
    [-27.9, 3], [-24.3, 4.7], [-21.5, 7.4], [-19.7, 10.8], [-19, 14.6], [-19.3, 17.6], [-10.4, 17.6], [-2.9, 18.1],
    [9.5, 18.3], [15.3, 18.5], [22.9, 17.8], [30, 16.7], [36.9, 15.2], [41.8, 14.2], [57, 10.2], [66.5, 5.8], [75.6, 1.5],
    [70.6, -6.3], [76.2, -15.8], [61.9, -25.1], [57.8, -19], [55, -15.3], [49.8, -11.6], [42.4, -22.5], [40.3, -20.6],
    [37.4, -19.2], [34.3, -18.8], [28.2, -18.1], [19.6, -18.1], [14.1, -18.6], [7.2, -20.7], [-0.5, -21.5], [-9.7, -22.5],
    [-18.7, -21.3], [-24.5, -19.7], [-27.4, -17.9], [-29, -17], [-30.1, -14.8], [-31.9, -13], [-33.7, -12.1],
    [-35.7, -11.8], [-37.6, -11.9], [-40.2, -10], [-49.2, -4.5],
  ], (e, n) => 15 + 5.5 * ramp(e, 30, 76) + 4 * ramp(-e, 50, 60) * ramp(n, 0, 28) + 1.5 * ramp(-n, 10, 22) * ramp(e, 30, 60)
    // The walls stoop round the big dome so its glass crown stands clear.
    - 4 * (1 - ramp(Math.hypot(e + 31.3, n - 14.8), 13, 26)));
  // The round west annex, cut round the small dome.
  stoneMass([
    [-49.9, -7], [-51.1, -10.3], [-50.7, -15.8], [-50.4, -21.8], [-48.5, -27.6], [-46.1, -32.1], [-42.2, -36.4],
    [-37.5, -40.3], [-34.4, -40.9], [-31.2, -40.7], [-26.9, -39], [-24.4, -36.2], [-23, -32.7], [-21.7, -29.7],
    [-21.3, -26.3], [-21.8, -23.2], [-22.7, -20.8], [-24.5, -19.7], [-27.4, -17.9], [-29, -17], [-28.7, -19.2],
    [-29, -21.4], [-30, -23.4], [-31.5, -25], [-33.5, -26.1], [-35.6, -26.6], [-37.9, -26.4], [-40, -25.6],
    [-41.7, -24.2], [-43, -22.3], [-43.6, -20.2], [-43.5, -18], [-42.8, -15.8], [-41.5, -14], [-40.2, -10], [-49.2, -4.5],
  ], (_e, n) => 8.5 + 3.5 * ramp(-n, 27, 40));
  // The two geodesic domes.
  addGeodesicDome(site, -31.3, -14.8, 12.4, 14, 3, skyGlass, geodesicFrame);
  addGeodesicDome(site, -36.2, 19.2, 7.6, 10, 2, skyGlass, geodesicFrame);
  // Entrance: a deep stone canopy over a dark glazed lobby east of the dome.
  addBox(site, [24, 1.4, 9], [-6, 8.3, -22.2], whiteStone);
  addBox(site, [22, 7.6, 0.4], [-6, 3.8, -18.4], recess);
  for (const e of [-15, 3]) addBox(site, [0.8, 7.6, 0.8], [e, 3.8, -26], whiteStone);
  // The reflecting pool (OSM 1317835195): turquoise water inside a dark
  // granite rim, a fountain ring in the middle, seating steps to the east.
  const pool: Array<[number, number]> = [[-40.5, 31.6], [-33.5, 78.8], [7.7, 72], [-2.2, 19.5]];
  const poolShape = new THREE.Shape();
  pool.forEach(([e, n], index) => (index ? poolShape.lineTo(e, n) : poolShape.moveTo(e, n)));
  const poolGeometry = new THREE.ShapeGeometry(poolShape);
  poolGeometry.rotateX(-Math.PI / 2);
  const poolMesh = new THREE.Mesh(poolGeometry, poolTurquoise);
  poolMesh.position.y = 0.45;
  site.add(poolMesh);
  pool.forEach(([ae, an], index) => {
    const [be, bn] = pool[(index + 1) % pool.length];
    addBeam(site, [ae, 0.45, -an], [be, 0.45, -bn], 1.3, 1, recess, 1.3);
  });
  for (let jet = 0; jet < 12; jet++) {
    const angle = (jet / 12) * Math.PI * 2;
    const cone = addCone(site, 0.4, 5.5, [-16.5 + Math.sin(angle) * 4.5, 3.2, -49 + Math.cos(angle) * 4.5], whiteStone, 5);
    cone.rotation.set(Math.cos(angle) * 0.2, 0, -Math.sin(angle) * 0.2);
  }
  addCone(site, 0.7, 8.5, [-16.5, 4.7, -49], whiteStone, 6);
  // Seating steps along the pool's east side, rising away from the water.
  const stepsRun = Math.hypot(9.9, 52.5);
  const steps = new THREE.Group();
  steps.position.set(2.75, 0, -45.75);
  steps.rotation.y = Math.atan2(52.5, 9.9);
  site.add(steps);
  for (let step = 0; step < 5; step++) addBox(steps, [stepsRun - 6, 0.35 * (step + 1), 1.6], [0, 0.175 * (step + 1), 2.2 + step * 1.6], paleConcrete);
  // Plaza paving between the hall, the pool and Bijoy Sarani.
  addBox(site, [70, 0.12, 62], [-12, 0.06, -52], paleConcrete).castShadow = false;
  // The amphitheatre to the south: stone tiers facing a round stage.
  for (let tier = 0; tier < 5; tier++) {
    const tierMesh = addArcSlab(site, 9 + tier * 4.4, 13.4 + tier * 4.4, Math.PI - 0.95, 1.9, 0, 0.5 * (tier + 1), paleConcrete, 14);
    tierMesh.position.set(9, 0, 88);
  }
  addCylinder(site, 8, 8, 0.6, [9, 0.3, 88], paleConcrete, 18);
  // Mature trees of the old museum grounds.
  for (const [e, n, radius, crown] of [
    [92, 26, 6.4, landmarkCanopy], [126, -8, 6, landmarkCanopy], [95, -60, 6.6, landmarkCanopy], [130, 34, 5.6, landmarkCanopy],
    [-72, -30, 6.2, landmarkCanopy], [-76, 12, 5.8, landmarkCanopy], [42, -48, 5.6, landmarkCanopy], [62, -62, 6, landmarkCanopy],
    [-62, -52, 6.2, landmarkCanopy], [118, -62, 5.8, landmarkCanopy], [36, 38, 5.4, landmarkCanopy], [58, 34, 5.8, landmarkCanopy],
  ] as const) {
    addLandmarkTree(site, e, -n, radius, 8, crown);
  }
  worldBox(-60, -43, -10, 32, 18);
  worldBox(-43, -20, -12, 3, 13);
  worldBox(-20, 42, -22, 18.5, 17);
  worldBox(42, 76, -25, 14, 20.5);
  worldBox(-51, -21, -41, -27, 12);
  worldBox(-23, 11, 18, 27, 9);
  solid(...plan(-31.3, 14.8), 9, 14);
  solid(...plan(-36.2, -19.2), 6, 10);
  // Keep the pool, the plaza and the amphitheatre free of city blocks.
  const clearWorld = (e0: number, e1: number, n0: number, n1: number) => colliders.push({
    x: group.position.x + (e0 + e1) / 2,
    z: group.position.z - (n0 + n1) / 2,
    halfWidth: (e1 - e0) / 2,
    halfDepth: (n1 - n0) / 2,
    top: LANDMARK_CLEARING_TOP,
  });
  clearWorld(-48, 24, 18, 86);
  clearWorld(-18, 36, -100, -50);
  colliderTop = 17;
  perchTarget = plan(-31.3, 14.8);
  return { colliderTop, perchTarget, boundsCollider };
}
