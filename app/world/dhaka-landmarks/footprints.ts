import * as THREE from "three";
import type { LandmarkFootprintPart } from "../dhaka-landmark-footprints";
import { coordinatesToWorld } from "../geo";
import { DHAKA_LANDMARKS, type DhakaLandmark, LANDMARK_MODULE_BY_KIND } from "../landmark-data";
import { polygonShape } from "../osm-world";
import type { MapPoint } from "../types";
import type { LandmarkToolkit } from "./toolkit";
import type { LandmarkSetup } from "./context";

export function buildLandmarkFootprints(ctx: LandmarkToolkit & Pick<LandmarkSetup, "footprintByKind" | "root">) {
  const {
    water, plazaBrick, paleConcrete, lawn, cream, ribbonGlass, roofGrey, atriumGlass, silverPanel, concrete,
    whiteStone, tealArch, salmon, peach, redBrick, pink, marble, footprintByKind, offsetPolygon, root,
  } = ctx;
  const partMaterial = (kind: DhakaLandmark["kind"], part: LandmarkFootprintPart) => {
    if (part.role === "water") return water;
    if (part.role === "ground") {
      if (kind === "shaheed-minar") return plazaBrick;
      if (kind === "amphitheatre") return paleConcrete;
      return lawn;
    }
    // Holy Rosary: a glazed ground floor, louvred upper tiers, a cream lantern drum.
    if (kind === "church") return part.role === "tower" ? cream : part.osmId === 717625483 ? ribbonGlass : roofGrey;
    if (kind === "bashundhara-city") return part.osmId === 1092674471 ? atriumGlass : part.osmId === 1092674472 ? paleConcrete : silverPanel;
    // Police Plaza's podium is cream panelling; BRAC Centre's dark ribbon
    // glazing is the wall plane its projecting concrete ledges stand off.
    if (kind === "police-plaza") return cream;
    if (kind === "brac") return ribbonGlass;
    if (kind === "jamuna-future-park") return silverPanel;
    // TSC: the grey concrete frame of the main block; the auditorium and game room are paler.
    if (kind === "tsc-raju") return part.osmId === 655714604 ? concrete : paleConcrete;
    // Doreen Tower is white aluminium panel; its glass is dressed on.
    if (kind === "hotel") return whiteStone;
    // The science museum's halls, repainted deep teal.
    if (kind === "science-museum") return tealArch;
    if (kind === "parliament") return concrete;
    if (kind === "lalbagh-fort") return part.role === "tomb" ? salmon : part.role === "museum" ? peach : redBrick;
    if (kind === "ahsan-manzil") return pink;
    if (kind === "rose-garden-palace") return marble;
    if (kind === "curzon-hall") return redBrick;
    if (kind === "baitul-mukarram") return cream;
    return whiteStone;
  };

  // The OSM snapshot's heights are coarse tags. Where a part's real proportions
  // matter to how the building reads, model it at its true height instead.
  const PART_HEIGHTS: Record<number, number> = {
    // Holy Rosary Church: the fan's tiers step up toward the lantern tower.
    717625483: 5.4,
    983631142: 9,
    983631141: 12,
    983631140: 11.6,
    370071885: 12, // Science museum exhibition halls: two to three storeys
    498432169: 104, // Doreen Tower: the roof under the sky lounge and prow canopy (112 m overall)
    624025793: 14, // Ahsan Manzil: two storeys on a plinth, the dome carries the height
    624025792: 13.5, // Andarmahal: the same two storeys as the Rangmahal
    24448713: 35, // Bashundhara City mall podium
    1092674471: 76, // the full-height blue glass drum at the tower's east end
    1092674472: 82, // office slab
    264272612: 13.5, // Curzon Hall: two storeys to the parapet, so the tower and turrets stand out
    186664126: 15, // Baitul Mukarram's covered prayer deck; the prayer-hall cube stands above it
    366560370: 20, // Police Plaza Concord: the four-storey podium; its two slab towers are built on it
    229029081: 78, // BRAC Centre: 21 floors, parapet at 78 m
    586535435: 34, // Jamuna Future Park: seven retail floors; the corner pavilions rise to 42 m
    439770540: 12.5, // Rose Garden Palace: two tall storeys under the balustrade; the belvedere carries the height
  };
  const partHeight = (part: LandmarkFootprintPart) => PART_HEIGHTS[part.osmId] ?? part.height;
  const partBounds = new Map<number, { minX: number; maxX: number; minZ: number; maxZ: number; height: number }>();
  // Bounding boxes are enough to hang a dome or a spire off, but banding and wall
  // voids have to follow the actual wall line, so keep the polygons too.
  const partOutlines = new Map<number, MapPoint[]>();
  const allBounds = new Map<DhakaLandmark["kind"], { minX: number; maxX: number; minZ: number; maxZ: number; top: number }>();
  const landmarkMeshes = new Map<DhakaLandmark["kind"], THREE.Object3D[]>();

  for (const landmark of DHAKA_LANDMARKS) {
    const footprint = footprintByKind.get(landmark.kind);
    if (!footprint) {
      const center = coordinatesToWorld(landmark.lat, landmark.lon);
      const defaultExtents: Partial<Record<DhakaLandmark["kind"], [number, number]>> = {
        // The runway strip only; the terminals carry their own columns.
        airport: [40, 40],
        // A patch of runway; hangars and sheds carry their own columns.
        "tejgaon-airport": [20, 20],
        "sayedabad-bus-terminal": [6, 6],
        "gabtoli-bus-terminal": [6, 6],
        "bangladesh-bank": [23.5, 13.5],
        "novo-theatre": [42, 34],
        // Only the outfield centre; the stands carry their own columns.
        "sher-e-bangla-stadium": [12, 12],
        // The mausoleum square; the walk and bridge carry their own columns.
        "zia-udyan": [23, 23],
        // World half extents (E–W, N–S) of the 1.5× mosque on its plinth.
        "sat-gambuj-mosque": [15, 20],
        "dhakeshwari-temple": [7, 7],
        "aparajeyo-bangla": [8, 6],
        // The 1.3× mosque only (long side N–S); its courtyard is cleared, not solid.
        "star-mosque": [8.4, 14.6],
        // The umbrella-shell headhouse; the platforms carry their own boxes.
        "kamalapur-station": [42, 42],
        "ramna-park": [42, 42],
        "suhrawardy-udyan": [21, 21],
        "rabindra-sarobar": [40, 40],
        "baldha-garden": [36, 33],
        "botanical-garden": [54, 48],
        "national-zoo": [60, 54],
        "national-museum": [52, 52],
        "liberation-museum": [33, 33],
        "military-museum": [54, 40],
        // World half extents of the roof plate (its 146 m side runs N–S).
        bcfcc: [65, 74],
        "shishu-park": [44, 40],
        // The fairground carries its own boxes; the extents only centre it.
        "shishu-mela": [10, 10],
        // Only the centre of each; the deck and ramps carry their own columns.
        "hatirjheel-bridge": [12, 12],
        "kuril-flyover": [12, 12],
        // World half extents (E–W, N–S) of the prayer hall, its long side N–S.
        "gulshan-central-mosque": [20, 30],
        // The bowl and the west grandstand (the long axis runs N–S).
        "army-stadium": [76, 110],
        // The blue basin on its island.
        "doyel-chattar": [9.5, 9.5],
        // The fountain basin on the roundabout island.
        "shapla-chattar": [8, 8],
        // World half extents of the plinth (its 60 m side runs at 167°).
        "three-leaders-mausoleum": [23, 33],
        // These sites carry their own collision boxes; the extents only
        // centre the detail group on the table lat/lon.
        "hussaini-dalan": [10, 10],
        "sadarghat-terminal": [10, 10],
        "supreme-court": [10, 10],
        "national-stadium": [10, 10],
        "rayer-bazar-memorial": [10, 10],
        "air-force-museum": [10, 10],
        "sonargaon-hotel": [10, 10],
        // World half extents (E–W, N–S) of the main block, long side N–S.
        "pm-office": [20, 55],
        // World half extents of the nave (its long side runs E–W).
        "armenian-church": [15, 7],
        // The memorial on its plinth.
        "bahadur-shah-park": [6.5, 6.5],
      };
      // A module's extents are local to its heading; these bounds are their
      // world-axis box, centred on its lat/lon.
      const moduleExtents = LANDMARK_MODULE_BY_KIND.get(landmark.kind)?.extents;
      const [halfWidth, halfDepth] = moduleExtents
        ? [
          Math.abs(Math.cos(landmark.heading)) * moduleExtents[0] + Math.abs(Math.sin(landmark.heading)) * moduleExtents[1],
          Math.abs(Math.sin(landmark.heading)) * moduleExtents[0] + Math.abs(Math.cos(landmark.heading)) * moduleExtents[1],
        ]
        : defaultExtents[landmark.kind] ?? [28, 22];
      allBounds.set(landmark.kind, {
        minX: center.x - halfWidth,
        maxX: center.x + halfWidth,
        minZ: center.y - halfDepth,
        maxZ: center.y + halfDepth,
        top: landmark.altitude,
      });
      continue;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let top = 0;

    for (const part of footprint.parts) {
      const rawPoints = part.points.map(([lat, lon]) => {
        const world = coordinatesToWorld(lat, lon);
        return [world.x, world.y] as MapPoint;
      });
      // Holy Rosary Church's bell tower shares 9 wall vertices with the white
      // upper wings; outsetting it slightly stops the two materials z-fighting.
      const points = part.osmId === 983631140 ? offsetPolygon(rawPoints, 0.18) : rawPoints;
      const xs = points.map(([x]) => x);
      const zs = points.map(([, z]) => z);
      const partMinX = Math.min(...xs);
      const partMaxX = Math.max(...xs);
      const partMinZ = Math.min(...zs);
      const partMaxZ = Math.max(...zs);
      const height = partHeight(part);
      partBounds.set(part.osmId, { minX: partMinX, maxX: partMaxX, minZ: partMinZ, maxZ: partMaxZ, height });
      partOutlines.set(part.osmId, points);
      if (part.role !== "ground" && part.role !== "water") {
        minX = Math.min(minX, partMinX);
        maxX = Math.max(maxX, partMaxX);
        minZ = Math.min(minZ, partMinZ);
        maxZ = Math.max(maxZ, partMaxZ);
        top = Math.max(top, height);
      }
      // Most of the Hatirjheel amphitheatre outline stands over the lake on steel
      // piers; its detail branch builds the deck, so the lake shows under it.
      if (part.osmId === 1065574904) continue;

      const geometry = new THREE.ExtrudeGeometry(polygonShape(points), {
        depth: height,
        bevelEnabled: false,
        curveSegments: 1,
      });
      geometry.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geometry, partMaterial(landmark.kind, part));
      mesh.name = `${landmark.label} · OSM ${part.osmId} · ${part.role}`;
      // Lalbagh Fort's reflecting tank sits inside the fort's 1.4 m lawn, so it
      // rises above the lawn instead of fighting underneath it.
      mesh.position.y = part.role === "water" ? (part.osmId === 624024882 ? 1.32 : 0.72) : 0.9;
      mesh.castShadow = part.role !== "ground" && part.role !== "water";
      mesh.receiveShadow = true;
      mesh.userData.osmId = part.osmId;
      root.add(mesh);
      const partMeshes = landmarkMeshes.get(landmark.kind) ?? [];
      partMeshes.push(mesh);
      landmarkMeshes.set(landmark.kind, partMeshes);
    }

    if (!Number.isFinite(minX)) {
      const center = coordinatesToWorld(landmark.lat, landmark.lon);
      minX = center.x - 30;
      maxX = center.x + 30;
      minZ = center.y - 20;
      maxZ = center.y + 20;
      top = landmark.altitude;
    }
    allBounds.set(landmark.kind, { minX, maxX, minZ, maxZ, top });
  }
  return { partBounds, partOutlines, allBounds, landmarkMeshes };
}

export type LandmarkFootprints = ReturnType<typeof buildLandmarkFootprints>;
