import * as THREE from "three";
import type { BayStorey } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildAhsanManzil(ctx: LandmarkBuildContext) {
  const {
    roundArch, addBays, group, walls, archDark, pinkTrim, slab, pink, roofTerrace, anchor, frame, addBox, addLathe,
    domeProfile, addCylinder, addFinial, solid, stoneStep, recess, accent, brick, addPalm, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  // Ahsan Manzil, the Pink Palace: two arcaded storeys on a 1 m plinth,
  // corner pavilions rising above a balustraded roof, the grand stair from
  // the river lawn to the first floor, and the domed tower over the
  // entrance bay (finial at 27.1 m). Faces south to the Buriganga.
  const PALACE = 624025793;
  const ANDARMAHAL = 624025792;
  const archLow = roundArch(2.3, 3.5);
  const archLowTrim = roundArch(3, 4.1);
  const archHigh = roundArch(2.3, 4.3);
  const archHighTrim = roundArch(3, 4.9);
  const dress = (osmId: number, height: number, storeys: BayStorey[]) => {
    addBays(group, walls(osmId), {
      bay: 4.3,
      minEdge: 3.6,
      storeys,
      opening: archDark,
      surround: pinkTrim,
      pier: { width: 0.7, depth: 0.5, bottom: 0, top: height, material: pinkTrim },
    });
    slab(osmId, 0, 1.1, 1.014, pinkTrim);
    slab(osmId, height * 0.5, 0.55, 1.014, pinkTrim);
    slab(osmId, height - 0.5, 0.7, 1.024, pinkTrim);
    slab(osmId, height, 1.2, 1.004, pink);
    slab(osmId, height + 1.2, 0.22, 1.016, pinkTrim);
    slab(osmId, height + 1.42, 0.18, 0.95, roofTerrace);
  };
  const palace = anchor(PALACE);
  if (palace) {
    const H = palace.height;
    dress(PALACE, H, [
      { y: 1.7, opening: archLow, surround: archLowTrim },
      { y: H * 0.5 + 1.1, opening: archHigh, surround: archHighTrim },
    ]);
    const body = frame(PALACE, [0, 1]);
    if (body) {
      const { g, hx, hz } = body;
      // Corner pavilions: an attic above the roof line with a raised,
      // shaped centre on each outer face and a bud finial at every corner.
      for (const sideX of [-1, 1]) {
        for (const sideZ of [-1, 1]) {
          const px = sideX * (hx - 4.2);
          const pz = sideZ * (hz - 4.4);
          addBox(g, [8.6, 2.4, 8.6], [px, H + 2.4, pz], pink);
          addBox(g, [9.2, 0.4, 9.2], [px, H + 3.8, pz], pinkTrim);
          addBox(g, [8.2, 0.08, 8.2], [px, H + 4.04, pz], roofTerrace);
          addBox(g, [0.6, 1.5, 3.6], [px + sideX * 4.3, H + 4.75, pz], pinkTrim);
          addBox(g, [3.6, 1.5, 0.6], [px, H + 4.75, pz + sideZ * 4.3], pinkTrim);
          addLathe(g, domeProfile(0.55, 0.9, 0.2, 5), 6, [px + sideX * 4.3, H + 5.5, pz], pink);
          addLathe(g, domeProfile(0.55, 0.9, 0.2, 5), 6, [px, H + 5.5, pz + sideZ * 4.3], pink);
          for (const cx of [-1, 1]) {
            for (const cz of [-1, 1]) {
              addCylinder(g, 0.5, 0.6, 2.2, [px + cx * 4, H + 5.1, pz + cz * 4], pink, 8);
              addLathe(g, domeProfile(0.75, 1.3, 0.2, 6), 8, [px + cx * 4, H + 6.2, pz + cz * 4], pinkTrim);
            }
          }
        }
      }
      // Central tower over the entrance: a square base with corner
      // pinnacles, an arcaded round drum with paired columns, a balustrade,
      // then the tall ribbed "lotus-bud" dome.
      const tz = hz - 9;
      const towerBase = H + 1.2;
      addBox(g, [12, 1.2, 12], [0, towerBase + 0.6, tz], pink);
      addBox(g, [12.8, 0.4, 12.8], [0, towerBase + 1.4, tz], pinkTrim);
      const drumBase = towerBase + 1.6;
      addCylinder(g, 4.8, 4.8, 3.6, [0, drumBase + 1.8, tz], pink, 16);
      const drumArch = roundArch(1.5, 2.9);
      for (let bay = 0; bay < 8; bay++) {
        const angle = ((bay + 0.5) / 8) * Math.PI * 2;
        const pane = new THREE.Mesh(drumArch, archDark);
        pane.position.set(Math.sin(angle) * 4.86, drumBase + 0.35, tz + Math.cos(angle) * 4.86);
        pane.rotation.y = angle;
        g.add(pane);
        for (const pair of [-0.11, 0.11]) {
          const columnAngle = (bay / 8) * Math.PI * 2 + pair;
          addCylinder(g, 0.22, 0.24, 3.6, [Math.sin(columnAngle) * 5.2, drumBase + 1.8, tz + Math.cos(columnAngle) * 5.2], pinkTrim, 6);
        }
      }
      addCylinder(g, 5.7, 5.7, 0.5, [0, drumBase + 3.85, tz], pinkTrim, 16);
      addCylinder(g, 5.3, 5.3, 0.6, [0, drumBase + 4.4, tz], pink, 16);
      const domeBase = drumBase + 4.7;
      const domeShape = domeProfile(5.1, 5, 0.08, 12);
      addLathe(g, domeShape, 16, [0, domeBase, tz], pink);
      const ribProfile = domeShape.map(([radius, y]) => new THREE.Vector2(radius * 1.03 + 0.02, y * 1.01));
      for (let rib = 0; rib < 8; rib++) {
        const ribMesh = new THREE.Mesh(new THREE.LatheGeometry(ribProfile, 1, (rib / 8) * Math.PI * 2, 0.09), pinkTrim);
        ribMesh.position.set(0, domeBase, tz);
        g.add(ribMesh);
      }
      addFinial(g, [0, domeBase + 4.9, tz], 0.33);
      for (const cx of [-1, 1]) {
        for (const cz of [-1, 1]) {
          addCylinder(g, 0.4, 0.5, 3.2, [cx * 5.6, drumBase + 1.6, tz + cz * 5.6], pinkTrim, 6);
          addLathe(g, domeProfile(0.6, 1, 0.2, 5), 6, [cx * 5.6, drumBase + 3.2, tz + cz * 5.6], pink);
        }
      }
      g.updateMatrix();
      const towerSeat = new THREE.Vector3(0, 0, tz).applyMatrix4(g.matrix);
      solid(towerSeat.x, towerSeat.z, 5.5, domeBase + 3.2);
      perchTarget = [towerSeat.x, towerSeat.z];

      // Projecting entrance bay with a triple arch at the head of the
      // stair and a shaped pediment above the roof line.
      addBox(g, [13, H + 1.2, 3.2], [0, (H + 1.2) / 2, hz + 1.6], pink);
      addBox(g, [13.8, 0.6, 3.8], [0, H * 0.5 + 0.2, hz + 1.7], pinkTrim);
      addBox(g, [13.8, 0.7, 3.8], [0, H - 0.2, hz + 1.7], pinkTrim);
      addBox(g, [13.6, 0.24, 3.6], [0, H + 1.3, hz + 1.7], pinkTrim);
      addBox(g, [5, 1.8, 0.8], [0, H + 2.3, hz + 2.8], pinkTrim);
      addLathe(g, domeProfile(0.6, 1, 0.2, 5), 6, [0, H + 3.2, hz + 2.8], pink);
      const doorArch = roundArch(2.6, 5);
      const doorArchTrim = roundArch(3.4, 5.6);
      for (const offset of [-4.1, 0, 4.1]) {
        for (const [geometry, material, proud, lift] of [[doorArchTrim, pinkTrim, 3.34, -0.2], [doorArch, archDark, 3.46, 0]] as const) {
          const pane = new THREE.Mesh(geometry, material);
          pane.position.set(offset, H * 0.5 + 0.9 + lift, hz + proud);
          g.add(pane);
        }
      }
      for (const offset of [-6.2, -2.05, 2.05, 6.2]) addBox(g, [0.8, H + 1.2, 0.5], [offset, (H + 1.2) / 2, hz + 3.35], pinkTrim);
      // The grand stair: one broad flight of 26 steps from the lawn to the
      // first-floor portico, 13 m wide at the top flaring to 18 m, between
      // black iron balustrades with a gilded top rail.
      const landing = H * 0.5;
      const STEPS = 26;
      const run = 19;
      const stairStart = hz + 3.2;
      for (let step = 0; step < STEPS; step++) {
        const stepHeight = landing * (1 - step / STEPS);
        addBox(g, [13 + step * 0.19, stepHeight, run / STEPS + 0.04], [0, stepHeight / 2, stairStart + (step + 0.5) * (run / STEPS)], stoneStep);
      }
      const railLength = Math.hypot(run, landing, 2.4);
      for (const side of [-1, 1]) {
        const rail = new THREE.Group();
        rail.position.set(side * 7.75, landing / 2 + 0.55, stairStart + run / 2);
        rail.rotation.set(Math.atan2(landing, Math.hypot(run, 2.4)), side * Math.atan2(2.4, run), 0, "YXZ");
        g.add(rail);
        addBox(rail, [0.16, 1, railLength], [0, 0, 0], recess);
        addBox(rail, [0.24, 0.14, railLength], [0, 0.56, 0], accent);
        addBox(g, [1.2, 1.8, 1.2], [side * 9, 0.9, stairStart + run + 0.3], pinkTrim);
      }
      // Brick walks: the axis down to the river gate and a cross walk.
      addBox(g, [7, 0.18, 46], [0, 0.64, stairStart + run + 23], brick);
      addBox(g, [58, 0.18, 4], [0, 0.68, stairStart + run + 3], brick);
      // Coconut and palmyra palms on the river lawn and by the stair foot.
      for (const [px, pz, height, lean] of [
        [-11, hz + 9, 11, 0.12], [11.5, hz + 8, 10, -0.1], [-15, stairStart + run + 9, 12, 0.08],
        [15, stairStart + run + 10, 10.5, 0.1], [-24, stairStart + run + 4, 9.5, 0.14], [25, stairStart + run + 5, 11.5, 0.06],
        [-10, stairStart + run + 24, 12.5, 0.1], [10, stairStart + run + 30, 10, 0.12], [-27, stairStart + run + 22, 11, 0.1],
      ] as const) {
        addPalm(g, px, pz, height, lean, px * 0.3);
      }
      // Keep the river lawn in front of the stair free of generic blocks;
      // Old Dhaka is left to press in on the other three sides.
      g.updateMatrix();
      const lawnSeat = new THREE.Vector3(0, 0, hz + 40).applyMatrix4(g.matrix);
      clearSite(lawnSeat.x, lawnSeat.z, 34, 38);
    }
  }
  const andarmahal = anchor(ANDARMAHAL);
  if (andarmahal) {
    dress(ANDARMAHAL, andarmahal.height, [
      { y: 1.5, opening: roundArch(2, 2.9), surround: roundArch(2.6, 3.4) },
      { y: andarmahal.height * 0.5 + 1.1, opening: roundArch(2, 3.4), surround: roundArch(2.6, 3.9) },
    ]);
  }
  for (const osmId of [624025788, 624025789, 624025784]) {
    const wing = anchor(osmId);
    if (!wing) continue;
    slab(osmId, wing.height, 0.6, 1.02, pinkTrim);
    slab(osmId, wing.height + 0.6, 0.08, 0.93, roofTerrace);
  }
  return { perchTarget };
}
