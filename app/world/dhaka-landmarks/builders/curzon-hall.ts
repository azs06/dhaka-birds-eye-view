import * as THREE from "three";
import type { MapPoint } from "../../types";
import type { LandmarkBuildContext } from "../context";

export function buildCurzonHall(ctx: LandmarkBuildContext) {
  const {
    anchor, partOutlines, group, addBays, walls, pointedArch, archDark, deepBrick, slab, whiteStone, roofTerrace,
    addCone, terracotta, addBox, redBrick, addChhatri, solid, addCylinder, addLathe, domeProfile, lawn, clearSite,
  } = ctx;
  let perchTarget = ctx.perchTarget;
  // Curzon Hall (1904): a two-storey deep red brick hall with cusped
  // two-tier arcades and white balustrades on every wing, a parapet of
  // small domed finials, and on the north front the tall entrance tower
  // with its corbelled cornice, a big white-latticed Mughal arch window
  // and chhatris on top, flanked by octagonal turrets under open
  // terracotta-domed kiosks at the corners of the centre bay and the end
  // pavilions. Footprint mode: world axes, the front faces north (-z).
  const HALL = 264272612;
  const mass = anchor(HALL);
  const points = partOutlines.get(HALL);
  if (mass && points) {
    const H = mass.height;
    const local = points.map(([x, z]) => [x - group.position.x, z - group.position.z] as MapPoint);
    addBays(group, walls(HALL), {
      bay: 4.3, minEdge: 4,
      storeys: [
        { y: 1.0, opening: pointedArch(2.5, 4.4) },
        { y: 7.1, opening: pointedArch(2.5, 4.2) },
      ],
      opening: archDark,
      pier: { width: 0.75, depth: 0.5, bottom: 0, top: H, material: deepBrick },
    });
    // White balustrades at the foot of each arcade tier, and the parapet.
    slab(HALL, 0.9, 0.5, 1.02, whiteStone);
    slab(HALL, 6.3, 0.75, 1.022, whiteStone);
    slab(HALL, H - 0.5, 0.5, 1.026, deepBrick);
    slab(HALL, H, 1.0, 1.012, whiteStone);
    slab(HALL, H + 1.0, 0.08, 0.955, roofTerrace);
    // Small domed finials along the parapet, about every 4 m.
    for (const edge of walls(HALL)) {
      const count = Math.floor(edge.length / 4);
      for (let index = 0; index <= count; index++) {
        const along = count > 0 ? (edge.length * index) / count : edge.length / 2;
        addCone(group, 0.42, 1.3, [edge.ax + edge.dx * along + edge.nx * 0.3, H + 1.65, edge.az + edge.dz * along + edge.nz * 0.3], terracotta, 5);
      }
    }
    // The entrance tower on the north tip of the centre bay.
    const tip = local.reduce((a, b) => (b[1] < a[1] ? b : a));
    const neighbours = local.filter(([, z]) => z < tip[1] + 0.6);
    const towerX = neighbours.reduce((sum, [x]) => sum + x, 0) / neighbours.length;
    const TOWER = 9;
    const towerZ = tip[1] + TOWER / 2;
    const front = tip[1] - 0.06;
    const TOP = 24;
    addBox(group, [TOWER, TOP, TOWER], [towerX, TOP / 2, towerZ], redBrick);
    addBox(group, [TOWER + 0.6, 0.5, TOWER + 0.6], [towerX, 6.6, towerZ], whiteStone);
    addBox(group, [TOWER + 0.5, 0.6, TOWER + 0.5], [towerX, 16, towerZ], whiteStone);
    addBox(group, [TOWER + 1.6, 1.3, TOWER + 1.6], [towerX, TOP - 1.1, towerZ], deepBrick);
    addBox(group, [TOWER + 1.2, 1.0, TOWER + 1.2], [towerX, TOP + 0.5, towerZ], whiteStone);
    addBox(group, [TOWER + 0.8, 0.08, TOWER + 0.8], [towerX, TOP + 1.04, towerZ], roofTerrace);
    const tall = new THREE.Mesh(pointedArch(3.2, 6.4), archDark);
    tall.position.set(towerX, 0.3, front);
    tall.rotation.y = Math.PI;
    group.add(tall);
    const jali = new THREE.Mesh(pointedArch(5, 6), whiteStone);
    jali.position.set(towerX, 8.4, front);
    jali.rotation.y = Math.PI;
    group.add(jali);
    const jaliDark = new THREE.Mesh(pointedArch(3.6, 3.4), archDark);
    jaliDark.position.set(towerX, 8.9, front - 0.06);
    jaliDark.rotation.y = Math.PI;
    group.add(jaliDark);
    // The row of small pointed arches under the corbelled cornice.
    for (const [nx, nz] of [[0, -1], [1, 0], [-1, 0]] as const) {
      for (const t of [-3, -1.5, 0, 1.5, 3]) {
        const small = new THREE.Mesh(pointedArch(0.8, 1.7), archDark);
        small.position.set(towerX + nx * (TOWER / 2 + 0.06) + (nz !== 0 ? t : 0), TOP - 3.9, towerZ + nz * (TOWER / 2 + 0.06) + (nx !== 0 ? t : 0));
        small.rotation.y = Math.atan2(nx, nz);
        group.add(small);
      }
    }
    // Two corner chhatris on the front of the tower top, three small kiosks between.
    for (const side of [-1, 1]) {
      addChhatri(group, [towerX + side * 3.1, TOP + 1.1, towerZ - 2.9], 2.7, deepBrick, terracotta);
      solid(towerX + side * 3.1, towerZ - 2.9, 1.6, TOP + 5.5);
    }
    for (const t of [-1.3, 0, 1.3]) {
      addCylinder(group, 0.45, 0.45, 1.3, [towerX + t, TOP + 1.7, towerZ - 3.6], deepBrick, 6);
      addLathe(group, domeProfile(0.55, 0.7, 0.1, 5), 6, [towerX + t, TOP + 2.35, towerZ - 3.6], terracotta);
    }
    solid(towerX, towerZ, TOWER / 2 + 0.8, TOP + 1.1);
    perchTarget = [towerX, towerZ + 1.5];
    // Octagonal turrets with open kiosks: the centre bay's four corners
    // and the end pavilions' front corners.
    const nearest = (x: number, z: number) => local.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a));
    const bayFront = local.filter(([x, z]) => z < -9 && Math.abs(x - towerX) > 8);
    const corners: Array<[MapPoint, number, number]> = bayFront.map((point) => [point, 17, 2.7]);
    for (const [x, z] of bayFront) corners.push([nearest(x, z + 8.5), 17, 2.7]);
    for (const side of [-1, 1]) corners.push([nearest(side * mass.width, -mass.depth), 16, 2.3]);
    for (const [[x, z], top, size] of corners) {
      addCylinder(group, 1.25, 1.35, top, [x, top / 2, z], deepBrick, 8);
      addCylinder(group, 1.6, 1.6, 0.4, [x, top - 0.2, z], whiteStone, 8);
      addChhatri(group, [x, top, z], size, deepBrick, terracotta);
      solid(x, z, 1.4, top + size * 1.6);
    }
    // The north lawn stays open.
    addBox(group, [100, 0.1, 56], [towerX, 0.05, tip[1] - 10], lawn).castShadow = false;
    clearSite(towerX, tip[1] - 22, 50, 21);
  }
  return { perchTarget };
}
