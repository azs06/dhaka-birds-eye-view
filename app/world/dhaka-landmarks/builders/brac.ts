import type { MapPoint } from "../../types";
import type { LandmarkBuildContext } from "../context";

export function buildBrac(ctx: LandmarkBuildContext) {
  const {
    anchor, partOutlines, slab, boardConcrete, roofGrey, addBox, group, plantGrey, wallEdges, darkGlass, addCylinder,
    landmarkCanopy, landmarkKrishnachura, addLandmarkTree, clearSite,
  } = ctx;
  let colliderTop = ctx.colliderTop;
  let perchTarget = ctx.perchTarget;
  // BRAC Centre, Mohakhali (21 floors, 81 m): board-marked grey fair-faced
  // concrete, not brick. Every floor is a deep projecting concrete ledge
  // over a recessed dark ribbon window, so the tower reads as strong
  // grey and black strata, held between plain concrete corner piers. A
  // dark glazed stair slot runs full height in the re-entrant corner of
  // the north entrance notch, where a coffered canopy on round pilotis
  // shelters the drop-off under rain trees and krishnachura.
  const TOWER = 229029081;
  const mass = anchor(TOWER);
  const ring = partOutlines.get(TOWER);
  if (mass && ring) {
    const H = mass.height;
    const FLOOR = 3.7;
    slab(TOWER, 0, 7.8, 1.012, boardConcrete);
    for (let y = 8.6; y < H - 2; y += FLOOR) slab(TOWER, y, 1.15, 1.065, boardConcrete);
    slab(TOWER, H - 0.6, 2, 1.075, boardConcrete);
    slab(TOWER, H + 1.4, 0.1, 0.93, roofGrey);
    addBox(group, [8, 3.2, 6], [mass.x - 3, H + 3, mass.z + 4], boardConcrete);
    addBox(group, [4, 2.2, 3], [mass.x + 6, H + 2.5, mass.z - 3], plantGrey);
    // Corner piers on the convex corners; the stair slot in the notch.
    const points = ring.map(([x, z]) => [x - group.position.x, z - group.position.z] as MapPoint);
    let area = 0;
    points.forEach(([ax, az], index) => {
      const [bx, bz] = points[(index + 1) % points.length];
      area += ax * bz - bx * az;
    });
    const edges = wallEdges(points);
    points.forEach(([px, pz], index) => {
      const [ax, az] = points[(index - 1 + points.length) % points.length];
      const [bx, bz] = points[(index + 1) % points.length];
      const cross = (px - ax) * (bz - pz) - (pz - az) * (bx - px);
      const outgoing = edges.find((edge) => Math.abs(edge.ax - px) < 0.01 && Math.abs(edge.az - pz) < 0.01) ?? edges[0];
      const incoming = edges.find((edge) => Math.abs(edge.ax - ax) < 0.01 && Math.abs(edge.az - az) < 0.01) ?? edges[0];
      if (cross * area > 0) {
        const pier = addBox(group, [2.6, H + 1.6, 2.6], [px, (H + 1.6) / 2, pz], boardConcrete);
        pier.rotation.y = outgoing.rotationY;
        return;
      }
      // Re-entrant corner: a dark glazed slot standing out past the
      // ledges, between two concrete fins along the notch walls.
      let nx = outgoing.nx + incoming.nx;
      let nz = outgoing.nz + incoming.nz;
      const length = Math.hypot(nx, nz) || 1;
      nx /= length;
      nz /= length;
      const slot = addBox(group, [3.6, H - 8.2, 0.6], [px + nx * 1.5, 8.2 + (H - 8.2) / 2, pz + nz * 1.5], darkGlass);
      slot.rotation.y = Math.atan2(nx, nz);
      for (const edge of [outgoing, incoming]) {
        const along = edge === outgoing ? 2.4 : edge.length - 2.4;
        const fin = addBox(group, [0.8, H - 8, 2.4], [edge.ax + edge.dx * along + edge.nx * 1.1, 8 + (H - 8) / 2, edge.az + edge.dz * along + edge.nz * 1.1], boardConcrete);
        fin.rotation.y = edge.rotationY;
      }
    });
    // The coffered drop-off canopy on round pilotis in the north notch.
    const canopyX = mass.x + 8.5;
    const canopyZ = mass.z - 15.5;
    addBox(group, [14, 1, 10.5], [canopyX, 7.4, canopyZ], boardConcrete);
    for (const offset of [-4.2, 0, 4.2]) addBox(group, [0.5, 0.9, 10.3], [canopyX + offset, 6.5, canopyZ], plantGrey);
    for (const [ox, oz] of [[-5.5, -4.6], [0, -4.6], [5.5, -4.6], [5.5, 2.5]] as const) {
      addCylinder(group, 0.45, 0.45, 6.9, [canopyX + ox, 3.45, canopyZ + oz], boardConcrete, 8);
    }
    for (const [tx, tz, radius, canopy] of [
      [-9, -30, 6.2, landmarkCanopy],
      [5, -32, 5.6, landmarkKrishnachura],
      [19, -27, 6, landmarkCanopy],
      [-22, -24, 5.2, landmarkKrishnachura],
    ] as const) {
      addLandmarkTree(group, mass.x + tx, mass.z + tz, radius, 7.5, canopy);
    }
    clearSite(mass.x, mass.z - 30, 28, 11);
    colliderTop = H + 1.6;
    perchTarget = [mass.x + 12, mass.z - 4];
  }
  return { colliderTop, perchTarget };
}
