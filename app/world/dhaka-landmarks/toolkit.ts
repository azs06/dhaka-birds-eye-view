import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { type Locale, worldLabelText } from "../../i18n";
import { clamp, seededRandom } from "../../lib/math";
import { applyFoliageWind, createFoliageClusterGeometry, createFoliageCrownGeometry, treeSeed } from "../foliage";
import { applyNightWindows, NIGHT_WINDOW_GLOW } from "../night-windows";
import { buildSpeciesTree, type SpeciesTreeSink, type TreeSpecies, type TreeWoodPart } from "../trees";
import type { MapPoint, WorldLabelEntry } from "../types";

export type FoliagePart = "crown" | "frond" | "bark";
export type WallEdge = { ax: number; az: number; dx: number; dz: number; nx: number; nz: number; length: number; rotationY: number };
export type BayStorey = { y: number; opening: THREE.BufferGeometry; surround?: THREE.BufferGeometry };
export type QuadPoint = [number, number, number];

export function createLandmarkToolkit(scene: THREE.Scene, root: THREE.Group) {
  const concrete = new THREE.MeshStandardMaterial({ color: 0xc8c1ad, roughness: 0.88 });
  const paleConcrete = new THREE.MeshStandardMaterial({ color: 0xe2dece, roughness: 0.82 });
  const whiteStone = new THREE.MeshStandardMaterial({ color: 0xf0eee6, roughness: 0.76 });
  const brick = new THREE.MeshStandardMaterial({ color: 0x9f5946, roughness: 0.87 });
  const redBrick = new THREE.MeshStandardMaterial({ color: 0xa34c39, roughness: 0.9 });
  const glass = applyNightWindows(new THREE.MeshPhysicalMaterial({ color: 0x537f88, roughness: 0.2, metalness: 0.16, clearcoat: 0.45 }), 0.62);
  const darkGlass = applyNightWindows(new THREE.MeshStandardMaterial({ color: 0x294b54, roughness: 0.2, metalness: 0.26 }), 0.6);
  const recess = new THREE.MeshStandardMaterial({ color: 0x202625, roughness: 0.98 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xcaa24c, roughness: 0.56, metalness: 0.22 });
  const lawn = new THREE.MeshStandardMaterial({ color: 0x688652, roughness: 1 });
  const water = new THREE.MeshPhysicalMaterial({ color: 0x48665a, roughness: 0.26, metalness: 0.04, clearcoat: 0.7 });
  const monumentRed = new THREE.MeshStandardMaterial({ color: 0xb92d32, roughness: 0.76 });
  const marble = new THREE.MeshStandardMaterial({ color: 0xf5f2ea, roughness: 0.58 });
  const terracotta = new THREE.MeshStandardMaterial({ color: 0xa9604b, roughness: 0.94 });
  const plazaBrick = new THREE.MeshStandardMaterial({ color: 0x8f4a3a, roughness: 0.96 });
  const deepBrick = new THREE.MeshStandardMaterial({ color: 0x9a3f31, roughness: 0.9 });
  const brickTrim = new THREE.MeshStandardMaterial({ color: 0xc27a62, roughness: 0.86 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xefe6cf, roughness: 0.82 });
  const peach = new THREE.MeshStandardMaterial({ color: 0xe6b497, roughness: 0.86 });
  const tileRoof = new THREE.MeshStandardMaterial({ color: 0x9c4f3c, roughness: 0.9 });
  const salmon = new THREE.MeshStandardMaterial({ color: 0xdf9184, roughness: 0.84 });
  // Ahsan Manzil's pastel pink, with lighter pink-cream for its trims.
  const pink = new THREE.MeshStandardMaterial({ color: 0xec92b8, roughness: 0.8 });
  const pinkTrim = new THREE.MeshStandardMaterial({ color: 0xf7cfdc, roughness: 0.76 });
  const roofTerrace = new THREE.MeshStandardMaterial({ color: 0xb59c90, roughness: 0.95 });
  const stoneStep = new THREE.MeshStandardMaterial({ color: 0x8d7868, roughness: 0.93 });
  const silverPanel = new THREE.MeshStandardMaterial({ color: 0xcdd2d4, roughness: 0.46, metalness: 0.32 });
  const roofGrey = new THREE.MeshStandardMaterial({ color: 0x858c8a, roughness: 0.9 });
  const plantGrey = new THREE.MeshStandardMaterial({ color: 0xa9adab, roughness: 0.7, metalness: 0.2 });
  // Ground infrastructure: the old airfield and the bus terminal yards.
  // Dry, dusty olive turf, as the Tejgaon field reads on the imagery beside
  // the city's grey-brown ground (the old 0x788a57 glowed pastel green).
  const airfieldGrass = new THREE.MeshStandardMaterial({ color: 0x5f6243, roughness: 1 });
  const wornAsphalt = new THREE.MeshStandardMaterial({ color: 0x3b3f40, roughness: 0.96 });
  const agedConcrete = new THREE.MeshStandardMaterial({ color: 0xa6a498, roughness: 0.92 });
  const fadedPaint = new THREE.MeshStandardMaterial({ color: 0xc9c7b8, roughness: 0.9 });
  const yardPaving = new THREE.MeshStandardMaterial({ color: 0x5c5d5a, roughness: 0.97 });
  const tinRoof = new THREE.MeshStandardMaterial({ color: 0x8c9ca1, roughness: 0.55, metalness: 0.35 });
  const hangarWall = new THREE.MeshStandardMaterial({ color: 0xb4bcae, roughness: 0.8, metalness: 0.1 });
  const busGlass = new THREE.MeshStandardMaterial({ color: 0x1c2a30, roughness: 0.3, metalness: 0.2 });
  const busPaint = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.15 });
  const busBodyGeometry = new THREE.BoxGeometry(11.6, 2.9, 2.55);
  const busWindowGeometry = new THREE.BoxGeometry(11.7, 0.85, 2.62);
  // Coach liveries: mostly white, with the greens, blues and reds of the
  // intercity lines and a few of the street-traffic body colours.
  const BUS_LIVERIES = [0xf1efe6, 0xf1efe6, 0xf1efe6, 0x2f7d4f, 0x2c5f9e, 0xc23b32, 0xe0b653, 0xd8d2ba, 0x4e7380, 0x1f6b62];
  const bronze = new THREE.MeshStandardMaterial({ color: 0x6f6a5c, roughness: 0.5, metalness: 0.45 });
  // Materials that glow after dark share the city's night-window uniform, so
  // landmark openings come on with the rest of the skyline.
  const nightLit = <T extends THREE.MeshStandardMaterial>(material: T, strength: number, tint = 0xffc27a) => {
    const tintUniform = { value: new THREE.Color(tint).multiplyScalar(strength) };
    material.onBeforeCompile = (shader) => {
      shader.uniforms.bevNightGlow = NIGHT_WINDOW_GLOW;
      shader.uniforms.bevLitTint = tintUniform;
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float bevNightGlow;\nuniform vec3 bevLitTint;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += bevLitTint * bevNightGlow;");
    };
    material.customProgramCacheKey = () => `bev-night-lit-${tint}-${strength}`;
    return material;
  };
  const archDark = nightLit(new THREE.MeshStandardMaterial({
    color: 0x3d2a22,
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  }), 0.55);
  const ribbonGlass = nightLit(new THREE.MeshStandardMaterial({ color: 0x24434c, roughness: 0.22, metalness: 0.3 }), 0.34, 0xffd9a0);
  const atriumGlass = nightLit(new THREE.MeshPhysicalMaterial({ color: 0x4f9aa6, roughness: 0.16, metalness: 0.2, clearcoat: 0.6 }), 0.3, 0xfff0c8);
  const beaconGlass = nightLit(new THREE.MeshPhysicalMaterial({ color: 0x9ad3dc, roughness: 0.12, metalness: 0.12, clearcoat: 0.8 }), 0.95, 0xfff3c8);
  const landmarkBark = new THREE.MeshStandardMaterial({ color: 0x5d4739, roughness: 1 });
  const landmarkCanopy = new THREE.MeshStandardMaterial({ color: 0x356438, roughness: 0.86 });
  const landmarkLightCanopy = new THREE.MeshStandardMaterial({ color: 0x4f7f40, roughness: 0.86 });
  const landmarkKrishnachura = new THREE.MeshStandardMaterial({ color: 0xc84628, roughness: 0.86 });
  const carnivalBlue = new THREE.MeshStandardMaterial({ color: 0x2f7ea0, roughness: 0.52, metalness: 0.16 });
  // Worn footpaths and festival grounds: packed earth, not paving or lawn.
  const packedEarth = new THREE.MeshStandardMaterial({ color: 0xa88b6a, roughness: 1 });
  // Weathered dark green-black copper, as on the dome of Pari Bibi's tomb.
  // Baitul Mukarram: the beige sheet-steel canopy over the prayer deck, and
  // the deep teal inside its portal arches.
  const canopyBeige = new THREE.MeshStandardMaterial({ color: 0xcdbfa6, roughness: 0.7, metalness: 0.15 });
  const tealArch = new THREE.MeshStandardMaterial({ color: 0x2e6e78, roughness: 0.8 });
  const copperDark = new THREE.MeshStandardMaterial({ color: 0x2e3b39, roughness: 0.5, metalness: 0.35 });
  // Kahn's South Plaza brick: brighter and redder than terracotta.
  const plazaRed = new THREE.MeshStandardMaterial({ color: 0xc9563e, roughness: 0.92 });
  // Novo Theatre's pale sky-blue geodesic glass dome.
  // Pan Pacific Sonargaon's dusty pink-beige render.
  const roseBeige = new THREE.MeshStandardMaterial({ color: 0xd3b3a8, roughness: 0.86 });
  const skyGlass = nightLit(new THREE.MeshPhysicalMaterial({ color: 0xa3c2de, roughness: 0.25, metalness: 0.1, clearcoat: 0.5 }), 0.32, 0xdfeaff);
  // Bangladesh Bank Tower: buff-olive spandrel panels and the weathered
  // sage-green concrete of its blank end walls.
  const oliveBuff = new THREE.MeshStandardMaterial({ color: 0xcbc398, roughness: 0.8 });
  const sageConcrete = new THREE.MeshStandardMaterial({ color: 0x8f9a86, roughness: 0.9 });
  // Board-marked fair-faced grey concrete (Liberation War Museum, the
  // Museum of Independence wall).
  const boardConcrete = new THREE.MeshStandardMaterial({ color: 0xa29e95, roughness: 0.92 });
  // Stadium seating green (Sher-e-Bangla's stands).
  const seatGreen = new THREE.MeshStandardMaterial({ color: 0x347a3e, roughness: 0.78 });
  // Star Mosque: the blue-starred white tile of its domes reads as a cool
  // blue-white from the air, and its star pool is bright turquoise tile.
  const starTile = new THREE.MeshStandardMaterial({ color: 0xc9d6ec, roughness: 0.5 });
  const poolTurquoise = new THREE.MeshStandardMaterial({ color: 0x45a9c0, roughness: 0.75 });
  const starBlue = new THREE.MeshStandardMaterial({ color: 0x34589e, roughness: 0.45 });
  // Kamalapur's pale yellow platform-canopy concrete.
  const stationCream = new THREE.MeshStandardMaterial({ color: 0xe3d8a8, roughness: 0.86 });
  // The white nodes and struts of a geodesic glass dome, drawn as the
  // triangle edges of the dome's own mesh (Military Museum).
  const geodesicFrame = new THREE.MeshStandardMaterial({ color: 0xeef1f1, roughness: 0.5, metalness: 0.3, wireframe: true });
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const treeCrownGeo = createFoliageClusterGeometry();
  // Canopy greens and bark are shared with turf stripes, hedges, aircraft, a
  // dome and timber beams, so only tree crowns, palm fronds and tree trunks
  // switch to a swaying twin, when baked.
  const foliageTwins = new Map<string, THREE.Material>();
  const foliageTwinIds = new Map<THREE.Material, number>();
  const foliageTwin = (material: THREE.Material, part: FoliagePart) => {
    if (!(material instanceof THREE.MeshStandardMaterial)) return material;
    if (!foliageTwinIds.has(material)) foliageTwinIds.set(material, foliageTwinIds.size);
    const key = `${foliageTwinIds.get(material)}:${part}`;
    let twin = foliageTwins.get(key);
    if (!twin) {
      twin = applyFoliageWind(material.clone(), { bark: part === "bark", leafUv: part === "crown" });
      // Landmark crowns get the same lift as the city palette.
      if (part !== "bark") (twin as THREE.MeshStandardMaterial).color.offsetHSL(0, 0, 0.05);
      foliageTwins.set(key, twin);
    }
    return twin;
  };

  // Landmark trees use the same Dhaka species as the city tiles, built as
  // meshes that bakeGroup merges. The species is picked from the tree's own
  // position, so a landmark always grows the same trees.
  // Landmark modules have triangle budgets, so their trees are drawn a little
  // cheaper than the city's: open five-sided wood (10 triangles) and low side
  // pads, keeping each tree near the old trunk-and-ball cost.
  const treeWoodGeo = new THREE.CylinderGeometry(0.5, 0.72, 1, 5, 1, true);
  const treePadGeo = createFoliageCrownGeometry(0);
  const landmarkPalmBark = new THREE.MeshStandardMaterial({ color: 0x8a7a63, roughness: 1 });
  const landmarkPalmFrond = new THREE.MeshStandardMaterial({ color: 0x6b9a3c, roughness: 0.82 });
  const landmarkBananaStem = new THREE.MeshStandardMaterial({ color: 0x7d9a4a, roughness: 0.9 });
  const landmarkBananaLeaf = new THREE.MeshStandardMaterial({ color: 0x8db84c, roughness: 0.8 });
  const landmarkDebdaru = new THREE.MeshStandardMaterial({ color: 0x2f5a2f, roughness: 0.86 });
  const landmarkWood: Record<TreeWoodPart, THREE.Material> = {
    bark: landmarkBark, palmTrunk: landmarkPalmBark, palmFrond: landmarkPalmFrond,
    bananaStem: landmarkBananaStem, bananaLeaf: landmarkBananaLeaf,
  };
  const landmarkTreeSink = (parent: THREE.Object3D, canopyMat: THREE.Material): SpeciesTreeSink => ({
    wood(p, q, sc, part) {
      const mesh = new THREE.Mesh(treeWoodGeo, landmarkWood[part]);
      mesh.position.copy(p);
      mesh.quaternion.copy(q);
      mesh.scale.copy(sc);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.foliage = part === "palmFrond" || part === "bananaLeaf" ? "frond" : "bark";
      parent.add(mesh);
    },
    leaf(p, q, sc, part, secondary) {
      const mesh = new THREE.Mesh(secondary ? treePadGeo : treeCrownGeo, part === "debdaru" ? landmarkDebdaru : part === "palmHeart" ? landmarkPalmFrond : canopyMat);
      // Side pads bake into the same mesh as the main crowns; a palm heart
      // joins its fronds.
      if (secondary) mesh.userData.foliage = part === "palmHeart" ? "frond" : "crown";
      mesh.position.copy(p);
      mesh.quaternion.copy(q);
      mesh.scale.copy(sc);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
    },
  });

  const addLandmarkTree = (
    parent: THREE.Object3D,
    x: number,
    z: number,
    radius = 4.6,
    trunkHeight = 6.2,
    canopyMat: THREE.Material = landmarkCanopy,
  ) => {
    const rng = seededRandom(treeSeed(x, z));
    const roll = rng();
    // Flowering krishnachura is an umbrella tree; otherwise a lawn mix.
    // Small accent trees are never a wide umbrella.
    const species: TreeSpecies = canopyMat === landmarkKrishnachura
      ? "rain"
      : roll < (radius >= 4 ? 0.3 : 0) ? "rain"
      : roll < 0.4 ? "debdaru"
      : roll < 0.48 ? "palm"
      : "broadleaf";
    buildSpeciesTree(species, x, 0.4, z, {
      // Umbrellas and columns keep to about the footprint the caller cleared.
      canopyRadius: species === "rain" ? radius * 0.85 : species === "debdaru" ? radius * 0.5 : species === "palm" ? 3.8 : radius,
      trunkHeight,
      trunkThickness: 1.2,
      blobCount: 1,
      blobFlatness: 0.72,
      height: trunkHeight * 1.5,
      limbs: 2,
      fronds: 7,
    }, rng, landmarkTreeSink(parent, canopyMat));
  };

  const addFerrisWheel = (
    parent: THREE.Object3D,
    cx: number,
    cz: number,
    radius = 12,
    hubY = 15,
  ) => {
    const wheel = new THREE.Group();
    wheel.position.set(cx, 0, cz);
    parent.add(wheel);
    // Twin A-frame steel legs supporting the hub
    for (const sideZ of [-2.4, 2.4]) {
      for (const leg of [-1, 1]) {
        const strut = addBox(wheel, [0.7, hubY + 2, 0.7], [leg * 3.8, hubY / 2, sideZ], whiteStone);
        strut.rotation.z = leg * 0.26;
      }
    }
    const hub = addCylinder(wheel, 1.3, 1.3, 5.4, [0, hubY, 0], monumentRed, 12);
    hub.rotation.x = Math.PI / 2;
    const SPOKES = 12;
    const cabinMats = [monumentRed, accent, carnivalBlue, whiteStone];
    for (let i = 0; i < SPOKES; i++) {
      const a = (i / SPOKES) * Math.PI * 2;
      const sx = Math.cos(a) * radius;
      const sy = Math.sin(a) * radius;
      const spoke = addBox(wheel, [radius * 2, 0.35, 0.35], [0, hubY, 0], silverPanel);
      spoke.rotation.z = a;
      // Rim chord segment between adjacent spokes
      const aNext = ((i + 1) / SPOKES) * Math.PI * 2;
      const mx = (sx + Math.cos(aNext) * radius) / 2;
      const my = hubY + (sy + Math.sin(aNext) * radius) / 2;
      const chordLen = 2 * radius * Math.sin(Math.PI / SPOKES);
      const rim = addBox(wheel, [chordLen + 0.3, 0.55, 1.8], [mx, my, 0], i % 2 === 0 ? monumentRed : whiteStone);
      rim.rotation.z = (a + aNext) / 2 + Math.PI / 2;
      // Hanging passenger gondola
      addBox(wheel, [2.0, 2.2, 2.1], [sx, hubY + sy - 1.3, 0], cabinMats[i % cabinMats.length]);
    }
  };

  const addBox = (
    parent: THREE.Object3D,
    size: [number, number, number],
    position: [number, number, number],
    material: THREE.Material,
  ) => {
    const mesh = new THREE.Mesh(unitBox, material);
    mesh.scale.set(...size);
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const addCylinder = (
    parent: THREE.Object3D,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    position: [number, number, number],
    material: THREE.Material,
    segments = 20,
  ) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material);
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const addCone = (
    parent: THREE.Object3D,
    radius: number,
    height: number,
    position: [number, number, number],
    material: THREE.Material,
    segments = 8,
  ) => {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(radius, height, segments), material);
    mesh.position.set(...position);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // A dome turned from a profile of [radius, height] pairs. `flat` gives faceted
  // (octagonal, ribbed) domes instead of a smooth shell.
  const addLathe = (
    parent: THREE.Object3D,
    profile: Array<[number, number]>,
    segments: number,
    position: [number, number, number],
    material: THREE.Material,
    flat = false,
  ) => {
    let geometry: THREE.BufferGeometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
    if (flat) {
      geometry = geometry.toNonIndexed();
      geometry.computeVertexNormals();
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  // Profile for a masonry dome: `bulge` > 0 swells it past its springing line
  // (Mughal and Indo-Saracenic domes), and the tip is drawn up into a point.
  const domeProfile = (radius: number, height: number, bulge = 0, steps = 12) => {
    const profile: Array<[number, number]> = [];
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      const angle = t * Math.PI / 2;
      const swell = 1 + bulge * Math.sin(Math.min(1, t * 2.2) * Math.PI);
      profile.push([Math.max(0.001, radius * Math.cos(angle) * swell), height * (Math.sin(angle) * 0.86 + t * t * 0.14)]);
    }
    return profile;
  };
  const addFinial = (parent: THREE.Object3D, position: [number, number, number], size = 1, material: THREE.Material = accent) => {
    const [x, y, z] = position;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.55 * size, 8, 6), material);
    ball.position.set(x, y + 0.5 * size, z);
    parent.add(ball);
    addCone(parent, 0.22 * size, 2.6 * size, [x, y + 2.1 * size, z], material, 6);
  };

  // Flat facade openings. Each is drawn in the XY plane with its origin at the
  // bottom centre, and faces +Z until a wall edge turns it.
  const shapeGeometry = (shape: THREE.Shape, segments = 10) => new THREE.ShapeGeometry(shape, segments);
  const roundArch = (width: number, height: number) => {
    const half = width / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-half, 0);
    shape.lineTo(half, 0);
    shape.lineTo(half, height - half);
    shape.absarc(0, height - half, half, 0, Math.PI, false);
    shape.lineTo(-half, 0);
    return shapeGeometry(shape);
  };
  const pointedArch = (width: number, height: number) => {
    const half = width / 2;
    const spring = height - width * 0.72;
    const shape = new THREE.Shape();
    shape.moveTo(-half, 0);
    shape.lineTo(half, 0);
    shape.lineTo(half, spring);
    shape.quadraticCurveTo(half, height - width * 0.2, 0, height);
    shape.quadraticCurveTo(-half, height - width * 0.2, -half, spring);
    shape.lineTo(-half, 0);
    return shapeGeometry(shape);
  };
  const rectPane = (width: number, height: number) => {
    const geometry = new THREE.PlaneGeometry(width, height);
    geometry.translate(0, height / 2, 0);
    return geometry;
  };
  const discPane = (radius: number, segments = 36) => {
    const geometry = new THREE.CircleGeometry(radius, segments);
    geometry.translate(0, radius, 0);
    return geometry;
  };
  const trianglePane = (width: number, height: number) => {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(0, height);
    shape.lineTo(-width / 2, 0);
    return shapeGeometry(shape, 1);
  };

  // Offset a closed 2D polygon along its outward edge normals so floor bands,
  // cornices and parapets stand cleanly proud of every wall — including concave
  // and radial faces where radial scaling would lie coplanar or cut inward.
  const offsetPolygon = (points: MapPoint[], offset: number): MapPoint[] => {
    const clean: MapPoint[] = [];
    for (const point of points) {
      const prev = clean[clean.length - 1];
      if (!prev || Math.hypot(point[0] - prev[0], point[1] - prev[1]) > 0.05) clean.push(point);
    }
    if (clean.length > 1 && Math.hypot(clean[0][0] - clean[clean.length - 1][0], clean[0][1] - clean[clean.length - 1][1]) <= 0.05) {
      clean.pop();
    }
    if (clean.length < 3) return points;
    let area = 0;
    for (let index = 0; index < clean.length; index++) {
      const [ax, az] = clean[index];
      const [bx, bz] = clean[(index + 1) % clean.length];
      area += ax * bz - bx * az;
    }
    const side = area > 0 ? 1 : -1;
    const normals: MapPoint[] = clean.map(([ax, az], index) => {
      const [bx, bz] = clean[(index + 1) % clean.length];
      const length = Math.hypot(bx - ax, bz - az) || 1;
      return [((bz - az) / length) * side, -((bx - ax) / length) * side];
    });
    return clean.map(([x, z], index) => {
      const [nx0, nz0] = normals[(index - 1 + clean.length) % clean.length];
      const [nx1, nz1] = normals[index];
      let bx = nx0 + nx1;
      let bz = nz0 + nz1;
      const bLen = Math.hypot(bx, bz);
      if (bLen < 1e-4) {
        bx = nx1;
        bz = nz1;
      } else {
        bx /= bLen;
        bz /= bLen;
      }
      const scale = offset / Math.max(bx * nx1 + bz * nz1, 0.45);
      return [x + bx * scale, z + bz * scale] as MapPoint;
    });
  };

  // Every wall of an outline, with the normal that points away from the building.
  const wallEdges = (points: MapPoint[]): WallEdge[] => {
    let area = 0;
    for (let index = 0; index < points.length; index++) {
      const [ax, az] = points[index];
      const [bx, bz] = points[(index + 1) % points.length];
      area += ax * bz - bx * az;
    }
    const edges: WallEdge[] = [];
    for (let index = 0; index < points.length; index++) {
      const [ax, az] = points[index];
      const [bx, bz] = points[(index + 1) % points.length];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 0.5) continue;
      const dx = (bx - ax) / length;
      const dz = (bz - az) / length;
      const side = area > 0 ? 1 : -1;
      const nx = dz * side;
      const nz = -dx * side;
      edges.push({ ax, az, dx, dz, nx, nz, length, rotationY: Math.atan2(nx, nz) });
    }
    return edges;
  };
  // Stand a flat opening on a wall edge, `along` metres from the edge's start.
  const addOnWall = (
    parent: THREE.Object3D,
    edge: WallEdge,
    along: number,
    y: number,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    proud = 0.12,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(edge.ax + edge.dx * along + edge.nx * proud, y, edge.az + edge.dz * along + edge.nz * proud);
    mesh.rotation.y = edge.rotationY;
    parent.add(mesh);
    return mesh;
  };
  // Regular bays of openings along every wall long enough to take one, so
  // arcades and window rows follow the real wall line of any footprint.
  const addBays = (
    parent: THREE.Object3D,
    edges: WallEdge[],
    options: {
      bay: number;
      storeys: BayStorey[];
      opening: THREE.Material;
      surround?: THREE.Material;
      minEdge?: number;
      margin?: number;
      pier?: { width: number; depth: number; bottom: number; top: number; material: THREE.Material };
    },
  ) => {
    const margin = options.margin ?? 0.8;
    for (const edge of edges) {
      if (edge.length < (options.minEdge ?? options.bay)) continue;
      const usable = edge.length - margin * 2;
      const count = Math.max(1, Math.floor(usable / options.bay));
      const spacing = usable / count;
      for (let index = 0; index < count; index++) {
        const along = margin + (index + 0.5) * spacing;
        for (const storey of options.storeys) {
          if (storey.surround && options.surround) addOnWall(parent, edge, along, storey.y - 0.25, storey.surround, options.surround, 0.14);
          addOnWall(parent, edge, along, storey.y, storey.opening, options.opening, 0.26);
        }
      }
      if (options.pier) {
        const { width, depth, bottom, top, material } = options.pier;
        for (let index = 0; index <= count; index++) {
          const along = margin + index * spacing;
          const pier = addBox(parent, [width, top - bottom, depth], [
            edge.ax + edge.dx * along + edge.nx * depth * 0.4,
            (top + bottom) / 2,
            edge.az + edge.dz * along + edge.nz * depth * 0.4,
          ], material);
          pier.rotation.y = edge.rotationY;
        }
      }
    }
  };

  // A chhatri: the small domed kiosk that crowns Mughal and Indo-Saracenic roofs.
  const addChhatri = (
    parent: THREE.Object3D,
    position: [number, number, number],
    size: number,
    body: THREE.Material,
    dome: THREE.Material,
  ) => {
    const [x, y, z] = position;
    addBox(parent, [size * 1.15, size * 0.14, size * 1.15], [x, y + size * 0.07, z], body);
    for (const cx of [-1, 1]) {
      for (const cz of [-1, 1]) addBox(parent, [size * 0.13, size * 0.8, size * 0.13], [x + cx * size * 0.42, y + size * 0.5, z + cz * size * 0.42], body);
    }
    addBox(parent, [size * 1.3, size * 0.12, size * 1.3], [x, y + size * 0.96, z], body);
    addLathe(parent, domeProfile(size * 0.5, size * 0.62, 0.12, 7), 10, [x, y + size * 1.02, z], dome);
    addFinial(parent, [x, y + size * 1.62, z], size * 0.16);
  };

  // A solid slab shaped as a ring sector: amphitheatre tiers, curved benches,
  // colonnade beams, retaining walls. Angles are measured from local +Z toward
  // +X (the same sense as a Lathe or Cylinder theta), so a sector centred on
  // `thetaStart + thetaLength / 2 = 0` opens toward +Z. Rise is from `y` up by
  // `height`; every face is closed, so stacked tiers never show back faces.
  const addArcSlab = (
    parent: THREE.Object3D,
    innerRadius: number,
    outerRadius: number,
    thetaStart: number,
    thetaLength: number,
    y: number,
    height: number,
    material: THREE.Material,
    segments = 24,
  ) => {
    const shape = new THREE.Shape();
    // Shape XY maps to local (x, -z) once the extrusion is turned to stand up.
    const at = (radius: number, theta: number) => [radius * Math.sin(theta), -radius * Math.cos(theta)] as const;
    shape.moveTo(...at(outerRadius, thetaStart));
    for (let step = 1; step <= segments; step++) shape.lineTo(...at(outerRadius, thetaStart + (thetaLength * step) / segments));
    for (let step = segments; step >= 0; step--) shape.lineTo(...at(innerRadius, thetaStart + (thetaLength * step) / segments));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
    geometry.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // A straight box beam from point `a` to point `b` in the parent's frame:
  // arch ribs, struts, hangers, space-frame members. `width` is across, `depth`
  // is the second section side, `overrun` lengthens it so chained beams meet.
  const beamAxis = new THREE.Vector3(0, 0, 1);
  const addBeam = (
    parent: THREE.Object3D,
    a: [number, number, number],
    b: [number, number, number],
    width: number,
    depth: number,
    material: THREE.Material,
    overrun = 0,
  ) => {
    const direction = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const length = direction.length();
    const beam = new THREE.Mesh(unitBox, material);
    beam.scale.set(width, depth, length + overrun);
    beam.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    if (length > 1e-6) beam.quaternion.setFromUnitVectors(beamAxis, direction.divideScalar(length));
    beam.castShadow = true;
    beam.receiveShadow = true;
    parent.add(beam);
    return beam;
  };

  // Hand-built quads (a deck swept along a curve, a stadium terrace ring) as
  // one mesh. Each quad names the way it must face, and its winding is fixed
  // to match, so single-sided materials always show the outside. The uv
  // attribute is there only so bakeGroup can merge it with built-in shapes.
  const addQuads = (parent: THREE.Object3D, quads: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]>, material: THREE.Material) => {
    const positions: number[] = [];
    for (const [a, b, c, d, out] of quads) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const facing = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2];
      const ring = facing >= 0 ? [a, b, c, d] : [a, d, c, b];
      positions.push(...ring[0], ...ring[1], ...ring[2], ...ring[0], ...ring[2], ...ring[3]);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((positions.length / 3) * 2).fill(0), 2));
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  // A box-section ribbon swept along a polyline of [x, topY, z] points: deck
  // slabs, flyover ramps, kerbs and parapets. Each cross-section is square to
  // the path's plan direction (mitred at the bends), so consecutive segments
  // share their edges instead of overlapping as chained beams would. `offset`
  // slides the ribbon sideways (+ is to the right of the direction of travel);
  // `floor`, when given, drops the underside to at least that height, so a
  // deck can close the gap down to a road drawn beneath it.
  const addSweptBox = (
    parent: THREE.Object3D,
    path: QuadPoint[],
    halfWidth: number,
    depth: number,
    material: THREE.Material,
    offset = 0,
    floor = Infinity,
  ) => {
    if (path.length < 2) return null;
    const rings = path.map(([x, y, z], index) => {
      const [ax, , az] = path[Math.max(0, index - 1)];
      const [bx, , bz] = path[Math.min(path.length - 1, index + 1)];
      const length = Math.hypot(bx - ax, bz - az) || 1;
      const rx = -(bz - az) / length;
      const rz = (bx - ax) / length;
      const left = offset - halfWidth;
      const right = offset + halfWidth;
      return {
        rx,
        rz,
        tl: [x + rx * left, y, z + rz * left] as QuadPoint,
        tr: [x + rx * right, y, z + rz * right] as QuadPoint,
        br: [x + rx * right, Math.min(y - depth, floor), z + rz * right] as QuadPoint,
        bl: [x + rx * left, Math.min(y - depth, floor), z + rz * left] as QuadPoint,
      };
    });
    const quads: Array<[QuadPoint, QuadPoint, QuadPoint, QuadPoint, QuadPoint]> = [];
    for (let index = 0; index < rings.length - 1; index++) {
      const p = rings[index];
      const q = rings[index + 1];
      quads.push([p.tl, p.tr, q.tr, q.tl, [0, 1, 0]]);
      quads.push([p.bl, p.br, q.br, q.bl, [0, -1, 0]]);
      quads.push([p.tr, p.br, q.br, q.tr, [p.rx, 0, p.rz]]);
      quads.push([p.tl, p.bl, q.bl, q.tl, [-p.rx, 0, -p.rz]]);
    }
    const first = rings[0];
    const last = rings[rings.length - 1];
    const [sx, , sz] = path[0];
    const [nx, , nz] = path[1];
    const [ex, , ez] = path[path.length - 1];
    const [px, , pz] = path[path.length - 2];
    quads.push([first.tl, first.tr, first.br, first.bl, [sx - nx, 0, sz - nz]]);
    quads.push([last.tl, last.tr, last.br, last.bl, [ex - px, 0, ez - pz]]);
    return addQuads(parent, quads, material);
  };

  // A triangulated geodesic glass dome standing on the ground: an icosphere
  // cut flat where it meets y = 0, with a wireframe twin for the struts.
  // `rise` may exceed `radius` (more than a hemisphere).
  const addGeodesicDome = (
    parent: THREE.Object3D,
    x: number,
    z: number,
    radius: number,
    rise: number,
    detail: number,
    glassMaterial: THREE.Material,
    strutMaterial: THREE.Material,
  ) => {
    const centre = rise - radius;
    const source = new THREE.IcosahedronGeometry(radius, detail);
    const from = source.getAttribute("position");
    const kept: number[] = [];
    for (let index = 0; index < from.count; index += 3) {
      const ys = [from.getY(index), from.getY(index + 1), from.getY(index + 2)];
      if (Math.max(...ys) <= -centre + 0.05) continue;
      for (let corner = 0; corner < 3; corner++) {
        kept.push(from.getX(index + corner), Math.max(-centre, ys[corner]) + centre, from.getZ(index + corner));
      }
    }
    source.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(kept, 3));
    geometry.computeVertexNormals();
    const glassMesh = new THREE.Mesh(geometry, glassMaterial);
    glassMesh.position.set(x, 0, z);
    glassMesh.castShadow = true;
    glassMesh.receiveShadow = true;
    parent.add(glassMesh);
    const struts = new THREE.Mesh(geometry.clone(), strutMaterial);
    struts.position.set(x, 0, z);
    struts.scale.setScalar(1.006);
    parent.add(struts);
    return glassMesh;
  };

  // A coconut or palmyra palm: a slim leaning trunk and a crown of drooping
  // fronds, far more legible from the air than a round crown on a stick.
  const addPalm = (parent: THREE.Object3D, x: number, z: number, height = 10, lean = 0.08, turn = 0) => {
    // The same coconut palm the city tiles grow, leaning the requested way.
    buildSpeciesTree("palm", x, 0, z, { canopyRadius: 3.8, height, lean, leanAzimuth: Math.PI / 2 - turn, fronds: 7 }, seededRandom(treeSeed(x, z)), landmarkTreeSink(parent, landmarkLightCanopy));
  };

  // Most landmark materials are a plain MeshStandardMaterial that differs from
  // the next only in colour, roughness and metalness, so one mesh per material
  // still left a landmark ten-odd draw calls (and as many shadow-map draws).
  // Those parts share one material instead and carry their surface per vertex.
  // A plain material is one whose whole serialised state, defines and shader
  // hooks match a fresh MeshStandardMaterial once those three are set aside;
  // glass, lit openings, foliage, water and anything with its own render state
  // keep their own meshes.
  const surfaceSignature = (material: THREE.Material) => {
    const json = material.toJSON() as unknown as Record<string, unknown>;
    for (const key of ["uuid", "name", "color", "roughness", "metalness"]) delete json[key];
    return JSON.stringify(json);
  };
  const freshSurface = new THREE.MeshStandardMaterial();
  const plainSignature = surfaceSignature(freshSurface);
  const plainDefines = JSON.stringify(freshSurface.defines);
  freshSurface.dispose();
  const plainSurfaces = new WeakMap<THREE.Material, boolean>();
  const isPlainSurface = (material: THREE.Material): material is THREE.MeshStandardMaterial => {
    let plain = plainSurfaces.get(material);
    if (plain === undefined) {
      plain = material instanceof THREE.MeshStandardMaterial
        && Object.getPrototypeOf(material) === THREE.MeshStandardMaterial.prototype
        && material.onBeforeCompile === THREE.Material.prototype.onBeforeCompile
        && material.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey
        && material.clippingPlanes === null
        && JSON.stringify(material.defines) === plainDefines
        && surfaceSignature(material) === plainSignature;
      plainSurfaces.set(material, plain);
    }
    return plain;
  };
  // The shared material is white, so `diffuse * albedo` is the part's own
  // linear colour bit for bit, and the roughness and metalness factors are
  // overwritten with the part's values (no maps, so nothing else feeds them).
  // The varyings are flat: every triangle comes from one part, so the
  // provoking vertex's value is exactly what the part's uniform used to be.
  const bakedSurface = new THREE.MeshStandardMaterial({ color: 0xffffff });
  bakedSurface.name = "Landmark baked surface";
  bakedSurface.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec3 bevAlbedo;\nattribute vec2 bevSurface;\nflat varying vec3 vBevAlbedo;\nflat varying vec2 vBevSurface;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBevAlbedo = bevAlbedo;\nvBevSurface = bevSurface;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nflat varying vec3 vBevAlbedo;\nflat varying vec2 vBevSurface;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= vBevAlbedo;")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nroughnessFactor = vBevSurface.x;\nmetalnessFactor = vBevSurface.y;");
  };
  bakedSurface.customProgramCacheKey = () => "bev-baked-surface";
  // three numbers materials in creation order (the opaque sort key), but its
  // typings leave `id` out.
  const materialId = (material: THREE.Material) => (material as unknown as { id: number }).id;
  const surfaceGeometry = (material: THREE.MeshStandardMaterial, source: THREE.BufferGeometry) => {
    const count = source.getAttribute("position").count;
    const albedo = new Float32Array(count * 3);
    const surface = new Float32Array(count * 2);
    for (let index = 0; index < count; index++) {
      albedo[index * 3] = material.color.r;
      albedo[index * 3 + 1] = material.color.g;
      albedo[index * 3 + 2] = material.color.b;
      surface[index * 2] = material.roughness;
      surface[index * 2 + 1] = material.metalness;
    }
    // Only what the plain shader reads: no maps, so no uv.
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", source.getAttribute("position"));
    geometry.setAttribute("normal", source.getAttribute("normal"));
    geometry.setAttribute("bevAlbedo", new THREE.BufferAttribute(albedo, 3));
    geometry.setAttribute("bevSurface", new THREE.BufferAttribute(surface, 2));
    return geometry;
  };

  // Collapse a finished detail group to one mesh per material, then fold the
  // plain materials' meshes into one. Landmark detail is static, so hundreds of
  // small parts should not cost hundreds of draw calls.
  const bakeGroup = (group: THREE.Group) => {
    group.updateMatrixWorld(true);
    const toGroup = group.matrixWorld.clone().invert();
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const sources: THREE.Mesh[] = [];
    const relative = new THREE.Matrix4();
    group.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh || Array.isArray(object.material)) return;
      if (object.geometry === treeCrownGeo) object.material = foliageTwin(object.material, "crown");
      else if (object.userData.foliage) object.material = foliageTwin(object.material, object.userData.foliage as FoliagePart);
      const geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
      for (const name of Object.keys(geometry.attributes)) {
        if (name !== "position" && name !== "normal" && name !== "uv") geometry.deleteAttribute(name);
      }
      geometry.applyMatrix4(relative.multiplyMatrices(toGroup, object.matrixWorld));
      const bucket = buckets.get(object.material) ?? [];
      bucket.push(geometry);
      buckets.set(object.material, bucket);
      sources.push(object);
    });
    for (const source of sources) {
      source.removeFromParent();
      if (source.geometry !== unitBox && source.geometry !== treeCrownGeo && source.geometry !== treeWoodGeo && source.geometry !== treePadGeo) source.geometry.dispose();
    }
    const addBaked = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    };
    const plain: Array<{ material: THREE.MeshStandardMaterial; geometry: THREE.BufferGeometry }> = [];
    for (const [material, geometries] of buckets) {
      const merged = mergeGeometries(geometries, false);
      geometries.forEach((geometry) => geometry.dispose());
      if (!merged) continue;
      if (isPlainSurface(material) && merged.getAttribute("normal")) plain.push({ material, geometry: merged });
      else addBaked(merged, material);
    }
    if (plain.length === 1) addBaked(plain[0].geometry, plain[0].material);
    if (plain.length < 2) return;
    // The renderer used to draw these parts in material-id order, so they are
    // laid into the buffer in that order: a coplanar tie still resolves to the
    // part drawn last before.
    plain.sort((a, b) => materialId(a.material) - materialId(b.material));
    const merged = mergeGeometries(plain.map(({ material, geometry }) => surfaceGeometry(material, geometry)), false);
    if (!merged) {
      for (const part of plain) addBaked(part.geometry, part.material);
      return;
    }
    plain.forEach((part) => part.geometry.dispose());
    addBaked(merged, bakedSurface);
  };

  // Floating name labels are soft, warm kohl-glass pills that whisper nearby
  // places as you glide past rather than cluttering the distant horizon.
  const worldLabels: WorldLabelEntry[] = (scene.userData.worldLabels as WorldLabelEntry[] | undefined) ?? [];
  scene.userData.worldLabels = worldLabels;
  const resolveLabelFont = (locale: Locale) => {
    const styles = getComputedStyle(document.body);
    return locale === "bn"
      ? `${styles.getPropertyValue("--font-bangla") || "sans-serif"}, sans-serif`
      : `${styles.getPropertyValue("--font-latin-display") || "sans-serif"}, system-ui, sans-serif`;
  };
  const strokeRoundedPill = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  scene.userData.labelFontFamily = resolveLabelFont("en");
  const addLabel = (position: THREE.Vector3, text: string, parent: THREE.Object3D = root, onMetro = false) => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const context = canvas.getContext("2d");
    if (!context) return;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const draw = () => {
      const locale = (scene.userData.labelLocale as Locale | undefined) ?? "en";
      const content = worldLabelText(locale, text, onMetro);
      const family = (scene.userData.labelFontFamily as string | undefined) ?? resolveLabelFont(locale);
      context.clearRect(0, 0, 512, 96);
      let size = locale === "bn" ? 34 : 28;
      do {
        context.font = `600 ${size}px ${family}`;
        size -= 2;
      } while (size > 16 && context.measureText(content).width > 444);
      const textWidth = context.measureText(content).width;
      const pillW = clamp(textWidth + 56, 160, 496);
      const pillH = 68;
      const pillX = (512 - pillW) / 2;
      const pillY = (96 - pillH) / 2;
      context.fillStyle = "rgba(38, 31, 28, 0.72)";
      strokeRoundedPill(context, pillX, pillY, pillW, pillH, 34);
      context.fill();
      context.strokeStyle = "rgba(246, 240, 225, 0.24)";
      context.lineWidth = 2;
      context.stroke();
      context.fillStyle = "#f6f0e1";
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(content, 256, locale === "bn" ? 51 : 49);
      texture.needsUpdate = true;
    };
    draw();
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const label = new THREE.Sprite(material);
    label.position.copy(position);
    label.scale.set(62, 11.6, 1);
    label.visible = false;
    label.userData.redrawLabel = draw;
    parent.add(label);
    worldLabels.push({ sprite: label, fadeNear: 290, fadeFar: 520, maxOpacity: 0.86, redraw: draw });
  };
  scene.userData.relabel = (locale: Locale) => {
    scene.userData.labelLocale = locale;
    scene.userData.labelFontFamily = resolveLabelFont(locale);
    for (const entry of worldLabels) entry.redraw();
  };
  return {
    concrete, paleConcrete, whiteStone, brick, redBrick, glass, darkGlass, recess, accent, lawn, water, monumentRed,
    marble, terracotta, plazaBrick, deepBrick, brickTrim, cream, peach, tileRoof, salmon, pink, pinkTrim, roofTerrace,
    stoneStep, silverPanel, roofGrey, plantGrey, airfieldGrass, wornAsphalt, agedConcrete, fadedPaint, yardPaving,
    tinRoof, hangarWall, busGlass, busPaint, busBodyGeometry, busWindowGeometry, BUS_LIVERIES, bronze, nightLit,
    archDark, ribbonGlass, atriumGlass, beaconGlass, landmarkBark, landmarkCanopy, landmarkLightCanopy,
    landmarkKrishnachura, carnivalBlue, packedEarth, canopyBeige, tealArch, copperDark, plazaRed, roseBeige, skyGlass,
    oliveBuff, sageConcrete, boardConcrete, seatGreen, starTile, poolTurquoise, starBlue, stationCream, geodesicFrame,
    unitBox, treeCrownGeo, foliageTwins, foliageTwinIds, foliageTwin, treeWoodGeo, treePadGeo, landmarkPalmBark,
    landmarkPalmFrond, landmarkBananaStem, landmarkBananaLeaf, landmarkDebdaru, landmarkWood, landmarkTreeSink,
    addLandmarkTree, addFerrisWheel, addBox, addCylinder, addCone, addLathe, domeProfile, addFinial, shapeGeometry,
    roundArch, pointedArch, rectPane, discPane, trianglePane, offsetPolygon, wallEdges, addOnWall, addBays,
    addChhatri, addArcSlab, beamAxis, addBeam, addQuads, addSweptBox, addGeodesicDome, addPalm, bakeGroup,
    worldLabels, resolveLabelFont, strokeRoundedPill, addLabel,
  };
}

export type LandmarkToolkit = ReturnType<typeof createLandmarkToolkit>;
