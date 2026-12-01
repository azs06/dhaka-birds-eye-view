import * as THREE from "three";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildShishuMela(ctx: LandmarkBuildContext) {
  const {
    addBox, group, paleConcrete, monumentRed, accent, carnivalBlue, addCone, whiteStone, addCylinder, addBeam,
    landmarkLightCanopy, tealArch, solidBox, addFerrisWheel, addSweptBox, silverPanel, landmarkBark, addFinial,
    addLandmarkTree,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Shishu Mela / DNCC Wonderland, Shyamoli (OSM way 32561560): a small,
  // packed fairground filling an 86 × 62 m plot whose long axis runs SSE
  // (161°) along local X. The cartoon gate faces WSW onto Mirpur Road
  // (local +Z): two orange-and-white spiral seashell pillars and green
  // dragons coiling off a sea-green relief wall with an octopus, under a
  // cream-gold "DNCC WONDERLAND" banner. Inside a painted perimeter wall
  // and shop row stand the Wonder Wheel, a green dragon coaster loop, a
  // pirate-ship swing, a carousel and small ride canopies.
  boundsCollider = false;
  const HX = 43;
  const HZ = 31;
  const PAD = 0.3;
  addBox(group, [HX * 2, PAD, HZ * 2], [0, PAD / 2, 0], paleConcrete);
  // The perimeter: red frames with blue and yellow mural panels, on both
  // faces where the wall meets the street.
  const wallRun = (ax: number, az: number, bx: number, bz: number, height: number, depth: number, faces: number[]) => {
    const length = Math.hypot(bx - ax, bz - az);
    const ux = (bx - ax) / length;
    const uz = (bz - az) / length;
    const yaw = Math.atan2(ux, uz);
    const body = addBox(group, [depth, height, length], [(ax + bx) / 2, PAD + height / 2, (az + bz) / 2], monumentRed);
    body.rotation.y = yaw;
    const panels = Math.max(1, Math.floor(length / 4));
    for (let index = 0; index < panels; index++) {
      const t = (index + 0.5) / panels;
      for (const face of faces) {
        const offset = (depth / 2 + 0.07) * face;
        const panel = addBox(
          group,
          [0.14, height * 0.56, (length / panels) * 0.74],
          [ax + (bx - ax) * t + uz * offset, PAD + height * 0.5, az + (bz - az) * t - ux * offset],
          index % 2 ? accent : carnivalBlue,
        );
        panel.rotation.y = yaw;
      }
    }
  };
  // Front wall either side of the gate, the two side walls, and the back
  // shop row (deeper, with its counters facing in).
  wallRun(-HX + 0.4, HZ - 0.4, -10.5, HZ - 0.4, 4, 0.8, [1, -1]);
  wallRun(10.5, HZ - 0.4, HX - 0.4, HZ - 0.4, 4, 0.8, [1, -1]);
  wallRun(-HX + 0.4, -HZ + 5, -HX + 0.4, HZ - 0.8, 4, 0.8, [1, -1]);
  wallRun(HX - 0.4, HZ - 0.8, HX - 0.4, -HZ + 5, 4, 0.8, [1, -1]);
  wallRun(HX - 0.4, -HZ + 2.5, -HX + 0.4, -HZ + 2.5, 4.4, 5, [1]);
  addBox(group, [HX * 2 - 0.4, 0.3, 6], [0, PAD + 4.55, -HZ + 2.8], carnivalBlue);

  // The cartoon gate.
  const GZ = HZ - 0.2;
  for (const side of [-1, 1]) {
    addBox(group, [2.2, 4.6, 1.8], [side * 6, PAD + 2.3, GZ], monumentRed);
    // Spiral seashell pillar: stacked cones in orange-gold and white,
    // under a mushroom cap.
    for (let ring = 0; ring < 5; ring++) {
      addCone(group, 1.05 - ring * 0.04, 1.5, [side * 8.6, PAD + 0.75 + ring * 1.22, GZ + 1.6], ring % 2 ? whiteStone : accent, 9);
    }
    addCylinder(group, 2.3, 0.7, 1.1, [side * 8.6, PAD + 7.0, GZ + 1.6], accent, 10);
    // A coiled green dragon rising off the pillar cap to a head with an
    // open red mouth, its tail running out along the wall top.
    const coil: Array<[number, number, number]> = [
      [side * 21, PAD + 4.3, GZ + 0.2], [side * 16, PAD + 5.2, GZ + 0.6], [side * 12.5, PAD + 6.4, GZ + 1.2],
      [side * 10.4, PAD + 8.0, GZ + 1.6], [side * 11.4, PAD + 9.8, GZ + 1.9], [side * 9.4, PAD + 11.0, GZ + 2.2],
    ];
    for (let index = 0; index < coil.length - 1; index++) {
      addBeam(group, coil[index], coil[index + 1], 1.3, 1.3, landmarkLightCanopy, 0.8);
      addCone(group, 0.35, 1.1, [coil[index][0], coil[index][1] + 0.9, coil[index][2]], monumentRed, 4);
    }
    addBox(group, [2.0, 1.4, 2.4], [side * 8.6, PAD + 11.4, GZ + 2.6], landmarkLightCanopy);
    addBox(group, [1.6, 0.5, 1.4], [side * 8.2, PAD + 10.7, GZ + 3.5], monumentRed);
  }
  // The sea-green relief wall over the doorway, with the octopus.
  addBox(group, [15, 5.2, 1.2], [0, PAD + 7.2, GZ], tealArch);
  const head = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6), whiteStone);
  head.position.set(0, PAD + 8.6, GZ + 0.9);
  group.add(head);
  for (let arm = 0; arm < 6; arm++) {
    const angle = -0.5 - (arm / 5) * (Math.PI - 1);
    addBeam(group, [0, PAD + 7.6, GZ + 0.9], [Math.cos(angle) * 5.2, PAD + 7.4 + Math.sin(angle) * 2.2, GZ + 0.75], 0.45, 0.45, accent);
  }
  // The arched cream-gold banner along the top.
  const bannerPoints: Array<[number, number, number]> = [];
  for (let step = 0; step <= 6; step++) {
    const x = -11 + (22 * step) / 6;
    bannerPoints.push([x, PAD + 10.6 + Math.cos((x / 11) * (Math.PI / 2)) * 0.9 - (Math.abs(x) > 9 ? 0.6 : 0), GZ + 0.4]);
  }
  for (let index = 0; index < bannerPoints.length - 1; index++) addBeam(group, bannerPoints[index], bannerPoints[index + 1], 0.5, 1.6, accent, 0.3);
  solidBox(0, GZ + 1, 12, 2, 12);

  // The Wonder Wheel at the NNW end.
  addFerrisWheel(group, -22, -13, 12, 15);
  solidBox(-22, -13, 12.5, 3, 28);
  perchTarget = [-22, -13];

  // The dragon coaster: a closed oval of green rail on silver posts,
  // rising and dipping between 2 and 6 m, with a dragon-head train.
  const track: QuadPoint[] = [];
  const CX = 20;
  const CZ = -8;
  for (let step = 0; step <= 28; step++) {
    const t = (step / 28) * Math.PI * 2;
    track.push([CX + Math.cos(t) * 15, PAD + 4 + Math.sin(t * 2) * 1.6 + Math.cos(t) * 0.6, CZ + Math.sin(t) * 7.5]);
  }
  addSweptBox(group, track, 0.9, 0.55, landmarkLightCanopy);
  for (let step = 0; step < 28; step += 2) {
    const [px, py, pz] = track[step];
    addBox(group, [0.35, py - PAD, 0.35], [px, PAD + (py - PAD) / 2 - 0.3, pz], silverPanel);
  }
  for (let car = 0; car < 4; car++) {
    const [px, py, pz] = track[3 + car];
    addBox(group, [1.6, 0.9, 1.6], [px, py + 0.5, pz], car === 0 ? landmarkLightCanopy : accent);
  }
  addCone(group, 0.5, 1.4, [track[3][0], track[3][1] + 1.6, track[3][2]], monumentRed, 4);
  solidBox(CX, CZ, 16, 8.5, 6.8);

  // The pirate-ship swing: an A-frame, and the hull caught mid-swing.
  const SX = 24;
  const SZ = 17;
  const PIVOT = 11.5;
  for (const side of [-2.4, 2.4]) {
    for (const leg of [-1, 1]) addBeam(group, [SX + leg * 6, PAD, SZ + side], [SX, PAD + PIVOT, SZ + side * 0.4], 0.45, 0.45, silverPanel);
  }
  const ship = new THREE.Group();
  ship.position.set(SX, PAD + PIVOT, SZ);
  ship.rotation.z = 0.42;
  group.add(ship);
  addBeam(ship, [0, 0, -1.3], [0, -8.2, -1.3], 0.35, 0.35, silverPanel);
  addBeam(ship, [0, 0, 1.3], [0, -8.2, 1.3], 0.35, 0.35, silverPanel);
  addBox(ship, [10, 1.8, 3.4], [0, -9, 0], landmarkBark);
  for (const end of [-1, 1]) {
    const prow = addBox(ship, [2.4, 1.6, 3.0], [end * 5.6, -8.6, 0], landmarkBark);
    prow.rotation.z = end * 0.5;
  }
  addBox(ship, [0.25, 4.2, 0.25], [0, -6.0, 0], landmarkBark);
  addBox(ship, [0.1, 2.6, 2.6], [0.3, -5.4, 0], whiteStone);
  solidBox(SX, SZ, 7, 3, 13);

  // A carousel under a striped tent roof.
  addCylinder(group, 6.2, 6.4, 0.8, [-3, PAD + 0.4, 12], whiteStone, 14);
  for (let post = 0; post < 8; post++) {
    const angle = (post / 8) * Math.PI * 2;
    addBox(group, [0.3, 3.4, 0.3], [-3 + Math.sin(angle) * 5.4, PAD + 2.5, 12 + Math.cos(angle) * 5.4], accent);
    addBox(group, [0.9, 1.0, 1.6], [-3 + Math.sin(angle) * 4.2, PAD + 1.5, 12 + Math.cos(angle) * 4.2], post % 2 ? monumentRed : carnivalBlue);
  }
  addCone(group, 6.9, 3.4, [-3, PAD + 5.9, 12], monumentRed, 14);
  addCone(group, 3.2, 1.8, [-3, PAD + 7.6, 12], whiteStone, 14);
  addFinial(group, [-3, PAD + 8.4, 12], 0.6, accent);
  solidBox(-3, 12, 6.5, 6.5, 9);

  // Small ride canopies (bumper cars, the paratrooper, kiosks) filling the rest.
  for (const [x, z, w, d, roof] of [
    [4, -22, 9, 6, carnivalBlue], [-34, 16, 8, 8, accent], [-20, 17, 6, 6, monumentRed],
    [36, 14, 6, 9, accent], [-8, -2, 6, 5, carnivalBlue], [35, -22, 6, 5, monumentRed],
  ] as const) {
    addBox(group, [w, 2.6, d], [x, PAD + 1.3, z], whiteStone);
    const cap = addCone(group, Math.max(w, d) * 0.74, 2.2, [x, PAD + 3.7, z], roof, 4);
    cap.rotation.y = Math.PI / 4;
  }
  // The paratrooper: a mast with a tilted umbrella of hanging seats.
  addCylinder(group, 0.5, 0.7, 9, [-33, PAD + 4.5, 3], silverPanel, 8);
  const umbrella = new THREE.Group();
  umbrella.position.set(-33, PAD + 9, 3);
  umbrella.rotation.x = 0.35;
  group.add(umbrella);
  for (let arm = 0; arm < 8; arm++) {
    const angle = (arm / 8) * Math.PI * 2;
    addBeam(umbrella, [0, 0, 0], [Math.sin(angle) * 6, 0.6, Math.cos(angle) * 6], 0.3, 0.3, silverPanel);
    addBox(umbrella, [1.2, 1.4, 1.2], [Math.sin(angle) * 6, -0.8, Math.cos(angle) * 6], arm % 2 ? accent : monumentRed);
  }
  solidBox(-33, 3, 6, 6, 11);
  for (const [x, z] of [[-38, -22], [8, 25], [38, 2]] as const) addLandmarkTree(group, x, z, 3.4, 4.6, landmarkLightCanopy);
  // The plot is solid fairground: keep generic blocks and park trees off it.
  for (let strip = 0; strip < 4; strip++) solidBox(-HX + (HX / 4) * (strip * 2 + 1), 0, HX / 4, HZ, 4.4);
  return { perchTarget, boundsCollider };
}
