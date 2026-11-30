import * as THREE from "three";
import { pointInPolygon } from "../../../lib/math";
import type { MapPoint } from "../../types";
import type { LandmarkBuildContext } from "../context";

export function buildScienceMuseum(ctx: LandmarkBuildContext) {
  const {
    anchor, partOutline, frame, slab, whiteStone, roofGrey, addBays, group, walls, rectPane, ribbonGlass, addBox,
    tealArch, terracotta, addCylinder, addLathe, domeProfile, silverPanel, addCone, lawn, accent, addPalm, solid,
    solidBox, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // National Museum of Science and Technology, Agargaon: long, plain
  // 1980s concrete exhibition halls on OSM's real outline (way 370071885),
  // repainted deep teal with white aluminium trim, and a taller five-storey
  // admin block over the flat entrance portico. On the front lawn an F-6
  // fighter stands on a plinth beside a ring of solar-system planets.
  const HALLS = 370071885;
  const halls = anchor(HALLS);
  const local = partOutline(HALLS);
  // Local +Z of the frame is the long (114 m) axis, toward the ESE front.
  const deck = frame(HALLS, [0.259, 0.966]);
  if (halls && local && deck) {
    const ring = local.map(([x, z]) => [x + halls.x, z + halls.z] as MapPoint);
    const g = deck.g;
    const turn = g.rotation.y;
    const toGroup = (lx: number, lz: number): [number, number] => [
      g.position.x + lx * Math.cos(turn) + lz * Math.sin(turn),
      g.position.z - lx * Math.sin(turn) + lz * Math.cos(turn),
    ];
    const HALL_TOP = halls.height;
    // White trim: a plinth course, a band at the upper floor, the parapet.
    slab(HALLS, 0, 0.9, 1.01, whiteStone);
    slab(HALLS, 6.6, 0.5, 1.012, whiteStone);
    slab(HALLS, HALL_TOP, 1.1, 1.012, whiteStone);
    slab(HALLS, HALL_TOP + 1.1, 0.08, 0.97, roofGrey);
    // Narrow punched windows in rows along the long walls.
    addBays(group, walls(HALLS), {
      bay: 6.5, minEdge: 9, margin: 2,
      storeys: [{ y: 2.4, opening: rectPane(1.6, 2.4) }, { y: 8.2, opening: rectPane(1.6, 1.8) }],
      opening: ribbonGlass,
    });
    // The five-storey admin block, teal with white floor bands.
    const ADMIN_TOP = 21;
    addBox(g, [21, ADMIN_TOP, 14], [0, ADMIN_TOP / 2, 11], tealArch);
    addBox(g, [21.8, 1.2, 14.8], [0, ADMIN_TOP + 0.6, 11], whiteStone);
    for (const y of [HALL_TOP + 4.2, HALL_TOP + 8.4]) addBox(g, [21.4, 0.35, 14.4], [0, y, 11], whiteStone);
    for (let floor = 0; floor < 3; floor++) {
      for (const lx of [-7.5, -4.5, -1.5, 1.5, 4.5, 7.5]) {
        const pane = new THREE.Mesh(rectPane(1.5, 1.6), ribbonGlass);
        pane.position.set(lx, HALL_TOP + 2 + floor * 3, 18.08);
        g.add(pane);
      }
    }
    // Amber sign band, then the flat portico canopy on four columns.
    addBox(g, [14, 1.8, 0.3], [0, HALL_TOP + 0.4, 18.1], terracotta);
    addBox(g, [14, 0.6, 9], [0, 5.4, 22.5], whiteStone);
    for (const lx of [-6, 6]) for (const lz of [20, 26]) addCylinder(g, 0.35, 0.35, 5.1, [lx, 2.55, lz], whiteStone, 8);
    // A small observatory dome on the admin roof.
    addCylinder(g, 2.6, 2.6, 1.6, [5, ADMIN_TOP + 2, 9], whiteStone, 14);
    addLathe(g, domeProfile(2.6, 2.4, 0, 6), 14, [5, ADMIN_TOP + 2.8, 9], silverPanel);
    // F-6 fighter on its plinth.
    const jet = new THREE.Group();
    jet.position.set(-20, 0, 73);
    jet.rotation.y = 0.6;
    g.add(jet);
    addBox(jet, [3, 2.2, 3], [0, 1.1, 0], whiteStone);
    const fuselage = addCylinder(jet, 0.55, 0.8, 12.5, [0, 3.4, 0], silverPanel, 8);
    fuselage.rotation.x = Math.PI / 2;
    addCone(jet, 0.55, 1.6, [0, 3.4, 7.05], silverPanel, 8).rotation.x = Math.PI / 2;
    for (const side of [-1, 1]) {
      const wing = addBox(jet, [4.4, 0.18, 2.8], [side * 2.6, 3.2, -0.6], silverPanel);
      wing.rotation.y = side * 0.5;
      const tailplane = addBox(jet, [1.8, 0.14, 1.3], [side * 1.2, 3.5, -5.5], silverPanel);
      tailplane.rotation.y = side * 0.45;
    }
    const fin = addBox(jet, [0.16, 2.4, 2], [0, 4.8, -5.2], silverPanel);
    fin.rotation.x = -0.35;
    // The solar-system garden: the sun and its planets in a ring.
    addBox(g, [26, 0.12, 26], [16, 0.06, 66], lawn);
    addCylinder(g, 1.4, 1.4, 0.4, [16, 0.32, 66], whiteStone, 12);
    const sun = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), accent);
    sun.position.set(16, 2.1, 66);
    g.add(sun);
    const planetMats = [silverPanel, terracotta, whiteStone, terracotta, accent, silverPanel, whiteStone, tealArch];
    planetMats.forEach((mat, index) => {
      const angle = index * 0.8;
      const radius = 3.6 + index * 1.05;
      const size = [0.35, 0.55, 0.6, 0.45, 1.1, 0.95, 0.75, 0.7][index];
      const planet = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), mat);
      planet.position.set(16 + Math.sin(angle) * radius, 0.9 + size, 66 + Math.cos(angle) * radius);
      g.add(planet);
    });
    // Flagpoles along the entrance drive, and palms on the lawn.
    const flagMats = [terracotta, accent, whiteStone, terracotta, accent, whiteStone];
    for (let index = 0; index < 6; index++) {
      addCylinder(g, 0.08, 0.1, 7, [-6 - index * 4.5, 3.5, 44], whiteStone, 5);
      addBox(g, [0.06, 1.1, 1.6], [-6 - index * 4.5, 6.3, 44.8], flagMats[index]);
    }
    for (const [lx, lz] of [[-36, 50], [-28, 58], [34, 52], [38, 74], [-40, 70]] as const) addPalm(g, lx, lz, 9, 0.06, lx);
    // Collision follows the real outline rather than its diagonal bounds.
    boundsCollider = false;
    for (let lx = -deck.hx + 5; lx < deck.hx; lx += 10) {
      for (let lz = -deck.hz + 5; lz < deck.hz; lz += 10) {
        const [x, z] = toGroup(lx, lz);
        if (pointInPolygon(x, z, ring)) solid(x, z, 5.4, HALL_TOP + 1.1);
      }
    }
    const [adminX, adminZ] = toGroup(0, 11);
    solidBox(adminX, adminZ, 10, 10, ADMIN_TOP + 1.2);
    perchTarget = [adminX - 3, adminZ + 2];
    // Keep the front lawn and drive open.
    const [lawnX, lawnZ] = toGroup(0, 66);
    clearSite(lawnX, lawnZ, 46, 46);
  }
  return { perchTarget, boundsCollider };
}
