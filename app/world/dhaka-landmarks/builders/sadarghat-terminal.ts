import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildSadarghatTerminal(ctx: LandmarkBuildContext) {
  const {
    addBox, group, concrete, whiteStone, archDark, sageConcrete, solidBox, recess, starTile, seatGreen, salmon,
    addCylinder, solid, landmarkBark, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Sadarghat Launch Terminal on the Buriganga (OSM ferry terminal
  // 332507445): a concrete quay with steps down to the water, a modest
  // BIWTA terminal block, a line of rusty floating pontoons with long
  // grey-green shed roofs 25–30 m offshore, gangways out to them, and
  // the signature: big white three-deck passenger launches moored bow-in
  // side by side in two rows, with arched window bands on every deck and
  // pale cyan, green or salmon roof decks, among small wooden nouka.
  // Local +Z faces the river (211°, square to the in-game bank, which
  // runs along local X about 15 m from the origin); +X is ESE.
  boundsCollider = false;
  const BANK = 15;
  const WATER = -0.42;
  // The quay apron, its edge and the steps down to the water.
  addBox(group, [420, 0.12, 12], [0, 0.06, BANK - 7], concrete).castShadow = false;
  for (let step = 0; step < 3; step++) addBox(group, [420, 0.3, 1.6], [0, -0.12 - step * 0.18, BANK - 0.6 + step * 1.4], concrete);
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
    for (const px of [-17, -8.5, 0, 8.5, 17]) for (const pz of [-3.2, 3.2]) addBox(group, [0.25, 3.1, 0.25], [x + px, 2.3, PONTOON + pz], concrete);
  }
  solidBox(0, PONTOON, 220, 4.5, 4.2);
  for (let x = -180; x <= 180; x += 60) {
    addBox(group, [3, 0.35, PONTOON - BANK - 2], [x, 0.75, (BANK + PONTOON) / 2 - 2], concrete);
    for (const side of [-1, 1]) addBox(group, [0.12, 0.9, PONTOON - BANK - 2], [x + side * 1.45, 1.35, (BANK + PONTOON) / 2 - 2], recess);
  }
  // One launch, bow toward the bank: a dark hull with a pointed bow,
  // three white decks with arched window bands, a coloured roof deck,
  // a wheelhouse and two funnels.
  const roofs = [starTile, seatGreen, salmon, starTile, whiteStone, seatGreen, salmon];
  // In the launch's own frame the bow tip is at z = 0 and the stern at
  // z = length (toward the open river).
  const launch = (x: number, length: number, roof: THREE.Material, turn: number) => {
    const boat = new THREE.Group();
    boat.position.set(x, WATER, PONTOON + 4.5);
    boat.rotation.y = turn;
    group.add(boat);
    addBox(boat, [14, 3.4, length - 5], [0, 1.1, (5 + length) / 2], recess);
    addBox(boat, [9.9, 3.4, 9.9], [0, 1.1, 7], recess).rotation.y = Math.PI / 4;
    const decks: Array<[number, number, number, number, number]> = [
      [13.6, 2.8, 8, length - 1, 2.8],
      [13.2, 2.8, 12, length - 3, 5.6],
      [11, 2.6, 20, length - 6, 8.4],
    ];
    for (const [width, height, from, to, bottom] of decks) {
      const cz = (from + to) / 2;
      addBox(boat, [width, height, to - from], [0, bottom + height / 2, cz], whiteStone);
      for (const side of [-1, 1]) addBox(boat, [0.1, height * 0.62, to - from - 3], [side * (width / 2 + 0.03), bottom + height * 0.52, cz], archDark);
      for (const end of [from - 0.03, to + 0.03]) addBox(boat, [width - 2, height * 0.62, 0.1], [0, bottom + height * 0.52, end], archDark);
    }
    addBox(boat, [11.6, 0.3, length - 25.4], [0, 11.15, (20 + length - 6) / 2], roof);
    addBox(boat, [6, 2.4, 5], [0, 12.5, 24], whiteStone);
    addBox(boat, [6.2, 0.9, 0.1], [0, 12.8, 21.47], archDark);
    for (const fx of [-2.2, 2.2]) addCylinder(boat, 0.55, 0.6, 2.8, [fx, 12.6, length - 12], recess, 8);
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
  // Wooden nouka taxi boats among the launches and across the river.
  const nouka = [[-108, 70], [-96, 140], [-60, 112], [-30, 160], [-12, 96], [12, 134], [24, 186], [148, 120], [162, 82], [180, 150], [-170, 104], [80, 168], [120, 210], [-70, 200]];
  nouka.forEach(([x, z], index) => {
    const boat = addBox(group, [1.8, 0.7, 7], [x, WATER + 0.3, BANK + z], landmarkBark);
    boat.rotation.y = index * 1.3;
    const bow = addBox(group, [1.2, 0.5, 2.4], [x + Math.sin(index * 1.3) * 4, WATER + 0.45, BANK + z + Math.cos(index * 1.3) * 4], landmarkBark);
    bow.rotation.set(0.25, index * 1.3, 0, "YXZ");
  });
  // Keep the quay road clear; the city comes right up to it.
  clearSite(0, BANK - 11, 210, 11);
  // The top deck of the middle launch in the SE row.
  perchTarget = [40 + 3 * 15.2, PONTOON + 4.5 + 45];
  return { perchTarget, boundsCollider };
}
