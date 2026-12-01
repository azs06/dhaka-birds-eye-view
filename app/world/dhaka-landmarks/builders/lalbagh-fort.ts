import * as THREE from "three";
import type { LandmarkBuildContext } from "../context";

export function buildLalbaghFort(ctx: LandmarkBuildContext) {
  const {
    walls, addBox, group, redBrick, brickTrim, addCylinder, addLathe, domeProfile, whiteStone, frame, brick, water,
    landmarkCanopy, anchor, pointedArch, roundArch, addOnWall, archDark, slab, salmon, peach, copperDark, addFinial,
    solid, addBays, cream, addChhatri, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  // An unfinished Mughal fort: a walled garden holding the Diwan-i-Aam, the
  // tomb of Pari Bibi and the three-domed mosque on one east-west axis,
  // laid out on a grid of brick paths with a big square tank to the east.
  const GROUNDS = 624024881;
  const TOMB = 624024857;
  const MOSQUE = 624024874;
  const HALL = 624024864;
  const GATE = 624024884;
  // Curtain wall along the real boundary, with a bastion at every corner.
  const boundary = walls(GROUNDS);
  boundary.forEach((edge, index) => {
    const cornerLift = (index & 1) * 0.04;
    const wall = addBox(group, [edge.length + 1.2, 5.2, 1.7], [edge.ax + edge.dx * edge.length / 2, 3 + cornerLift, edge.az + edge.dz * edge.length / 2], redBrick);
    wall.rotation.y = edge.rotationY;
    const coping = addBox(group, [edge.length + 1.2, 0.5, 2.2], [edge.ax + edge.dx * edge.length / 2, 5.8 + cornerLift, edge.az + edge.dz * edge.length / 2], brickTrim);
    coping.rotation.y = edge.rotationY;
    const next = boundary[(index + 1) % boundary.length];
    const turn = Math.abs(edge.dx * next.dz - edge.dz * next.dx);
    if (turn > 0.5 && edge.length > 14 && next.length > 14) {
      addCylinder(group, 3.6, 4.2, 7.4, [next.ax, 4.1, next.az], redBrick, 8);
      addCylinder(group, 4.1, 4.1, 0.5, [next.ax, 8, next.az], brickTrim, 8);
      addLathe(group, domeProfile(3.2, 2.8, 0.1, 7), 12, [next.ax, 8.2, next.az], whiteStone);
    }
  });
  // The garden from the air: a grid of red-brick paths over the lawn,
  // paved squares round the tomb and the hall, a square fountain tank
  // between them, and round half-bastions every ~65 m along the south wall.
  // Laid out in the grounds' own frame (+Z south) from the satellite plan.
  const garden = frame(GROUNDS, [0, 1]);
  if (garden) {
    const { g, hz } = garden;
    for (const x of [-141, -78, -18, 35, 84]) addBox(g, [4.5, 0.2, 192], [x, 0.6, -4], brick);
    for (const z of [-92, -42, 37]) addBox(g, [258, 0.2, 4.5], [-45, 0.62, z], brick);
    addBox(g, [258, 0.2, 6], [-45, 0.62, 4], brick);
    addBox(g, [10, 0.3, 10], [-18, 0.75, 4], whiteStone);
    addBox(g, [7.4, 0.3, 7.4], [-18, 0.8, 4], water);
    // Clipped hedges along the cross paths that miss the monuments.
    for (const z of [-92, -42, 37]) {
      for (const side of [-1, 1]) addBox(g, [252, 0.9, 0.8], [-45, 0.95, z + side * 3.2], landmarkCanopy);
    }
    for (const x of [-163, -98, -26, 40, 113]) {
      addCylinder(g, 4, 4.4, 7, [x, 3.5, hz - 0.2], redBrick, 10);
      addCylinder(g, 4.5, 4.5, 0.5, [x, 7.2, hz - 0.2], brickTrim, 10);
    }
  }
  const tomb = anchor(TOMB);
  if (tomb) {
    // Pari Bibi's tomb: salmon-pink plaster, a tall white pointed-arch
    // iwan in the middle of every face between two small white-framed
    // doors, octagonal corner towers with ribbed melon domes, and a dark
    // green-black copper dome on an octagonal drum (peak ≈ 21 m).
    const H = tomb.height;
    const iwan = pointedArch(5, 8.2);
    const iwanDoor = roundArch(2.2, 3.4);
    const sideFrame = pointedArch(2.4, 4.2);
    const sideDoor = roundArch(1.3, 2.3);
    for (const edge of walls(TOMB)) {
      if (edge.length < 12) continue;
      const middle = edge.length / 2;
      addOnWall(group, edge, middle, 1.6, iwan, whiteStone, 0.14);
      addOnWall(group, edge, middle, 1.6, iwanDoor, archDark, 0.26);
      for (const offset of [-1, 1]) {
        const along = middle + offset * (edge.length / 2 - 5);
        addOnWall(group, edge, along, 1.6, sideFrame, whiteStone, 0.14);
        addOnWall(group, edge, along, 1.6, sideDoor, archDark, 0.26);
      }
    }
    slab(TOMB, 0, 1.6, 1.07, salmon);
    slab(TOMB, H - 0.6, 1, 1.03, peach);
    slab(TOMB, H + 0.4, 1, 1.004, salmon);
    const half = Math.min(tomb.width, tomb.depth) / 2;
    addCylinder(group, 4.6, 4.8, 2.6, [tomb.x, H + 2.7, tomb.z], salmon, 8).rotation.y = Math.PI / 8;
    addCylinder(group, 4.9, 4.9, 0.4, [tomb.x, H + 4.2, tomb.z], peach, 8).rotation.y = Math.PI / 8;
    addLathe(group, domeProfile(4.1, 4.3, 0.12, 10), 16, [tomb.x, H + 4.4, tomb.z], copperDark);
    addFinial(group, [tomb.x, H + 4.4 + 4.2, tomb.z], 0.6, whiteStone);
    for (const sideX of [-1, 1]) {
      for (const sideZ of [-1, 1]) {
        const tx = tomb.x + sideX * (tomb.width / 2 - 0.5);
        const tz = tomb.z + sideZ * (tomb.depth / 2 - 0.5);
        addCylinder(group, 1.5, 1.6, H + 4, [tx, (H + 4) / 2, tz], salmon, 8);
        addCylinder(group, 1.9, 1.9, 0.4, [tx, H + 4.2, tz], peach, 8);
        addLathe(group, domeProfile(1.6, 2.3, 0.22, 8), 12, [tx, H + 4.4, tz], peach, true);
        addFinial(group, [tx, H + 6.6, tz], 0.4, whiteStone);
      }
      // Small domed kiosks inboard of the corner towers on the long faces.
      for (const sideZ of [-1, 1]) {
        const kx = tomb.x + sideX * (tomb.width / 2 - 4.6);
        const kz = tomb.z + sideZ * (tomb.depth / 2 - 1.2);
        addCylinder(group, 0.9, 1, 1.4, [kx, H + 1.4 + 0.7, kz], salmon, 8);
        addLathe(group, domeProfile(1, 1.4, 0.2, 6), 8, [kx, H + 2.8, kz], peach, true);
      }
    }
    // Tiled reflecting pool on the axis east of the tomb, with a row of
    // lotus-bud fountain heads down its middle.
    const poolX = tomb.x + half + 15;
    addBox(group, [22, 0.36, 6], [poolX, 0.8, tomb.z], whiteStone);
    addBox(group, [21, 0.36, 5], [poolX, 0.86, tomb.z], water);
    for (let jet = 0; jet < 5; jet++) addLathe(group, domeProfile(0.35, 0.7, 0.1, 4), 6, [poolX - 8 + jet * 4, 1.04, tomb.z], salmon);
    // Paved square round the tomb.
    addBox(group, [42, 0.2, 38], [tomb.x, 0.66, tomb.z], brick);
    solid(tomb.x, tomb.z, 4.6, H + 8);
    // The perch is the tomb's dome, not the open lawn at the grounds' centre.
    perchTarget = [tomb.x, tomb.z];
  }
  const mosque = anchor(MOSQUE);
  if (mosque) {
    const hall = frame(MOSQUE, [1, 0]);
    addBays(group, walls(MOSQUE), {
      bay: 5.6, minEdge: 7, storeys: [{ y: 1.6, opening: pointedArch(2.4, 5.6), surround: pointedArch(3.3, 6.6) }],
      opening: archDark, surround: brickTrim,
    });
    slab(MOSQUE, mosque.height - 0.5, 0.8, 1.05, brickTrim);
    slab(MOSQUE, mosque.height + 0.3, 0.9, 1.01, redBrick);
    if (hall) {
      for (const step of [-1, 0, 1]) {
        const radius = step === 0 ? 2.9 : 2.3;
        const x = step * hall.hx * 0.62;
        addCylinder(hall.g, radius * 1.05, radius * 1.1, 1.6, [x, mosque.height + 2, 0], redBrick, 8);
        addLathe(hall.g, domeProfile(radius, radius * 1.45, 0.16, 12), 16, [x, mosque.height + 2.8, 0], whiteStone, true);
        addFinial(hall.g, [x, mosque.height + 2.8 + radius * 1.45, 0], 0.6);
      }
      for (const sideX of [-1, 1]) {
        for (const sideZ of [-1, 1]) {
          addCylinder(hall.g, 0.9, 1.1, mosque.height + 3.4, [sideX * hall.hx, (mosque.height + 3.4) / 2, sideZ * hall.hz], redBrick, 8);
          addLathe(hall.g, domeProfile(1.1, 1.7, 0.2, 6), 8, [sideX * hall.hx, mosque.height + 3.4, sideZ * hall.hz], whiteStone);
        }
      }
    }
  }
  const audience = anchor(HALL);
  if (audience) {
    // Diwan-i-Aam: two arcaded storeys under a flat terrace.
    addBays(group, walls(HALL), {
      bay: 4.6, minEdge: 4.2,
      storeys: [
        { y: 1.2, opening: pointedArch(2.2, 3.9), surround: pointedArch(3, 4.7) },
        { y: 6.9, opening: pointedArch(2.2, 3.6), surround: pointedArch(3, 4.4) },
      ],
      opening: archDark, surround: cream,
      pier: { width: 0.7, depth: 0.5, bottom: 0, top: audience.height, material: cream },
    });
    slab(HALL, 5.7, 0.6, 1.03, cream);
    slab(HALL, audience.height - 0.4, 0.8, 1.05, cream);
    slab(HALL, audience.height + 0.4, 0.9, 1.006, peach);
    slab(HALL, audience.height + 1.3, 0.08, 0.92, brick);
  }
  const gate = anchor(GATE);
  if (gate) {
    const gateway = frame(GATE, [0, 1]);
    slab(GATE, gate.height, 0.7, 1.01, brickTrim);
    if (gateway) {
      // The south gate: a tall arched pavilion between two slender minarets.
      const { g, hz } = gateway;
      addBox(g, [17, 17, hz * 2 + 5], [0, 8.5, 0], redBrick);
      addBox(g, [18, 0.7, hz * 2 + 6], [0, 17, 0], brickTrim);
      for (const side of [-1, 1]) {
        const arch = new THREE.Mesh(pointedArch(6.4, 11.5), archDark);
        arch.position.set(0, 0.6, side * (hz + 2.74));
        if (side < 0) arch.rotation.y = Math.PI;
        g.add(arch);
        const trim = new THREE.Mesh(pointedArch(8, 13), cream);
        trim.position.set(0, 0.3, side * (hz + 2.62));
        if (side < 0) trim.rotation.y = Math.PI;
        g.add(trim);
      }
      for (const sideX of [-1, 1]) {
        addCylinder(g, 1.4, 1.7, 20, [sideX * 9.6, 10, 0], redBrick, 8);
        addChhatri(g, [sideX * 9.6, 20, 0], 3.2, redBrick, whiteStone);
      }
      addChhatri(g, [-4.5, 17.4, 0], 3.4, redBrick, whiteStone);
      addChhatri(g, [4.5, 17.4, 0], 3.4, redBrick, whiteStone);
    }
  }
  // Paved square round the Diwan-i-Aam, and the whole walled garden kept
  // free of generic blocks.
  if (audience) addBox(group, [audience.width + 10, 0.2, audience.depth + 12], [audience.x, 0.66, audience.z], brick);
  const fortGrounds = anchor(GROUNDS);
  if (fortGrounds) clearSite(fortGrounds.x, fortGrounds.z, fortGrounds.width / 2, fortGrounds.depth / 2);
  return { perchTarget };
}
