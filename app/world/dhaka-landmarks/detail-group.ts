import * as THREE from "three";
import { clamp } from "../../lib/math";
import { type DhakaLandmark, LANDMARK_MODULE_BY_KIND } from "../landmark-data";
import { polygonShape } from "../osm-world";
import type { MapPoint } from "../types";
import type { LandmarkToolkit } from "./toolkit";
import type { LandmarkFootprints } from "./footprints";
import type { LandmarkSetup } from "./context";

export function createDetailGroup(ctx: LandmarkToolkit & LandmarkFootprints & Pick<LandmarkSetup, "proceduralKinds" | "root">) {
  const { allBounds, proceduralKinds, root, partBounds, partOutlines, wallEdges, offsetPolygon } = ctx;
  const detailGroup = (landmark: DhakaLandmark) => {
    const bounds = allBounds.get(landmark.kind)!;
    const group = new THREE.Group();
    group.name = `${landmark.label} signature architecture`;
    group.position.set((bounds.minX + bounds.maxX) / 2, 0.9, (bounds.minZ + bounds.maxZ) / 2);
    if (proceduralKinds.has(landmark.kind) || LANDMARK_MODULE_BY_KIND.has(landmark.kind)) group.rotation.y = landmark.heading;
    root.add(group);
    const anchor = (osmId: number) => {
      const part = partBounds.get(osmId);
      if (!part) return null;
      return {
        x: (part.minX + part.maxX) / 2 - group.position.x,
        z: (part.minZ + part.maxZ) / 2 - group.position.z,
        width: part.maxX - part.minX,
        depth: part.maxZ - part.minZ,
        height: part.height,
      };
    };
    // The wall line of one part, re-centred on that part so a mesh built from it
    // can be positioned and scaled about its own middle.
    const outline = (osmId: number) => {
      const points = partOutlines.get(osmId);
      const part = partBounds.get(osmId);
      if (!points || !part) return null;
      const centreX = (part.minX + part.maxX) / 2;
      const centreZ = (part.minZ + part.maxZ) / 2;
      return points.map(([x, z]) => [x - centreX, z - centreZ] as MapPoint);
    };
    // The same wall line in the detail group's own coordinates.
    const walls = (osmId: number) => {
      const points = partOutlines.get(osmId);
      return points ? wallEdges(points.map(([x, z]) => [x - group.position.x, z - group.position.z] as MapPoint)) : [];
    };
    // A slab that follows a part's outline: string courses, cornices, parapets
    // and roof finishes. Outward slabs (`grow > 1`) offset every edge along its
    // true normal so concave and radial walls never lie coplanar with the mass;
    // inset roof finishes (`grow < 1`) are thickened enough to stay clean at
    // distance.
    const slabGeometries = new Map<string, THREE.BufferGeometry>();
    const slab = (osmId: number, y: number, height: number, grow: number, material: THREE.Material) => {
      const local = outline(osmId);
      const seat = anchor(osmId);
      if (!local || !seat) return null;
      const outset = grow > 1 ? clamp((grow - 1) * Math.min(seat.width, seat.depth) * 0.5, 0.24, 1.5) : 0;
      const depth = grow < 1 ? Math.max(0.18, height) : height;
      const key = `${osmId}:${depth.toFixed(3)}:${outset.toFixed(3)}`;
      let geometry = slabGeometries.get(key);
      if (!geometry) {
        const ring = outset > 0 ? offsetPolygon(local, outset) : local;
        geometry = new THREE.ExtrudeGeometry(polygonShape(ring), { depth, bevelEnabled: false, curveSegments: 1 });
        geometry.rotateX(-Math.PI / 2);
        slabGeometries.set(key, geometry);
      }
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(seat.x, y, seat.z);
      if (grow < 1) mesh.scale.set(grow, 1, grow);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };
    // A part's own axes: a child group centred on its tightest bounding
    // rectangle and turned so local +Z faces `facing`. Details built in it line
    // up with walls that are not square to the map.
    const frame = (osmId: number, facing: [number, number]) => {
      const points = partOutlines.get(osmId);
      const part = partBounds.get(osmId);
      if (!points || !part) return null;
      let best: { area: number; cos: number; sin: number; minU: number; maxU: number; minV: number; maxV: number } | null = null;
      for (let index = 0; index < points.length; index++) {
        const [ax, az] = points[index];
        const [bx, bz] = points[(index + 1) % points.length];
        const length = Math.hypot(bx - ax, bz - az);
        if (length < 0.5) continue;
        const cos = (bx - ax) / length;
        const sin = (bz - az) / length;
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
        for (const [x, z] of points) {
          const u = x * cos + z * sin;
          const v = -x * sin + z * cos;
          minU = Math.min(minU, u); maxU = Math.max(maxU, u);
          minV = Math.min(minV, v); maxV = Math.max(maxV, v);
        }
        const area = (maxU - minU) * (maxV - minV);
        if (!best || area < best.area) best = { area, cos, sin, minU, maxU, minV, maxV };
      }
      if (!best) return null;
      const centreU = (best.minU + best.maxU) / 2;
      const centreV = (best.minV + best.maxV) / 2;
      const axes = [
        { x: best.cos, z: best.sin, half: (best.maxU - best.minU) / 2, across: (best.maxV - best.minV) / 2 },
        { x: -best.cos, z: -best.sin, half: (best.maxU - best.minU) / 2, across: (best.maxV - best.minV) / 2 },
        { x: -best.sin, z: best.cos, half: (best.maxV - best.minV) / 2, across: (best.maxU - best.minU) / 2 },
        { x: best.sin, z: -best.cos, half: (best.maxV - best.minV) / 2, across: (best.maxU - best.minU) / 2 },
      ];
      const front = axes.reduce((a, b) => (b.x * facing[0] + b.z * facing[1] > a.x * facing[0] + a.z * facing[1] ? b : a));
      const local = new THREE.Group();
      local.position.set(
        centreU * best.cos - centreV * best.sin - group.position.x,
        0,
        centreU * best.sin + centreV * best.cos - group.position.z,
      );
      local.rotation.y = Math.atan2(front.x, front.z);
      group.add(local);
      return { g: local, hx: front.across, hz: front.half, height: part.height };
    };
    return {
      group,
      anchor,
      outline,
      walls,
      slab,
      frame,
      top: bounds.top > 0 ? bounds.top : landmark.altitude,
    };
  };
  return { detailGroup };
}

export type LandmarkDetailFactory = ReturnType<typeof createDetailGroup>;
export type LandmarkDetail = ReturnType<LandmarkDetailFactory["detailGroup"]>;
