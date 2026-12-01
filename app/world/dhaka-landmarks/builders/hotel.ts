import * as THREE from "three";
import { clamp } from "../../../lib/math";
import { polygonShape } from "../../osm-world";
import type { MapPoint } from "../../types";
import type { QuadPoint } from "../toolkit";
import type { LandmarkBuildContext } from "../context";

export function buildHotel(ctx: LandmarkBuildContext) {
  const {
    anchor, partOutline, slab, ribbonGlass, whiteStone, wallEdges, offsetPolygon, addOnWall, group, rectPane, accent,
    addQuads, glass, atriumGlass, solid,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // Four Points by Sheraton (Doreen Tower), Gulshan 2: a slim white
  // panelled wedge with a ledge at every floor, a green glass sail that
  // sweeps up its curved NE face and widens toward the top, a glazed sky
  // lounge under a cantilevered, upswept prow canopy reaching toward
  // Gulshan Avenue, and a gold perforated screen on the podium's NE corner.
  const TOWER = 498432169;
  const mass = anchor(TOWER);
  const local = partOutline(TOWER);
  if (mass && local) {
    const ring = local.map(([x, z]) => [x + mass.x, z + mass.z] as MapPoint);
    const NE_X = Math.SQRT1_2;
    const NE_Z = -Math.SQRT1_2;
    const ROOF = mass.height;
    // Podium: grey glass all round, the gold screen on the NE corner.
    slab(TOWER, 0, 14, 1.03, ribbonGlass);
    slab(TOWER, 14, 0.6, 1.06, whiteStone);
    for (const edge of wallEdges(offsetPolygon(ring, 0.7))) {
      if (edge.nx * NE_X + edge.nz * NE_Z < 0.25) continue;
      addOnWall(group, edge, edge.length / 2, 1.2, rectPane(edge.length + 0.05, 12.4), accent, 0.02);
    }
    // A projecting white ledge at every floor.
    for (let y = 17.6; y < ROOF - 1; y += 3.6) slab(TOWER, y, 0.32, 1.05, whiteStone);
    // The glass sail: a band across the NE face, narrow over the podium
    // and opening out toward the top, standing proud of the ledges.
    const sailEdges = wallEdges(offsetPolygon(ring, 0.75)).filter((edge) => edge.nx * NE_X + edge.nz * NE_Z > 0.45);
    const sailLength = sailEdges.reduce((sum, edge) => sum + edge.length, 0);
    const sailQuads: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]> = [];
    for (let y = 14.6; y < ROOF; y += 3.6) {
      const top = Math.min(ROOF, y + 3.6);
      // One edge runs straight up by the E corner; the other swings out
      // toward the N corner in a concave curve as the sail climbs.
      const rise = clamp((y - 14) / 70, 0, 1);
      const to = sailLength - 1.6;
      const from = Math.max(1.4, to - (3.2 + (sailLength - 6.5) * Math.sqrt(rise)));
      let start = 0;
      for (const edge of sailEdges) {
        const a = Math.max(from, start) - start;
        const b = Math.min(to, start + edge.length) - start;
        if (b > a + 0.05) {
          const p0: [number, number] = [edge.ax + edge.dx * a, edge.az + edge.dz * a];
          const p1: [number, number] = [edge.ax + edge.dx * b, edge.az + edge.dz * b];
          sailQuads.push([[p0[0], y, p0[1]], [p1[0], y, p1[1]], [p1[0], top, p1[1]], [p0[0], top, p0[1]], [edge.nx, 0, edge.nz]]);
        }
        start += edge.length;
      }
    }
    addQuads(group, sailQuads, glass);
    // The narrow glass strip up the N corner, and the column of punched
    // windows on the plain SW face.
    for (const edge of wallEdges(ring)) {
      const facing = edge.nx * NE_X + edge.nz * NE_Z;
      if (edge.nz < -0.8 && facing < 0.6) {
        addOnWall(group, edge, edge.length * 0.78, 15, rectPane(4, ROOF - 16), glass, 0.75);
      } else if (edge.length > 18 && facing < -0.6) {
        for (let y = 16.2; y < ROOF - 3; y += 3.6) {
          for (const along of [0.42, 0.58]) addOnWall(group, edge, edge.length * along, y, rectPane(1.4, 1.9), ribbonGlass, 0.36);
        }
      }
    }
    // Sky lounge, then the cantilevered prow canopy sweeping up to the NE.
    slab(TOWER, ROOF, 4.2, 0.96, atriumGlass);
    let plate = offsetPolygon(ring, 1.2);
    plate = plate.map(([x, z]) => {
      const reach = (x - mass.x) * NE_X + (z - mass.z) * NE_Z;
      const push = reach > 0 ? 5 * Math.min(1, reach / 10) : 0;
      return [x + NE_X * push, z + NE_Z * push] as MapPoint;
    });
    const plateGeometry = new THREE.ExtrudeGeometry(polygonShape(plate), { depth: 1.1, bevelEnabled: false, curveSegments: 1 });
    plateGeometry.rotateX(-Math.PI / 2);
    const platePositions = plateGeometry.getAttribute("position");
    let prowReach = -Infinity;
    for (let index = 0; index < platePositions.count; index++) {
      const reach = (platePositions.getX(index) - mass.x) * NE_X + (platePositions.getZ(index) - mass.z) * NE_Z;
      prowReach = Math.max(prowReach, reach);
      platePositions.setY(index, platePositions.getY(index) + (Math.max(0, reach) / 10) ** 2 * 1.6);
    }
    plateGeometry.computeVertexNormals();
    const canopy = new THREE.Mesh(plateGeometry, glass);
    canopy.position.y = ROOF + 4.2;
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    group.add(canopy);
    const prowX = mass.x + NE_X * (prowReach - 2.5);
    const prowZ = mass.z + NE_Z * (prowReach - 2.5);
    solid(prowX, prowZ, 3, ROOF + 7.5);
    perchTarget = [prowX, prowZ];
    colliderTop = ROOF + 5.3;
  }
  return { colliderTop, perchTarget };
}
