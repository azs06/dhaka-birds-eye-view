import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildJamunaFuturePark(ctx: LandmarkBuildContext) {
  const {
    anchor, slab, copperDark, roofGrey, group, addBox, starBlue, silverPanel, roundArch, solid, toLocal, addCylinder,
    addCone, atriumGlass, solidBox, addBeam, monumentRed, carnivalBlue, accent, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Jamuna Future Park, Kuril: a 230 m block of light grey composite
  // panelling (OSM 586535435, seven retail floors) whose skyline is a
  // ring of taller square pavilions, each under a flat overhanging dark
  // "hat" roof over a shadowed bracket band, with tall blue glass panels
  // and slot windows. The west front onto Pragati Sarani has the big
  // pavilion with the round-arched blue glass window, and blue glass
  // blocks at its north end; an octagonal glass skylight crowns the
  // atrium. The outdoor rides stand on the forecourt to the south-west,
  // clear of the JW Marriott. Footprint mode: local axes are world axes.
  const MALL = 586535435;
  const mall = anchor(MALL);
  if (mall) {
    boundsCollider = false;
    const H = mall.height;
    slab(MALL, H - 1.6, 1.5, 1.004, copperDark);
    slab(MALL, H - 0.1, 0.8, 1.012, roofGrey);
    // Pavilions: group-local centre, outward facing, width, height, type
    // (from the OSM outline, inset so their faces are flush with it).
    const pavilions: Array<[number, number, number, number, number, "main" | "blue" | "pav"]> = [
      [-100.9, -10.4, -1.392, 46, 44, "main"], [-109.4, -56.7, -1.813, 30, 46, "blue"], [-78, 78, -1.154, 32, 42, "pav"],
      [-49.5, 106.4, 0.235, 32, 42, "pav"], [4.2, 94.5, 0.235, 30, 40, "pav"], [69.9, 78.1, 0.227, 32, 42, "pav"],
      [114.8, 68.7, 0.227, 30, 42, "pav"], [103.1, 31.8, 1.776, 32, 40, "pav"], [77.7, -80.8, 1.821, 30, 42, "pav"],
      [44, -101.9, -2.904, 32, 42, "pav"], [-45.3, -80.3, -2.904, 32, 40, "pav"],
    ];
    // The table is in metres from the footprint's bounds centre (the
    // anchor), which sits about 35 m E and 25 m N of the OSM centroid.
    for (const [px, pz, facing, w, h, type] of pavilions) {
      const holder = new THREE.Group();
      holder.position.set(mall.x + px, 0, mall.z + pz);
      holder.rotation.y = facing;
      group.add(holder);
      addBox(holder, [w, h, w], [0, h / 2, 0], type === "blue" ? starBlue : silverPanel);
      addBox(holder, [w + 0.5, 1.5, w + 0.5], [0, h - 0.9, 0], copperDark);
      addBox(holder, [w + 4.6, 0.8, w + 4.6], [0, h + 0.3, 0], copperDark);
      if (type === "main") {
        const arch = new THREE.Mesh(roundArch(w * 0.62, h * 0.8), starBlue);
        arch.position.set(0, 2, w / 2 + 0.15);
        holder.add(arch);
      } else if (type === "pav") {
        addBox(holder, [w * 0.5, h * 0.62, 0.4], [0, h * 0.5, w / 2 + 0.1], starBlue);
      }
      if (type !== "blue") {
        for (const side of [-1, 1]) {
          addBox(holder, [0.9, h * 0.52, 0.3], [side * w * 0.4, h * 0.5, w / 2 + 0.1], starBlue);
          addBox(holder, [0.3, h * 0.52, 0.9], [side * (w / 2 + 0.1), h * 0.5, 0], starBlue);
        }
      }
      solid(mall.x + px, mall.z + pz, w * 0.5, h + 0.7);
    }
    // Rooftop: the octagonal atrium skylight over the mass centroid, and plant.
    const [skyX, skyZ] = toLocal(23.813286, 90.42379);
    addCylinder(group, 17.5, 17.5, 1.4, [skyX, H + 1.2, skyZ], roofGrey, 8);
    addCone(group, 16.5, 4.5, [skyX, H + 4.15, skyZ], atriumGlass, 8);
    for (const [rx, rz, w, d] of [[40, -40, 14, 9], [-40, 50, 12, 10], [70, 40, 10, 14], [-20, -70, 16, 8], [20, 70, 12, 8]] as const) {
      addBox(group, [w, 3, d], [mall.x + rx, H + 2.2, mall.z + rz], roofGrey);
    }
    // Collision: three strips over the irregular mass, below the pavilions.
    solidBox(mall.x - 5, mall.z, 110, 78, H + 0.7);
    solidBox(mall.x + 20, mall.z - 95, 60, 17, H + 0.7);
    solidBox(mall.x + 25, mall.z + 95, 65, 17, H + 0.7);
    solidBox(mall.x + 111, mall.z + 30, 7, 50, H + 0.7);
    perchTarget = [mall.x - 100.9, mall.z - 10.4];
    // The rides on the south-west forecourt: a red coaster on blue
    // trestles, a red pendulum ride and a red drop tower.
    const rides = new THREE.Group();
    rides.position.set(mall.x - 205, 0, mall.z + 82);
    group.add(rides);
    addBox(rides, [112, 0.12, 100], [0, 0.06, 0], roofGrey).castShadow = false;
    const SEGMENTS = 28;
    const trackPoint = (index: number): [number, number, number] => {
      const angle = (index / SEGMENTS) * Math.PI * 2;
      return [Math.cos(angle) * 34, 9 + 6 * Math.sin(angle * 2) + 3 * Math.cos(angle), Math.sin(angle) * 14 - 14];
    };
    for (let index = 0; index < SEGMENTS; index++) {
      const a = trackPoint(index);
      const b = trackPoint(index + 1);
      addBeam(rides, a, b, 1.8, 0.5, monumentRed, 0.4);
      if (index % 2 === 0) addBox(rides, [0.6, a[1], 0.6], [a[0], a[1] / 2, a[2]], carnivalBlue);
    }
    for (const side of [-1, 1]) {
      addBeam(rides, [side * 7, 0, 22], [0, 24, 22], 0.9, 0.9, monumentRed);
      addBeam(rides, [side * 7, 0, 28], [0, 24, 28], 0.9, 0.9, monumentRed);
    }
    addBeam(rides, [0, 24, 25], [9, 8, 25], 1.2, 1.2, accent);
    addCylinder(rides, 3.4, 3.4, 1.4, [9.6, 7.2, 25], carnivalBlue, 10);
    addBox(rides, [2.6, 32, 2.6], [32, 16, 26], monumentRed);
    addCylinder(rides, 2.6, 2.6, 2.2, [32, 21, 26], accent, 8);
    solid(mall.x - 205, mall.z + 68, 34, 17);
    solid(mall.x - 205 + 32, mall.z + 82 + 26, 2, 32);
    clearSite(mall.x - 205, mall.z + 82, 56, 50);
  }
  return { perchTarget, boundsCollider };
}
