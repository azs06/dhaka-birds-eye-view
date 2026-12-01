import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  ELEVATED_ROAD_PIER_KEEP_OUT, ELEVATED_ROAD_STYLES, ELEVATED_ROAD_WAY_IDS, elevatedDeckBelow,
  type ElevatedRoadLayout,
} from "../elevated-roads";
import { distanceToSegmentSquared, pointInPolygon } from "../../lib/math";
import type { BuildingCollider } from "../colliders";
import { coordinatesToWorld } from "../geo";
import { waterLineWidth } from "../roads";
import { elevatedRoadCorridor, elevatedRoadLayouts } from "../transit-corridors";
import type { MapPoint, OsmMapData } from "../types";
import type { QuadPoint } from "./toolkit";
import type { LandmarkToolkit } from "./toolkit";
import type { LandmarkSetup } from "./context";

export function addElevatedRoads(ctx: LandmarkToolkit & Pick<LandmarkSetup, "root" | "scene">) {
  const { root, concrete, unitBox, addLabel, scene } = ctx;
  // ELEVATED ROADS: every structure in the ELEVATED_ROADS table (see
  // elevated-roads.ts for the format), swept as a box-girder deck per chain.
  // A deck is one vertex-coloured mesh per structure per square kilometre, so
  // the frustum can drop most of a long viaduct; piers are two instanced
  // meshes per structure. Low ramp ends stand on solid walls instead of piers.
  const buildElevatedRoads = () => {
    const elevatedRoot = new THREE.Group();
    elevatedRoot.name = "Elevated roads";
    root.add(elevatedRoot);
    const deckMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.86 });
    const columnGeometry = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).translate(0, 0.5, 0);
    const bladeGeometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    // A lamp post standing on the parapet line: mast, arm reaching +x, lantern.
    const lampGeometry = mergeGeometries([
      new THREE.BoxGeometry(0.24, 9, 0.24).translate(0, 4.5, 0),
      new THREE.BoxGeometry(2.6, 0.16, 0.16).translate(1.2, 8.9, 0),
      new THREE.BoxGeometry(0.9, 0.2, 0.42).translate(2.3, 8.72, 0),
    ], false);
    const lampMaterial = new THREE.MeshStandardMaterial({ color: 0x4a5354, roughness: 0.6, metalness: 0.45 });
    // Marks a strip corner that sits on the girder's soffit, whatever its depth there.
    const SOFFIT = -1000;
    const DECK_CELL = 1000;
    const EDGE_SLAB = 0.45;
    const PARAPET_WIDTH = 0.45;
    const CAP_DEPTH = 1.4;
    // Decks lower than this stand on fill between walls and take no piers.
    const WALL_SOFFIT = 2.6;
    const tint = new THREE.Color();
    const deckColliders: BuildingCollider[] = [];
    type PierSet = {
      layout: ElevatedRoadLayout;
      shafts: THREE.InstancedMesh;
      caps: THREE.InstancedMesh;
    };
    const pierSets: PierSet[] = [];

    for (const layout of elevatedRoadLayouts()) {
      const { road, chains } = layout;
      const style = ELEVATED_ROAD_STYLES[road.style];
      const cells = new Map<string, { positions: number[]; colors: number[] }>();
      let pierCapacity = 0;
      for (const chain of chains) {
        const half = chain.half;
        const web = half * style.webRatio;
        pierCapacity += chain.pierStations.length;
        // Sibling chains may overlap at one level; a few centimetres between
        // their road surfaces stops a lane line fighting asphalt.
        const lift = chain.lift;
        for (let index = 0; index < chain.rings.length - 1; index++) {
          const p = chain.rings[index];
          const q = chain.rings[index + 1];
          const key = `${Math.floor((p.x + q.x) / 2 / DECK_CELL)}:${Math.floor((p.z + q.z) / 2 / DECK_CELL)}`;
          let cell = cells.get(key);
          if (!cell) cells.set(key, cell = { positions: [], colors: [] });
          const { positions, colors } = cell;
          // One strip of the cross-section between the two rings, from
          // [offset, height above the road surface] a to b. `out` is the way
          // it faces: sideways (-1 left, 1 right), up or down.
          const strip = (a: [number, number], b: [number, number], color: number, out: [number, number]) => {
            const corner = (ring: typeof p, [offset, rise]: [number, number]): QuadPoint => (
              [ring.x + ring.rx * offset, Math.max(0.2, ring.top + (rise === SOFFIT ? -ring.depth : rise)), ring.z + ring.rz * offset]
            );
            const [c0, c1, c2, c3] = [corner(p, a), corner(p, b), corner(q, b), corner(q, a)];
            const ux = c1[0] - c0[0], uy = c1[1] - c0[1], uz = c1[2] - c0[2];
            const vx = c2[0] - c0[0], vy = c2[1] - c0[1], vz = c2[2] - c0[2];
            const facing = (uy * vz - uz * vy) * p.rx * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * p.rz * out[0];
            const ring = facing >= 0 ? [c0, c1, c2, c3] : [c0, c3, c2, c1];
            positions.push(...ring[0], ...ring[1], ...ring[2], ...ring[0], ...ring[2], ...ring[3]);
            tint.setHex(color);
            for (let vertex = 0; vertex < 6; vertex++) colors.push(tint.r, tint.g, tint.b);
          };
          if (chain.atGrade) {
            // A link road on the ground: just its surface and kerbs.
            strip([-half, lift], [-0.16, lift], style.asphalt, [0, 1]);
            strip([-0.16, lift], [0.16, lift], 0xdad6c8, [0, 1]);
            strip([0.16, lift], [half, lift], style.asphalt, [0, 1]);
            for (const side of [-1, 1]) strip([side * half, lift], [side * half, -EDGE_SLAB], style.girder, [side, 0]);
            continue;
          }
          const onWalls = Math.max(p.top - p.depth, q.top - q.depth) < WALL_SOFFIT;
          const edges = [-1, 1].map((side) => {
            const parapet = p.parapet[side < 0 ? 0 : 1] && q.parapet[side < 0 ? 0 : 1];
            const edge = side * half;
            if (parapet) {
              const inner = side * (half - PARAPET_WIDTH);
              strip([inner, 0], [inner, style.parapetHeight], style.parapet, [-side, 0]);
              strip([inner, style.parapetHeight], [edge, style.parapetHeight], style.parapet, [0, 1]);
              strip([edge, style.parapetHeight], [edge, -EDGE_SLAB], style.parapet, [side, 0]);
            } else {
              strip([edge, 0], [edge, -EDGE_SLAB], style.girder, [side, 0]);
            }
            if (onWalls) strip([edge, -EDGE_SLAB], [edge, -40], style.girder, [side, 0]);
            else strip([edge, -EDGE_SLAB], [side * web, SOFFIT], style.soffit, [side * 0.4, -1]);
            return parapet ? side * (half - PARAPET_WIDTH) : edge;
          });
          if (style.laneLine) {
            // Lane lines split the carriageway into `lanes` equal lanes.
            const lanes = chain.lanes;
            let from = edges[0];
            for (let line = 1; line < lanes; line++) {
              const offset = (half - PARAPET_WIDTH) * ((2 * line) / lanes - 1);
              strip([from, lift], [offset - 0.16, lift], style.asphalt, [0, 1]);
              strip([offset - 0.16, lift], [offset + 0.16, lift], 0xdad6c8, [0, 1]);
              from = offset + 0.16;
            }
            strip([from, lift], [edges[1], lift], style.asphalt, [0, 1]);
          } else {
            strip([edges[0], lift], [edges[1], lift], style.asphalt, [0, 1]);
          }
          if (!onWalls) strip([-web, SOFFIT], [web, SOFFIT], style.soffit, [0, -1]);
        }
        // What the bird strikes: overlapping columns under the deck wherever
        // it is clear of the ground, as the Kuril ramps have.
        if (road.collide !== false && !chain.atGrade) {
          const step = Math.max(6, half * 1.4);
          for (let s = 0; s <= chain.length; s += step) {
            const { x, z, top } = chain.at(s);
            if (top > 2.4) deckColliders.push({ x, z, halfWidth: half + 0.8, halfDepth: half + 0.8, top: top + 0.4 });
          }
        }
      }
      for (const [key, { positions, colors }] of cells) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
        geometry.computeVertexNormals();
        const deck = new THREE.Mesh(geometry, deckMaterial);
        deck.name = `${road.key} deck ${key}`;
        deck.castShadow = true;
        deck.receiveShadow = true;
        deck.matrixAutoUpdate = false;
        elevatedRoot.add(deck);
      }
      // Portal piers (see placePiers) take two shafts.
      const shafts = new THREE.InstancedMesh(style.pier === "wall" ? bladeGeometry : columnGeometry, concrete, pierCapacity * 2);
      const caps = new THREE.InstancedMesh(unitBox, concrete, pierCapacity);
      for (const mesh of [shafts, caps]) {
        mesh.name = `${road.key} ${mesh === shafts ? "pier shafts" : "pier caps"}`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        elevatedRoot.add(mesh);
      }
      pierSets.push({ layout, shafts, caps });
      if (road.lampSpacing) {
        // Lamp posts down both parapets, staggered side to side.
        const spots: Array<{ x: number; z: number; top: number; turn: number }> = [];
        for (const chain of chains) {
          // Only the bridge itself is lit, not the link ramps beside it.
          if (!chain.pierStations.some((station) => station.river)) continue;
          for (const side of [-1, 1]) {
            for (let s = road.lampSpacing * (side < 0 ? 0.5 : 1); s < chain.length; s += road.lampSpacing) {
              const { x, z, tx, tz, top } = chain.at(s);
              if (top - chain.depthAt(s) < WALL_SOFFIT) continue;
              const reach = side * (chain.half - PARAPET_WIDTH / 2);
              // The arm (+x of the post) points back across the deck.
              spots.push({ x: x - tz * reach, z: z + tx * reach, top, turn: Math.atan2(side * tx, side * tz) });
            }
          }
        }
        const lamps = new THREE.InstancedMesh(lampGeometry, lampMaterial, spots.length);
        const lampMatrix = new THREE.Matrix4();
        spots.forEach((spot, index) => lamps.setMatrixAt(index, lampMatrix.makeRotationY(spot.turn).setPosition(spot.x, spot.top + style.parapetHeight - 0.2, spot.z)));
        lamps.name = `${road.key} lamps`;
        lamps.matrixAutoUpdate = false;
        lamps.computeBoundingBox();
        lamps.computeBoundingSphere();
        elevatedRoot.add(lamps);
      }
      if (road.label) {
        const middle = chains[0].at(road.labelAt ?? chains[0].length / 2);
        addLabel(new THREE.Vector3(middle.x, middle.top + 26, middle.z), road.label, elevatedRoot);
      }
    }

    // Piers stand every `pierSpacing` metres wherever the deck is up on its
    // girder. `blocked` reports a spot a pier must not stand on (open water,
    // the carriageway of a street crossing underneath); a blocked pier slides
    // along the deck to the nearest free spot, or is left out.
    const pierMatrix = new THREE.Matrix4();
    const pierPosition = new THREE.Vector3();
    const pierQuaternion = new THREE.Quaternion();
    const pierScale = new THREE.Vector3();
    const upAxis = new THREE.Vector3(0, 1, 0);
    const keepOut = ELEVATED_ROAD_PIER_KEEP_OUT.map(({ points, halfWidth }) => ({
      plan: points.map(([lat, lon]) => coordinatesToWorld(lat, lon)),
      halfWidth,
    }));
    // `strict` (portal legs, which stand off the deck's centre line) treats a
    // street running along the deck as blocking too, except on its centre
    // line: a leg may stand in the median or beyond the kerb, never in a lane.
    const placePiers = (blocked: (x: number, z: number, tx: number, tz: number, inWaterAllowed: boolean, strict?: boolean) => boolean) => {
      const layouts = elevatedRoadLayouts();
      for (const { layout, shafts, caps } of pierSets) {
        const { road, chains } = layout;
        const style = ELEVATED_ROAD_STYLES[road.style];
        let shaftCount = 0;
        let capCount = 0;
        // Stations left without a pier, for the dev diagnostics.
        let missing = 0;
        const clearOfKeepOut = (x: number, z: number) => !keepOut.some(({ plan, halfWidth }) => plan.some((point, index) => index > 0
          && distanceToSegmentSquared(x, z, plan[index - 1].x, plan[index - 1].y, point.x, point.y) < (halfWidth + style.pierRadius + 0.4) ** 2));
        for (const chain of chains) {
          if (chain.atGrade) continue;
          const web = chain.half * style.webRatio;
          for (const { s, river } of chain.pierStations) {
            if (shaftCount + 2 > shafts.instanceMatrix.count || capCount >= caps.instanceMatrix.count) break;
            let placed = false;
            let underDeck = false;
            // A main-span pier stands where the span puts it; the rest may slide.
            for (const shift of river ? [0] : [0, 5, -5, 10, -10, 15, -15]) {
              const { x, z, tx, tz, top } = chain.at(s + shift);
              const soffit = top - chain.depthAt(s + shift);
              if (soffit < WALL_SOFFIT) break;
              // Not through a lower deck or a link road at a crossing or merge.
              if (elevatedDeckBelow(layouts, chain, x, z, tx, tz, soffit, style.pierRadius + 0.4)) {
                underDeck = true;
                continue;
              }
              if (!clearOfKeepOut(x, z)) continue;
              if (!river && blocked(x, z, tx, tz, style.piersInWater)) continue;
              pierQuaternion.setFromAxisAngle(upAxis, Math.atan2(tx, tz));
              if (style.pier === "wall" && river) {
                // A blade as wide as the soffit on a pile cap at the waterline.
                shafts.setMatrixAt(shaftCount++, pierMatrix.compose(pierPosition.set(x, 0, z), pierQuaternion, pierScale.set(web * 1.7, soffit, style.pierRadius * 1.4)));
                caps.setMatrixAt(capCount++, pierMatrix.compose(pierPosition.set(x, 1.1, z), pierQuaternion, pierScale.set(web * 1.7 + 3, 1.8, style.pierRadius * 1.4 + 3.4)));
              } else if (style.pier === "wall") {
                // An approach pier on land: a narrower blade under a crosshead.
                shafts.setMatrixAt(shaftCount++, pierMatrix.compose(pierPosition.set(x, 0, z), pierQuaternion, pierScale.set(web * 1.1, soffit - 1.2, style.pierRadius * 1.4)));
                caps.setMatrixAt(capCount++, pierMatrix.compose(pierPosition.set(x, soffit - 0.6, z), pierQuaternion, pierScale.set(web * 1.9, 1.2, style.pierRadius * 1.4 + 0.7)));
              } else {
                shafts.setMatrixAt(shaftCount++, pierMatrix.compose(pierPosition.set(x, 0, z), pierQuaternion, pierScale.set(style.pierRadius, soffit - CAP_DEPTH, style.pierRadius)));
                caps.setMatrixAt(capCount++, pierMatrix.compose(pierPosition.set(x, soffit - CAP_DEPTH / 2, z), pierQuaternion, pierScale.set(web * 2 + 0.8, CAP_DEPTH, style.pierRadius * 2.2)));
              }
              placed = true;
              break;
            }
            // A deck stacked over lower ones (Moghbazar at Malibagh) has no
            // ground under its centre for hundreds of metres. There it rides
            // on a portal: a leg either side, clear of the lower decks, and a
            // crossbeam under the soffit spanning them.
            if (!placed && underDeck && style.pier === "column") {
              const { x, z, tx, tz, top } = chain.at(s);
              const soffit = top - chain.depthAt(s);
              const beamBottom = soffit - CAP_DEPTH;
              // Lateral unit vector, to the deck's right.
              const rx = -tz;
              const rz = tx;
              const legClear = (offset: number) => {
                const lx = x + rx * offset;
                const lz = z + rz * offset;
                return !elevatedDeckBelow(layouts, chain, lx, lz, tx, tz, soffit, style.pierRadius + 0.4)
                  && clearOfKeepOut(lx, lz) && !blocked(lx, lz, tx, tz, style.piersInWater, true);
              };
              const reach = (side: 1 | -1) => {
                for (let offset = chain.half; offset <= 16; offset += 0.5) if (legClear(side * offset)) return offset;
                return null;
              };
              const left = reach(-1);
              const right = reach(1);
              // The beam must pass over the lower decks' parapets.
              const beamClear = left !== null && right !== null && !layouts.some(({ chains: others }) => others.some((other) => {
                if (other === chain || other.atGrade) return false;
                for (let offset = -left; offset <= right; offset += 1) {
                  const near = other.nearest(x + rx * offset, z + rz * offset);
                  if (near.distance < other.half && other.at(near.s).top + 1.6 > beamBottom && other.at(near.s).top < soffit - 1) return true;
                }
                return false;
              }));
              if (left !== null && right !== null && beamClear) {
                pierQuaternion.setFromAxisAngle(upAxis, Math.atan2(tx, tz));
                for (const offset of [-left, right]) {
                  shafts.setMatrixAt(shaftCount++, pierMatrix.compose(pierPosition.set(x + rx * offset, 0, z + rz * offset), pierQuaternion, pierScale.set(style.pierRadius, beamBottom, style.pierRadius)));
                }
                const middle = (right - left) / 2;
                caps.setMatrixAt(capCount++, pierMatrix.compose(
                  pierPosition.set(x + rx * middle, soffit - CAP_DEPTH / 2, z + rz * middle),
                  pierQuaternion,
                  pierScale.set(left + right + style.pierRadius * 2, CAP_DEPTH, style.pierRadius * 2.2),
                ));
                placed = true;
              }
            }
            if (!placed && chain.at(s).top - chain.depthAt(s) >= WALL_SOFFIT) missing++;
          }
        }
        if (import.meta.env.DEV) (scene.userData.elevatedPiersMissing ??= {})[road.key] = missing;
        shafts.count = shaftCount;
        caps.count = capCount;
        for (const mesh of [shafts, caps]) {
          mesh.instanceMatrix.needsUpdate = true;
          mesh.computeBoundingBox();
          mesh.computeBoundingSphere();
        }
      }
    };
    placePiers(() => false);

    // Once the map arrives, move piers out of its water and off the streets
    // that cross under the decks. Streets running along a deck are left alone:
    // the piers stand in their median.
    scene.userData.placeElevatedRoadPiers = (water: OsmMapData["water"], roads: OsmMapData["roads"]) => {
      const corridor = elevatedRoadCorridor();
      const CELL = 120;
      type Obstacle = { x1: number; z1: number; x2: number; z2: number; radius: number; water: boolean };
      const obstacles = new Map<string, Obstacle[]>();
      const waterAreas = new Map<string, MapPoint[][]>();
      const addToCells = <T,>(grid: Map<string, T[]>, item: T, minX: number, maxX: number, minZ: number, maxZ: number) => {
        for (let cellX = Math.floor(minX / CELL); cellX <= Math.floor(maxX / CELL); cellX++) {
          for (let cellZ = Math.floor(minZ / CELL); cellZ <= Math.floor(maxZ / CELL); cellZ++) {
            const key = `${cellX}:${cellZ}`;
            const bucket = grid.get(key);
            if (bucket) bucket.push(item);
            else grid.set(key, [item]);
          }
        }
      };
      const addSegments = (points: MapPoint[], radius: number, isWater: boolean) => {
        for (let index = 1; index < points.length; index++) {
          const [x1, z1] = points[index - 1];
          const [x2, z2] = points[index];
          // Only what lies near a deck matters.
          if (!corridor.blocksCircle((x1 + x2) / 2, (z1 + z2) / 2, Math.hypot(x2 - x1, z2 - z1) / 2 + radius + 12)) continue;
          addToCells(obstacles, { x1, z1, x2, z2, radius, water: isWater }, Math.min(x1, x2) - radius, Math.max(x1, x2) + radius, Math.min(z1, z2) - radius, Math.max(z1, z2) + radius);
        }
      };
      for (const road of roads) {
        if (ELEVATED_ROAD_WAY_IDS.has(road.id) || road.points.length < 2) continue;
        const major = road.kind === "motorway" || road.kind === "trunk" || road.kind === "primary" || road.kind === "secondary";
        addSegments(road.points, (major ? (road.kind === "motorway" || road.kind === "trunk" ? 8.5 : 7) : 3.75) + 1.5, false);
      }
      for (const feature of water) {
        if (feature.area && feature.points.length >= 3) {
          let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
          for (const [x, z] of feature.points) {
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minZ = Math.min(minZ, z);
            maxZ = Math.max(maxZ, z);
          }
          if (corridor.blocksCircle((minX + maxX) / 2, (minZ + maxZ) / 2, Math.hypot(maxX - minX, maxZ - minZ) / 2 + 12)) {
            addToCells(waterAreas, feature.points, minX, maxX, minZ, maxZ);
          }
        } else {
          const width = waterLineWidth(feature.points);
          if (width > 0) addSegments(feature.points, width / 2 + 1.5, true);
        }
      }
      placePiers((x, z, tx, tz, inWaterAllowed, strict = false) => {
        const key = `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;
        if (!inWaterAllowed && (waterAreas.get(key) ?? []).some((points) => pointInPolygon(x, z, points))) return true;
        for (const obstacle of obstacles.get(key) ?? []) {
          if (obstacle.water && inWaterAllowed) continue;
          const distanceSquared = distanceToSegmentSquared(x, z, obstacle.x1, obstacle.z1, obstacle.x2, obstacle.z2);
          if (distanceSquared > obstacle.radius ** 2) continue;
          if (obstacle.water) return true;
          const dx = obstacle.x2 - obstacle.x1;
          const dz = obstacle.z2 - obstacle.z1;
          // A street within about 35° of the deck's line runs along it, not
          // across, and a centre pier may stand in its median.
          if (Math.abs(dx * tx + dz * tz) < 0.82 * Math.hypot(dx, dz)) return true;
          if (strict && distanceSquared > 1.2 ** 2) return true;
        }
        return false;
      });
    };
    scene.userData.elevatedRoadColliders = deckColliders;
  };
  buildElevatedRoads();
}
