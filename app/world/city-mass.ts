import * as THREE from "three";
import { clamp, distanceToSegmentSquared, seededRandom } from "../lib/math";
import { inAirportClearance } from "./airfields";
import type { BuildingCollider } from "./colliders";
import { applyFoliageWind, createFoliageCrownGeometry } from "./foliage";
import { sealStaticSubtree } from "./freeze-transforms";
import { coordinatesToWorld, FLIGHT_EXTENT } from "./geo";
import { DHAKA_PARKS, dhakaGreenWeight, inDhakaOpenGround, inDhakaPark } from "./green-space";
import { AREA_LANDMARKS, DHAKA_LANDMARKS, type DhakaLandmark, LANDMARK_MODULE_BY_KIND } from "./landmark-data";
import { applyNightWindows, HORIZON_MASS_ANCHOR, HORIZON_MASS_INNER_RADIUS } from "./night-windows";
import { createMetroCorridor } from "./transit-corridors";
import type { OsmMapData } from "./types";

// Side of the map cells the immediate city mass is split into for culling.
const CITY_MASS_CELL_SIZE = 3_000;

export function addImmediateCityMass(scene: THREE.Scene, roads: OsmMapData["roads"]) {
  const group = new THREE.Group();
  group.name = "Immediate Greater Dhaka city mass";
  const metroCorridor = createMetroCorridor();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  // Three plaster shades, carried per instance on one white material: the
  // shaded colour is the same (material colour × instance colour), and every
  // map cell below then costs one draw call rather than three.
  const material = applyNightWindows(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.01 }),
    0.45,
    true,
    HORIZON_MASS_INNER_RADIUS,
  );
  const shades = [0xd2ccc1, 0xc1bbb1, 0xa39f97].map((color) => new THREE.Color(color));
  // Every box in placement order, with its shade.
  const transforms: THREE.Matrix4[] = [];
  const transformShades: number[] = [];
  const districtCenters = AREA_LANDMARKS.map((landmark) => {
    const world = coordinatesToWorld(landmark.lat, landmark.lon);
    return { x: world.x, z: world.y, intensity: clamp(landmark.altitude / 88, 0.42, 1.08) };
  });
  // Sites much bigger than the default 105 m (the stadium bowl and masts, the
  // hospital spine, the mausoleum's walk down to the bridge) clear further.
  const clearingRadius: Partial<Record<DhakaLandmark["kind"], number>> = {
    airport: 1_350,
    // The airfield itself is kept clear by its clearance rectangles.
    "tejgaon-airport": 60,
    "sayedabad-bus-terminal": 120,
    "gabtoli-bus-terminal": 120,
    "sher-e-bangla-stadium": 165,
    "dhaka-medical": 130,
    "zia-udyan": 140,
    "star-mosque": 40,
    "military-museum": 120,
    bcfcc: 125,
    "jamuna-future-park": 185,
    "kuril-flyover": 320,
    "army-stadium": 140,
    "gulshan-central-mosque": 95,
    "doyel-chattar": 28,
    "shapla-chattar": 24,
    "tsc-raju": 70,
    "hatirjheel-bridge": 60,
    "three-leaders-mausoleum": 70,
    "hussaini-dalan": 75,
    "sadarghat-terminal": 40,
    "supreme-court": 120,
    "national-stadium": 125,
    "rayer-bazar-memorial": 115,
    "shishu-park": 150,
    "shishu-mela": 60,
    "air-force-museum": 100,
    "sonargaon-hotel": 90,
    "pm-office": 100,
    "armenian-church": 35,
    "bahadur-shah-park": 60,
    "rose-garden-palace": 75,
  };
  const landmarkClearings = DHAKA_LANDMARKS.map((landmark) => {
    const world = coordinatesToWorld(landmark.lat, landmark.lon);
    return { x: world.x, z: world.y, radius: LANDMARK_MODULE_BY_KIND.get(landmark.kind)?.clearingRadius ?? clearingRadius[landmark.kind] ?? 105 };
  });
  const roadCellSize = 180;
  const roadGrid = new Map<string, Array<{ x1: number; z1: number; x2: number; z2: number; radius: number }>>();
  const roadKey = (cellX: number, cellZ: number) => `${cellX}:${cellZ}`;
  for (const road of roads) {
    const radius = ["motorway", "trunk", "primary", "secondary"].includes(road.kind) ? 24 : 13;
    for (let index = 1; index < road.points.length; index++) {
      const [x1, z1] = road.points[index - 1];
      const [x2, z2] = road.points[index];
      const segment = { x1, z1, x2, z2, radius };
      for (let cellX = Math.floor((Math.min(x1, x2) - radius) / roadCellSize); cellX <= Math.floor((Math.max(x1, x2) + radius) / roadCellSize); cellX++) {
        for (let cellZ = Math.floor((Math.min(z1, z2) - radius) / roadCellSize); cellZ <= Math.floor((Math.max(z1, z2) + radius) / roadCellSize); cellZ++) {
          const key = roadKey(cellX, cellZ);
          const entries = roadGrid.get(key);
          if (entries) entries.push(segment);
          else roadGrid.set(key, [segment]);
        }
      }
    }
  }

  const random = seededRandom(24_071);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const spacing = 84;
  for (let x = -FLIGHT_EXTENT.x + 60; x < FLIGHT_EXTENT.x - 60; x += spacing) {
    for (let z = -FLIGHT_EXTENT.z + 60; z < FLIGHT_EXTENT.z - 60; z += spacing) {
      const buildingX = x + (random() - 0.5) * 30;
      const buildingZ = z + (random() - 0.5) * 30;
      let intensity = 0.28;
      for (const district of districtCenters) {
        const proximity = clamp(1 - Math.hypot(buildingX - district.x, buildingZ - district.z) / 1_700, 0, 1);
        intensity = Math.max(intensity, proximity * district.intensity);
      }
      if (random() > 0.58 + intensity * 0.34) continue;
      // Keep the central Hatirjheel fallback block, Dhaka parks, and airport apron
      // clear so immediate filler buildings never intersect them while OSM is loading.
      if (Math.abs(buildingX) < 1_060 && Math.abs(buildingZ) < 1_000) continue;
      if (inAirportClearance(buildingX, buildingZ, 40)) continue;
      if (inDhakaPark(buildingX, buildingZ, 18)) continue;
      if (inDhakaOpenGround(buildingX, buildingZ, 30)) continue;
      if (landmarkClearings.some((landmark) => Math.hypot(buildingX - landmark.x, buildingZ - landmark.z) < landmark.radius)) continue;
      const width = 20 + random() * 28;
      const depth = 18 + random() * 28;
      const buildingRadius = Math.hypot(width, depth) / 2;
      const roadCellX = Math.floor(buildingX / roadCellSize);
      const roadCellZ = Math.floor(buildingZ / roadCellSize);
      const nearbyRoads: Array<{ x1: number; z1: number; x2: number; z2: number; radius: number }> = [];
      for (let offsetX = -1; offsetX <= 1; offsetX++) {
        for (let offsetZ = -1; offsetZ <= 1; offsetZ++) {
          nearbyRoads.push(...(roadGrid.get(roadKey(roadCellX + offsetX, roadCellZ + offsetZ)) ?? []));
        }
      }
      if (nearbyRoads.some((segment) => distanceToSegmentSquared(
        buildingX,
        buildingZ,
        segment.x1,
        segment.z1,
        segment.x2,
        segment.z2,
      ) < (segment.radius + buildingRadius + 4) ** 2)) continue;
      if (metroCorridor.blocksCircle(buildingX, buildingZ, buildingRadius)) continue;

      const height = 10 + random() * 26 + intensity * (24 + random() * 44);
      const bucket = random() < 0.24 ? 2 : height > 30 ? 1 : 0;
      position.set(buildingX, height / 2 + 0.9, buildingZ);
      quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (random() - 0.5) * 0.14);
      scale.set(width, height, depth);
      transforms.push(matrix.compose(position, quaternion, scale).clone());
      transformShades.push(bucket);
    }
  }

  // The mass spans the whole map, so one mesh for it was submitted in full
  // every frame, most of it behind the camera or off to the sides. The boxes
  // are split instead into map cells of about 3 km, one frustum-culled
  // InstancedMesh per cell sharing the box geometry and the material, each
  // keeping its boxes in placement order. The bounding spheres come from the
  // instances themselves: the vertex shader only ever lowers or clips a box
  // (see night-windows.ts), so the full boxes bound everything it draws.
  // (Cells, not materials, set the draw calls: about 100 meshes for the whole
  // map, of which a typical view submits 15–20.)
  const massCells: Array<{ mesh: THREE.InstancedMesh; x: number; z: number; reach: number }> = [];
  const cells = new Map<number, { cellX: number; cellZ: number; boxes: number[] }>();
  transforms.forEach((transform, box) => {
    const cellX = Math.floor(transform.elements[12] / CITY_MASS_CELL_SIZE);
    const cellZ = Math.floor(transform.elements[14] / CITY_MASS_CELL_SIZE);
    const key = (cellX + 0x100000) * 0x200000 + (cellZ + 0x100000);
    const cell = cells.get(key);
    if (cell) cell.boxes.push(box);
    else cells.set(key, { cellX, cellZ, boxes: [box] });
  });
  for (const { cellX, cellZ, boxes } of cells.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, boxes.length);
    mesh.name = `Immediate city buildings ${cellX}:${cellZ}`;
    boxes.forEach((box, index) => {
      mesh.setMatrixAt(index, transforms[box]);
      mesh.setColorAt(index, shades[transformShades[box]]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
    // The circle round every box centre in the cell, for the inner-clear
    // test below (the shader clips a box by its centre).
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const box of boxes) {
      minX = Math.min(minX, transforms[box].elements[12]);
      maxX = Math.max(maxX, transforms[box].elements[12]);
      minZ = Math.min(minZ, transforms[box].elements[14]);
      maxZ = Math.max(maxZ, transforms[box].elements[14]);
    }
    const x = (minX + maxX) / 2;
    const z = (minZ + maxZ) / 2;
    let reach = 0;
    for (const box of boxes) reach = Math.max(reach, Math.hypot(transforms[box].elements[12] - x, transforms[box].elements[14] - z));
    massCells.push({ mesh, x, z, reach });
  }
  // Once the real city is revealed the shader clips every box whose centre
  // lies within HORIZON_MASS_INNER_RADIUS of HORIZON_MASS_ANCHOR. A cell whose
  // boxes all lie inside that circle draws nothing, so skip submitting it.
  // Call after either uniform changes; a metre of slack keeps float rounding
  // in the shader from ever disagreeing.
  scene.userData.cullImmediateCityMass = () => {
    const inner = HORIZON_MASS_INNER_RADIUS.value;
    const anchor = HORIZON_MASS_ANCHOR.value;
    for (const cell of massCells) {
      cell.mesh.visible = !(inner > 0 && Math.hypot(cell.x - anchor.x, cell.z - anchor.y) + cell.reach + 1 < inner);
    }
  };

  // Immediate-load tree canopy layer (1 draw call, hidden on live reveal) so
  // Dhaka's parks and leafy avenues read green on frame 1 while OSM builds.
  const canopyGeometry = createFoliageCrownGeometry(0);
  const canopyMaterial = applyFoliageWind(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }));
  const canopyPalette = [0x3a6633, 0x44713a, 0x4f7d3f, 0x5a8845].map((color) => new THREE.Color(color));
  const krishnachura = new THREE.Color(0xc84628);
  const canopyTransforms: THREE.Matrix4[] = [];
  const canopyColors: THREE.Color[] = [];
  const canopyRng = seededRandom(31_907);
  const immediateLandmarkColliders = (scene.userData.landmarkColliders as BuildingCollider[] | undefined) ?? [];
  for (const park of DHAKA_PARKS) {
    const count = clamp(Math.round((Math.PI * park.rx * park.rz) / 950), 16, 85);
    for (let i = 0; i < count; i++) {
      const radial = Math.sqrt(canopyRng()) * 0.95;
      const angle = canopyRng() * Math.PI * 2;
      const lx = Math.cos(angle) * radial * park.rx;
      const lz = Math.sin(angle) * radial * park.rz;
      const wx = park.x + lx * park.fwdCos - lz * park.fwdSin;
      const wz = park.z + lx * park.fwdSin + lz * park.fwdCos;
      const r = 4.6 + canopyRng() * 3.4;
      if (inAirportClearance(wx, wz, 20) || metroCorridor.blocksCircle(wx, wz, r + 2)) continue;
      if (immediateLandmarkColliders.some((c) => Math.abs(wx - c.x) < c.halfWidth + r + 2 && Math.abs(wz - c.z) < c.halfDepth + r + 2)) continue;
      position.set(wx, 5.5 + r * 0.55, wz);
      quaternion.setFromEuler(new THREE.Euler(canopyRng(), canopyRng(), canopyRng()));
      scale.set(r, r * 0.72, r);
      canopyTransforms.push(matrix.compose(position, quaternion, scale).clone());
      canopyColors.push(
        canopyRng() < 0.015
          ? krishnachura.clone()
          : canopyPalette[Math.floor(canopyRng() * canopyPalette.length)].clone(),
      );
    }
  }
  for (const road of roads) {
    const isMajor = ["motorway", "trunk", "primary", "secondary"].includes(road.kind);
    if (!isMajor) continue;
    for (let index = 1; index < road.points.length; index++) {
      const [x1, z1] = road.points[index - 1];
      const [x2, z2] = road.points[index];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 30) continue;
      const nx = -(z2 - z1) / len;
      const nz = (x2 - x1) / len;
      for (let dist = 16; dist < len - 12; dist += 42) {
        const t = dist / len;
        const side = ((index + Math.floor(dist)) & 1) ? 1 : -1;
        const wx = x1 + (x2 - x1) * t + nx * side * 13.5;
        const wz = z1 + (z2 - z1) * t + nz * side * 13.5;
        if (Math.abs(wx) > FLIGHT_EXTENT.x - 40 || Math.abs(wz) > FLIGHT_EXTENT.z - 40) continue;
        if (inAirportClearance(wx, wz, 24) || metroCorridor.blocksCircle(wx, wz, 8)) continue;
        if (canopyRng() > clamp(dhakaGreenWeight(wx, wz) * 0.62, 0.2, 0.85)) continue;
        const r = 3.8 + canopyRng() * 2.4;
        position.set(wx, 4.8 + r * 0.55, wz);
        quaternion.setFromEuler(new THREE.Euler(canopyRng(), canopyRng(), canopyRng()));
        scale.set(r, r * 0.72, r);
        canopyTransforms.push(matrix.compose(position, quaternion, scale).clone());
        canopyColors.push(
          canopyRng() < 0.01
            ? krishnachura.clone()
            : canopyPalette[Math.floor(canopyRng() * canopyPalette.length)].clone(),
        );
      }
    }
  }
  if (canopyTransforms.length > 0) {
    const canopyMesh = new THREE.InstancedMesh(canopyGeometry, canopyMaterial, canopyTransforms.length);
    canopyMesh.name = "Immediate Dhaka tree canopies";
    canopyTransforms.forEach((transform, index) => {
      canopyMesh.setMatrixAt(index, transform);
      canopyMesh.setColorAt(index, canopyColors[index]);
    });
    canopyMesh.instanceMatrix.needsUpdate = true;
    if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
    canopyMesh.castShadow = false;
    canopyMesh.receiveShadow = true;
    canopyMesh.frustumCulled = false;
    group.add(canopyMesh);
    group.userData.canopyMesh = canopyMesh;
  }
  // Nothing in the mass moves (culling and the reveal only hide cells or drop
  // the canopy), so the renderer need not walk its hundred meshes per frame.
  sealStaticSubtree(group);
  scene.add(group);
  scene.userData.immediateCityMass = group;
  return group;
}
