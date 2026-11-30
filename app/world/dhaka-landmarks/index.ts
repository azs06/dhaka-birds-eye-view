import * as THREE from "three";
import { DHAKA_LANDMARK_FOOTPRINTS } from "../dhaka-landmark-footprints";
import type { LandmarkKit } from "../../landmarks/kit";
import { type BuildingCollider, LANDMARK_CLEARING_TOP, type Perch } from "../colliders";
import { freezeStaticTransforms, sealStaticSubtree } from "../freeze-transforms";
import { coordinatesToWorld } from "../geo";
import { LANDMARK_PLOT_GAP } from "../green-space";
import {
  DHAKA_LANDMARKS, type DhakaLandmark, LANDMARK_MODULE_BY_KIND, type LandmarkModuleStats,
} from "../landmark-data";
import { createWorldSector, fitWorldSector, registerWorldSector, type WorldSector } from "../world-sectors";
import type { LandmarkBuildContext } from "./context";
import { createLandmarkToolkit } from "./toolkit";
import { buildLandmarkFootprints } from "./footprints";
import { createLandmarkModuleKit } from "./module-kit";
import { createDetailGroup } from "./detail-group";
import { addMetroLine } from "./metro";
import { addElevatedRoads } from "./elevated-roads";
import { buildChurch } from "./builders/church";
import { buildBashundharaCity } from "./builders/bashundhara-city";
import { buildAmphitheatre } from "./builders/amphitheatre";
import { buildPolicePlaza } from "./builders/police-plaza";
import { buildBrac } from "./builders/brac";
import { buildHotel } from "./builders/hotel";
import { buildParliament } from "./builders/parliament";
import { buildLalbaghFort } from "./builders/lalbagh-fort";
import { buildAhsanManzil } from "./builders/ahsan-manzil";
import { buildShaheedMinar } from "./builders/shaheed-minar";
import { buildCurzonHall } from "./builders/curzon-hall";
import { buildBaitulMukarram } from "./builders/baitul-mukarram";
import { buildBangladeshBank } from "./builders/bangladesh-bank";
import { buildAirport } from "./builders/airport";
import { buildRamnaPark } from "./builders/ramna-park";
import { buildSuhrawardyUdyan } from "./builders/suhrawardy-udyan";
import { buildRabindraSarobar } from "./builders/rabindra-sarobar";
import { buildBaldhaGarden } from "./builders/baldha-garden";
import { buildBotanicalGarden } from "./builders/botanical-garden";
import { buildNationalZoo } from "./builders/national-zoo";
import { buildNationalMuseum } from "./builders/national-museum";
import { buildLiberationMuseum } from "./builders/liberation-museum";
import { buildMilitaryMuseum } from "./builders/military-museum";
import { buildScienceMuseum } from "./builders/science-museum";
import { buildShishuPark } from "./builders/shishu-park";
import { buildNovoTheatre } from "./builders/novo-theatre";
import { buildDhakaMedical } from "./builders/dhaka-medical";
import { buildSherEBanglaStadium } from "./builders/sher-e-bangla-stadium";
import { buildZiaUdyan } from "./builders/zia-udyan";
import { buildSatGambujMosque } from "./builders/sat-gambuj-mosque";
import { buildDhakeshwariTemple } from "./builders/dhakeshwari-temple";
import { buildAparajeyoBangla } from "./builders/aparajeyo-bangla";
import { buildShishuMela } from "./builders/shishu-mela";
import { buildStarMosque } from "./builders/star-mosque";
import { buildKamalapurStation } from "./builders/kamalapur-station";
import { buildBcfcc } from "./builders/bcfcc";
import { buildJamunaFuturePark } from "./builders/jamuna-future-park";
import { buildHatirjheelBridge } from "./builders/hatirjheel-bridge";
import { buildKurilFlyover } from "./builders/kuril-flyover";
import { buildGulshanCentralMosque } from "./builders/gulshan-central-mosque";
import { buildArmyStadium } from "./builders/army-stadium";
import { buildTscRaju } from "./builders/tsc-raju";
import { buildDoyelChattar } from "./builders/doyel-chattar";
import { buildShaplaChattar } from "./builders/shapla-chattar";
import { buildThreeLeadersMausoleum } from "./builders/three-leaders-mausoleum";
import { buildHussainiDalan } from "./builders/hussaini-dalan";
import { buildSupremeCourt } from "./builders/supreme-court";
import { buildNationalStadium } from "./builders/national-stadium";
import { buildRayerBazarMemorial } from "./builders/rayer-bazar-memorial";
import { buildSadarghatTerminal } from "./builders/sadarghat-terminal";
import { buildAirForceMuseum } from "./builders/air-force-museum";
import { buildSonargaonHotel } from "./builders/sonargaon-hotel";
import { buildPmOffice } from "./builders/pm-office";
import { buildArmenianChurch } from "./builders/armenian-church";
import { buildBahadurShahPark } from "./builders/bahadur-shah-park";
import { buildRoseGardenPalace } from "./builders/rose-garden-palace";
import { buildTejgaonAirport } from "./builders/tejgaon-airport";
import { buildBusTerminal } from "./builders/bus-terminal";

export function addPersistentDhakaLandmarks(scene: THREE.Scene) {
  const root = new THREE.Group();
  root.name = "OpenStreetMap-accurate Dhaka landmarks";
  const colliders: BuildingCollider[] = [];
  const perches: Perch[] = [];
  const footprintByKind = new Map(DHAKA_LANDMARK_FOOTPRINTS.map((footprint) => [footprint.kind, footprint]));
  const landmarkOsmIds = new Set(DHAKA_LANDMARK_FOOTPRINTS.flatMap((footprint) => footprint.parts.map((part) => part.osmId)));
  // Map buildings a landmark module stands in for are never drawn either.
  for (const landmarkModule of LANDMARK_MODULE_BY_KIND.values()) {
    for (const osmId of landmarkModule.replacesOsmBuildingIds ?? []) landmarkOsmIds.add(osmId);
  }

  const toolkit = createLandmarkToolkit(scene, root);
  const {
    addBox, addCylinder, addCone, addLathe, domeProfile, addFinial, addChhatri, addArcSlab, addBeam, addQuads,
    addSweptBox, addGeodesicDome, addLandmarkTree, addPalm, roundArch, pointedArch, rectPane, discPane, trianglePane,
    offsetPolygon, wallEdges, addOnWall, addBays, bakeGroup, addLabel, treeCrownGeo, treeWoodGeo, treePadGeo,
  } = toolkit;

  const footprints = buildLandmarkFootprints({ ...toolkit, footprintByKind, root });
  const { allBounds, landmarkMeshes } = footprints;

  const perchRay = new THREE.Raycaster();
  const perchOrigin = new THREE.Vector3();
  const perchDown = new THREE.Vector3(0, -1, 0);

  // Landmarks with no OSM masses to align with may orient details by heading;
  // footprint-anchored details must stay in world space like the masses they decorate.
  const proceduralKinds = new Set<DhakaLandmark["kind"]>([
    "shaheed-minar",
    "amphitheatre",
    "bangladesh-bank",
    "airport",
    "tejgaon-airport",
    "sayedabad-bus-terminal",
    "gabtoli-bus-terminal",
    "ramna-park",
    "suhrawardy-udyan",
    "rabindra-sarobar",
    "baldha-garden",
    "botanical-garden",
    "national-zoo",
    "national-museum",
    "liberation-museum",
    "military-museum",
    "shishu-park",
    "shishu-mela",
    "novo-theatre",
    "sher-e-bangla-stadium",
    "zia-udyan",
    "sat-gambuj-mosque",
    "dhakeshwari-temple",
    "aparajeyo-bangla",
    "star-mosque",
    "kamalapur-station",
    "bcfcc",
    "hatirjheel-bridge",
    "kuril-flyover",
    "gulshan-central-mosque",
    "army-stadium",
    "doyel-chattar",
    "shapla-chattar",
    "three-leaders-mausoleum",
    "hussaini-dalan",
    "sadarghat-terminal",
    "supreme-court",
    "national-stadium",
    "rayer-bazar-memorial",
    "air-force-museum",
    "sonargaon-hotel",
    "pm-office",
    "armenian-church",
    "bahadur-shah-park",
  ]);

  const {
    moduleMaterials, moduleMaterial, moduleLitMaterial, addPrism, addMesh, landmarkModuleStats, reportLandmarkModule,
  } = createLandmarkModuleKit({ ...toolkit, scene });

  const { detailGroup } = createDetailGroup({ ...toolkit, ...footprints, proceduralKinds, root });
  const builtLandmarks: Array<{ landmark: DhakaLandmark; group: THREE.Group }> = [];

  for (const landmark of DHAKA_LANDMARKS) {
    const colliderStart = colliders.length;
    const { group, anchor, outline: partOutline, walls, slab, frame, top } = detailGroup(landmark);
    const cosH = Math.cos(group.rotation.y);
    const sinH = Math.sin(group.rotation.y);
    // Tall features that rise above the footprint's own height get their own
    // collision column (rotated into world space and lifted by group.position.y).
    const solid = (x: number, z: number, half: number, solidTop: number) => {
      const wx = group.position.x + x * cosH + z * sinH;
      const wz = group.position.z - x * sinH + z * cosH;
      colliders.push({ x: wx, z: wz, halfWidth: half, halfDepth: half, top: solidTop + group.position.y });
    };
    // Open ground that belongs to a landmark (a plaza, lawn, forecourt or bowl)
    // and must stay free of generic buildings and park trees. It is a collider
    // the bird can never strike — flight tests `y < top + 5.5`, and this top
    // keeps that false above ground — but OSM buildings, procedural plots and
    // park trees all treat it as occupied. Local centre and half extents; the
    // world box is the axis-aligned bounds of the turned rectangle.
    const clearSite = (x: number, z: number, halfX: number, halfZ: number) => {
      const wx = group.position.x + x * cosH + z * sinH;
      const wz = group.position.z - x * sinH + z * cosH;
      colliders.push({
        x: wx,
        z: wz,
        halfWidth: Math.abs(cosH) * halfX + Math.abs(sinH) * halfZ,
        halfDepth: Math.abs(sinH) * halfX + Math.abs(cosH) * halfZ,
        top: LANDMARK_CLEARING_TOP,
      });
    };
    // A solid box the bird strikes, in local coordinates (world AABB of the
    // turned rectangle), for low wide masses that a square `solid()` fits badly.
    const solidBox = (x: number, z: number, halfX: number, halfZ: number, boxTop: number) => {
      colliders.push({
        x: group.position.x + x * cosH + z * sinH,
        z: group.position.z - x * sinH + z * cosH,
        halfWidth: Math.abs(cosH) * halfX + Math.abs(sinH) * halfZ,
        halfDepth: Math.abs(sinH) * halfX + Math.abs(cosH) * halfZ,
        top: boxTop + group.position.y,
      });
    };
    // A big turned rectangle (local x0…x1, z0…z1) as a tiling of small
    // solid boxes, so the over-cover of each world AABB stays a few metres
    // instead of the huge empty corners one turned box would leave.
    const solidTiles = (x0: number, x1: number, z0: number, z1: number, boxTop: number, cell = 30) => {
      const columns = Math.max(1, Math.ceil((x1 - x0) / cell));
      const rows = Math.max(1, Math.ceil((z1 - z0) / cell));
      const halfX = (x1 - x0) / columns / 2;
      const halfZ = (z1 - z0) / rows / 2;
      for (let column = 0; column < columns; column++) {
        for (let row = 0; row < rows; row++) {
          solidBox(x0 + (column * 2 + 1) * halfX, z0 + (row * 2 + 1) * halfZ, halfX, halfZ, boxTop);
        }
      }
    };
    // Clear an oval bowl or ground (local centre, local semi-axes along X and
    // Z, plus a pad) with world-axis strips, so a turned ellipse does not leave
    // the empty corners one big turned rectangle would.
    const clearOval = (x: number, z: number, radiusX: number, radiusZ: number, pad = 0) => {
      const rim: Array<[number, number]> = [];
      for (let step = 0; step < 72; step++) {
        const angle = (step / 72) * Math.PI * 2;
        const lx = x + Math.sin(angle) * (radiusX + pad);
        const lz = z + Math.cos(angle) * (radiusZ + pad);
        rim.push([group.position.x + lx * cosH + lz * sinH, group.position.z - lx * sinH + lz * cosH]);
      }
      const minZ = Math.min(...rim.map(([, rz]) => rz));
      const maxZ = Math.max(...rim.map(([, rz]) => rz));
      const STRIP = 16;
      for (let z0 = minZ; z0 < maxZ; z0 += STRIP) {
        const z1 = Math.min(maxZ, z0 + STRIP);
        // The oval's x extent over this strip: rim points inside it, plus the
        // crossings of every rim edge with the strip's two edges.
        const xs: number[] = [];
        rim.forEach(([ax, az], index) => {
          const [bx, bz] = rim[(index + 1) % rim.length];
          if (az >= z0 && az <= z1) xs.push(ax);
          for (const edgeZ of [z0, z1]) {
            if ((az - edgeZ) * (bz - edgeZ) < 0) xs.push(ax + ((edgeZ - az) / (bz - az)) * (bx - ax));
          }
        });
        if (!xs.length) continue;
        const left = Math.min(...xs);
        const right = Math.max(...xs);
        colliders.push({ x: (left + right) / 2, z: (z0 + z1) / 2, halfWidth: (right - left) / 2, halfDepth: (z1 - z0) / 2, top: LANDMARK_CLEARING_TOP });
      }
    };
    // A real-world point in this detail group's local frame (heading applied).
    const toLocal = (lat: number, lon: number): [number, number] => {
      const point = coordinatesToWorld(lat, lon);
      const dx = point.x - group.position.x;
      const dz = point.y - group.position.z;
      return [dx * cosH - dz * sinH, dx * sinH + dz * cosH];
    };
    let colliderTop = top;
    let perchTarget: [number, number] = [0, 0];
    // Odd-shaped sites whose bounding box would swallow open ground (a
    // forecourt, the neighbours inside an L) turn this off and cover their own
    // masses with `solid()`/`solidBox()` columns instead.
    let boundsCollider = true;
    // Everything a builder may capture: the shared toolkit plus this landmark's own locals.
    const ctx: LandmarkBuildContext = {
      ...toolkit, ...footprints,
      anchor, partOutline, group, slab, solid, perchTarget, clearSite, colliderTop, walls, frame, solidBox,
      solidTiles, boundsCollider, landmark, toLocal, cosH, sinH, clearOval, colliders,
    };

    if (landmark.kind === "church") {
      ({ colliderTop, perchTarget } = buildChurch(ctx));
    } else if (landmark.kind === "bashundhara-city") {
      ({ colliderTop, perchTarget } = buildBashundharaCity(ctx));
    } else if (landmark.kind === "amphitheatre") {
      ({ colliderTop, perchTarget } = buildAmphitheatre(ctx));
    } else if (landmark.kind === "police-plaza") {
      ({ colliderTop, perchTarget } = buildPolicePlaza(ctx));
    } else if (landmark.kind === "brac") {
      ({ colliderTop, perchTarget } = buildBrac(ctx));
    } else if (landmark.kind === "hotel") {
      ({ colliderTop, perchTarget } = buildHotel(ctx));
    } else if (landmark.kind === "parliament") {
      buildParliament(ctx);
    } else if (landmark.kind === "lalbagh-fort") {
      ({ perchTarget } = buildLalbaghFort(ctx));
    } else if (landmark.kind === "ahsan-manzil") {
      ({ perchTarget } = buildAhsanManzil(ctx));
    } else if (landmark.kind === "shaheed-minar") {
      ({ colliderTop, perchTarget } = buildShaheedMinar(ctx));
    } else if (landmark.kind === "curzon-hall") {
      ({ perchTarget } = buildCurzonHall(ctx));
    } else if (landmark.kind === "baitul-mukarram") {
      ({ perchTarget } = buildBaitulMukarram(ctx));
    } else if (landmark.kind === "bangladesh-bank") {
      ({ colliderTop, perchTarget } = buildBangladeshBank(ctx));
    } else if (landmark.kind === "airport") {
      ({ colliderTop, perchTarget } = buildAirport(ctx));
    } else if (landmark.kind === "ramna-park") {
      ({ perchTarget, boundsCollider } = buildRamnaPark(ctx));
    } else if (landmark.kind === "suhrawardy-udyan") {
      ({ colliderTop, perchTarget } = buildSuhrawardyUdyan(ctx));
    } else if (landmark.kind === "rabindra-sarobar") {
      ({ colliderTop, perchTarget } = buildRabindraSarobar(ctx));
    } else if (landmark.kind === "baldha-garden") {
      ({ perchTarget, boundsCollider } = buildBaldhaGarden(ctx));
    } else if (landmark.kind === "botanical-garden") {
      ({ perchTarget, boundsCollider } = buildBotanicalGarden(ctx));
    } else if (landmark.kind === "national-zoo") {
      ({ perchTarget, boundsCollider } = buildNationalZoo(ctx));
    } else if (landmark.kind === "national-museum") {
      ({ perchTarget, boundsCollider } = buildNationalMuseum(ctx));
    } else if (landmark.kind === "liberation-museum") {
      ({ colliderTop, perchTarget } = buildLiberationMuseum(ctx));
    } else if (landmark.kind === "military-museum") {
      ({ colliderTop, perchTarget, boundsCollider } = buildMilitaryMuseum(ctx));
    } else if (landmark.kind === "science-museum") {
      ({ perchTarget, boundsCollider } = buildScienceMuseum(ctx));
    } else if (landmark.kind === "shishu-park") {
      ({ perchTarget, boundsCollider } = buildShishuPark(ctx));
    } else if (landmark.kind === "novo-theatre") {
      ({ colliderTop } = buildNovoTheatre(ctx));
    } else if (landmark.kind === "dhaka-medical") {
      ({ colliderTop, perchTarget, boundsCollider } = buildDhakaMedical(ctx));
    } else if (landmark.kind === "sher-e-bangla-stadium") {
      ({ colliderTop, perchTarget } = buildSherEBanglaStadium(ctx));
    } else if (landmark.kind === "zia-udyan") {
      ({ colliderTop, perchTarget } = buildZiaUdyan(ctx));
    } else if (landmark.kind === "sat-gambuj-mosque") {
      ({ colliderTop, perchTarget } = buildSatGambujMosque(ctx));
    } else if (landmark.kind === "dhakeshwari-temple") {
      ({ colliderTop, perchTarget } = buildDhakeshwariTemple(ctx));
    } else if (landmark.kind === "aparajeyo-bangla") {
      ({ colliderTop, perchTarget } = buildAparajeyoBangla(ctx));
    } else if (landmark.kind === "shishu-mela") {
      ({ perchTarget, boundsCollider } = buildShishuMela(ctx));
    } else if (landmark.kind === "star-mosque") {
      ({ colliderTop, perchTarget } = buildStarMosque(ctx));
    } else if (landmark.kind === "kamalapur-station") {
      ({ colliderTop } = buildKamalapurStation(ctx));
    } else if (landmark.kind === "bcfcc") {
      ({ colliderTop, perchTarget } = buildBcfcc(ctx));
    } else if (landmark.kind === "jamuna-future-park") {
      ({ perchTarget, boundsCollider } = buildJamunaFuturePark(ctx));
    } else if (landmark.kind === "hatirjheel-bridge") {
      ({ perchTarget, boundsCollider } = buildHatirjheelBridge(ctx));
    } else if (landmark.kind === "kuril-flyover") {
      ({ perchTarget, boundsCollider } = buildKurilFlyover(ctx));
    } else if (landmark.kind === "gulshan-central-mosque") {
      ({ colliderTop, perchTarget } = buildGulshanCentralMosque(ctx));
    } else if (landmark.kind === "army-stadium") {
      ({ colliderTop, perchTarget } = buildArmyStadium(ctx));
    } else if (landmark.kind === "tsc-raju") {
      ({ perchTarget, boundsCollider } = buildTscRaju(ctx));
    } else if (landmark.kind === "doyel-chattar") {
      ({ colliderTop, perchTarget } = buildDoyelChattar(ctx));
    } else if (landmark.kind === "shapla-chattar") {
      ({ colliderTop } = buildShaplaChattar(ctx));
    } else if (landmark.kind === "three-leaders-mausoleum") {
      ({ colliderTop, perchTarget } = buildThreeLeadersMausoleum(ctx));
    } else if (landmark.kind === "hussaini-dalan") {
      ({ perchTarget, boundsCollider } = buildHussainiDalan(ctx));
    } else if (landmark.kind === "supreme-court") {
      ({ perchTarget, boundsCollider } = buildSupremeCourt(ctx));
    } else if (landmark.kind === "national-stadium") {
      ({ colliderTop, perchTarget } = buildNationalStadium(ctx));
    } else if (landmark.kind === "rayer-bazar-memorial") {
      ({ perchTarget, boundsCollider } = buildRayerBazarMemorial(ctx));
    } else if (landmark.kind === "sadarghat-terminal") {
      ({ perchTarget, boundsCollider } = buildSadarghatTerminal(ctx));
    } else if (landmark.kind === "air-force-museum") {
      ({ perchTarget, boundsCollider } = buildAirForceMuseum(ctx));
    } else if (landmark.kind === "sonargaon-hotel") {
      ({ perchTarget, boundsCollider } = buildSonargaonHotel(ctx));
    } else if (landmark.kind === "pm-office") {
      ({ colliderTop, perchTarget } = buildPmOffice(ctx));
    } else if (landmark.kind === "armenian-church") {
      ({ colliderTop, perchTarget } = buildArmenianChurch(ctx));
    } else if (landmark.kind === "bahadur-shah-park") {
      ({ colliderTop } = buildBahadurShahPark(ctx));
    } else if (landmark.kind === "rose-garden-palace") {
      ({ colliderTop, perchTarget } = buildRoseGardenPalace(ctx));
    } else if (landmark.kind === "tejgaon-airport") {
      ({ perchTarget, boundsCollider } = buildTejgaonAirport(ctx));
    } else if (landmark.kind === "sayedabad-bus-terminal" || landmark.kind === "gabtoli-bus-terminal") {
      ({ perchTarget, boundsCollider } = buildBusTerminal(ctx));
    } else {
      // Every other landmark lives in its own file under app/landmarks/ and
      // builds itself with the kit (see the guide in app/landmarks/kit.ts).
      const landmarkModule = LANDMARK_MODULE_BY_KIND.get(landmark.kind);
      if (landmarkModule) {
        // Its extents are local to its heading, so its default collider is a
        // turned box added below rather than the world-axis bounds box.
        boundsCollider = false;
        colliderTop = landmark.altitude;
        let extentsCollider = true;
        const kit: LandmarkKit = {
          THREE,
          group,
          materials: moduleMaterials,
          material: moduleMaterial,
          litMaterial: moduleLitMaterial,
          addBox,
          addCylinder,
          addCone,
          addLathe,
          domeProfile,
          addFinial,
          addChhatri,
          addArcSlab,
          addBeam,
          addQuads,
          addSweptBox,
          addPrism,
          addGeodesicDome,
          addMesh,
          addTree: addLandmarkTree,
          addPalm,
          roundArch,
          pointedArch,
          rectPane,
          discPane,
          trianglePane,
          offsetPolygon,
          wallEdges,
          addOnWall,
          addBays,
          solid,
          solidBox,
          solidTiles,
          clearSite,
          clearOval,
          setColliderTop: (value) => { colliderTop = value; },
          setBoundsCollider: (enabled) => { extentsCollider = enabled; },
          setPerchTarget: (x, z) => { perchTarget = [x, z]; },
          toLocal,
          worldToLocal: (x, z) => {
            const dx = x - group.position.x;
            const dz = z - group.position.z;
            return [dx * cosH - dz * sinH, dx * sinH + dz * cosH];
          },
        };
        const stats: LandmarkModuleStats = { triangles: 0, drawCalls: 0, budget: landmarkModule.triangleBudget ?? 4000 };
        landmarkModuleStats[landmarkModule.key] = stats;
        try {
          landmarkModule.build(kit);
          if (extentsCollider) solidBox(0, 0, landmarkModule.extents[0], landmarkModule.extents[1], colliderTop);
        } catch (error) {
          // Leave a bare, collider-free site rather than half a landmark.
          group.clear();
          colliders.length = colliderStart;
          perchTarget = [0, 0];
          stats.error = error instanceof Error ? error.message : String(error);
          reportLandmarkModule(`Landmark module "${landmarkModule.key}" failed to build: ${stats.error}`);
        }
      }
    }

    bakeGroup(group);
    builtLandmarks.push({ landmark, group });
    group.updateMatrixWorld(true);
    group.traverse((object) => { object.matrixAutoUpdate = false; });
    const moduleStats = landmarkModuleStats[landmark.kind];
    if (moduleStats) {
      group.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const geometry = object.geometry as THREE.BufferGeometry;
        const faces = (geometry.index ? geometry.index.count : geometry.getAttribute("position").count) / 3;
        moduleStats.triangles += Math.round(faces * (object instanceof THREE.InstancedMesh ? object.count : 1));
        moduleStats.drawCalls += 1;
      });
      if (moduleStats.triangles > moduleStats.budget) {
        reportLandmarkModule(`Landmark module "${landmark.kind}" is ${moduleStats.triangles} triangles, over its budget of ${moduleStats.budget}.`);
      }
    }
    const bounds = allBounds.get(landmark.kind)!;
    if (boundsCollider) {
      colliders.push({
        x: (bounds.minX + bounds.maxX) / 2,
        z: (bounds.minZ + bounds.maxZ) / 2,
        halfWidth: Math.max(3, (bounds.maxX - bounds.minX) / 2),
        halfDepth: Math.max(3, (bounds.maxZ - bounds.minZ) / 2),
        top: colliderTop,
      });
    }
    // Generic plots keep a forecourt off every solid part of the landmark;
    // sites that stand in a compound keep a wider one.
    const plotGap = LANDMARK_MODULE_BY_KIND.get(landmark.kind)?.plotGap ?? LANDMARK_PLOT_GAP[landmark.kind] ?? 16;
    for (let index = colliderStart; index < colliders.length; index++) {
      if (colliders[index].top > 0) colliders[index].gap = plotGap;
    }
    const world = coordinatesToWorld(landmark.lat, landmark.lon);
    const perchWorldX = perchTarget[0] !== 0 || perchTarget[1] !== 0
      ? group.position.x + perchTarget[0] * cosH + perchTarget[1] * sinH
      : world.x;
    const perchWorldZ = perchTarget[0] !== 0 || perchTarget[1] !== 0
      ? group.position.z - perchTarget[0] * sinH + perchTarget[1] * cosH
      : world.y;
    // Seat the perch on whatever is actually built at the hero target spot, so the
    // crow lands on the roof, dome, or canopy rather than floating or inside geometry.
    perchRay.set(perchOrigin.set(perchWorldX, 900, perchWorldZ), perchDown);
    const surfaces = perchRay.intersectObjects([group, ...(landmarkMeshes.get(landmark.kind) ?? [])], true);
    let perchTop = surfaces.length > 0 ? surfaces[0].point.y : top;
    // A perch below the top of a collision column could never be reached, so
    // it never sits lower than the columns that contain it.
    for (const collider of colliders) {
      if (Math.abs(perchWorldX - collider.x) <= collider.halfWidth && Math.abs(perchWorldZ - collider.z) <= collider.halfDepth) {
        perchTop = Math.max(perchTop, collider.top);
      }
    }
    const perch = {
      position: new THREE.Vector3(perchWorldX, perchTop, perchWorldZ),
      label: landmark.label,
      heading: landmark.heading,
    };
    perches.push(perch);
    addLabel(perch.position.clone().add(new THREE.Vector3(0, 24, 0)), landmark.label);
  }
  treeCrownGeo.dispose();
  treeWoodGeo.dispose();
  treePadGeo.dispose();

  addMetroLine({ ...toolkit, root, scene });

  addElevatedRoads({ ...toolkit, root, scene });

  // One culling sector per landmark: its baked signature group and its OSM
  // footprint meshes, a compact site the renderer can skip with one test and
  // whose matrices it need not walk. The labels stay on the root (the frame
  // loop rescales and fades them), and so do the metro and the elevated
  // roads: line-shaped pieces whose few baked meshes already span kilometres
  // (the metro's guideway is one mesh, a deck one mesh per square
  // kilometre), where a sector would only add a test, and whose trainsets
  // move. The wrappers sit at the origin, so every world matrix is unchanged.
  const sectors: WorldSector[] = [];
  for (const { landmark, group } of builtLandmarks) {
    const sector = createWorldSector(`${landmark.label} sector`);
    root.add(sector.object);
    sector.object.add(group);
    for (const mesh of landmarkMeshes.get(landmark.kind) ?? []) sector.object.add(mesh);
    sealStaticSubtree(sector.object);
    sectors.push(sector);
  }

  // Every landmark is static (the metro froze itself, leaving only its
  // trainsets moving). Freeze only now: the perch raycasts above read the
  // footprint meshes' world matrices exactly as they stood before this pass.
  freezeStaticTransforms(root);
  scene.add(root);
  for (const sector of sectors) {
    fitWorldSector(sector);
    registerWorldSector(scene, sector);
  }
  scene.userData.landmarkColliders = colliders;
  scene.userData.landmarkRoot = root;
  scene.userData.landmarkOsmIds = landmarkOsmIds;
  return { colliders, perches };
}
