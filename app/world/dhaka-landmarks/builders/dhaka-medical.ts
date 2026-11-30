import * as THREE from "three";
import type { MapPoint } from "../../types";
import type { LandmarkBuildContext } from "../context";

export function buildDhakaMedical(ctx: LandmarkBuildContext) {
  const {
    anchor, partOutlines, group, walls, addBays, roundArch, archDark, whiteStone, rectPane, slab, paleConcrete,
    roofTerrace, addBox, toLocal, addCylinder, addLathe, domeProfile, addFinial, solid, lawn, addArcSlab, roofGrey,
    addLandmarkTree, landmarkLightCanopy, addPalm, clearSite, solidBox,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  let boundsCollider = ctx.boundsCollider;
  // Dhaka Medical College Hospital: the long white colonial spine (OSM
  // 1036301057, bearing 138°) with tall round-arched verandahs on its NE
  // front, a projecting entrance block crowned by a drum-and-dome, square
  // end towers (the SE one domed) and a toothed parapet. The NE forecourt
  // is lawn and trees round two oval drive loops. Footprint mode: local axes
  // are world axes, so a child group turned to the facade carries the
  // entrance, dome and towers.
  const MAIN = 1036301057;
  const mass = anchor(MAIN);
  const points = (() => {
    const ring = partOutlines.get(MAIN);
    return ring ? ring.map(([x, z]) => [x - group.position.x, z - group.position.z] as MapPoint) : [];
  })();
  if (mass && points.length) {
    const H = mass.height;
    // Facade frame: +Z faces the NE forecourt (48°), +X runs NW along the spine.
    const FRONT: [number, number] = [0.743, -0.669];
    const along: [number, number] = [-0.669, -0.743];
    const edges = walls(MAIN);
    const front = edges.filter((edge) => edge.nx * FRONT[0] + edge.nz * FRONT[1] > 0.85);
    const others = edges.filter((edge) => edge.nx * FRONT[0] + edge.nz * FRONT[1] <= 0.85);
    // Two storeys of tall round-headed verandah arches on the front wings.
    addBays(group, front, {
      bay: 4.5, minEdge: 6,
      storeys: [
        { y: 1.3, opening: roundArch(3.1, 6.4) },
        { y: 9.2, opening: roundArch(3.1, 6.0) },
      ],
      opening: archDark,
      pier: { width: 1.1, depth: 0.7, bottom: 0, top: H - 0.9, material: whiteStone },
    });
    // Rows of arched windows round the rest of the block.
    addBays(group, others, {
      bay: 4.6, minEdge: 5,
      storeys: [
        { y: 2.2, opening: rectPane(1.6, 2.8) },
        { y: 7.8, opening: rectPane(1.6, 2.8) },
        { y: 13.2, opening: rectPane(1.6, 2.6) },
      ],
      opening: archDark,
    });
    slab(MAIN, 0, 1.3, 1.012, paleConcrete);
    slab(MAIN, 8.2, 0.5, 1.012, paleConcrete);
    slab(MAIN, H - 0.9, 0.9, 1.024, paleConcrete);
    slab(MAIN, H, 1.1, 1.006, whiteStone);
    slab(MAIN, H + 1.1, 0.08, 0.965, roofTerrace);
    // The toothed parapet: a merlon every 3.4 m on every roof edge.
    for (const edge of edges) {
      const count = Math.floor(edge.length / 3.4);
      for (let index = 0; index < count; index++) {
        const t = (index + 0.5) * (edge.length / count);
        const merlon = addBox(group, [0.8, 0.9, 0.45], [
          edge.ax + edge.dx * t - edge.nx * 0.25,
          H + 1.55,
          edge.az + edge.dz * t - edge.nz * 0.25,
        ], whiteStone);
        merlon.rotation.y = edge.rotationY;
      }
    }
    const facade = (x: number, z: number) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = Math.atan2(FRONT[0], FRONT[1]);
      group.add(g);
      return g;
    };
    // Entrance block, 24 m wide and 8 m proud of the front at the bend in
    // the facade, rising to 20 m, with the big arched carriage porch.
    const [bendX, bendZ] = toLocal(23.7257547, 90.3982249);
    const entrance = facade(bendX, bendZ);
    addBox(entrance, [24, 20, 12], [0, 10, 2], whiteStone);
    addBox(entrance, [24.8, 0.9, 12.8], [0, 19.6, 2], paleConcrete);
    addBox(entrance, [24.8, 1.2, 12.8], [0, 0.6, 2], paleConcrete);
    addBox(entrance, [12, 3, 2], [0, 21.2, 7.2], whiteStone);
    addBox(entrance, [25, 0.6, 0.6], [0, 13.6, 8.3], paleConcrete);
    for (const x of [-10.5, -7.5, 7.5, 10.5, -3.5, -1.2, 1.2, 3.5]) {
      for (const z of [7.95]) {
        const merlon = addBox(entrance, [0.8, 0.9, 0.4], [x, 20.5, z], whiteStone);
        merlon.castShadow = false;
      }
    }
    const porch = new THREE.Mesh(roundArch(6, 7.4), archDark);
    porch.position.set(0, 0.6, 8.08);
    entrance.add(porch);
    for (const x of [-8.5, -4.5, 4.5, 8.5]) {
      const pane = new THREE.Mesh(roundArch(1.6, 3), archDark);
      pane.position.set(x, 14.6, 8.08);
      entrance.add(pane);
      const lower = new THREE.Mesh(roundArch(1.8, 3.6), archDark);
      lower.position.set(x, 3.2, 8.08);
      entrance.add(lower);
    }
    // Drum and dome on the spine behind the entrance (12 m back from the
    // front wall): a square base, an arcaded octagonal drum, a white dome.
    const dome = facade(bendX - FRONT[0] * 12, bendZ - FRONT[1] * 12);
    addBox(dome, [13, 2.4, 13], [0, H + 1.2, 0], whiteStone);
    addBox(dome, [13.8, 0.5, 13.8], [0, H + 2.6, 0], paleConcrete);
    addCylinder(dome, 5.2, 5.4, 3.2, [0, H + 4.4, 0], whiteStone, 8).rotation.y = Math.PI / 8;
    for (let side = 0; side < 8; side++) {
      const angle = (side / 8) * Math.PI * 2;
      const opening = new THREE.Mesh(roundArch(1.3, 2.2), archDark);
      opening.position.set(Math.sin(angle) * 5.05, H + 3.2, Math.cos(angle) * 5.05);
      opening.rotation.y = angle;
      dome.add(opening);
    }
    addCylinder(dome, 5.8, 5.8, 0.5, [0, H + 6.25, 0], paleConcrete, 16);
    addLathe(dome, domeProfile(5, 5, 0.04, 8), 16, [0, H + 6.5, 0], whiteStone);
    addFinial(dome, [0, H + 11.3, 0], 0.7, whiteStone);
    // Square end towers on the front corners of the spine, 5 m over the
    // parapet; the SE one carries a small dome.
    for (const [t, domed] of [[-62, false], [62, true]] as const) {
      const tower = facade(
        bendX - FRONT[0] * 6 + along[0] * -t,
        bendZ - FRONT[1] * 6 + along[1] * -t,
      );
      addBox(tower, [9, H + 5, 9], [0, (H + 5) / 2, 0], whiteStone);
      addBox(tower, [9.8, 0.7, 9.8], [0, H + 4.2, 0], paleConcrete);
      for (const x of [-3.3, -1.1, 1.1, 3.3]) {
        for (const [dx, dz, ry] of [[x, 4.7, 0], [x, -4.7, 0], [4.7, x, Math.PI / 2], [-4.7, x, Math.PI / 2]] as const) {
          addBox(tower, [0.8, 0.9, 0.4], [dx, H + 5.45, dz], whiteStone).rotation.y = ry;
        }
      }
      for (const side of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const opening = new THREE.Mesh(roundArch(1.4, 2.6), archDark);
        opening.position.set(Math.sin(side) * 4.62, H + 0.6, Math.cos(side) * 4.62);
        opening.rotation.y = side;
        tower.add(opening);
      }
      if (domed) {
        addCylinder(tower, 3.2, 3.3, 1.6, [0, H + 5.8, 0], whiteStone, 8);
        addLathe(tower, domeProfile(3.1, 3.2, 0.04, 7), 12, [0, H + 6.6, 0], whiteStone);
        addFinial(tower, [0, H + 9.7, 0], 0.5, whiteStone);
      }
      solid(tower.position.x, tower.position.z, 4.5, H + (domed ? 10 : 5.9));
    }
    // NE forecourt: lawn, two oval drive loops and shade trees, kept clear
    // of generic blocks.
    const court = facade(bendX + FRONT[0] * 30, bendZ + FRONT[1] * 30);
    addBox(court, [120, 0.12, 50], [6, 0.06, 4], lawn).castShadow = false;
    for (const x of [-26, 34]) {
      const loop = addArcSlab(court, 9, 12.5, 0, Math.PI * 2, 0.12, 0.1, roofGrey, 28);
      loop.position.x = x;
      loop.scale.set(1.9, 1, 1);
      loop.castShadow = false;
      addLandmarkTree(court, x - 6, 0, 3.6, 4.8, landmarkLightCanopy);
      addLandmarkTree(court, x + 6, 0, 3.4, 4.6, landmarkLightCanopy);
    }
    addBox(court, [10, 0.1, 22], [4, 0.14, -12], roofGrey).castShadow = false;
    for (let index = 0; index < 9; index++) {
      addPalm(court, -48 + index * 13, 20, 10 + (index % 3), 0.06, index * 0.7);
    }
    // Clear the forecourt (its world AABB) of generic blocks and park trees.
    clearSite(court.position.x, court.position.z, 46, 46);
    clearSite(court.position.x + along[0] * 40, court.position.z + along[1] * 40, 26, 26);
    clearSite(court.position.x - along[0] * 40, court.position.z - along[1] * 40, 26, 26);
    // Collision: the bounding box of this L-shaped plan would cover the
    // forecourt and the neighbouring hospital blocks, so the masses are
    // tiled with runs of 8 m cells instead.
    boundsCollider = false;
    const insidePlan = (x: number, z: number) => {
      let inside = false;
      for (let index = 0, prev = points.length - 1; index < points.length; prev = index++) {
        const [ax, az] = points[index];
        const [bx, bz] = points[prev];
        if ((az > z) !== (bz > z) && x < ax + ((z - az) * (bx - ax)) / (bz - az)) inside = !inside;
      }
      return inside;
    };
    const CELL = 8;
    for (let z = -mass.depth / 2 + CELL / 2; z < mass.depth / 2; z += CELL) {
      let runStart: number | null = null;
      for (let x = -mass.width / 2 + CELL / 2; x < mass.width / 2 + CELL; x += CELL) {
        // A cell counts when any part of it (centre or a corner) is under
        // the plan, so the diagonal spine leaves no open slivers.
        const filled = x < mass.width / 2 && [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].some(([cx, cz]) => (
          insidePlan(x + mass.x + (cx * CELL) / 2, z + mass.z + (cz * CELL) / 2)
        ));
        if (filled && runStart === null) runStart = x;
        if (!filled && runStart !== null) {
          const runEnd = x - CELL;
          solidBox(mass.x + (runStart + runEnd) / 2, mass.z + z, (runEnd - runStart) / 2 + CELL / 2, CELL / 2, H + 1.2);
          runStart = null;
        }
      }
    }
    solid(dome.position.x, dome.position.z, 6.5, H + 12);
    solid(entrance.position.x + FRONT[0] * 2, entrance.position.z + FRONT[1] * 2, 7, 21);
    colliderTop = H + 1.2;
    perchTarget = [dome.position.x, dome.position.z];
  }
  return { colliderTop, perchTarget, boundsCollider };
}
