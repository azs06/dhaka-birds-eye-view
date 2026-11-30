import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildTscRaju(ctx: LandmarkBuildContext) {
  const {
    frame, addBox, whiteStone, skyGlass, roofGrey, paleConcrete, anchor, solidBox, toLocal, addCylinder, group,
    concrete, lawn, stoneStep, addBeam, solid, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // TSC (Teacher-Student Centre) and the Raju Memorial Sculpture. The TSC
  // main block (OSM 655714604) is a long modernist slab of open galleries:
  // a grey concrete frame on a 4.5 m grid, thin white slab edges with a
  // pale blue spandrel band under each, white jali screens in some bays,
  // and a deep overhanging roof. The auditorium behind it has a low
  // barrel roof. Sixty metres north, on the TSC Mor roundabout, seven
  // linked figures stride on a grey granite drum (×1.4). Footprint mode:
  // local axes are world axes.
  boundsCollider = false;
  const MAIN = 655714604;
  const AUDITORIUM = 447734507;
  const GAME_ROOM = 507722586;
  const main = frame(MAIN, [-0.156, -0.988]);
  if (main) {
    const { g, hx, hz } = main;
    for (const y of [3.8, 7.4, 11]) {
      addBox(g, [hx * 2 + 1.2, 0.35, hz * 2 + 1.8], [0, y, 0], whiteStone);
      addBox(g, [hx * 2 + 0.5, 1, hz * 2 + 0.6], [0, y - 0.68, 0], skyGlass);
    }
    addBox(g, [hx * 2 + 2.4, 0.6, hz * 2 + 8], [0, 15.3, 0], roofGrey);
    const bays = Math.round((hx * 2) / 4.5);
    for (let bay = 0; bay <= bays; bay++) {
      const x = -hx + (bay * hx * 2) / bays;
      for (const face of [-1, 1]) addBox(g, [0.45, 15, 0.5], [x, 7.5, face * (hz + 0.35)], whiteStone);
    }
    for (const bay of [3, 4, 9, 10]) {
      const x = -hx + ((bay + 0.5) * hx * 2) / bays;
      for (const y of [5.6, 9.2]) addBox(g, [(hx * 2) / bays - 0.6, 2.2, 0.2], [x, y, hz + 0.18], paleConcrete);
    }
  }
  const hall = frame(AUDITORIUM, [0, -1]);
  if (hall) {
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(hall.hz, hall.hz, hall.hx * 2, 14, 1, false, 0, Math.PI), roofGrey);
    vault.rotation.z = Math.PI / 2;
    vault.scale.set(2.6 / hall.hz, 1, 1);
    vault.position.set(0, hall.height, 0);
    hall.g.add(vault);
  }
  for (const [id, top] of [[MAIN, 15.6], [AUDITORIUM, 12.6], [GAME_ROOM, 5]] as const) {
    const seat = anchor(id);
    if (seat) solidBox(seat.x, seat.z, seat.width / 2, seat.depth / 2, top);
  }
  // Raju Memorial on its kerbed lawn island.
  const [rx, rz] = toLocal(23.732649, 90.39568);
  addCylinder(group, 7.2, 7.4, 0.6, [rx, 0.25, rz], concrete, 24);
  addCylinder(group, 6.7, 6.7, 0.1, [rx, 0.58, rz], lawn, 24);
  addCylinder(group, 3.85, 4.9, 4.2, [rx, 2.7, rz], stoneStep, 12);
  addCylinder(group, 3.6, 3.9, 0.4, [rx, 5, rz], concrete, 12);
  const figures = new THREE.Group();
  figures.position.set(rx, 5.2, rz);
  figures.rotation.y = Math.PI;
  group.add(figures);
  for (let index = -3; index <= 3; index++) {
    const x = index * 1.2;
    const z = 1.1 * (1 - (index / 3.4) ** 2);
    const tall = 1 + ((index * 7 + 3) % 3) * 0.03;
    if (index === 0) {
      addCylinder(figures, 0.42, 0.68, 2.3 * tall, [x, 1.15 * tall, z], paleConcrete, 6);
    } else {
      // Striding legs, one forward and one back.
      for (const leg of [-1, 1]) {
        const limb = addBox(figures, [0.34, 2.3 * tall, 0.4], [x + leg * 0.2, 1.1 * tall, z + leg * 0.22], paleConcrete);
        limb.rotation.x = leg * 0.2;
      }
    }
    addBox(figures, [1.02, 1.55 * tall, 0.55], [x, 2.98 * tall, z], paleConcrete);
    addBox(figures, [1.2, 0.35, 0.6], [x, 3.65 * tall, z], paleConcrete);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 7, 5), paleConcrete);
    head.position.set(x, 4.12 * tall, z + 0.05);
    figures.add(head);
  }
  addBeam(figures, [-3.6, 3, 0.55], [0, 3, 1.4], 0.32, 0.32, paleConcrete, 0.3);
  addBeam(figures, [0, 3, 1.4], [3.6, 3, 0.55], 0.32, 0.32, paleConcrete, 0.3);
  solid(rx, rz, 4.9, 5.3);
  clearSite(rx, rz, 8, 8);
  // The head of the woman at the centre of the group (the figures face north).
  perchTarget = [rx, rz - 1.15];
  return { perchTarget, boundsCollider };
}
