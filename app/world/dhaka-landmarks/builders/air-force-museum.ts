import * as THREE from "three";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildAirForceMuseum(ctx: LandmarkBuildContext) {
  const {
    addCylinder, group, addBox, plazaBrick, clearSite, landmarkCanopy, monumentRed, addSweptBox, whiteStone, roofGrey,
    starTile, addLathe, recess, silverPanel, solidBox, solid, addCone, accent,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Bangladesh Air Force Museum, Agargaon (OSM way 462486324): a 688 m
  // lawn strip (long axis 165°, local X) beside Begum Rokeya Sarani, with
  // static aircraft on low brick-edged beds either side of a brick path.
  // The An-24 "Balaka" transport and a dark-green Mi-8 lead; yellow
  // trainers with red noses (Fouga Magister, CJ-6) and silver jets (FT-7,
  // F-86 Sabre on angled white plinths, F-6, F-7) follow, and the white
  // "BAF Nokkhotro" shuttle replica stands by the dark-red brick gate.
  // The lawn and its trees are a DHAKA_PARKS row. Local +Z faces WSW
  // (255°) toward the road; +X runs SSE.
  boundsCollider = false;
  // Flat parts: a plan polygon (x, z) extruded up by `thick`.
  const flatPoly = (parent: THREE.Object3D, points: Array<[number, number]>, y: number, thick: number, material: THREE.Material) => {
    const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([px, pz]) => new THREE.Vector2(px, -pz))), { depth: thick, bevelEnabled: false, curveSegments: 1 });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    parent.add(mesh);
    return mesh;
  };
  // A fin: an outline in (z, y) given thickness across x.
  const finPoly = (parent: THREE.Object3D, points: Array<[number, number]>, thick: number, material: THREE.Material) => {
    const geometry = new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([pz, py]) => new THREE.Vector2(pz, py))), { depth: thick, bevelEnabled: false, curveSegments: 1 });
    geometry.rotateY(-Math.PI / 2);
    geometry.translate(thick / 2, 0, 0);
    const mesh = new THREE.Mesh(geometry, material);
    parent.add(mesh);
    return mesh;
  };
  // A body of revolution along local Z (nose toward +Z).
  const tube = (parent: THREE.Object3D, rFront: number, rBack: number, length: number, y: number, z: number, material: THREE.Material, segments = 8) => {
    const mesh = addCylinder(parent, rFront, rBack, length, [0, y, z], material, segments);
    mesh.rotation.x = Math.PI / 2;
    return mesh;
  };
  const mirror = (points: Array<[number, number]>) => [...points, ...points.filter(([px]) => px !== 0).reverse().map(([px, pz]) => [-px, pz] as [number, number])];
  const aircraft = (x: number, z: number, yaw: number, lift = 0) => {
    const holder = new THREE.Group();
    holder.position.set(x, lift, z);
    holder.rotation.y = yaw;
    group.add(holder);
    return holder;
  };
  // A brick-edged display bed under each exhibit, kept free of park trees.
  const bed = (x: number, z: number, half: number) => {
    for (const [bx, bz, w, d] of [[0, half, half * 2 + 0.4, 0.4], [0, -half, half * 2 + 0.4, 0.4], [half, 0, 0.4, half * 2], [-half, 0, 0.4, half * 2]] as const) {
      addBox(group, [w, 0.4, d], [x + bx, 0.2, z + bz], plazaBrick);
    }
    clearSite(x, z, half + 2, half + 2);
  };
  const roundel = (parent: THREE.Object3D, x: number, y: number, z: number, radius: number) => {
    for (const side of [-1, 1]) {
      const ring = addCylinder(parent, radius, radius, 0.06, [x * side, y, z], landmarkCanopy, 10);
      ring.rotation.z = Math.PI / 2;
      const dot = addCylinder(parent, radius * 0.6, radius * 0.6, 0.06, [(x + 0.04) * side, y, z], monumentRed, 10);
      dot.rotation.z = Math.PI / 2;
    }
  };

  // The brick path down the lawn (it skirts the pond in the middle, OSM
  // 583653806, drawn from map data), and the red pipe railing round the site.
  addSweptBox(group, [[-420, 0.14, 12], [-60, 0.14, 12], [-32, 0.14, -38], [70, 0.14, -38], [110, 0.14, -20], [235, 0.14, -40]], 1.6, 0.14, plazaBrick);
  const site: Array<[number, number]> = [[-433, 71], [80, 68], [88, 60], [102, 42], [118, 21], [133, 11], [168, 6], [252, 9], [254, -100], [-332, -94], [-429, -93]];
  addSweptBox(group, [...site, site[0]].map(([sx, sz]) => [sx, 1.1, sz] as QuadPoint), 0.07, 1.1, monumentRed);

  // An-24 "Balaka" 0001, broadside to the road.
  const AN_X = -75;
  const AN_Z = -30;
  bed(AN_X, AN_Z, 15.5);
  const an = aircraft(AN_X, AN_Z, Math.PI / 2);
  tube(an, 1.45, 1.45, 17, 2.6, 0.5, whiteStone);
  addBox(an, [2.6, 1.0, 17], [0, 1.65, 0.5], roofGrey);
  tube(an, 0.7, 1.45, 2.0, 2.5, 10.0, starTile);
  addLathe(an, [[0.7, 0], [0.45, 0.35], [0.01, 0.5]], 8, [0, 2.5, 11.0], starTile).rotation.x = Math.PI / 2;
  tube(an, 1.45, 0.45, 5.4, 2.95, -10.7, whiteStone);
  addBox(an, [1.6, 0.5, 1.6], [0, 3.85, 8.3], recess);
  flatPoly(an, mirror([[0, 2.0], [3, 2.0], [14.5, 1.1], [14.5, -0.4], [3, -0.9]]), 3.95, 0.35, whiteStone);
  for (const side of [-1, 1]) {
    const nacelle = tube(an, 0.62, 0.55, 6, 3.4, 1.2, silverPanel);
    nacelle.position.x = side * 4.3;
    for (const blade of [0, 1]) {
      const prop = addBox(an, [3.8, 0.24, 0.12], [side * 4.3, 3.4, 4.3], recess);
      prop.rotation.z = blade * (Math.PI / 2) + 0.4;
    }
    addBox(an, [0.4, 2.2, 0.4], [side * 4.3, 1.1, 1.5], recess);
  }
  addBox(an, [0.4, 1.4, 0.4], [0, 0.7, 8], recess);
  finPoly(an, [[-9.2, 3.4], [-13.4, 3.4], [-13.6, 8.3], [-12.3, 8.3]], 0.32, whiteStone);
  flatPoly(an, mirror([[0, -10.6], [5.1, -11.8], [5.1, -12.9], [0, -13.2]]), 3.5, 0.22, whiteStone);
  roundel(an, 1.46, 2.7, -5.5, 0.85);
  addBox(an, [0.36, 1.0, 1.6], [0, 7.0, -12.9], landmarkCanopy);
  solidBox(AN_X, AN_Z, 12.5, 1.6, 4.3);
  solidBox(AN_X + 1.5, AN_Z, 1.4, 14.5, 4.4);
  solid(AN_X - 12.6, AN_Z, 1.3, 8.4);
  perchTarget = [AN_X - 12.9, AN_Z];

  // The dark-green Mi-8 helicopter beside it.
  const MI_X = -112;
  const MI_Z = -30;
  bed(MI_X, MI_Z, 10.5);
  const mi = aircraft(MI_X, MI_Z, Math.PI / 2);
  tube(mi, 1.0, 1.3, 10.5, 2.3, 0.5, landmarkCanopy);
  tube(mi, 0.4, 1.0, 2.2, 2.1, 6.85, landmarkCanopy);
  addBox(mi, [1.7, 0.9, 4.5], [0, 3.7, 1.5], landmarkCanopy);
  tube(mi, 0.55, 0.25, 8, 2.9, -8.6, landmarkCanopy, 6);
  finPoly(mi, [[-11.6, 2.8], [-12.9, 2.8], [-13.3, 5.4], [-12.4, 5.4]], 0.22, landmarkCanopy);
  addCylinder(mi, 0.25, 0.25, 0.8, [0, 4.5, 1.2], recess, 6);
  for (let blade = 0; blade < 5; blade++) {
    const angle = (blade / 5) * Math.PI * 2;
    const rotor = addBox(mi, [0.55, 0.12, 10.5], [Math.sin(angle) * 5.25, 4.95, 1.2 + Math.cos(angle) * 5.25], recess);
    rotor.rotation.y = angle;
  }
  addBox(mi, [2.8, 0.25, 0.12], [0.2, 4.3, -12.6], recess);
  roundel(mi, 1.25, 2.4, -2.8, 0.6);
  solidBox(MI_X, MI_Z, 9, 1.6, 5);

  // A jet: fuselage, nose cone, wing and tailplane outlines, swept fin.
  const jet = (
    holder: THREE.Object3D, body: THREE.Material, length: number, radius: number, y: number,
    wing: Array<[number, number]>, tail: Array<[number, number]>, fin: Array<[number, number]>, finTip: THREE.Material,
  ) => {
    tube(holder, radius * 0.8, radius, length, y, 0, body);
    const cone = addCone(holder, radius * 0.8, length * 0.16, [0, y, length / 2 + length * 0.08], body, 8);
    cone.rotation.x = Math.PI / 2;
    addBox(holder, [radius * 1.1, radius * 0.8, length * 0.22], [0, y + radius * 0.8, length * 0.2], recess);
    flatPoly(holder, mirror(wing), y - radius * 0.45, 0.16, body);
    flatPoly(holder, mirror(tail), y + 0.05, 0.12, body);
    finPoly(holder, fin, 0.16, body);
    const [tipZ, tipY] = fin[2];
    addBox(holder, [0.2, 0.7, 1.2], [0, tipY - 0.3, tipZ + 0.2], finTip);
    roundel(holder, radius * 0.98, y + 0.1, -length * 0.25, radius * 0.6);
  };
  // FT-7 two-seater "036": delta wing.
  bed(-82, 32, 8.5);
  const ft7 = aircraft(-82, 32, -Math.PI / 2 + 0.35);
  jet(ft7, silverPanel, 13, 0.62, 1.8,
    [[0, 1.5], [3.6, -3.8], [3.6, -4.4], [0, -4.4]], [[0, -5.2], [1.9, -6.4], [1.9, -6.8], [0, -6.6]],
    [[-3.6, 2.2], [-6.6, 2.2], [-6.9, 4.8], [-5.8, 4.8]], landmarkCanopy);
  solid(-82, 32, 3, 5);
  // F-86 Sabre "JB-255": swept wing, raised on angled white plinths.
  const SABRE_X = -150;
  const SABRE_Z = -12;
  bed(SABRE_X, SABRE_Z, 8.5);
  const sabre = aircraft(SABRE_X, SABRE_Z, Math.PI / 2 + 0.5, 1.6);
  jet(sabre, silverPanel, 11, 0.72, 1.4,
    [[0, 1.4], [5.6, -1.6], [5.6, -2.5], [0, -1.2]], [[0, -4.0], [2.2, -5.2], [2.2, -5.7], [0, -5.2]],
    [[-3.2, 1.8], [-5.6, 1.8], [-6.0, 4.1], [-5.0, 4.1]], silverPanel);
  for (const [px, pz, lean] of [[0, 3.2, 0.5], [2.2, -1, -0.45], [-2.2, -1, -0.45]] as const) {
    const plinth = addBox(sabre, [0.9, 2.8, 1.6], [px, -0.4, pz], whiteStone);
    plinth.rotation.x = lean;
  }
  addBox(group, [3.6, 0.5, 3.6], [SABRE_X, 0.25, SABRE_Z], plazaBrick);
  solid(SABRE_X, SABRE_Z, 3, 6.2);
  // An F-6 (MiG-19 type), swept wing with the green and white fin.
  bed(-182, 30, 8.5);
  const f6 = aircraft(-182, 30, -Math.PI / 2 - 0.25);
  jet(f6, silverPanel, 12.5, 0.7, 1.7,
    [[0, 1.6], [4.6, -2.6], [4.6, -3.4], [0, -1.6]], [[0, -4.5], [2.3, -5.9], [2.3, -6.4], [0, -6.0]],
    [[-3.4, 2.2], [-6.0, 2.2], [-6.6, 4.9], [-5.4, 4.9]], landmarkCanopy);
  solid(-182, 30, 3, 5);
  // An F-7 (MiG-21 type) delta.
  bed(-236, -12, 8.5);
  const f7 = aircraft(-236, -12, Math.PI / 2 - 0.3);
  jet(f7, silverPanel, 13.5, 0.62, 1.8,
    [[0, 1.2], [3.6, -4.0], [3.6, -4.6], [0, -4.6]], [[0, -5.4], [1.9, -6.6], [1.9, -7.0], [0, -6.8]],
    [[-3.8, 2.2], [-6.9, 2.2], [-7.2, 4.9], [-6.1, 4.9]], landmarkCanopy);
  solid(-236, -12, 3, 5);

  // Yellow-orange trainers with red noses and wingtips.
  const trainer = (holder: THREE.Object3D, vTail: boolean) => {
    tube(holder, 0.55, 0.62, 8.2, 1.6, 0, accent);
    tube(holder, 0.2, 0.55, 1.6, 1.6, 4.9, monumentRed);
    addBox(holder, [0.8, 0.6, 2.8], [0, 2.25, 1.4], recess);
    flatPoly(holder, mirror([[0, 1.6], [5.0, 1.1], [5.0, -0.2], [0, -0.6]]), 1.1, 0.16, accent);
    for (const side of [-1, 1]) addBox(holder, [0.5, 0.2, 1.4], [side * 5.3, 1.18, 0.45], monumentRed);
    if (vTail) {
      for (const side of [-1, 1]) {
        const fin = finPoly(holder, [[-3.4, 0], [-4.7, 0], [-5.2, 2.5], [-4.4, 2.5]], 0.14, accent);
        fin.rotation.z = side * 0.6;
        fin.position.y = 1.75;
      }
    } else {
      finPoly(holder, [[-3.4, 1.8], [-4.6, 1.8], [-4.8, 3.5], [-4.1, 3.5]], 0.14, accent);
      flatPoly(holder, mirror([[0, -3.5], [2.0, -3.8], [2.0, -4.5], [0, -4.6]]), 1.7, 0.12, accent);
      for (const blade of [0, 1]) {
        const prop = addBox(holder, [2.2, 0.18, 0.08], [0, 1.6, 5.75], recess);
        prop.rotation.z = blade * (Math.PI / 2) + 0.3;
      }
    }
  };
  bed(102, 30, 7);
  trainer(aircraft(102, 30, -2.4), true);
  solid(102, 30, 2.5, 4.4);
  bed(140, -55, 7);
  trainer(aircraft(140, -55, 2.6), false);
  solid(140, -55, 2.5, 3.8);

  // The "BAF Nokkhotro" shuttle replica on its round red-tile plinth.
  const SHX = 85;
  const SHZ = 40;
  addCylinder(group, 3.1, 3.1, 1.0, [SHX, 0.5, SHZ], monumentRed, 14);
  addBox(group, [2.8, 1.2, 2.2], [SHX, 1.6, SHZ], recess);
  addCylinder(group, 0.9, 0.9, 7.6, [SHX, 2.2 + 3.8, SHZ - 0.6], whiteStone, 10);
  addCone(group, 0.9, 1.6, [SHX, 2.2 + 7.6 + 0.8, SHZ - 0.6], monumentRed, 10);
  for (const side of [-1, 1]) {
    addCylinder(group, 0.5, 0.5, 6.4, [SHX + side * 1.45, 2.2 + 3.2, SHZ - 0.6], whiteStone, 8);
    addCone(group, 0.5, 1.2, [SHX + side * 1.45, 2.2 + 6.4 + 0.6, SHZ - 0.6], monumentRed, 8);
    for (const band of [1.2, 3.6, 4.8]) addCylinder(group, 0.53, 0.53, 0.22, [SHX + side * 1.45, 2.2 + band, SHZ - 0.6], recess, 8);
    addCone(group, 0.45, 0.8, [SHX + side * 0.5, 2.2, SHZ + 0.5], monumentRed, 6);
  }
  addCylinder(group, 0.62, 0.62, 5.6, [SHX, 2.4 + 2.8, SHZ + 0.55], whiteStone, 8);
  addCone(group, 0.62, 1.3, [SHX, 2.4 + 5.6 + 0.65, SHZ + 0.55], whiteStone, 8);
  const orbiterWing = new THREE.Shape([new THREE.Vector2(-2.6, 0), new THREE.Vector2(2.6, 0), new THREE.Vector2(0.4, 4.6), new THREE.Vector2(-0.4, 4.6)]);
  const wingGeometry = new THREE.ExtrudeGeometry(orbiterWing, { depth: 0.24, bevelEnabled: false, curveSegments: 1 });
  const wingMesh = new THREE.Mesh(wingGeometry, whiteStone);
  wingMesh.position.set(SHX, 2.4, SHZ + 0.45);
  group.add(wingMesh);
  addBox(group, [0.2, 1.8, 1.3], [SHX, 2.4 + 0.9, SHZ + 1.6], whiteStone);
  solid(SHX, SHZ, 3.1, 11.4);
  clearSite(SHX, SHZ, 6, 6);

  // The dark-red brick main gate at the south-west entry, the BAF eagle
  // on its left pylon, and relief walls either side.
  const GX = 72;
  const GZ = 67;
  for (const side of [-1, 1]) {
    addBox(group, [2.4, 9.2, 2.4], [GX + side * 7.2, 4.6, GZ], plazaBrick);
    addBox(group, [9, 2.6, 0.7], [GX + side * 13.6, 1.3, GZ], plazaBrick);
  }
  addBox(group, [16.8, 2.4, 2.4], [GX, 8.0, GZ], plazaBrick);
  addBox(group, [14, 0.12, 0.12], [GX, 9.6, GZ - 0.6], silverPanel);
  addBox(group, [14, 0.12, 0.12], [GX, 10.2, GZ - 0.6], silverPanel);
  // The eagle sits on the pylon to the left of a visitor facing the gate.
  const EX = GX - 7.2;
  addBox(group, [0.7, 1.2, 0.8], [EX, 9.8, GZ], recess);
  for (const side of [-1, 1]) {
    const wing = addBox(group, [1.8, 0.2, 0.7], [EX + side * 1.0, 10.5, GZ], recess);
    wing.rotation.z = side * 0.6;
  }
  solidBox(GX, GZ, 9, 1.4, 9.2);
  clearSite(GX, GZ - 8, 10, 8);
  return { perchTarget, boundsCollider };
}
