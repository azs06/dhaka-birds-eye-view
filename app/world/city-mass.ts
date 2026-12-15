import { insideClearance } from "./view-culling";
import * as THREE from "three";
import { clamp, distanceToSegmentSquared, seededRandom } from "../lib/math";
import { inAirportClearance } from "./airfields";
import type { BuildingCollider } from "./colliders";
import { applyFoliageWind, createFoliageCrownGeometry } from "./foliage";
import { coordinatesToWorld, FLIGHT_EXTENT } from "./geo";
import { DHAKA_PARKS, dhakaGreenWeight, inDhakaOpenGround, inDhakaPark } from "./green-space";
import { AREA_LANDMARKS, DHAKA_LANDMARKS, type DhakaLandmark, LANDMARK_MODULE_BY_KIND } from "./landmark-data";
import { applyNightWindows, HORIZON_MASS_ANCHOR, HORIZON_MASS_INNER_RADIUS } from "./night-windows";
import { createMetroCorridor } from "./transit-corridors";
import type { OsmMapData } from "./types";

export async function addImmediateCityMass(scene: THREE.Scene, roads: OsmMapData["roads"], checkpoint: () => Promise<void>) {
  const group = new THREE.Group();
  group.name = "Immediate Greater Dhaka city mass";
  const metroCorridor = createMetroCorridor();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const palette = [0xd2ccc1, 0xc1bbb1, 0xa39f97].map(hex => new THREE.Color(hex));
  const material = applyNightWindows(
    new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.01 }),
    0.45, true, HORIZON_MASS_INNER_RADIUS,
  );
  // Spatial batches keep the GPU from transforming every building in Greater
  // Dhaka. Per-instance colour keeps each visible cell to one draw.
  const cells = new Map<number, { matrices: number[]; colors: number[]; box: THREE.Box3 }>();
  const cellSize = 1600;
  const axis = new THREE.Vector3(0, 1, 0);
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
  const roadGrid = new Map<number, Array<{ x1: number; z1: number; x2: number; z2: number; radius: number }>>();
  const roadKey = (cellX: number, cellZ: number) => cellX * 1024 + cellZ;
  for (const road of roads) {
    await checkpoint();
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
    await checkpoint();
    for (let z = -FLIGHT_EXTENT.z + 60; z < FLIGHT_EXTENT.z - 60; z += spacing) {
      const buildingX = x + (random() - 0.5) * 30;
      const buildingZ = z + (random() - 0.5) * 30;
      let intensity = 0.28;
      for (const district of districtCenters) {
        const dx = buildingX - district.x, dz = buildingZ - district.z;
        if (Math.abs(dx) >= 1700 || Math.abs(dz) >= 1700) continue;
        const proximity = clamp(1 - Math.hypot(dx, dz) / 1_700, 0, 1);
        intensity = Math.max(intensity, proximity * district.intensity);
      }
      if (random() > 0.58 + intensity * 0.34) continue;
      // Keep the central Hatirjheel fallback block, Dhaka parks, and airport apron
      // clear so immediate filler buildings never intersect them while OSM is loading.
      if (Math.abs(buildingX) < 1_060 && Math.abs(buildingZ) < 1_000) continue;
      if (inAirportClearance(buildingX, buildingZ, 40)) continue;
      if (inDhakaPark(buildingX, buildingZ, 18)) continue;
      if (inDhakaOpenGround(buildingX, buildingZ, 30)) continue;
      if (landmarkClearings.some((landmark) => (buildingX - landmark.x) ** 2 + (buildingZ - landmark.z) ** 2 < landmark.radius ** 2)) continue;
      const width = 20 + random() * 28;
      const depth = 18 + random() * 28;
      const buildingRadius = Math.hypot(width, depth) / 2;
      const roadCellX = Math.floor(buildingX / roadCellSize);
      const roadCellZ = Math.floor(buildingZ / roadCellSize);
      let blocked = false;
      for (let offsetX = -1; offsetX <= 1 && !blocked; offsetX++) {
        for (let offsetZ = -1; offsetZ <= 1 && !blocked; offsetZ++) {
          const roadsHere = roadGrid.get(roadKey(roadCellX + offsetX, roadCellZ + offsetZ));
          if (!roadsHere) continue;
          for (const segment of roadsHere) {
            if (distanceToSegmentSquared(buildingX, buildingZ, segment.x1, segment.z1, segment.x2, segment.z2)
              >= (segment.radius + buildingRadius + 4) ** 2) continue;
            blocked = true;
            break;
          }
        }
      }
      if (blocked) continue;
      if (metroCorridor.blocksCircle(buildingX, buildingZ, buildingRadius)) continue;

      const height = 10 + random() * 26 + intensity * (24 + random() * 44);
      const bucket = random() < 0.24 ? 2 : height > 30 ? 1 : 0;
      position.set(buildingX, height / 2 + 0.9, buildingZ);
      quaternion.setFromAxisAngle(axis, (random() - 0.5) * 0.14);
      scale.set(width, height, depth);
      const key = Math.floor(buildingX / cellSize) * 1024 + Math.floor(buildingZ / cellSize);
      let cell = cells.get(key);
      if (!cell) {
        cell = { matrices: [], colors: [], box: new THREE.Box3() };
        cells.set(key, cell);
      }
      matrix.compose(position, quaternion, scale).toArray(cell.matrices, cell.matrices.length);
      palette[bucket].toArray(cell.colors, cell.colors.length);
      cell.box.expandByPoint(position);
    }
  }

  const sectors: THREE.InstancedMesh[] = [];
  for (const [id, cell] of cells) {
    await checkpoint();
    const mesh = new THREE.InstancedMesh(geometry, material, cell.matrices.length / 16);
    mesh.name = "Immediate city buildings " + id;
    mesh.instanceMatrix.array.set(cell.matrices);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cell.colors), 3);
    // Include the full turned footprint and the extrusion from ground to roof.
    mesh.boundingBox = cell.box.expandByVector(new THREE.Vector3(36, 64, 36));
    mesh.boundingSphere = mesh.boundingBox.getBoundingSphere(new THREE.Sphere());
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false; // tighter box test below
    group.add(mesh);
    sectors.push(mesh);
  }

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
    await checkpoint();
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
    await checkpoint();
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
  scene.add(group);
  scene.userData.immediateCityMass = group;
  return (frustum: THREE.Frustum) => {
    for (const mesh of sectors) {
      const box = mesh.boundingBox!;
      mesh.visible = frustum.intersectsBox(box)
        && !insideClearance(box, HORIZON_MASS_ANCHOR.value, HORIZON_MASS_INNER_RADIUS.value);
    }
  };
}
