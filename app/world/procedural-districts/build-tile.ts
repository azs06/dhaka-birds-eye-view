import * as THREE from "three";
import { clamp, coordinateRandom, orientedRectsOverlap, seededRandom, smoothRange } from "../../lib/math";
import type { BuildingCollider } from "../colliders";
import { spotHash, withTreeRoots } from "../foliage";
import { FLIGHT_EXTENT } from "../geo";
import { DHAKA_PARKS, dhakaGreenWeight, inDhakaOpenGround, inDhakaPark } from "../green-space";
import { buildSpeciesTree, type SpeciesTreeSink, type TreeSpecies, type TreeWoodPart } from "../trees";
import {
  dhakaUrbanFabric,
  FOOTPRINT_CELL,
  FOOTPRINT_COLUMNS,
  pickBuildingShade,
  SETTLEMENT_TIN_SHADES,
  TIN_ROOF_SHADES,
  WATER_TANK_SHADES,
} from "../urban-fabric";
import type { ProceduralDistrictTile, TileLeafCards } from "./tile-detail";
import type { DistrictContext } from "./context";

export function buildDistrictTile(ctx: DistrictContext, tileX: number, tileZ: number): ProceduralDistrictTile | null {
  const {
    tileSize, tiles, colliders, unitBox, foliageGeometry, trunkGeometry, buildingMaterial,
    landmarkColliders, shadeColor, trunkMaterial, barkColor, palmTrunkColor, palmFrondPalette,
    bananaStemColor, bananaLeafColor, debdaruPalette, foliageMaterial, foliageCardGeometry,
    foliageCardMaterial, foliagePalette, krishnachuraColor, radhachuraColor, jarulColor,
    rooftopGardenPalette, bougainvilleaColor, bushPalette, registerTreePerch, tileRoadSegments,
    tileShoreSegments, spatialKey, districtCenters, blockedByMap, pointInWaterArea, treeBlockedByMap,
    roadHeadingAt, matrix, quaternion, position, scale,
  } = ctx;
  const random = coordinateRandom(tileX, tileZ);
  const vegRandom = coordinateRandom(tileX + 7_919, tileZ - 6_151);
  const centerX = tileX * tileSize;
  const centerZ = tileZ * tileSize;
  if (Math.abs(centerX) > FLIGHT_EXTENT.x + tileSize / 2 || Math.abs(centerZ) > FLIGHT_EXTENT.z + tileSize / 2) return null;
  const trunkTransforms: number[] = [];
  const foliageTransforms: number[] = [];
  const foliageColors: number[] = [];
  // Per instance: the tree's root x, ground y, z and full height, so the
  // shader bends trunk and crown lumps of one tree together.
  const trunkRoots: number[] = [];
  const trunkColors: number[] = [];
  const foliageRoots: number[] = [];
  // Per instance: ground-plane direction toward the nearest street or
  // path light, its strength, and a spare slot (see FoliageWindOptions).
  const trunkLamps: number[] = [];
  const foliageLamps: number[] = [];
  const tileColliders: BuildingCollider[] = [];
  const rooftopGardenCandidates: Array<{ x: number; z: number; width: number; depth: number; topY: number; heading: number; stairX: number; stairZ: number }> = [];
  // Buildings and their stair heads share one instanced mesh per tile, written
  // straight into flat arrays; per-instance colour replaces the five
  // single-colour meshes (and draw calls) a tile used to need.
  const buildingMatrices: number[] = [];
  const buildingColors: number[] = [];
  const roofMatrices: number[] = [];
  const roofColors: number[] = [];
  const vacantLots: number[] = [];
  // Share of low buildings under a tin sheet; each block sets its own.
  let tinRoofChance = 0.08;
  let tinRoofShades = TIN_ROOF_SHADES;
  const greenWeight = dhakaGreenWeight(centerX, centerZ);
  const tileMinX = centerX - tileSize / 2;
  const tileMinZ = centerZ - tileSize / 2;
  const tileNearPark = DHAKA_PARKS.some((park) => (
    Math.abs(centerX - park.x) < tileSize / 2 + Math.max(park.rx, park.rz) + 40
    && Math.abs(centerZ - park.z) < tileSize / 2 + Math.max(park.rx, park.rz) + 40
  ));
  const tileLandmarks = landmarkColliders.filter((collider) => (
    Math.abs(collider.x - centerX) < tileSize / 2 + collider.halfWidth + 90
    && Math.abs(collider.z - centerZ) < tileSize / 2 + collider.halfDepth + 90
  ));

  // Oriented footprints (x, z, cos, sin, halfWidth, halfDepth) bucketed on a
  // small grid so overlap and tree-clearance tests stay O(1) per lot.
  const footprints: number[] = [];
  const footprintGrid = new Map<number, number[]>();
  const footprintCells = (minX: number, maxX: number, minZ: number, maxZ: number, visit: (bucket: number[] | undefined, key: number) => boolean | void) => {
    const startX = Math.max(0, Math.floor((minX - tileMinX) / FOOTPRINT_CELL));
    const endX = Math.min(FOOTPRINT_COLUMNS - 1, Math.floor((maxX - tileMinX) / FOOTPRINT_CELL));
    const startZ = Math.max(0, Math.floor((minZ - tileMinZ) / FOOTPRINT_CELL));
    const endZ = Math.min(FOOTPRINT_COLUMNS - 1, Math.floor((maxZ - tileMinZ) / FOOTPRINT_CELL));
    for (let cellX = startX; cellX <= endX; cellX++) {
      for (let cellZ = startZ; cellZ <= endZ; cellZ++) {
        const key = cellX * FOOTPRINT_COLUMNS + cellZ;
        if (visit(footprintGrid.get(key), key)) return true;
      }
    }
    return false;
  };
  const footprintOverlaps = (x: number, z: number, cos: number, sin: number, halfWidth: number, halfDepth: number, reachX: number, reachZ: number, gap: number) => (
    footprintCells(x - reachX - gap, x + reachX + gap, z - reachZ - gap, z + reachZ + gap, (bucket) => {
      if (!bucket) return false;
      for (const index of bucket) {
        if (orientedRectsOverlap(
          x, z, cos, sin, halfWidth, halfDepth,
          footprints[index], footprints[index + 1], footprints[index + 2], footprints[index + 3], footprints[index + 4], footprints[index + 5],
          gap,
        )) return true;
      }
      return false;
    })
  );
  const nearFootprint = (x: number, z: number, margin: number) => (
    footprintCells(x - margin - 18, x + margin + 18, z - margin - 18, z + margin + 18, (bucket) => {
      if (!bucket) return false;
      for (const index of bucket) {
        const dx = x - footprints[index];
        const dz = z - footprints[index + 1];
        const cos = footprints[index + 2];
        const sin = footprints[index + 3];
        const halfWidth = footprints[index + 4];
        const halfDepth = footprints[index + 5];
        if (
          Math.abs(dx * cos - dz * sin) < halfWidth + margin
          && Math.abs(dx * sin + dz * cos) < halfDepth + margin
        ) return true;
        // Nor inside the building's (axis-aligned) collider, where a perch
        // beside a turned building could not be reached.
        if (
          Math.abs(dx) < Math.abs(cos) * halfWidth + Math.abs(sin) * halfDepth
          && Math.abs(dz) < Math.abs(sin) * halfWidth + Math.abs(cos) * halfDepth
        ) return true;
      }
      return false;
    })
  );

  // One plot: clearance tests in rising cost order, then the box, its
  // collider (the axis-aligned bounds of the turned footprint, so a bird
  // can never clip a corner) and an optional stair head.
  // `shaft` turns the plot into a tower: the plot footprint becomes a 3–5
  // storey podium and a narrower shaft rises through it to `height`.
  const placeBuilding = (
    x: number, z: number, yaw: number, width: number, depth: number, height: number, gap: number, color: THREE.Color, roofChance: number,
    shaft?: { width: number; depth: number; podium: number },
  ) => {
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const halfWidth = width / 2;
    const halfDepth = depth / 2;
    const reachX = Math.abs(cos) * halfWidth + Math.abs(sin) * halfDepth;
    const reachZ = Math.abs(sin) * halfWidth + Math.abs(cos) * halfDepth;
    if (Math.abs(x - centerX) + reachX > tileSize / 2 - 0.8 || Math.abs(z - centerZ) + reachZ > tileSize / 2 - 0.8) return false;
    if (Math.abs(x) > FLIGHT_EXTENT.x - reachX || Math.abs(z) > FLIGHT_EXTENT.z - reachZ) return false;
    if (footprintOverlaps(x, z, cos, sin, halfWidth, halfDepth, reachX, reachZ, gap)) return false;
    if (tileNearPark && inDhakaPark(x, z, Math.max(halfWidth, halfDepth) + 6)) return false;
    if (inDhakaOpenGround(x, z, Math.max(halfWidth, halfDepth))) return false;
    if (blockedByMap(x, z, halfWidth, halfDepth)) return false;
    let top = height;
    // Landmarks keep a small forecourt and are never towered over by the
    // plots right next to them.
    for (const landmark of tileLandmarks) {
      const gapX = Math.max(0, Math.abs(x - landmark.x) - landmark.halfWidth - reachX);
      const gapZ = Math.max(0, Math.abs(z - landmark.z) - landmark.halfDepth - reachZ);
      const distance = Math.hypot(gapX, gapZ);
      // Open landmark ground (plazas, lawns, bowls) only keeps plots off;
      // it has no height, so it never caps its neighbours.
      if (landmark.top <= 0) {
        if (distance < 10) return false;
        continue;
      }
      if (distance < (landmark.gap ?? 10)) return false;
      if (distance < 80) top = Math.min(top, Math.max(12, landmark.top * 0.6 + distance * 0.3));
    }
    if (top < 6) return false;
    const footprintIndex = footprints.length;
    footprints.push(x, z, cos, sin, halfWidth, halfDepth);
    footprintCells(x - reachX, x + reachX, z - reachZ, z + reachZ, (bucket, key) => {
      if (bucket) bucket.push(footprintIndex);
      else footprintGrid.set(key, [footprintIndex]);
    });
    if (shaft && top > shaft.podium + 14) {
      // Podium over the whole plot, in a darker tone of the tower's cladding.
      buildingMatrices.push(
        cos * width, 0, -sin * width, 0,
        0, shaft.podium, 0, 0,
        sin * depth, 0, cos * depth, 0,
        x, shaft.podium / 2 + 0.92, z, 1,
      );
      buildingColors.push(color.r * 0.8, color.g * 0.8, color.b * 0.8);
      const podiumCollider = { x, z, halfWidth: reachX, halfDepth: reachZ, top: shaft.podium + 0.92 };
      tileColliders.push(podiumCollider);
      colliders.push(podiumCollider);
    }
    if (shaft) {
      width = shaft.width;
      depth = shaft.depth;
    }
    const bodyReachX = shaft ? Math.abs(cos) * width / 2 + Math.abs(sin) * depth / 2 : reachX;
    const bodyReachZ = shaft ? Math.abs(sin) * width / 2 + Math.abs(cos) * depth / 2 : reachZ;
    buildingMatrices.push(
      cos * width, 0, -sin * width, 0,
      0, top, 0, 0,
      sin * depth, 0, cos * depth, 0,
      x, top / 2 + 0.92, z, 1,
    );
    buildingColors.push(color.r, color.g, color.b);
    const collider = { x, z, halfWidth: bodyReachX, halfDepth: bodyReachZ, top: top + 0.92 };
    tileColliders.push(collider);
    colliders.push(collider);
    // Roof furniture shares the stair heads' instance list. A corrugated
    // tin sheet covers a share of the low buildings; taller roofs carry a
    // black or blue plastic water tank beside the stair head.
    if (!shaft && top < 15 && random() < tinRoofChance) {
      const sheet = 0.55;
      roofMatrices.push(
        cos * (width + 0.7), 0, -sin * (width + 0.7), 0,
        0, sheet, 0, 0,
        sin * (depth + 0.7), 0, cos * (depth + 0.7), 0,
        x, top + sheet / 2 + 0.92, z, 1,
      );
      shadeColor.setHex(tinRoofShades[Math.floor(random() * tinRoofShades.length)]).offsetHSL(0, 0, (random() - 0.5) * 0.06);
      roofColors.push(shadeColor.r, shadeColor.g, shadeColor.b);
    } else if (top >= 11 && random() < 0.34) {
      const tankSize = 1.3 + random() * 0.8;
      const tankX = (random() < 0.5 ? -1 : 1) * width * (0.26 + random() * 0.12);
      const tankZ = (random() < 0.5 ? -1 : 1) * depth * (0.26 + random() * 0.12);
      roofMatrices.push(
        cos * tankSize, 0, -sin * tankSize, 0,
        0, tankSize * 1.15, 0, 0,
        sin * tankSize, 0, cos * tankSize, 0,
        x + tankX * cos + tankZ * sin, top + tankSize * 0.575 + 0.92, z - tankX * sin + tankZ * cos, 1,
      );
      shadeColor.setHex(WATER_TANK_SHADES[Math.floor(random() * WATER_TANK_SHADES.length)]);
      roofColors.push(shadeColor.r, shadeColor.g, shadeColor.b);
    }
    let stairX = 0;
    let stairZ = 0;
    if (top > 14 && random() < roofChance) {
      const roofHeight = 2.4 + random() * 3.0;
      stairX = (random() - 0.5) * width * 0.24;
      stairZ = (random() - 0.5) * depth * 0.24;
      const roofWidth = width * (0.2 + random() * 0.18);
      const roofDepth = depth * (0.2 + random() * 0.18);
      roofMatrices.push(
        cos * roofWidth, 0, -sin * roofWidth, 0,
        0, roofHeight, 0, 0,
        sin * roofDepth, 0, cos * roofDepth, 0,
        x + stairX * cos + stairZ * sin, top + roofHeight / 2 + 0.92, z - stairX * sin + stairZ * cos, 1,
      );
      shadeColor.setHex(0x7c7770).offsetHSL(0, 0, (random() - 0.5) * 0.05);
      roofColors.push(shadeColor.r, shadeColor.g, shadeColor.b);
    }
    if (top >= 10 && top <= 46 && width >= 12 && depth >= 12) {
      rooftopGardenCandidates.push({ x, z, width, depth, topY: top + 0.92, heading: yaw, stairX, stairZ });
    }
    return true;
  };

  // Dense Dhaka urban fabric: each 115 m block of the tile is laid out as
  // plots facing its nearest road — rows of buildings back to back, a lane
  // every few plots — sized and stacked by district (see DHAKA_URBAN_ZONES)
  // and thinned out where the city frays into fields and wetland.
  const blockSize = tileSize / 4;
  for (let blockX = 0; blockX < 4; blockX++) {
    for (let blockZ = 0; blockZ < 4; blockZ++) {
      const blockCenterX = tileMinX + (blockX + 0.5) * blockSize;
      const blockCenterZ = tileMinZ + (blockZ + 0.5) * blockSize;
      if (Math.abs(blockCenterX) > FLIGHT_EXTENT.x + blockSize / 2 || Math.abs(blockCenterZ) > FLIGHT_EXTENT.z + blockSize / 2) continue;
      if (tileNearPark && inDhakaPark(blockCenterX, blockCenterZ, -blockSize * 0.75)) continue;
      if (inDhakaOpenGround(blockCenterX, blockCenterZ, -blockSize * 0.75)) continue;
      const { style, zoneInfluence } = dhakaUrbanFabric(blockCenterX, blockCenterZ);
      let districtProximity = 0;
      for (const district of districtCenters) {
        const proximity = clamp(1 - Math.hypot(blockCenterX - district.x, blockCenterZ - district.z) / 2_000, 0, 1);
        districtProximity = Math.max(districtProximity, proximity * district.intensity);
      }
      const urban = clamp(Math.max(districtProximity, zoneInfluence > 0 ? 0.4 + 0.6 * zoneInfluence : 0), 0.12, 1);
      const blockGreen = dhakaGreenWeight(blockCenterX, blockCenterZ);
      // Built-up districts are a continuous crust: empty plot groups and
      // lots fall away steeply once a district claims the block, while the
      // unclaimed fringe (urban ≈ 0.12) stays mostly fields.
      const plotBlockVacancy = Math.min(0.9, 0.95 * (1 - urban) ** 2.6);
      const lotVacancy = 0.01 + 0.13 * (1 - urban) ** 1.5 + clamp((blockGreen - 0.95) * 0.16, 0, 0.1);
      const roofChance = 0.32 + 0.2 * (1 - urban);
      tinRoofChance = Math.min(0.95, 0.05 + 0.1 * (1 - urban) + style.organic * 0.5 + style.tin);
      tinRoofShades = style.tin > 0.45 ? SETTLEMENT_TIN_SHADES : TIN_ROOF_SHADES;
      const heading = roadHeadingAt(blockCenterX, blockCenterZ);
      const headingCos = Math.cos(heading);
      const headingSin = Math.sin(heading);
      const pitchU = style.lotW + style.gap;
      const pitchV = style.lotD + style.gap;
      const reach = blockSize * 0.72;
      let row = 0;
      for (let v = -reach + random() * pitchV; v < reach; row++) {
        const rowCenter = v + pitchV / 2;
        for (let u = -reach + random() * pitchU; u < reach; u += style.lane) {
          const plotsInBlock = 3 + Math.floor(random() * 3);
          const emptyBlock = random() < plotBlockVacancy;
          for (let plot = 0; plot < plotsInBlock && u < reach; plot++) {
            // Towers stand on two or three amalgamated plots where the row has them.
            const tower = !emptyBlock && random() < style.tower;
            const span = emptyBlock
              ? 1
              : tower
                ? Math.max(1, Math.min(random() < 0.35 ? 3 : 2, plotsInBlock - plot))
                : plot + 1 < plotsInBlock && random() < 0.1 ? 2 : 1;
            plot += span - 1;
            const plotCenter = u + (pitchU * span) / 2;
            u += pitchU * span;
            const lotX = blockCenterX + headingCos * plotCenter + headingSin * rowCenter;
            const lotZ = blockCenterZ - headingSin * plotCenter + headingCos * rowCenter;
            if (Math.abs(lotX - blockCenterX) > blockSize / 2 || Math.abs(lotZ - blockCenterZ) > blockSize / 2) continue;
            if (emptyBlock || random() < lotVacancy) {
              vacantLots.push(lotX, lotZ);
              continue;
            }
            // Squaring the roll keeps most towers near the district's lower
            // bound and lets only a few reach its tallest storeys.
            const floors = tower
              ? Math.round(style.towerMin + random() ** 2 * (style.towerMax - style.towerMin))
              : Math.floor(style.minFloors + random() ** 1.25 * (style.maxFloors - style.minFloors + 1));
            const height = floors * (2.95 + random() * 0.38);
            let width = (pitchU * span - style.gap) * (tower ? 0.97 : 0.88 + random() * 0.12);
            let depth = (pitchV - style.gap) * (tower ? 0.97 : 0.85 + random() * 0.15);
            const shaft = tower
              ? {
                width: Math.min(width, 38) * (0.72 + random() * 0.14),
                depth: depth * (0.74 + random() * 0.14),
                podium: (3 + Math.floor(random() * 3)) * 3.6,
              }
              : undefined;
            // Back-to-back rows: each building hugs the lane its row faces.
            const shift = ((pitchV - style.gap - depth) / 2) * (row % 2 === 0 ? -1 : 1);
            const x = lotX + headingSin * shift;
            const z = lotZ + headingCos * shift;
            const yaw = heading + (random() - 0.5) * 2 * style.organic;
            pickBuildingShade(shadeColor, style, tower, height, random);
            if (!placeBuilding(x, z, yaw, width, depth, height, style.gap, shadeColor, roofChance, shaft)) {
              // Squeeze a smaller building into what the neighbours, roads
              // and water leave of the plot.
              width *= 0.64;
              depth *= 0.64;
              if (width >= 6 && depth >= 6) placeBuilding(lotX, lotZ, yaw, width, depth, Math.min(height, 24), style.gap, shadeColor, roofChance);
            }
          }
        }
        v += pitchV;
        if (row % 2 === 1) v += style.lane;
      }
    }
  }

  // Structured Dhaka urban greenery: park groves, lakeside embankments,
  // tree-lined avenues, courtyard pockets, and rooftop chhad-bagan gardens.
  const treeSpots: Array<{ x: number; z: number; minSep: number }> = [];
  // "wood" is a park tree for woodland rows: one broad crown standing
  // close enough to its neighbours to close the canopy, at half the
  // triangles of a two-blob park tree.
  type TreeTier = "park" | "wood" | "lakeside" | "avenue" | "courtyard";
  const pickCanopyShade = (tier: TreeTier) => {
    const flowerRoll = vegRandom();
    if (tier === "wood") {
      if (flowerRoll < 0.008) return krishnachuraColor;
    } else if (tier === "park" || tier === "lakeside") {
      if (flowerRoll < 0.014) return krishnachuraColor;
      if (flowerRoll < 0.021) return radhachuraColor;
      if (flowerRoll < 0.026) return jarulColor;
    } else if (tier === "avenue") {
      if (flowerRoll < 0.012) return krishnachuraColor;
      if (flowerRoll < 0.018) return radhachuraColor;
    } else if (flowerRoll < 0.006) {
      return krishnachuraColor;
    }
    return foliagePalette[Math.floor(vegRandom() * foliagePalette.length)];
  };

  const pickSpecies = (tier: TreeTier): TreeSpecies => {
    const roll = vegRandom();
    if (tier === "wood") return roll < 0.12 ? "rain" : "broadleaf";
    if (tier === "park") return roll < 0.26 ? "rain" : roll < 0.36 ? "palm" : roll < 0.45 ? "debdaru" : "broadleaf";
    if (tier === "lakeside") return roll < 0.3 ? "palm" : roll < 0.5 ? "rain" : "broadleaf";
    if (tier === "avenue") return roll < 0.22 ? "rain" : roll < 0.42 ? "debdaru" : roll < 0.48 ? "palm" : "broadleaf";
    return roll < 0.22 ? "palm" : roll < 0.4 ? "banana" : roll < 0.46 ? "debdaru" : "broadleaf";
  };
  // Per-tree colours and root, read by the shared sink below.
  let treeRoot: number[] = [];
  let treeLamp: number[] = [0, 0, 0, 0];
  let treeShade = foliagePalette[0];
  let treeFrond = palmFrondPalette[0];
  let treeDebdaru = debdaruPalette[0];
  const woodColors: Record<Exclude<TreeWoodPart, "palmFrond">, THREE.Color> = {
    bark: barkColor, palmTrunk: palmTrunkColor, bananaStem: bananaStemColor, bananaLeaf: bananaLeafColor,
  };
  // Write straight to contiguous instance data. Reuse the tint scratch
  // instead of retaining a Matrix4 and Color object for each leaf and limb.
  const leafColor = new THREE.Color();
  const tileSink: SpeciesTreeSink = {
    wood(p, q, sc, part) {
      matrix.compose(p, q, sc).toArray(trunkTransforms, trunkTransforms.length);
      (part === "palmFrond" ? treeFrond : woodColors[part]).toArray(trunkColors, trunkColors.length);
      trunkRoots.push(...treeRoot);
      trunkLamps.push(...treeLamp);
    },
    leaf(p, q, sc, part) {
      matrix.compose(p, q, sc).toArray(foliageTransforms, foliageTransforms.length);
      (part === "palmHeart"
        ? leafColor.copy(treeFrond).offsetHSL(0, 0, -0.06)
        : leafColor.copy(part === "debdaru" ? treeDebdaru : treeShade).offsetHSL((vegRandom() - 0.5) * 0.02, (vegRandom() - 0.5) * 0.07, (vegRandom() - 0.5) * 0.05)).toArray(foliageColors, foliageColors.length);
      foliageRoots.push(...treeRoot);
      foliageLamps.push(...treeLamp);
    },
  };
  const NO_LAMP: [number, number, number] = [0, 0, 0];

  /** `lamp`: ground-plane direction toward the nearest light, and its strength. */
  const placeTree = (x: number, z: number, tier: TreeTier, lamp: readonly [number, number, number] = NO_LAMP) => {
    const species = pickSpecies(tier);
    const baseRadius = tier === "wood"
      ? 5.2 + vegRandom() * 3.4
      : tier === "park"
      ? 4.0 + vegRandom() * 3.0
      : tier === "lakeside" || tier === "avenue"
        ? 3.2 + vegRandom() * 2.2
        : 2.7 + vegRandom() * 1.9;
    const canopyRadius = species === "rain"
      ? baseRadius * 1.4
      : species === "palm" ? 4.0 + vegRandom() * 1.2
      : species === "banana" ? 2.6
      : species === "debdaru" ? baseRadius * 0.55
      : baseRadius;
    // Park and bank crowns overlap into one mass; street trees stand apart.
    const minSep = tier === "wood"
      ? canopyRadius * 0.95
      : tier === "park" || tier === "lakeside" ? canopyRadius * 1.05 : canopyRadius * 1.45;
    if (treeSpots.some((spot) => {
      const sep = Math.max(minSep, spot.minSep) * 0.85;
      return (x - spot.x) ** 2 + (z - spot.z) ** 2 < sep * sep;
    })) return false;
    if (treeBlockedByMap(x, z, canopyRadius)) return false;
    if (nearFootprint(x, z, Math.max(1.4, canopyRadius * 0.42))) return false;
    treeSpots.push({ x, z, minSep });
    const ground = 0.92;
    // Roots are pushed before the tree's height is known, then patched.
    treeRoot = [x, ground, z, 10];
    treeLamp = [lamp[0], lamp[1], lamp[2], 0];
    treeShade = pickCanopyShade(tier);
    treeFrond = palmFrondPalette[Math.floor(vegRandom() * palmFrondPalette.length)];
    treeDebdaru = debdaruPalette[Math.floor(vegRandom() * debdaruPalette.length)];
    const trunkStart = trunkRoots.length;
    const foliageStart = foliageRoots.length;
    const built = buildSpeciesTree(species, x, ground, z, {
      canopyRadius,
      trunkHeight: tier === "park" || tier === "wood"
        ? 6.2 + vegRandom() * 4.0
        : tier === "lakeside" || tier === "avenue"
          ? 5.4 + vegRandom() * 3.2
          : 4.8 + vegRandom() * 3.0,
      trunkThickness: tier === "park" || tier === "wood" ? 0.62 + vegRandom() * 0.36 : 0.5 + vegRandom() * 0.3,
      blobCount: tier === "wood"
        ? 1
        : tier === "park"
        ? 2 + Math.floor(vegRandom() * 2)
        : tier === "courtyard"
          ? (canopyRadius > 3.5 ? 2 : 1)
          : 2,
    }, vegRandom, tileSink);
    const crownTop = built.top;
    const perchX = built.perchX;
    const perchZ = built.perchZ;
    // Every part of the tree bends from the same root over its full height.
    const treeHeight = Math.max(crownTop - ground, 1);
    for (let index = trunkStart + 3; index < trunkRoots.length; index += 4) trunkRoots[index] = treeHeight;
    for (let index = foliageStart + 3; index < foliageRoots.length; index += 4) foliageRoots[index] = treeHeight;
    if (species !== "banana") {
      registerTreePerch({
        position: new THREE.Vector3(perchX, crownTop - 0.3, perchZ),
        label: "Treetop",
        heading: 0,
        kind: "tree",
      });
    }
    return true;
  };

  // Pass 1: Direct park-coordinate sampling so every Dhaka park (even compact
  // ones like Shahabuddin Park or Baldha Garden) gets lush woodland regardless
  // of tile alignment, while keeping footpath loops clear on larger parks.
  for (let parkIndex = 0; parkIndex < DHAKA_PARKS.length; parkIndex++) {
    const park = DHAKA_PARKS[parkIndex];
    if (
      Math.abs(centerX - park.x) > tileSize * 0.65 + park.rx
      || Math.abs(centerZ - park.z) > tileSize * 0.65 + park.rz
    ) continue;
    const pRng = seededRandom(41_017 + parkIndex * 977);
    // Woodland rows are planted about twice as thick, to a higher cap.
    const parkTreeTotal = park.wooded
      ? clamp(Math.round((Math.PI * park.rx * park.rz) / 620), 28, 760)
      : clamp(Math.round((Math.PI * park.rx * park.rz) / 440), 28, 175);
    const hasLoop = park.hasLoop;
    for (let i = 0; i < parkTreeTotal; i++) {
      const radial = Math.sqrt(pRng()) * 0.96;
      const angle = pRng() * Math.PI * 2;
      if (hasLoop && radial > 0.63 && radial < 0.74) continue;
      const lx = Math.cos(angle) * radial * (park.rx - 4);
      const lz = Math.sin(angle) * radial * (park.rz - 4);
      const px = park.x + lx * park.fwdCos - lz * park.fwdSin;
      const pz = park.z + lx * park.fwdSin + lz * park.fwdCos;
      if (Math.round(px / tileSize) !== tileX || Math.round(pz / tileSize) !== tileZ) continue;
      // Trees either side of a lit footpath loop face its lamps. Parks with
      // no loop are lit from the street outside their edge, and here and
      // there inside by path lights.
      let parkLamp = NO_LAMP;
      const outX = Math.cos(angle) * park.fwdCos - Math.sin(angle) * park.fwdSin;
      const outZ = Math.cos(angle) * park.fwdSin + Math.sin(angle) * park.fwdCos;
      if (hasLoop && Math.abs(radial - 0.685) < 0.16) {
        const toward = radial < 0.685 ? 1 : -1;
        parkLamp = [outX * toward, outZ * toward, 0.75 * (1 - Math.abs(radial - 0.685) / 0.16) * (0.6 + 0.4 * spotHash(px, pz))];
      } else if (!hasLoop && radial > 0.8) {
        parkLamp = [outX, outZ, 0.8 * smoothRange(radial, 0.8, 0.92) * (0.6 + 0.4 * spotHash(px, pz))];
      } else if (!hasLoop) {
        const roll = spotHash(px * 0.7, pz * 1.3);
        if (roll < (park.wooded ? 0.1 : 0.3)) {
          const towards = roll * 61.7;
          parkLamp = [Math.cos(towards), Math.sin(towards), 0.45 + roll];
        }
      }
      placeTree(px, pz, park.wooded ? "wood" : "park", parkLamp);
    }
    const parkBushTotal = park.wooded ? 0 : Math.round(parkTreeTotal * 0.35);
    for (let i = 0; i < parkBushTotal; i++) {
      const radial = Math.sqrt(pRng()) * 0.95;
      const angle = pRng() * Math.PI * 2;
      if (hasLoop && radial > 0.64 && radial < 0.73) continue;
      const lx = Math.cos(angle) * radial * (park.rx - 4);
      const lz = Math.sin(angle) * radial * (park.rz - 4);
      const px = park.x + lx * park.fwdCos - lz * park.fwdSin;
      const pz = park.z + lx * park.fwdSin + lz * park.fwdCos;
      if (Math.round(px / tileSize) !== tileX || Math.round(pz / tileSize) !== tileZ) continue;
      const radius = 1.0 + pRng() * 1.4;
      if (treeBlockedByMap(px, pz, radius)) continue;
      quaternion.setFromEuler(new THREE.Euler((pRng() - 0.5) * 0.32, pRng() * Math.PI * 2, (pRng() - 0.5) * 0.32));
      position.set(px, 0.92 + radius * 0.5, pz);
      scale.set(radius, radius * (0.65 + pRng() * 0.32), radius);
      matrix.compose(position, quaternion, scale).toArray(foliageTransforms, foliageTransforms.length);
      foliageRoots.push(px, 0.92, pz, radius * 1.6);
      foliageLamps.push(0, 0, 0, 0);
      leafColor.copy(bushPalette[Math.floor(pRng() * bushPalette.length)]).offsetHSL(0, (pRng() - 0.5) * 0.05, (pRng() - 0.5) * 0.04).toArray(foliageColors, foliageColors.length);
    }
  }

  const outerTaper = (Math.abs(centerX) > 7_800 || Math.abs(centerZ) > 9_800) ? 0.5 : 1;
  const tileKey = spatialKey(tileX, tileZ);

  // Pass 2: Lakeside & riverbank embankments (Hatirjheel, Dhanmondi Lake,
  // Gulshan-Banani Lake, Crescent Lake, and major water edges).
  const shoreSegments = tileShoreSegments.get(tileKey);
  if (shoreSegments && shoreSegments.length > 0) {
    let shoreTreesPlaced = 0;
    // Leafy districts (Gulshan, Banani, Dhanmondi, the Cantonment) get a
    // continuous belt along the bank; elsewhere the line stays broken.
    const leafyBank = greenWeight > 1.05;
    const shoreCap = Math.round((leafyBank ? 46 : 28) * outerTaper);
    const shoreStep = (leafyBank ? 10.5 : 20) / clamp(greenWeight, 0.6, 1.4);
    for (const seg of shoreSegments) {
      if (shoreTreesPlaced >= shoreCap) break;
      const nx = -(seg.z2 - seg.z1) / seg.length;
      const nz = (seg.x2 - seg.x1) / seg.length;
      for (let dist = 8 + vegRandom() * 8; dist < seg.length - 6 && shoreTreesPlaced < shoreCap; dist += shoreStep * (0.75 + vegRandom() * 0.55)) {
        const t = dist / seg.length;
        const mx = seg.x1 + (seg.x2 - seg.x1) * t;
        const mz = seg.z1 + (seg.z2 - seg.z1) * t;
        const bankOffset = 5.5 + vegRandom() * 5.0;
        const posInWater = pointInWaterArea(mx + nx * bankOffset, mz + nz * bankOffset);
        const negInWater = pointInWaterArea(mx - nx * bankOffset, mz - nz * bankOffset);
        if (posInWater === negInWater) continue;
        const side = posInWater ? -1 : 1;
        const tx = mx + nx * side * bankOffset;
        const tz = mz + nz * side * bankOffset;
        if (Math.round(tx / tileSize) !== tileX || Math.round(tz / tileSize) !== tileZ) continue;
        // Lakeside walkways are lit; leafy banks (Hatirjheel, Gulshan,
        // Dhanmondi) most of all.
        const bankLamp = [-nx * side, -nz * side, (leafyBank ? 0.85 : 0.5) * (0.55 + 0.45 * spotHash(tx, tz))] as const;
        if (placeTree(tx, tz, "lakeside", bankLamp)) {
          shoreTreesPlaced++;
        }
      }
    }
  }

  // Pass 3: Tree-lined avenues & boulevards in natural clusters along road
  // shoulders (dense in Ramna/DU/Dhanmondi/Gulshan, sparse in Old Dhaka).
  const roadSegments = tileRoadSegments.get(tileKey);
  if (roadSegments && roadSegments.length > 0) {
    let avenueTreesPlaced = 0;
    const avenueCap = Math.round(clamp(16 * greenWeight, 5, 24) * outerTaper);
    for (const seg of roadSegments) {
      if (avenueTreesPlaced >= avenueCap) break;
      const baseStep = (seg.major ? 28 : 42) / clamp(greenWeight, 0.35, 1.55);
      const nx = -(seg.z2 - seg.z1) / seg.length;
      const nz = (seg.x2 - seg.x1) / seg.length;
      let side = vegRandom() < 0.5 ? 1 : -1;
      let clusterRemaining = 3 + Math.floor(vegRandom() * 4);
      let dist = 8 + vegRandom() * 12;
      while (dist < seg.length - 6 && avenueTreesPlaced < avenueCap) {
        const t = dist / seg.length;
        const offset = seg.asphaltHalf + 2.3 + vegRandom() * 2.2;
        const tx = seg.x1 + (seg.x2 - seg.x1) * t + nx * side * offset;
        const tz = seg.z1 + (seg.z2 - seg.z1) * t + nz * side * offset;
        // Street lights stand about every 30 m along the kerb, so a tree
        // between two of them gets less light than one beside a pole.
        const between = 0.5 + 0.5 * Math.cos((dist / 30) * Math.PI * 2 + spotHash(seg.x1, seg.z1) * 6.28);
        const roadLamp = [-nx * side, -nz * side, (seg.major ? 1 : 0.7) * (0.4 + 0.6 * between * between)] as const;
        if (Math.round(tx / tileSize) === tileX && Math.round(tz / tileSize) === tileZ && placeTree(tx, tz, "avenue", roadLamp)) {
          avenueTreesPlaced++;
        }
        clusterRemaining--;
        if (clusterRemaining <= 0) {
          dist += baseStep * (1.8 + vegRandom() * 1.1);
          side = -side;
          clusterRemaining = 3 + Math.floor(vegRandom() * 4);
        } else {
          dist += baseStep * (0.7 + vegRandom() * 0.45);
        }
      }
    }
  }

  // Pass 4: Courtyard & compound pocket trees (with up to 4 retries per tree)
  // scaled by neighborhood greenness so leafy neighborhoods feel distinct from
  // Old Dhaka and Motijheel while keeping treetop perches available citywide.
  // Open plots left by the lot layout come first, since the packed blocks
  // leave few random gaps wide enough for a canopy.
  // About one compound tree in four stands by a gate or porch light.
  const compoundLamp = (x: number, z: number): readonly [number, number, number] => {
    const roll = spotHash(x * 1.7, z * 0.9);
    if (roll > 0.25) return NO_LAMP;
    const angle = roll * 44.9;
    return [Math.cos(angle), Math.sin(angle), 0.45 + roll];
  };
  const targetCourtyardTrees = Math.max(2, Math.round((9 + vegRandom() * 5) * greenWeight * (greenWeight > 1.05 ? 1.5 : 1) * outerTaper));
  let courtyardTrees = 0;
  for (let lot = 0; lot < vacantLots.length && courtyardTrees < targetCourtyardTrees; lot += 2) {
    if (vegRandom() > 0.5) continue;
    const x = vacantLots[lot] + (vegRandom() - 0.5) * 6;
    const z = vacantLots[lot + 1] + (vegRandom() - 0.5) * 6;
    if (placeTree(x, z, inDhakaPark(x, z) ? "park" : "courtyard", compoundLamp(x, z))) courtyardTrees++;
  }
  for (let index = courtyardTrees; index < targetCourtyardTrees; index++) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const x = centerX + (vegRandom() - 0.5) * (tileSize - 32);
      const z = centerZ + (vegRandom() - 0.5) * (tileSize - 32);
      if (placeTree(x, z, inDhakaPark(x, z) ? "park" : "courtyard", compoundLamp(x, z))) break;
    }
  }

  // Pass 5: Dhaka chhad-bagan (rooftop gardens) along flat residential roofs —
  // reuses the tile's foliage InstancedMesh (0 extra draw calls, no perches).
  // Held to about the per-tile count the sparser layout produced, so the
  // denser roofscape does not multiply 80-triangle shrubs.
  const gardenChance = clamp(0.06 + 0.13 * greenWeight, 0.07, 0.24) * 0.5;
  let gardenRoofs = 0;
  for (const roof of rooftopGardenCandidates) {
    if (gardenRoofs >= 7) break;
    if (vegRandom() > gardenChance) continue;
    gardenRoofs++;
    const cosH = Math.cos(-roof.heading);
    const sinH = Math.sin(-roof.heading);
    const edgeSide = vegRandom() < 0.5 ? -1 : 1;
    const alongX = vegRandom() < 0.5;
    const shrubCount = 2 + Math.floor(vegRandom() * 3);
    for (let s = 0; s < shrubCount; s++) {
      const frac = shrubCount === 1 ? 0 : (s / (shrubCount - 1) - 0.5) * 0.62;
      const localX = alongX ? frac * roof.width : edgeSide * (roof.width * 0.34);
      const localZ = alongX ? edgeSide * (roof.depth * 0.34) : frac * roof.depth;
      if (Math.hypot(localX - roof.stairX, localZ - roof.stairZ) < 3.0) continue;
      const wx = roof.x + localX * cosH - localZ * sinH;
      const wz = roof.z + localX * sinH + localZ * cosH;
      const r = 0.85 + vegRandom() * 0.75;
      const h = r * (0.58 + vegRandom() * 0.28);
      quaternion.setFromEuler(new THREE.Euler((vegRandom() - 0.5) * 0.32, vegRandom() * Math.PI * 2, (vegRandom() - 0.5) * 0.32));
      position.set(wx, roof.topY + h * 0.5, wz);
      scale.set(r, h, r);
      matrix.compose(position, quaternion, scale).toArray(foliageTransforms, foliageTransforms.length);
      foliageRoots.push(wx, roof.topY, wz, h * 1.6);
      foliageLamps.push(0, 0, 0, 0);
      const plantShade = vegRandom() < 0.06
        ? bougainvilleaColor
        : rooftopGardenPalette[Math.floor(vegRandom() * rooftopGardenPalette.length)];
      leafColor.copy(plantShade).offsetHSL((vegRandom() - 0.5) * 0.02, (vegRandom() - 0.5) * 0.06, (vegRandom() - 0.5) * 0.05).toArray(foliageColors, foliageColors.length);
    }
  }

  // Pass 6: low shrubs and flowers, thick along the banks and scattered through
  // open plots. They join the tile's foliage mesh (no extra draw calls), and
  // draw from their own sequence so every existing tree keeps its place.
  const shrubRandom = coordinateRandom(tileX - 3_413, tileZ + 9_277);
  const plantShrub = (x: number, z: number) => {
    const radius = 0.9 + shrubRandom() ** 2 * 1.7;
    const shadeRoll = shrubRandom();
    const turn = shrubRandom() * Math.PI * 2;
    const squash = 0.6 + shrubRandom() * 0.3;
    if (Math.round(x / tileSize) !== tileX || Math.round(z / tileSize) !== tileZ) return false;
    if (treeBlockedByMap(x, z, radius) || nearFootprint(x, z, radius)) return false;
    quaternion.setFromEuler(new THREE.Euler(0, turn, 0));
    position.set(x, 0.3 + radius * 0.4, z);
    scale.set(radius, radius * squash, radius);
    matrix.compose(position, quaternion, scale).toArray(foliageTransforms, foliageTransforms.length);
    foliageRoots.push(x, 0.3, z, radius * 1.6);
    foliageLamps.push(0, 0, 0, 0);
    leafColor.copy(shadeRoll < 0.07 ? bougainvilleaColor : shadeRoll < 0.14 ? radhachuraColor
      : bushPalette[Math.floor(shadeRoll * 97) % bushPalette.length])
      .offsetHSL(0, 0, (shadeRoll * 13 % 1 - 0.5) * 0.06).toArray(foliageColors, foliageColors.length);
    return true;
  };
  let bankShrubs = 0;
  const bankShrubCap = Math.round(44 * outerTaper);
  for (const seg of shoreSegments ?? []) {
    if (bankShrubs >= bankShrubCap) break;
    const nx = -(seg.z2 - seg.z1) / seg.length;
    const nz = (seg.x2 - seg.x1) / seg.length;
    for (let dist = 3 + shrubRandom() * 9; dist < seg.length && bankShrubs < bankShrubCap; dist += 7 + shrubRandom() * 16) {
      const t = dist / seg.length;
      // Water blocks planting, so of the two sides only the dry one takes.
      for (const side of [1, -1]) {
        const offset = (3.8 + shrubRandom() * 3) * side;
        const x = seg.x1 + (seg.x2 - seg.x1) * t + nx * offset;
        const z = seg.z1 + (seg.z2 - seg.z1) * t + nz * offset;
        // They grow in clumps of up to three, touching.
        for (let clump = 1 + Math.floor(shrubRandom() * 3); clump > 0; clump--) {
          if (plantShrub(x + (shrubRandom() - 0.5) * 4, z + (shrubRandom() - 0.5) * 4)) bankShrubs++;
        }
      }
    }
  }
  const plotShrubs = Math.round(16 * clamp(greenWeight, 0.5, 1.4) * outerTaper);
  for (let index = 0; index < plotShrubs; index++) {
    const lot = Math.floor(shrubRandom() * (vacantLots.length / 2)) * 2;
    const open = vacantLots.length > 0 && index % 2 === 0;
    plantShrub(
      (open ? vacantLots[lot] : centerX) + (shrubRandom() - 0.5) * (open ? 12 : tileSize),
      (open ? vacantLots[lot + 1] : centerZ) + (shrubRandom() - 0.5) * (open ? 12 : tileSize),
    );
  }

  const group = new THREE.Group();
  group.name = `Procedural district tile ${tileX},${tileZ}`;
  const buildingCount = buildingMatrices.length / 16;
  const instanceCount = buildingCount + roofMatrices.length / 16;
  let buildings: THREE.InstancedMesh | null = null;
  if (instanceCount > 0) {
    buildings = new THREE.InstancedMesh(unitBox, buildingMaterial, instanceCount);
    buildings.name = "Procedural buildings";
    buildings.instanceMatrix.array.set(buildingMatrices);
    buildings.instanceMatrix.array.set(roofMatrices, buildingMatrices.length);
    const instanceColors = new Float32Array(instanceCount * 3);
    instanceColors.set(buildingColors);
    instanceColors.set(roofColors, buildingColors.length);
    buildings.instanceColor = new THREE.InstancedBufferAttribute(instanceColors, 3);
    // Stair heads follow the buildings in the instance list.
    buildings.userData.buildingCount = buildingCount;
    buildings.castShadow = true;
    buildings.receiveShadow = true;
    group.add(buildings);
  }
  const instanceData = (roots: number[], lamps: number[]) => ({
    bevTreeRoot: new THREE.InstancedBufferAttribute(new Float32Array(roots), 4),
    bevLamp: new THREE.InstancedBufferAttribute(new Float32Array(lamps), 4),
  });
  if (trunkTransforms.length > 0) {
    const trunks = new THREE.InstancedMesh(withTreeRoots(trunkGeometry, instanceData(trunkRoots, trunkLamps)), trunkMaterial, trunkTransforms.length / 16);
    trunks.instanceMatrix.array.set(trunkTransforms);
    trunks.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(trunkColors), 3);
    // Palm fronds and banana leaves live here, so this casts shadows now.
    trunks.castShadow = true;
    group.add(trunks);
  }
  if (foliageTransforms.length > 0) {
    // Canopies and bushes share one instanced mesh; per-instance colors give
    // the palette variety without extra materials or draw calls.
    // Two views of the same instances: plain crowns, and leaf-card crowns
    // swapped in while the tile is near the bird (see updateTileLeafCards).
    const foliageData = instanceData(foliageRoots, foliageLamps);
    const plainGeometry = withTreeRoots(foliageGeometry, foliageData);
    const cardGeometry = foliageCardGeometry ? withTreeRoots(foliageCardGeometry, foliageData) : null;
    // Size culling for the larger card crowns either way.
    if (cardGeometry?.boundingSphere) plainGeometry.boundingSphere = cardGeometry.boundingSphere.clone();
    const foliage = new THREE.InstancedMesh(plainGeometry, foliageMaterial, foliageTransforms.length / 16);
    foliage.userData.leafCards = cardGeometry && foliageCardMaterial
      ? { plain: plainGeometry, cards: cardGeometry, plainMaterial: foliageMaterial, cardMaterial: foliageCardMaterial, on: false } satisfies TileLeafCards
      : null;
    foliage.instanceMatrix.array.set(foliageTransforms);
    foliage.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(foliageColors), 3);
    foliage.castShadow = true;
    group.add(foliage);
  }
  if (group.children.length === 0) {
    return null;
  }
  // Keep all tiles detached until the caller swaps the collision grid and
  // reveals the finished district layer.
  group.visible = false;
  group.updateMatrixWorld(true);
  group.matrixAutoUpdate = false;
  for (const child of group.children) child.matrixAutoUpdate = false;
  const tile: ProceduralDistrictTile = { group, centerX, centerZ, colliders: tileColliders, buildings, detail: 0 };
  tiles.push(tile);
  return tile;
}
