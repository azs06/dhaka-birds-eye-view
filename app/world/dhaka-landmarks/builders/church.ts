import * as THREE from "three";
import type { MapPoint } from "../../types";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildChurch(ctx: LandmarkBuildContext) {
  const {
    anchor, partOutline, offsetPolygon, addQuads, group, tileRoof, slab, cream, salmon, ribbonGlass, roofGrey,
    wallEdges, addCylinder, roundArch, addBox, trianglePane, whiteStone, monumentRed, solid, plazaBrick, carnivalBlue,
    clearSite, addLandmarkTree,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Holy Rosary Church, Tejgaon: a modern quarter-fan hall whose three
  // tiers of shallow red clay-tile roof step up toward the apex, each tier
  // lifted on a ribbon of grey louvred clerestory under a cream fascia
  // with a pink edge line. The glazed ground floor sits behind a ring of
  // pink columns. At the apex stands the arched "tombstone" lantern tower:
  // a cream frame round a full-height panel of grey louvres, crossed in red.
  const HALL = 717625483;
  const MIDDLE = 983631142;
  const INNER = 983631141;
  const TOWER = 983631140;
  const hall = anchor(HALL);
  const tower = anchor(TOWER);
  // A tier's wall line in this group's coordinates.
  const ring = (osmId: number) => {
    const seat = anchor(osmId);
    const local = partOutline(osmId);
    return seat && local ? local.map(([x, z]) => [x + seat.x, z + seat.z] as MapPoint) : null;
  };
  if (hall && tower) {
    const apexX = tower.x;
    const apexZ = tower.z;
    // The fan opens away from the tower, toward the forecourt (NW).
    let faceX = hall.x - apexX;
    let faceZ = hall.z - apexZ;
    const faceLength = Math.hypot(faceX, faceZ) || 1;
    faceX /= faceLength;
    faceZ /= faceLength;
    // A shallow tile roof rising from a tier's eave line to the apex. The
    // part of it inside the next tier up is buried in that tier's mass.
    const tierRoof = (osmId: number, eaveY: number, rise: number, overhang: number) => {
      const points = ring(osmId);
      if (!points) return;
      const eave = offsetPolygon(points, overhang);
      const quads: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]> = [];
      const apex: QuadPoint = [apexX, eaveY + rise, apexZ];
      eave.forEach(([ax, az], index) => {
        const [bx, bz] = eave[(index + 1) % eave.length];
        quads.push([[ax, eaveY, az], [bx, eaveY, bz], apex, apex, [0, 1, 0]]);
      });
      addQuads(group, quads, tileRoof);
      // Cream fascia with its pink edge line, closing the eave underneath.
      slab(osmId, eaveY - 0.6, 0.6, 1 + overhang / 4, cream);
      slab(osmId, eaveY - 0.78, 0.18, 1 + overhang / 4, salmon);
    };
    // Glazed ground floor, proud of every wall the tiers share with it.
    slab(HALL, 0, 5.4, 1.01, ribbonGlass);
    // Louvred clerestories: the middle and inner tiers above the roof below.
    slab(MIDDLE, 5.6, 3.2, 1.02, roofGrey);
    slab(INNER, 8.8, 3.0, 1.02, roofGrey);
    tierRoof(HALL, 5.4, 1.3, 1.6);
    tierRoof(MIDDLE, 9.0, 1.3, 0.9);
    tierRoof(INNER, 12.0, 1.2, 0.9);
    // Pink columns carrying the lowest eave, just inside its fascia.
    const hallRing = ring(HALL);
    if (hallRing) {
      for (const edge of wallEdges(offsetPolygon(hallRing, 1.0))) {
        if (edge.length < 3) continue;
        const count = Math.max(1, Math.round(edge.length / 4.2));
        for (let index = 0; index < count; index++) {
          const along = (index + 0.5) * (edge.length / count);
          addCylinder(group, 0.32, 0.32, 4.7, [edge.ax + edge.dx * along, 2.35, edge.az + edge.dz * along], salmon, 7);
        }
      }
    }
    // The arched lantern tower, its louvred faces turned down the fan.
    const lantern = new THREE.Group();
    lantern.position.set(apexX, 11.8, apexZ);
    lantern.rotation.y = Math.atan2(faceX, faceZ);
    group.add(lantern);
    const LANTERN_W = 10;
    const LANTERN_H = 14.2;
    const LANTERN_D = 6;
    const archShape = new THREE.Shape();
    archShape.moveTo(-LANTERN_W / 2, 0);
    archShape.lineTo(LANTERN_W / 2, 0);
    archShape.lineTo(LANTERN_W / 2, LANTERN_H - LANTERN_W / 2);
    archShape.absarc(0, LANTERN_H - LANTERN_W / 2, LANTERN_W / 2, 0, Math.PI, false);
    archShape.lineTo(-LANTERN_W / 2, 0);
    const lanternGeometry = new THREE.ExtrudeGeometry(archShape, { depth: LANTERN_D, bevelEnabled: false, curveSegments: 10 });
    lanternGeometry.translate(0, 0, -LANTERN_D / 2);
    const frameMesh = new THREE.Mesh(lanternGeometry, cream);
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    lantern.add(frameMesh);
    for (const side of [1, -1]) {
      const louvre = new THREE.Mesh(roundArch(7.6, 12.2), roofGrey);
      louvre.position.set(0, 1.1, side * (LANTERN_D / 2 + 0.06));
      louvre.rotation.y = side > 0 ? 0 : Math.PI;
      lantern.add(louvre);
      // Slats across the louvre panel.
      for (let y = 2.2; y < 12.4; y += 1.15) {
        const half = y > 8.4 ? Math.sqrt(Math.max(0, 3.8 * 3.8 - (y - 9.5) ** 2)) : 3.8;
        if (half < 0.8) continue;
        addBox(lantern, [half * 2 - 0.3, 0.16, 0.14], [0, y, side * (LANTERN_D / 2 + 0.12)], ribbonGlass);
      }
    }
    const plaque = new THREE.Mesh(trianglePane(3.6, 2.6), whiteStone);
    plaque.position.set(0, 0.5, LANTERN_D / 2 + 0.22);
    lantern.add(plaque);
    addBox(lantern, [0.55, 4.2, 0.55], [0, LANTERN_H + 2.1, 0], monumentRed);
    addBox(lantern, [2.6, 0.55, 0.55], [0, LANTERN_H + 2.8, 0], monumentRed);
    solid(apexX, apexZ, 5, 11.8 + LANTERN_H);
    // Perch on the crown of the arch, beside the cross.
    perchTarget = [apexX + faceZ * 1.6, apexZ - faceX * 1.6];
    // Herringbone brick forecourt with the blue basin and the Marian statue.
    const courtX = apexX + faceX * 56;
    const courtZ = apexZ + faceZ * 56;
    const court = addBox(group, [30, 0.24, 22], [courtX, 0.12, courtZ], plazaBrick);
    court.rotation.y = Math.atan2(faceX, faceZ) + Math.PI / 2;
    const basinX = apexX + faceX * 50;
    const basinZ = apexZ + faceZ * 50;
    addCylinder(group, 4.6, 4.6, 0.55, [basinX, 0.28, basinZ], whiteStone, 18);
    addCylinder(group, 4.0, 4.0, 0.2, [basinX, 0.5, basinZ], carnivalBlue, 18);
    const statueX = apexX + faceX * 57;
    const statueZ = apexZ + faceZ * 57;
    addBox(group, [1.8, 1.6, 1.8], [statueX, 0.8, statueZ], whiteStone);
    addCylinder(group, 0.45, 0.7, 2.4, [statueX, 2.8, statueZ], carnivalBlue, 7);
    addCylinder(group, 0.3, 0.3, 0.55, [statueX, 4.2, statueZ], whiteStone, 6);
    clearSite(courtX, courtZ, 18, 18);
    for (const [along, across] of [[62, 14], [62, -14], [44, 22], [44, -22]] as const) {
      addLandmarkTree(group, apexX + faceX * along + faceZ * across, apexZ + faceZ * along - faceX * across, 3.6, 7.5);
    }
  }
  colliderTop = 13;
  return { colliderTop, perchTarget };
}
