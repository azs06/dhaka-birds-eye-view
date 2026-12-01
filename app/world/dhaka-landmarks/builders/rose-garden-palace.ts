import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildRoseGardenPalace(ctx: LandmarkBuildContext) {
  const {
    anchor, slab, whiteStone, marble, roofGrey, walls, addBays, group, roundArch, rectPane, seatGreen, archDark,
    frame, addBox, discPane, addLathe, addCylinder, domeProfile, addFinial, landmarkLightCanopy, solid, lawn,
    clearSite, addPalm, addLandmarkTree,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Rose Garden Palace, Tikatuli (1888; OSM 439770540, 26 × 15 m, long axis
  // 174°). A brilliant white two-storey "wedding cake" villa: giant fluted
  // pilasters run through both floors between green-shuttered arched
  // windows, balconies hang on the first floor, and an urn-topped
  // balustrade with curved pediments crowns the roof. Over the centre of
  // the west front an open octagonal belvedere carries a small white dome.
  // A twin stair climbs to the projecting centre bay, and a lawn with a
  // round fountain and a statue runs west to the dark rectangular pond
  // (OSM 439770165), with a bathing ghat on the palace axis. The masses
  // are footprint-anchored, so the group is not turned; `frame` gives the
  // palace's own axes, local +Z facing west (264°).
  const PALACE = 439770540;
  const palace = anchor(PALACE);
  const H = palace?.height ?? 12.5;
  const PARAPET = H + 1.1;
  // Plinth, first-floor band, cornice, the balustrade and its rail, roof.
  slab(PALACE, 0, 1.3, 1.03, whiteStone);
  slab(PALACE, 5.85, 0.45, 1.02, whiteStone);
  slab(PALACE, H - 0.6, 0.75, 1.04, whiteStone);
  slab(PALACE, H + 0.15, 0.95, 1.005, marble);
  slab(PALACE, PARAPET, 0.18, 1.03, whiteStone);
  slab(PALACE, PARAPET + 0.18, 0.08, 0.93, roofGrey);
  const palaceWalls = walls(PALACE);
  // Green shutters under white arched surrounds on both floors, a giant
  // pilaster between every bay, dark fanlights over the upper windows and
  // the gaps of the roof balustrade.
  addBays(group, palaceWalls, {
    bay: 3.2,
    margin: 0.9,
    storeys: [
      { y: 1.75, opening: roundArch(1.15, 2.7), surround: roundArch(1.6, 3.1) },
      { y: 6.9, opening: rectPane(1.15, 2.1), surround: roundArch(1.6, 3.35) },
    ],
    opening: seatGreen,
    surround: whiteStone,
    pier: { width: 0.75, depth: 0.5, bottom: 1.3, top: H - 0.55, material: whiteStone },
  });
  addBays(group, palaceWalls, {
    bay: 3.2,
    margin: 0.9,
    storeys: [{ y: 9.1, opening: roundArch(1.0, 0.5) }],
    opening: archDark,
  });
  addBays(group, palaceWalls, { bay: 0.62, margin: 0.35, minEdge: 2, storeys: [{ y: H + 0.3, opening: rectPane(0.3, 0.62) }], opening: archDark });

  const body = frame(PALACE, [-0.995, 0.105]);
  if (body) {
    const { g, hz } = body;
    const FRONT = hz + 0.8;
    // A first-floor balcony: slab, end posts, rails and balusters.
    const balcony = (x: number, z: number, width: number, yaw = 0) => {
      const holder = new THREE.Group();
      holder.position.set(x, 0, z);
      holder.rotation.y = yaw;
      g.add(holder);
      addBox(holder, [width, 0.32, 1.15], [0, 6.0, 0.55], whiteStone);
      addBox(holder, [width * 0.8, 0.5, 0.5], [0, 5.6, 0.35], whiteStone);
      addBox(holder, [width, 0.14, 0.2], [0, 6.24, 1.02], marble);
      addBox(holder, [width + 0.1, 0.14, 0.24], [0, 7.08, 1.02], marble);
      for (const side of [-1, 1]) addBox(holder, [0.24, 0.9, 1.0], [side * (width / 2 - 0.12), 6.6, 0.6], marble);
      const count = Math.round(width / 0.36);
      for (let index = 1; index < count; index++) addBox(holder, [0.12, 0.72, 0.12], [-width / 2 + (index * width) / count, 6.66, 1.02], marble);
    };
    // A curved pediment: a segmental hood standing on the balustrade.
    const pediment = (x: number, z: number, width: number, height: number, depth: number) => {
      const shape = new THREE.Shape();
      shape.moveTo(-width / 2, 0);
      shape.lineTo(width / 2, 0);
      shape.lineTo(width / 2, height * 0.38);
      shape.quadraticCurveTo(width * 0.36, height * 1.18, 0, height);
      shape.quadraticCurveTo(-width * 0.36, height * 1.18, -width / 2, height * 0.38);
      shape.lineTo(-width / 2, 0);
      const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 5 });
      geometry.translate(0, 0, -depth / 2);
      const mesh = new THREE.Mesh(geometry, marble);
      mesh.position.set(x, PARAPET, z);
      g.add(mesh);
      const shell = new THREE.Mesh(discPane(height * 0.24, 10), whiteStone);
      shell.position.set(x, PARAPET + height * 0.22, z + depth / 2 + 0.03);
      g.add(shell);
    };
    // An urn on a pedestal.
    const urn = (x: number, z: number) => {
      addBox(g, [0.62, 0.9, 0.62], [x, PARAPET + 0.45, z], marble);
      addBox(g, [0.74, 0.12, 0.74], [x, PARAPET + 0.96, z], whiteStone);
      addLathe(g, [[0.12, 0], [0.32, 0.18], [0.36, 0.45], [0.2, 0.72], [0.1, 0.78], [0.16, 0.9], [0.001, 1.25]], 6, [x, PARAPET + 1.02, z], marble);
    };

    // The projecting centre bay: paired round giant columns, triple-arched
    // entrance, three arched windows over a bowed balcony, and the large
    // curved pediment in front of the belvedere.
    addBox(g, [7, H, 0.8], [0, H / 2, hz + 0.4], marble);
    addBox(g, [7.5, 1.3, 1.3], [0, 0.65, hz + 0.45], whiteStone);
    addBox(g, [7.6, 0.75, 1.3], [0, H - 0.22, hz + 0.45], whiteStone);
    addBox(g, [7.2, 0.95, 0.95], [0, H + 0.62, hz + 0.45], marble);
    addBox(g, [7.7, 0.18, 1.4], [0, PARAPET + 0.09, hz + 0.45], whiteStone);
    for (const side of [-1, 1]) {
      for (const x of [2.55, 3.3]) {
        const cx = side * x;
        addBox(g, [0.95, 0.55, 0.95], [cx, 1.57, FRONT + 0.4], whiteStone);
        addCylinder(g, 0.34, 0.38, H - 2.6, [cx, 1.85 + (H - 2.6) / 2, FRONT + 0.4], marble, 8);
        addBox(g, [1.0, 0.65, 1.0], [cx, H - 0.6, FRONT + 0.4], whiteStone);
      }
    }
    for (const x of [-1.75, 0, 1.75]) {
      const door = new THREE.Mesh(roundArch(1.25, 3.0), archDark);
      door.position.set(x, 1.3, FRONT + 0.03);
      g.add(door);
      const frameArch = new THREE.Mesh(roundArch(1.6, 3.4), whiteStone);
      frameArch.position.set(x, 6.55, FRONT + 0.02);
      g.add(frameArch);
      const shutter = new THREE.Mesh(roundArch(1.15, 3.0), seatGreen);
      shutter.position.set(x, 6.75, FRONT + 0.05);
      g.add(shutter);
    }
    addCylinder(g, 2.25, 1.6, 0.34, [0, 6.0, FRONT], whiteStone, 14);
    addCylinder(g, 2.15, 2.15, 0.9, [0, 6.62, FRONT], marble, 14);
    addCylinder(g, 2.3, 2.3, 0.14, [0, 7.13, FRONT], whiteStone, 14);
    pediment(0, FRONT - 0.3, 7.4, 2.5, 0.6);

    // Balconies on the flanking bays and the set-back wings.
    for (const side of [-1, 1]) balcony(side * 5.6, hz, 3.2);
    balcony(-10.3, 3.15, 3.4, 0.02);
    balcony(10.45, 4.5, 3.4, -0.18);
    for (const side of [-1, 1]) pediment(side * 5.6, hz + 0.05, 3.6, 1.45, 0.45);

    // Twelve urns on the balustrade: the corners and the centre bay.
    for (const [x, z] of [
      [-8.2, hz + 0.2], [8.1, hz + 0.2], [-3.75, FRONT], [3.75, FRONT],
      [-13.2, 3.2], [13.2, 5.0], [-13.2, -4.15], [13.2, -3.4],
      [-6.4, -7.4], [8.8, -6.85], [-7.5, 3.05], [7.7, 4.0],
    ] as const) urn(x, z);

    // The octagonal belvedere: an open arcade on corner colonnettes, a
    // cornice, a little balustrade, the white dome and its finial.
    const BZ = hz - 1.9;
    const base = PARAPET + 0.18;
    addBox(g, [5.2, 0.7, 5.2], [0, base + 0.35, BZ], marble);
    const drumBase = base + 0.7;
    const DRUM = 3.4;
    const core = addCylinder(g, 1.85, 1.85, DRUM, [0, drumBase + DRUM / 2, BZ], marble, 8);
    core.rotation.y = Math.PI / 8;
    const opening = roundArch(1.25, 2.6);
    for (let face = 0; face < 8; face++) {
      const angle = (face / 8) * Math.PI * 2;
      const pane = new THREE.Mesh(opening, archDark);
      pane.position.set(Math.sin(angle) * 1.73, drumBase + 0.25, BZ + Math.cos(angle) * 1.73);
      pane.rotation.y = angle;
      g.add(pane);
      const corner = angle + Math.PI / 8;
      addCylinder(g, 0.2, 0.22, DRUM, [Math.sin(corner) * 2.25, drumBase + DRUM / 2, BZ + Math.cos(corner) * 2.25], whiteStone, 6);
    }
    const cornice = addCylinder(g, 2.75, 2.45, 0.45, [0, drumBase + DRUM + 0.22, BZ], whiteStone, 8);
    cornice.rotation.y = Math.PI / 8;
    const rail = addCylinder(g, 2.45, 2.45, 0.55, [0, drumBase + DRUM + 0.72, BZ], marble, 8);
    rail.rotation.y = Math.PI / 8;
    const domeBase = drumBase + DRUM + 0.95;
    addCylinder(g, 1.9, 2.0, 0.5, [0, domeBase + 0.1, BZ], marble, 12);
    addLathe(g, domeProfile(1.95, 2.3, 0.1, 8), 12, [0, domeBase + 0.35, BZ], marble);
    addCylinder(g, 0.3, 0.42, 0.6, [0, domeBase + 2.6, BZ], whiteStone, 6);
    addFinial(g, [0, domeBase + 2.85, BZ], 0.42, marble);

    // The twin stair: a landing at the centre door and two flights
    // running out along the front to the lawn.
    const STAIR_Z = FRONT + 1.5;
    addBox(g, [3.6, 1.3, 1.6], [0, 0.65, STAIR_Z], whiteStone);
    for (const side of [-1, 1]) {
      for (let step = 0; step < 6; step++) {
        const top = 1.3 * (1 - (step + 1) / 7);
        addBox(g, [0.5, top, 1.6], [side * (2.05 + step * 0.48), top / 2, STAIR_Z], whiteStone);
      }
      const sideRail = addBox(g, [3.4, 0.18, 0.2], [side * 3.1, 1.45, STAIR_Z + 0.8], marble);
      sideRail.rotation.z = side * -0.38;
      addBox(g, [0.4, 1.1, 0.4], [side * 4.85, 0.55, STAIR_Z + 0.8], marble);
    }

    // Clipped hedges along the front, open at the stair, and a walk on the
    // axis down to the bathing ghat on the pond's east bank.
    for (const side of [-1, 1]) addBox(g, [8.5, 0.75, 0.9], [side * 9.5, 0.37, hz + 4.6], landmarkLightCanopy);
    addBox(g, [3.2, 0.1, 29], [0, 0.1, hz + 4.6 + 14.2], whiteStone).castShadow = false;
    addBox(g, [6.4, 0.45, 2.4], [0, 0.22, 33.6], whiteStone);
    for (const side of [-1, 1]) addBox(g, [0.5, 1.0, 3.2], [side * 3.4, 0.5, 33.8], whiteStone);
    addBox(g, [6.0, 0.18, 0.7], [0, 0.11, 35.1], whiteStone);

    g.updateMatrix();
    const tower = new THREE.Vector3(0, 0, BZ).applyMatrix4(g.matrix);
    solid(tower.x, tower.z, 2.8, domeBase + 4.5);
    perchTarget = [tower.x, tower.z];
  }
  colliderTop = PARAPET;

  // The walled garden (OSM 439770049): one lawn under the whole open part
  // (the pond's water stands 5 cm above it), the round fountain and the
  // statue on the lawn, and palms round the pond. In group (world-aligned)
  // metres from the palace's centre.
  addBox(group, [105, 0.1, 64], [-20.5, 0.02, 4], lawn).castShadow = false;
  addBox(group, [18, 0.1, 33], [41, 0.02, 13.5], lawn).castShadow = false;
  clearSite(-20.5, 4, 52.5, 32);
  // The garden's boundary wall, just inside the lawn's edge.
  const WALL: Array<[number, number]> = [[-72.8, -27.8], [31.8, -27.8], [31.8, -2.8], [49.8, -2.8], [49.8, 29.8], [31.8, 29.8], [31.8, 35.8], [-72.8, 35.8]];
  WALL.forEach(([ax, az], index) => {
    const [bx, bz] = WALL[(index + 1) % WALL.length];
    const length = Math.hypot(bx - ax, bz - az);
    const wall = addBox(group, [0.35, 2.2, length + 0.35], [(ax + bx) / 2, 1.1, (az + bz) / 2], whiteStone);
    wall.rotation.y = Math.atan2(bx - ax, bz - az);
  });
  clearSite(41, 13.5, 9, 16.5);
  addCylinder(group, 1.45, 1.55, 0.55, [-15, 0.27, 7.6], whiteStone, 14);
  addCylinder(group, 1.2, 1.2, 0.1, [-15, 0.5, 7.6], archDark, 14);
  addCylinder(group, 0.25, 0.4, 0.9, [-15, 0.95, 7.6], marble, 6);
  addBox(group, [1.4, 1.9, 1.4], [-17, 0.95, -10], whiteStone);
  addBox(group, [1.7, 0.25, 1.7], [-17, 2.0, -10], whiteStone);
  addCylinder(group, 0.26, 0.42, 1.7, [-17, 2.95, -10], marble, 6);
  addLathe(group, domeProfile(0.24, 0.4, 0, 4), 6, [-17, 3.8, -10], marble);
  for (const [x, z, height, lean, turn] of [
    [-62, -11, 12, 0.1, 0.4], [-52, -10.5, 11, 0.06, 1.6], [-41, -11, 12.5, 0.12, 2.6], [-29, -13, 10.5, 0.08, 3.4],
    [-69, 2, 11.5, 0.1, 4.2], [-69.5, 16, 12, 0.07, 5.1], [-69, 30, 10.5, 0.11, 0.9],
    [-29.5, 28, 11, 0.09, 2.1], [-26, -21, 9.5, 0.05, 4.8], [14, -12, 10.5, 0.08, 1.2], [14, 14, 11.5, 0.1, 3.9],
  ] as const) addPalm(group, x, z, height, lean, turn);
  for (const [x, z, radius, trunk] of [
    [-50, -22, 5.2, 5.8], [-35, -24, 4.6, 5.4], [-64, -22, 4.8, 5.6], [27, 10, 5.0, 5.6], [24, 26, 4.6, 5.2],
    [42, 4, 4.4, 5.0], [44, 22, 4.8, 5.4], [-8, 30, 4.2, 5.0],
  ] as const) addLandmarkTree(group, x, z, radius, trunk, landmarkLightCanopy);
  return { colliderTop, perchTarget };
}
