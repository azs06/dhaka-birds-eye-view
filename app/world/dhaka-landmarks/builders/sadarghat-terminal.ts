import * as THREE from "three";
import {
  buildArchedCanopyGeometry,
  buildGunwaleCapGeometry,
  buildLoftedDeckGeometry,
  buildLoftedHullGeometry,
  NOUKA_HULL_STATIONS,
  type HullStation,
} from "../../boats";
import type { LandmarkBuildContext } from "../context";

function addMesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Builds a rounded-bow curved deck profile (slab + skirt) from `from` (bow end)
 * to `to` (stern end) so Sadarghat launch superstructures wrap smoothly around
 * the bow instead of terminating as flat rectangular blocks.
 */
function buildLaunchDeckShell(
  halfWidth: number,
  from: number,
  to: number,
  bottomY: number,
  topY: number,
  bowCurve = 7.5,
  sternTaper = 0.86,
) {
  const bowEnd = Math.min(to - 4, from + bowCurve);
  const sternStart = Math.max(bowEnd + 2, to - 6);
  const stations: HullStation[] = [
    { z: from, halfBeam: halfWidth * 0.24, keelY: bottomY, chineY: (bottomY + topY) * 0.5, sheerY: topY, fullness: 0.92 },
    { z: from + bowCurve * 0.28, halfBeam: halfWidth * 0.68, keelY: bottomY, chineY: (bottomY + topY) * 0.5, sheerY: topY, fullness: 0.95 },
    { z: from + bowCurve * 0.65, halfBeam: halfWidth * 0.92, keelY: bottomY, chineY: (bottomY + topY) * 0.5, sheerY: topY, fullness: 0.96 },
    { z: bowEnd, halfBeam: halfWidth, keelY: bottomY, chineY: (bottomY + topY) * 0.5, sheerY: topY, fullness: 0.98 },
    { z: sternStart, halfBeam: halfWidth, keelY: bottomY, chineY: (bottomY + topY) * 0.5, sheerY: topY, fullness: 0.98 },
    { z: to, halfBeam: halfWidth * sternTaper, keelY: bottomY, chineY: (bottomY + topY) * 0.5, sheerY: topY, fullness: 0.94 },
  ];
  return {
    sides: buildLoftedHullGeometry(stations, { rings: 3, closeStern: true, closeBow: true }),
    top: buildLoftedDeckGeometry(
      stations.map((st) => ({ z: st.z, halfWidth: st.halfBeam, y: topY, crown: 0.06 })),
      4,
    ),
    stations,
  };
}

export function buildSadarghatTerminal(ctx: LandmarkBuildContext) {
  const {
    addBox, group, concrete, paleConcrete, whiteStone, archDark, ribbonGlass, sageConcrete,
    solidBox, recess, starTile, seatGreen, salmon, carnivalBlue, monumentRed, terracotta,
    accent, silverPanel, packedEarth, canopyBeige, addCylinder, solid, landmarkBark, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Sadarghat Launch Terminal on the Buriganga (OSM ferry terminal
  // 332507445): a concrete quay with steps down to the water, a modest
  // BIWTA terminal block, a line of rusty floating pontoons with long
  // grey-green shed roofs 25–30 m offshore, gangways out to them, and
  // the signature: big white three-deck passenger launches moored bow-in
  // side by side in two rows, with shaded colonnade decks, curved bows,
  // bridge wings, twin livery funnels and pale cyan, green, blue or salmon
  // sun decks, surrounded by traditional wooden nouka.
  // Local +Z faces the river (211°, square to the in-game bank, which
  // runs along local X about 15 m from the origin); +X is ESE.
  boundsCollider = false;
  const BANK = 15;
  const WATER = -0.42;

  // The quay apron, its edge and the steps down to the water.
  addBox(group, [420, 0.12, 12], [0, 0.06, BANK - 7], concrete).castShadow = false;
  for (let step = 0; step < 3; step++) {
    addBox(group, [420, 0.3, 1.6], [0, -0.12 - step * 0.18, BANK - 0.6 + step * 1.4], concrete);
  }

  // The terminal block: three storeys, dark window bands, a flat roof.
  addBox(group, [64, 12, 16], [10, 6, BANK - 30], whiteStone);
  for (const y of [3, 6.8, 10.4]) addBox(group, [62, 1.6, 0.12], [10, y, BANK - 21.94], archDark);
  addBox(group, [66, 0.6, 18], [10, 12.3, BANK - 30], concrete);
  addBox(group, [40, 0.4, 7], [10, 4.4, BANK - 18.6], sageConcrete);
  solidBox(10, BANK - 30, 32, 8, 12.6);

  // Floating pontoons, their shed roofs on posts, and the gangways.
  const PONTOON = BANK + 27;
  for (let index = 0; index < 10; index++) {
    const x = -198 + index * 44;
    addBox(group, [41, 1.2, 8], [x, WATER + 0.6, PONTOON], recess);
    addBox(group, [38, 0.25, 9], [x, 3.9, PONTOON], sageConcrete);
    for (const px of [-17, -8.5, 0, 8.5, 17]) {
      for (const pz of [-3.2, 3.2]) addBox(group, [0.25, 3.1, 0.25], [x + px, 2.3, PONTOON + pz], concrete);
    }
  }
  solidBox(0, PONTOON, 220, 4.5, 4.2);
  for (let x = -180; x <= 180; x += 60) {
    addBox(group, [3, 0.35, PONTOON - BANK - 2], [x, 0.75, (BANK + PONTOON) / 2 - 2], concrete);
    for (const side of [-1, 1]) {
      addBox(group, [0.12, 0.9, PONTOON - BANK - 2], [x + side * 1.45, 1.35, (BANK + PONTOON) / 2 - 2], recess);
    }
  }

  // Sculpted Buriganga passenger launch, bow toward the bank (z = 0) and
  // stern toward the open river (z = length).
  const roofs = [starTile, seatGreen, salmon, carnivalBlue, starTile, seatGreen, monumentRed];
  const launch = (x: number, length: number, roof: THREE.Material, turn: number) => {
    const boat = new THREE.Group();
    boat.position.set(x, WATER, PONTOON + 4.5);
    boat.rotation.y = turn;
    group.add(boat);

    // Flared steel hull stations from sharp bow stem (z = 0) to cruiser stern (z = length).
    const hullStations: HullStation[] = [
      { z: 0, halfBeam: 0.08, keelY: -0.35, chineY: 1.45, sheerY: 3.75, fullness: 0.18 },
      { z: 4.5, halfBeam: 2.4, keelY: -0.5, chineY: 0.95, sheerY: 3.45, fullness: 0.36 },
      { z: 10.5, halfBeam: 5.1, keelY: -0.58, chineY: 0.72, sheerY: 3.2, fullness: 0.62 },
      { z: 18, halfBeam: 6.75, keelY: -0.62, chineY: 0.6, sheerY: 3.02, fullness: 0.82 },
      { z: 28, halfBeam: 7.05, keelY: -0.62, chineY: 0.58, sheerY: 2.95, fullness: 0.88 },
      { z: length - 14, halfBeam: 7.0, keelY: -0.6, chineY: 0.6, sheerY: 2.95, fullness: 0.88 },
      { z: length - 5, halfBeam: 6.1, keelY: -0.5, chineY: 0.72, sheerY: 3.04, fullness: 0.78 },
      { z: length, halfBeam: 4.4, keelY: -0.25, chineY: 0.96, sheerY: 3.16, fullness: 0.66 },
    ];

    // Lower oxide-red antifouling waterline boot-top.
    addMesh(
      boat,
      buildLoftedHullGeometry(
        hullStations.map((st) => ({
          ...st,
          halfBeam: st.halfBeam * 0.97 + 0.05,
          chineY: st.keelY + 0.55,
          sheerY: 0.95,
        })),
        { rings: 3, closeStern: true },
      ),
      terracotta,
    );

    // Main flared dark steel hull topsides above the waterline.
    addMesh(
      boat,
      buildLoftedHullGeometry(
        hullStations.map((st) => ({
          ...st,
          keelY: 0.82,
          chineY: Math.max(1.2, (0.82 + st.sheerY) * 0.48),
        })),
        { rings: 4, closeStern: true },
      ),
      recess,
    );

    // Crisp white sheer rub-rail & curved main foredeck.
    addMesh(boat, buildGunwaleCapGeometry(hullStations, 0.36, 0.04), whiteStone);
    addMesh(
      boat,
      buildLoftedDeckGeometry(
        hullStations.map((st) => ({ z: st.z, halfWidth: Math.max(0.06, st.halfBeam - 0.12), y: st.sheerY - 0.12, crown: 0.08 })),
        4,
      ),
      paleConcrete,
    );

    // Twin inclined bow boarding gangplanks reaching toward the floating pontoon.
    for (const gx of [-1.45, 1.45]) {
      const ramp = addBox(boat, [1.1, 0.14, 5.2], [gx, 2.55, -0.4], concrete);
      ramp.rotation.x = 0.34;
    }

    // Three stepped curved-bow passenger decks with recessed night-lit cabins,
    // overhanging promenade slabs, veranda colonnade pillars and livery fascia.
    const decks: Array<{ halfW: number; height: number; from: number; to: number; bottom: number; bowCurve: number }> = [
      { halfW: 6.85, height: 2.75, from: 9, to: length - 2, bottom: 2.95, bowCurve: 8.5 },
      { halfW: 6.55, height: 2.7, from: 13.5, to: length - 4, bottom: 5.7, bowCurve: 8.0 },
      { halfW: 5.6, height: 2.55, from: 20, to: length - 7, bottom: 8.4, bowCurve: 6.8 },
    ];

    for (const [deckIndex, deck] of decks.entries()) {
      const deckTop = deck.bottom + deck.height;
      // Recessed night-lit passenger cabin core set inward behind the promenade.
      const core = buildLaunchDeckShell(
        deck.halfW - 0.92,
        deck.from + 1.4,
        deck.to - 1.2,
        deck.bottom + 0.1,
        deckTop - 0.28,
        deck.bowCurve * 0.82,
        0.88,
      );
      addMesh(boat, core.sides, archDark);
      core.top.dispose();

      // Solid white lower cabin waist bulwark & overhanging upper deck ceiling slab.
      const waist = buildLaunchDeckShell(
        deck.halfW,
        deck.from,
        deck.to,
        deck.bottom,
        deck.bottom + 0.88,
        deck.bowCurve,
        0.86,
      );
      addMesh(boat, waist.sides, whiteStone);
      waist.top.dispose();

      const ceiling = buildLaunchDeckShell(
        deck.halfW + 0.12,
        deck.from - 0.2,
        deck.to + 0.15,
        deckTop - 0.34,
        deckTop,
        deck.bowCurve,
        0.86,
      );
      addMesh(boat, ceiling.sides, deckIndex === 2 ? roof : whiteStone);
      addMesh(boat, ceiling.top, deckIndex === 2 ? roof : paleConcrete);

      // Fleet livery colour stripe along the promenade fascia on decks 1 and 2.
      if (deckIndex < 2) {
        const stripe = buildLaunchDeckShell(
          deck.halfW + 0.16,
          deck.from - 0.1,
          deck.to + 0.08,
          deckTop - 0.24,
          deckTop - 0.04,
          deck.bowCurve,
          0.86,
        );
        addMesh(boat, stripe.sides, roof);
        stripe.top.dispose();
      }

      // Rhythmic veranda stanchions / pillars framing the open side galleries.
      const straightStart = deck.from + deck.bowCurve + 1.5;
      const straightEnd = deck.to - 6.5;
      const bays = Math.max(4, Math.floor((straightEnd - straightStart) / 6.2));
      for (let b = 0; b <= bays; b++) {
        const pz = straightStart + ((straightEnd - straightStart) * b) / bays;
        for (const side of [-1, 1]) {
          addBox(boat, [0.22, deck.height - 0.95, 0.28], [side * (deck.halfW - 0.12), deck.bottom + 0.88 + (deck.height - 0.95) * 0.5, pz], whiteStone);
        }
      }
      // Curved bow gallery mullions.
      for (const side of [-1, 1]) {
        addBox(boat, [0.22, deck.height - 0.95, 0.24], [side * deck.halfW * 0.64, deck.bottom + 0.88 + (deck.height - 0.95) * 0.5, deck.from + deck.bowCurve * 0.3], whiteStone);
      }
    }

    // Coloured sun-deck roof platform (y ≈ 11.0..11.2) + perimeter parapet + skylight hatches.
    const sunRoofY = 10.95;
    addBox(boat, [4.4, 0.38, 12], [0, sunRoofY + 0.25, 44], whiteStone);
    addBox(boat, [3.8, 0.24, 11.2], [0, sunRoofY + 0.52, 44], roof);

    // Sculpted wheelhouse / captain's bridge with cantilevered bridge wings,
    // tinted wraparound glass, overhanging visor and radar signal mast.
    addBox(boat, [6.2, 2.35, 5.4], [0, sunRoofY + 1.25, 25.2], whiteStone);
    addBox(boat, [9.6, 0.95, 2.1], [0, sunRoofY + 1.2, 23.6], whiteStone); // bridge wings
    addBox(boat, [6.4, 0.92, 4.6], [0, sunRoofY + 1.65, 24.9], ribbonGlass); // night-lit bridge windows
    addBox(boat, [6.9, 0.26, 6.2], [0, sunRoofY + 2.52, 25.0], roof); // overhanging bridge roof
    addCylinder(boat, 0.1, 0.16, 4.2, [0, sunRoofY + 4.65, 25.4], silverPanel, 6); // radar mast
    addBox(boat, [3.2, 0.12, 0.14], [0, sunRoofY + 5.75, 25.4], silverPanel); // yardarm
    addBox(boat, [1.5, 0.18, 0.24], [0, sunRoofY + 6.72, 25.4], whiteStone); // radar scanner

    // Twin slightly tapered livery funnels aft with dark exhaust crowns.
    for (const fx of [-2.25, 2.25]) {
      const funnel = addCylinder(boat, 0.52, 0.68, 2.5, [fx, sunRoofY + 1.35, length - 12], roof, 10);
      funnel.rotation.x = 0.08;
      const band = addCylinder(boat, 0.56, 0.59, 0.42, [fx, sunRoofY + 2.0, length - 11.95], whiteStone, 10);
      band.rotation.x = 0.08;
      const cap = addCylinder(boat, 0.5, 0.54, 0.52, [fx, sunRoofY + 2.72, length - 11.88], recess, 10);
      cap.rotation.x = 0.08;
    }

    // Twin rescue lifeboats cradled on the upper deck sides aft.
    for (const side of [-1, 1]) {
      const lifeboat = new THREE.SphereGeometry(0.65, 8, 6);
      lifeboat.scale(0.95, 0.72, 3.2);
      const lb = addMesh(boat, lifeboat, side < 0 ? salmon : monumentRed);
      lb.position.set(side * 5.25, sunRoofY + 0.52, length - 22);
    }
  };

  const rows: Array<[number, number]> = [[-150, 6], [40, 7]];
  let count = 0;
  for (const [start, n] of rows) {
    for (let index = 0; index < n; index++) {
      const x = start + index * 15.2;
      const length = 78 + ((index * 5 + count) % 3) * 6;
      launch(x, length, roofs[(index + count) % roofs.length], (((index * 3 + count) % 5) - 2) * 0.012);
      // The wheelhouse and the funnel pair stand above the roof deck.
      solid(x, PONTOON + 4.5 + 24, 3.4, WATER + 13.7);
      solid(x, PONTOON + 4.5 + length - 12, 3.2, WATER + 14);
      count++;
    }
    // The row of hulls up to the roof deck (11.3 m above the water).
    solidBox(start + ((n - 1) * 15.2) / 2, PONTOON + 4.5 + 45, (n - 1) * 7.6 + 8, 45, WATER + 11.3);
  }

  // Sculpted traditional wooden nouka taxi boats moored among the launches and across the river.
  // Built from shared lofted crescent-sheer hulls and arched chhoi canopies (baked by material).
  const noukaScale = 0.72;
  const scaledNoukaStations: HullStation[] = NOUKA_HULL_STATIONS.map((st) => ({
    z: st.z * noukaScale,
    halfBeam: st.halfBeam * noukaScale,
    keelY: st.keelY * noukaScale,
    chineY: st.chineY * noukaScale,
    sheerY: st.sheerY * noukaScale,
    fullness: st.fullness,
  }));
  const noukaOuterHullGeo = buildLoftedHullGeometry(scaledNoukaStations, { rings: 4 });
  const noukaInnerHullGeo = buildLoftedHullGeometry(scaledNoukaStations, { rings: 3, invert: true, inset: 0.07 });
  const noukaGunwaleGeo = buildGunwaleCapGeometry(scaledNoukaStations, 0.08, 0.01);
  const noukaFloorGeo = buildLoftedDeckGeometry([
    { z: -4.0 * noukaScale, halfWidth: 0.45 * noukaScale, y: 0.24 * noukaScale },
    { z: 0, halfWidth: 0.95 * noukaScale, y: 0.16 * noukaScale },
    { z: 4.0 * noukaScale, halfWidth: 0.42 * noukaScale, y: 0.26 * noukaScale },
  ], 3);
  const noukaCanopyGeo = buildArchedCanopyGeometry(
    -2.1 * noukaScale,
    1.85 * noukaScale,
    1.14 * noukaScale,
    1.34 * noukaScale,
    1.12 * noukaScale,
    0.68 * noukaScale,
    1.4 * noukaScale,
    0.07 * noukaScale,
    8,
    4,
  );
  const noukaCanopies = [terracotta, carnivalBlue, seatGreen, accent, canopyBeige, salmon];

  const nouka = [
    [-108, 70], [-96, 140], [-60, 112], [-30, 160], [-12, 96], [12, 134], [24, 186],
    [148, 120], [162, 82], [180, 150], [-170, 104], [80, 168], [120, 210], [-70, 200],
  ];
  nouka.forEach(([x, z], index) => {
    const boat = new THREE.Group();
    boat.position.set(x, WATER + 0.08, BANK + z);
    boat.rotation.y = index * 1.3;
    group.add(boat);
    // Coal-tarred dark outer hull, warm timber hollow interior, sheer gunwale trim & plank floor.
    addMesh(boat, noukaOuterHullGeo.clone(), index % 2 === 0 ? recess : landmarkBark);
    addMesh(boat, noukaInnerHullGeo.clone(), landmarkBark);
    addMesh(boat, noukaGunwaleGeo.clone(), packedEarth);
    addMesh(boat, noukaFloorGeo.clone(), packedEarth);
    // Most river taxi nouka carry a colourful arched chhoi; a few stay open-decked.
    if (index % 5 !== 4) {
      addMesh(boat, noukaCanopyGeo.clone(), noukaCanopies[index % noukaCanopies.length]);
    }
  });
  noukaOuterHullGeo.dispose();
  noukaInnerHullGeo.dispose();
  noukaGunwaleGeo.dispose();
  noukaFloorGeo.dispose();
  noukaCanopyGeo.dispose();

  // Keep the quay road clear; the city comes right up to it.
  clearSite(0, BANK - 11, 210, 11);
  // The top deck of the middle launch in the SE row.
  perchTarget = [40 + 3 * 15.2, PONTOON + 4.5 + 45];
  return { perchTarget, boundsCollider };
}
