import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BIRDS, type BirdId, birdById } from "./birds";
import { generateLocalWildlifeDirective, landmarkByKind } from "./npc-brain";
import {
  FLOCK_DENSITY_COUNTS,
  SPECIES_ECOLOGY,
  type BirdBehavior,
  type BirdCallType,
  type FlockDensity,
  type FlockEconomySnapshot,
  type FlockFeedEvent,
  type NpcBirdSnapshot,
  type ResourceBag,
  type ResourceKind,
  type TradeTransfer,
  type WildlifeDirective,
} from "./npc-types";
import { STRINGS, type Locale, placeName } from "../i18n";
import { clamp } from "../lib/math";
import { type BuildingCollider, type Perch, collisionCandidates } from "../world/colliders";
import { FOLIAGE_WIND_TARGET } from "../world/foliage";
import { coordinatesToWorld } from "../world/geo";

type ColliderGrid = Map<string, BuildingCollider[]>;

type SpeciesTemplate = {
  scene: THREE.Object3D;
  flapClip: THREE.AnimationClip;
  glideClip: THREE.AnimationClip;
  restClip: THREE.AnimationClip;
  sharedGeometries: THREE.BufferGeometry[];
  sharedMaterials: THREE.Material[];
};

type NestSite = {
  nestId: string;
  areaName: string;
  position: THREE.Vector3;
  twigs: number;
  level: number;
  mesh: THREE.Group;
  glowRing: THREE.Mesh;
  beacon: THREE.Mesh;
  sprite: THREE.Sprite;
  spriteCanvas: HTMLCanvasElement;
  spriteTexture: THREE.CanvasTexture;
  lastPaintKey: string;
};

type AcousticRing = {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  active: boolean;
  age: number;
  duration: number;
  maxScale: number;
};

type WildBird = {
  slot: number;
  birdId: BirdId;
  flockId: number;
  seed: number;
  wingSide: -1 | 1;
  formationRank: number;
  group: THREE.Group;
  model: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  flapAction: THREE.AnimationAction | null;
  glideAction: THREE.AnimationAction | null;
  restAction: THREE.AnimationAction | null;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  verticalSpeed: number;
  flapWeight: number;
  restWeight: number;
  thermalCenterX: number;
  thermalCenterZ: number;
  thermalRadius: number;
  orbitAngle: number;
  perched: boolean;
  perchPoint: THREE.Vector3 | null;
  perchCooldown: number;
  /** Seconds left soaring a thermal instead of roosting, after a perch search found nothing. */
  thermalRest: number;
  startleTimer: number;
  energy: number;
  carrying: ResourceKind | null;
  actionTimer: number;
  overrideBehavior: BirdBehavior | null;
  overrideTimer: number;
  activeBehavior: BirdBehavior;
};

export type NpcFlockController = {
  update: (
    dt: number,
    sceneTime: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    playerSpeed: number,
    playerVerticalSpeed: number,
    cameraPos: THREE.Vector3,
    grid: ColliderGrid,
    openWater: (x: number, z: number) => boolean,
    wooded: boolean,
    flying: boolean,
    paused: boolean,
    reducedMotion: boolean,
  ) => void;
  applyDirective: (directive: WildlifeDirective, playerPos: THREE.Vector3, locale: Locale) => void;
  emitHeroCall: (callType: BirdCallType, playerPos: THREE.Vector3, playerSpecies: BirdId, locale: Locale) => number;
  applyTrade: (trade: TradeTransfer) => void;
  setEnabled: (enabled: boolean) => void;
  setDensity: (density: FlockDensity) => void;
  reseedAround: (pos: THREE.Vector3, yaw: number) => void;
  relabel: (locale: Locale) => void;
  getSnapshots: (playerPos: THREE.Vector3) => NpcBirdSnapshot[];
  getEconomy: (playerPos: THREE.Vector3) => FlockEconomySnapshot;
  drainEvents: () => FlockFeedEvent[];
  dispose: () => void;
};

const CALL_COLORS: Record<BirdCallType, number> = {
  gather: 0x62c4c0,
  soar: 0xd98c4a,
  share: 0xd46b4c,
  play: 0x6ec47a,
  roost: 0x8f9ed6,
};

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function rooftopClearance(grid: ColliderGrid, x: number, z: number): number {
  let highest = 14;
  for (const collider of collisionCandidates(grid, x, z)) {
    if (
      Math.abs(collider.x - x) <= collider.halfWidth + 12
      && Math.abs(collider.z - z) <= collider.halfDepth + 12
    ) {
      highest = Math.max(highest, collider.top + 10);
    }
  }
  return highest;
}

const CALL_LABEL_KEYS = {
  gather: "npcCallGather",
  soar: "npcCallSoar",
  share: "npcCallShare",
  play: "npcCallPlay",
  roost: "npcCallRoost",
} as const satisfies Record<BirdCallType, keyof (typeof STRINGS)["en"]>;

/** Two perching birds closer than this (metres) would visibly sit inside each other. */
const PERCH_SPACING = 1.5;
/** Seconds a tired bird soars on a thermal after failing to find a roost before searching again. */
const THERMAL_REST_SECONDS = 20;

const SPECIES_SLOTS: BirdId[] = [
  "crow", "crow", "crow", "crow", "crow",
  "tiya", "tiya", "tiya", "tiya", "tiya", "tiya",
  "chil", "chil", "chil", "chil",
  "shalik", "shalik", "shalik", "shalik",
  "machhranga", "machhranga", "machhranga",
  "doel", "doel", "doel", "doel",
];

function speciesForSlot(slot: number): BirdId {
  return SPECIES_SLOTS[slot % SPECIES_SLOTS.length];
}

const NEST_CONFIGS: Array<{ nestId: string; areaName: string; lat: number; lon: number; alt: number }> = [
  { nestId: "nest-hatirjheel", areaName: "Hatirjheel Lake", lat: 23.7668, lon: 90.4132, alt: 46 },
  { nestId: "nest-ramna", areaName: "Ramna Park", lat: 23.7358, lon: 90.4012, alt: 32 },
  { nestId: "nest-dhanmondi", areaName: "Dhanmondi", lat: 23.7485, lon: 90.3765, alt: 38 },
  { nestId: "nest-old-dhaka", areaName: "Old Dhaka", lat: 23.7155, lon: 90.3992, alt: 42 },
];

export function createNpcFlock(
  scene: THREE.Scene,
  toonRamp: THREE.DataTexture,
  lowPowerDevice: boolean,
  onBirdCall: (species: string, isOwn?: boolean, distance01?: number) => void,
  initialLocale: Locale = "en",
  initialEnabled = true,
  initialDensity: FlockDensity = "lively",
): NpcFlockController {
  const root = new THREE.Group();
  root.name = "Dhaka wild bird flock";
  root.visible = false;
  scene.add(root);

  const loader = new GLTFLoader();
  const templates = new Map<BirdId, SpeciesTemplate>();
  const loadingSpecies = new Set<BirdId>();

  let disposed = false;
  let enabled = initialEnabled;
  let density: FlockDensity = initialDensity;
  let currentLocale: Locale = initialLocale;
  let templatesStarted = false;
  let initializedAroundPlayer = false;
  let eventSeq = 0;

  // Dhaka avian economy state (peaceful resource gathering, nest building, gifting & trading).
  const heroBag: ResourceBag = { food: 2, twigs: 2, shinies: 1 };
  const flockBag: ResourceBag = { food: 6, twigs: 4, shinies: 3 };
  let totalTrades = 0;
  let totalGifts = 0;
  let heroForageCooldown = 6;
  let autonomousCallCooldown = 9;
  const eventQueue: FlockFeedEvent[] = [];

  const pushEvent = (
    kind: FlockFeedEvent["kind"],
    actor: FlockFeedEvent["actor"],
    title: string,
    detail: string,
    callType?: BirdCallType,
  ) => {
    eventQueue.push({
      eventId: `ev-${++eventSeq}`,
      kind,
      actor,
      title,
      detail,
      callType,
      timestamp: Date.now(),
    });
    if (eventQueue.length > 24) eventQueue.shift();
  };

  const drawNestPill = (nest: NestSite, locale: Locale) => {
    const key = `${locale}:${nest.level}:${nest.twigs}`;
    if (nest.lastPaintKey === key) return;
    nest.lastPaintKey = key;
    const ctx = nest.spriteCanvas.getContext("2d");
    if (!ctx) return;

    const place = placeName(locale, nest.areaName);
    const text = locale === "bn"
      ? `${place} · বাসা স্তর ${nest.level}`
      : `${place} · Nest Lv ${nest.level}`;

    const styles = typeof document !== "undefined" ? getComputedStyle(document.body) : null;
    const family = locale === "bn"
      ? `${styles?.getPropertyValue("--font-bangla").trim() || "sans-serif"}, sans-serif`
      : `${styles?.getPropertyValue("--font-latin-display").trim() || "sans-serif"}, system-ui, sans-serif`;

    ctx.clearRect(0, 0, 448, 84);
    let fontSize = locale === "bn" ? 26 : 22;
    do {
      ctx.font = `600 ${fontSize}px ${family}`;
      fontSize -= 2;
    } while (fontSize > 14 && ctx.measureText(text).width > 348);

    const pillW = clamp(ctx.measureText(text).width + 72, 172, 434);
    const pillH = 54;
    const pillX = (448 - pillW) / 2;
    const pillY = (84 - pillH) / 2;

    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(pillX, pillY, pillW, pillH, 27);
    else ctx.rect(pillX, pillY, pillW, pillH);
    ctx.fillStyle = "rgba(38, 31, 28, 0.82)";
    ctx.fill();
    ctx.strokeStyle = "rgba(169, 211, 203, 0.58)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Small nest ring icon on the left side of the pill.
    const iconX = pillX + 26;
    const iconY = 42;
    ctx.beginPath();
    ctx.arc(iconX, iconY, 8, 0, Math.PI * 2);
    ctx.strokeStyle = "#a9d3cb";
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(iconX, iconY, 3, 0, Math.PI * 2);
    ctx.fillStyle = "#b8472d";
    ctx.fill();

    ctx.fillStyle = "#fbf5e8";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(text, pillX + 44, locale === "bn" ? 44 : 43);
    nest.spriteTexture.needsUpdate = true;
  };

  // Communal 3D Dhaka nests with subtle glowing halos, beacon wisps & floating distance-faded markers.
  const nestRingGeom = new THREE.TorusGeometry(3.8, 0.82, 6, 18);
  nestRingGeom.rotateX(Math.PI / 2);
  const nestCupGeom = new THREE.CylinderGeometry(2.9, 2.1, 1.2, 12);
  const nestMat = new THREE.MeshToonMaterial({ color: 0x6b4d34, gradientMap: toonRamp });
  const nestGlowGeom = new THREE.RingGeometry(4.8, 6.2, 24);
  nestGlowGeom.rotateX(-Math.PI / 2);
  const nestGlowMat = new THREE.MeshBasicMaterial({
    color: 0xa9d3cb,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const nestBeaconGeom = new THREE.CylinderGeometry(0.45, 2.4, 34, 10, 1, true);
  const nestBeaconMat = new THREE.MeshBasicMaterial({
    color: 0xa9d3cb,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const nests: NestSite[] = NEST_CONFIGS.map((cfg) => {
    const world = coordinatesToWorld(cfg.lat, cfg.lon);
    const mesh = new THREE.Group();
    mesh.name = `DhakaNest:${cfg.nestId}`;
    mesh.position.set(world.x, cfg.alt, world.y);
    mesh.add(new THREE.Mesh(nestRingGeom, nestMat));
    const cup = new THREE.Mesh(nestCupGeom, nestMat);
    cup.position.y = -0.35;
    mesh.add(cup);
    const glowRing = new THREE.Mesh(nestGlowGeom, nestGlowMat);
    glowRing.position.y = 0.28;
    mesh.add(glowRing);
    const beacon = new THREE.Mesh(nestBeaconGeom, nestBeaconMat);
    beacon.position.y = 17;
    mesh.add(beacon);

    const spriteCanvas = document.createElement("canvas");
    spriteCanvas.width = 448;
    spriteCanvas.height = 84;
    const spriteTexture = new THREE.CanvasTexture(spriteCanvas);
    spriteTexture.colorSpace = THREE.SRGBColorSpace;
    spriteTexture.minFilter = THREE.LinearFilter;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: spriteTexture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
    }));
    sprite.position.set(0, 26, 0);
    sprite.scale.set(44, 44 * (84 / 448), 1);
    sprite.visible = false;
    mesh.add(sprite);

    root.add(mesh);
    const site: NestSite = {
      nestId: cfg.nestId,
      areaName: cfg.areaName,
      position: mesh.position,
      twigs: 2,
      level: 1,
      mesh,
      glowRing,
      beacon,
      sprite,
      spriteCanvas,
      spriteTexture,
      lastPaintKey: "",
    };
    drawNestPill(site, currentLocale);
    return site;
  });

  // Pool of 10 lightweight 3D acoustic call rings (zero runtime allocation).
  const ringGeom = new THREE.RingGeometry(0.84, 1.0, 28);
  ringGeom.rotateX(-Math.PI / 2);
  const rings: AcousticRing[] = Array.from({ length: 10 }, () => {
    const mat = new THREE.MeshBasicMaterial({
      color: CALL_COLORS.gather,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(ringGeom, mat);
    mesh.visible = false;
    root.add(mesh);
    return { mesh, active: false, age: 0, duration: 1.4, maxScale: 48 };
  });
  let ringCursor = 0;

  const spawnCallRing = (pos: THREE.Vector3, callType: BirdCallType, maxScale = 52) => {
    const slot = rings[ringCursor];
    ringCursor = (ringCursor + 1) % rings.length;
    slot.active = true;
    slot.age = 0;
    slot.duration = 1.45;
    slot.maxScale = maxScale;
    slot.mesh.position.copy(pos);
    slot.mesh.scale.setScalar(2.5);
    slot.mesh.material.color.setHex(CALL_COLORS[callType]);
    slot.mesh.material.opacity = 0.65;
    slot.mesh.visible = true;
  };

  let activeDirective: WildlifeDirective = generateLocalWildlifeDirective({
    locale: "en",
    playerBird: "crow",
    area: "Hatirjheel Lake",
    nearestLandmark: "",
    altitude: 130,
    speed: 44,
    verticalSpeed: 0,
    resting: false,
    waterNearby: 0.5,
    wooded: false,
    weatherMode: "clear",
    weatherLabel: "Clear",
    temperature: 30,
    windSpeed: 10,
    skyPreset: "live",
    isDay: true,
  });

  const maxBirds = lowPowerDevice ? 24 : FLOCK_DENSITY_COUNTS.rich;
  const activeBirdCount = () => {
    const raw = FLOCK_DENSITY_COUNTS[density];
    return lowPowerDevice ? Math.max(10, Math.round(raw * 0.65)) : raw;
  };

  const euler = new THREE.Euler(0, 0, 0, "YXZ");
  const steer = new THREE.Vector3();
  const sep = new THREE.Vector3();
  const align = new THREE.Vector3();
  const coh = new THREE.Vector3();
  const desiredVel = new THREE.Vector3();

  const birds: WildBird[] = [];
  for (let i = 0; i < maxBirds; i++) {
    const birdId = speciesForSlot(i);
    const ecology = SPECIES_ECOLOGY[birdId];
    const group = new THREE.Group();
    group.name = `WildBird:${birdId}:${i}`;
    group.visible = false;
    root.add(group);

    birds.push({
      slot: i,
      birdId,
      flockId: Math.floor(i / Math.max(2, ecology.flockSize)),
      seed: (i + 1) * 1.6180339,
      wingSide: i % 2 === 0 ? 1 : -1,
      formationRank: (i % 5) + 1,
      group,
      model: null,
      mixer: null,
      flapAction: null,
      glideAction: null,
      restAction: null,
      position: group.position,
      velocity: new THREE.Vector3(0, 0, -ecology.speedRange[0]),
      yaw: 0,
      pitch: 0,
      roll: 0,
      speed: (ecology.speedRange[0] + ecology.speedRange[1]) * 0.5,
      verticalSpeed: 0,
      flapWeight: 0.28,
      restWeight: 0,
      thermalCenterX: 0,
      thermalCenterZ: 0,
      thermalRadius: 75 + (i % 5) * 28,
      orbitAngle: i * 1.17,
      perched: false,
      perchPoint: null,
      perchCooldown: 0,
      thermalRest: 0,
      startleTimer: 0,
      energy: 65 + (i % 7) * 5,
      carrying: null,
      actionTimer: 4 + (i % 6) * 1.5,
      overrideBehavior: null,
      overrideTimer: 0,
      activeBehavior: ecology.defaultBehavior,
    });
  }

  const attachModel = (bird: WildBird, template: SpeciesTemplate) => {
    if (bird.model || disposed) return;
    const spec = birdById(bird.birdId);
    const clone = template.scene.clone(true);
    const sizeVariance = 0.94 + seededUnit(bird.seed * 3.1) * 0.14;
    clone.scale.setScalar((spec.wingspan / spec.modelSpan) * 1.28 * sizeVariance);
    bird.group.add(clone);
    bird.model = clone;

    const mixer = new THREE.AnimationMixer(clone);
    const flapAction = mixer.clipAction(template.flapClip);
    const glideAction = mixer.clipAction(template.glideClip);
    const restAction = mixer.clipAction(template.restClip);
    flapAction.time = seededUnit(bird.seed * 7.3) * template.flapClip.duration;
    flapAction.play();
    glideAction.play();
    restAction.play();
    flapAction.setEffectiveWeight(0.25);
    glideAction.setEffectiveWeight(0.75);
    restAction.setEffectiveWeight(0);

    bird.mixer = mixer;
    bird.flapAction = flapAction;
    bird.glideAction = glideAction;
    bird.restAction = restAction;
  };

  const ensureSpeciesTemplates = () => {
    if (templatesStarted || disposed) return;
    templatesStarted = true;
    for (const species of BIRDS) {
      if (templates.has(species.id) || loadingSpecies.has(species.id)) continue;
      loadingSpecies.add(species.id);
      loader.load(species.model, (gltf) => {
        loadingSpecies.delete(species.id);
        const templateScene = gltf.scene;
        const sharedGeometries: THREE.BufferGeometry[] = [];
        const sharedMaterials: THREE.Material[] = [];

        templateScene.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          object.castShadow = false;
          object.receiveShadow = false;
          sharedGeometries.push(object.geometry);
          const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
          const toonMaterials = sourceMaterials.map((material) => {
            const toon = new THREE.MeshToonMaterial({
              color: material.color?.clone() ?? new THREE.Color(0x28323a),
              map: material.map ?? null,
              side: material.side,
              gradientMap: toonRamp,
            });
            material.dispose();
            sharedMaterials.push(toon);
            return toon;
          });
          object.material = Array.isArray(object.material) ? toonMaterials : toonMaterials[0];
        });

        if (disposed) {
          for (const geom of sharedGeometries) geom.dispose();
          for (const mat of sharedMaterials) mat.dispose();
          return;
        }

        const template: SpeciesTemplate = {
          scene: templateScene,
          flapClip: gltf.animations.find((c) => c.name === "Flap") ?? gltf.animations[0],
          glideClip: gltf.animations.find((c) => c.name === "Glide") ?? gltf.animations[1],
          restClip: gltf.animations.find((c) => c.name === "Rest") ?? gltf.animations[2],
          sharedGeometries,
          sharedMaterials,
        };
        templates.set(species.id, template);
        for (const bird of birds) {
          if (bird.birdId === species.id) attachModel(bird, template);
        }
      }, undefined, () => {
        loadingSpecies.delete(species.id);
      });
    }
  };

  const nearestNest = (x: number, z: number): NestSite => {
    let best = nests[0];
    let bestDist = Infinity;
    for (const nest of nests) {
      const d = Math.hypot(nest.position.x - x, nest.position.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = nest;
      }
    }
    return best;
  };

  // True when another active bird already holds (or is flying to) a perch within PERCH_SPACING of this spot.
  const perchSpotTaken = (self: WildBird, count: number, x: number, y: number, z: number): boolean => {
    for (let i = 0; i < count && i < birds.length; i++) {
      const other = birds[i];
      if (other === self || !other.perchPoint) continue;
      const dx = other.perchPoint.x - x;
      const dy = other.perchPoint.y - y;
      const dz = other.perchPoint.z - z;
      if (dx * dx + dy * dy + dz * dz < PERCH_SPACING * PERCH_SPACING) return true;
    }
    return false;
  };

  // Nearest free roost: an unclaimed landmark perch first, else a per-bird spot on a nearby rooftop.
  const findNearbyRoofPerch = (
    grid: ColliderGrid,
    perches: Perch[],
    bird: WildBird,
    count: number,
  ): THREE.Vector3 | null => {
    const x = bird.position.x;
    const z = bird.position.z;
    let bestDist = 175;
    let bestPerch: Perch | null = null;
    for (const perch of perches) {
      const d = Math.hypot(perch.position.x - x, perch.position.z - z);
      if (d >= bestDist) continue;
      if (perchSpotTaken(bird, count, perch.position.x, perch.position.y, perch.position.z)) continue;
      bestDist = d;
      bestPerch = perch;
    }
    if (bestPerch) return bestPerch.position.clone();

    let found = false;
    let bestX = 0;
    let bestY = 0;
    let bestZ = 0;
    const offsetU = seededUnit(bird.seed * 11.3) * 2 - 1;
    const offsetV = seededUnit(bird.seed * 17.9) * 2 - 1;
    for (const collider of collisionCandidates(grid, x, z)) {
      if (collider.top < 12) continue;
      // Colliders are axis-aligned boxes around footprints that may be rotated, so stay well inside.
      // Try the bird's own seeded roof spot, then two mirrored variants if a neighbour already sits there.
      for (let attempt = 0; attempt < 3; attempt++) {
        const u = attempt === 1 ? -offsetU : offsetU;
        const v = attempt === 2 ? -offsetV : offsetV;
        const px = collider.x + u * collider.halfWidth * 0.35;
        const pz = collider.z + v * collider.halfDepth * 0.35;
        const d = Math.hypot(px - x, pz - z);
        if (d >= bestDist) continue;
        if (perchSpotTaken(bird, count, px, collider.top, pz)) continue;
        bestDist = d;
        bestX = px;
        bestY = collider.top;
        bestZ = pz;
        found = true;
        break;
      }
    }
    return found ? new THREE.Vector3(bestX, bestY, bestZ) : null;
  };

  const placeBirdAhead = (
    bird: WildBird,
    playerPos: THREE.Vector3,
    playerYaw: number,
    initial: boolean,
  ) => {
    const ecology = SPECIES_ECOLOGY[bird.birdId];
    const dir = activeDirective.directives[bird.birdId];
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);

    const r1 = seededUnit(bird.seed + (initial ? 1.3 : performance.now() * 0.001));
    const r2 = seededUnit(bird.seed * 2.7 + (initial ? 4.1 : performance.now() * 0.0017));
    const r3 = seededUnit(bird.seed * 5.9 + (initial ? 8.2 : performance.now() * 0.0023));

    let forwardDist: number;
    let lateralDist: number;
    if (initial && bird.slot < 6) {
      forwardDist = 48 + bird.slot * 26 + r1 * 28;
      lateralDist = bird.wingSide * (24 + bird.slot * 14 + r2 * 26);
    } else if (initial) {
      forwardDist = -120 + r1 * 520;
      lateralDist = (r2 - 0.5) * 520;
    } else {
      forwardDist = 260 + r1 * 340;
      lateralDist = (r2 - 0.5) * 580;
    }

    const baseAlt = ecology.preferredAlt[0] + r3 * (ecology.preferredAlt[1] - ecology.preferredAlt[0]);
    const targetAlt = clamp(
      THREE.MathUtils.lerp(baseAlt + (dir?.altitudeOffset ?? 0), playerPos.y + (r3 - 0.4) * 55, 0.35),
      22,
      980,
    );

    const px = playerPos.x + fwdX * forwardDist + rightX * lateralDist;
    const pz = playerPos.z + fwdZ * forwardDist + rightZ * lateralDist;

    bird.position.set(px, targetAlt, pz);
    bird.thermalCenterX = px + (r2 - 0.5) * 140;
    bird.thermalCenterZ = pz + (r1 - 0.5) * 140;
    bird.orbitAngle = r3 * Math.PI * 2;
    bird.yaw = wrapAngle(playerYaw + (r2 - 0.5) * 1.4);
    bird.speed = ecology.speedRange[0] + r1 * (ecology.speedRange[1] - ecology.speedRange[0]);
    bird.velocity.set(-Math.sin(bird.yaw) * bird.speed, 0, -Math.cos(bird.yaw) * bird.speed);
    bird.verticalSpeed = 0;
    bird.perched = false;
    bird.perchPoint = null;
    bird.thermalRest = 0;
    bird.startleTimer = 0;
  };

  const reseedAround = (pos: THREE.Vector3, yaw: number) => {
    initializedAroundPlayer = true;
    for (const bird of birds) placeBirdAhead(bird, pos, yaw, true);
  };

  const applyTrade = (trade: TradeTransfer) => {
    for (const key of ["food", "twigs", "shinies"] as ResourceKind[]) {
      if (typeof trade.heroDelta[key] === "number") {
        heroBag[key] = Math.max(0, heroBag[key] + trade.heroDelta[key]!);
      }
      if (typeof trade.flockDelta[key] === "number") {
        flockBag[key] = Math.max(0, flockBag[key] + trade.flockDelta[key]!);
      }
    }
    totalTrades++;
  };

  const applyDirective = (directive: WildlifeDirective, playerPos: THREE.Vector3, locale: Locale) => {
    activeDirective = directive;
    if (directive.trade) {
      applyTrade(directive.trade);
      pushEvent(
        "economy",
        "economy",
        locale === "bn" ? "আকাশে বিনিময়" : "Sky trade",
        locale === "bn" ? directive.trade.noteBn : directive.trade.noteEn,
        "share",
      );
    }

    if (directive.groupPlan) {
      const plan = directive.groupPlan;
      const count = activeBirdCount();
      const initiatorBird = birds
        .slice(0, count)
        .filter((b) => b.birdId === plan.initiator)
        .sort((a, b) => a.position.distanceTo(playerPos) - b.position.distanceTo(playerPos))[0];

      if (initiatorBird) {
        const dist01 = clamp(initiatorBird.position.distanceTo(playerPos) / 480, 0.1, 0.9);
        spawnCallRing(initiatorBird.position, plan.callType, 58);
        onBirdCall(initiatorBird.birdId, false, dist01);
      }

      const participantSet = new Set(plan.participants);
      let echoed = 0;
      for (let i = 0; i < count && i < birds.length; i++) {
        const b = birds[i];
        if (!participantSet.has(b.birdId)) continue;
        b.overrideBehavior = plan.activity;
        b.overrideTimer = 18;
        b.perched = false;
        if (b !== initiatorBird && echoed < 2 && b.position.distanceTo(playerPos) < 340) {
          echoed++;
          spawnCallRing(b.position, plan.callType, 34);
        }
      }
    }
  };

  const emitHeroCall = (
    callType: BirdCallType,
    playerPos: THREE.Vector3,
    playerSpecies: BirdId,
    locale: Locale,
  ): number => {
    if (!enabled) return 0;
    spawnCallRing(playerPos, callType, 70);
    onBirdCall(playerSpecies, true, 0.08);

    const count = activeBirdCount();
    let responders = 0;
    let echoed = 0;

    for (let i = 0; i < count && i < birds.length; i++) {
      const bird = birds[i];
      const dist = bird.position.distanceTo(playerPos);
      if (dist > 340) continue;

      let nextBehavior: BirdBehavior | null = null;
      if (callType === "gather") {
        nextBehavior = "flock_player";
      } else if (callType === "soar") {
        if (bird.birdId === "chil" || bird.birdId === "crow" || bird.birdId === "tiya") {
          nextBehavior = "soar_thermal";
          bird.thermalCenterX = playerPos.x;
          bird.thermalCenterZ = playerPos.z;
        }
      } else if (callType === "share") {
        nextBehavior = "share_trade";
      } else if (callType === "play") {
        nextBehavior = "aerial_play";
      } else if (callType === "roost") {
        nextBehavior = bird.perched ? "flock_player" : "roost_perch";
      }

      if (nextBehavior) {
        bird.overrideBehavior = nextBehavior;
        bird.overrideTimer = 15;
        if (nextBehavior !== "roost_perch") bird.perched = false;
        responders++;
        if (echoed < 2) {
          echoed++;
          spawnCallRing(bird.position, callType, 36);
          onBirdCall(bird.birdId, false, clamp(dist / 360, 0.15, 0.85));
        }
      }
    }

    // Hero `share` call drops a resource to nearby birds & earns reciprocal goodwill/gifts!
    if (callType === "share" && responders > 0) {
      if (heroBag.food > 0) {
        heroBag.food--;
        flockBag.food++;
        totalGifts++;
        if (responders >= 2) {
          heroBag.shinies++;
          pushEvent(
            "economy",
            "hero",
            locale === "bn" ? "উপহার বিনিময়" : "Gift exchanged",
            locale === "bn"
              ? "তুমি খাবার ভাগ করলে—কাকেরা খুশি হয়ে ১টি চকচকে জিনিস উপহার দিল!"
              : "Shared 1 food — grateful crows gifted you +1 shiny!",
            "share",
          );
        }
      } else if (heroBag.twigs > 0) {
        heroBag.twigs--;
        const nest = nearestNest(playerPos.x, playerPos.z);
        nest.twigs++;
        const needed = nest.level * 5;
        if (nest.twigs >= needed && nest.level < 5) {
          nest.twigs = 0;
          nest.level++;
          nest.mesh.scale.setScalar(1 + (nest.level - 1) * 0.22);
          drawNestPill(nest, currentLocale);
        }
        totalGifts++;
        pushEvent(
          "economy",
          "hero",
          locale === "bn" ? "বাসায় খড়কুটো" : "Nest contribution",
          locale === "bn"
            ? `${placeName("bn", nest.areaName)}-এর বাসায় খড়কুটো যোগ করলে (স্তর ${nest.level})`
            : `Contributed a twig to the ${nest.areaName} nest (Lv ${nest.level})`,
          "share",
        );
      } else if (flockBag.food > 0) {
        flockBag.food--;
        heroBag.food++;
        totalGifts++;
        pushEvent(
          "economy",
          "flock",
          locale === "bn" ? "ঝাঁকের উপহার" : "Flock shared food",
          locale === "bn" ? "কাছের পাখিরা তোমাকে ১টি খাবার দিল।" : "Nearby birds shared +1 food with you.",
          "share",
        );
      }
    }

    return responders;
  };

  const setEnabled = (nextEnabled: boolean) => {
    enabled = nextEnabled;
    root.visible = enabled && templatesStarted;
  };

  const setDensity = (nextDensity: FlockDensity) => {
    density = nextDensity;
  };

  const relabel = (locale: Locale) => {
    currentLocale = locale;
    for (const nest of nests) {
      nest.lastPaintKey = "";
      drawNestPill(nest, locale);
    }
  };

  const update: NpcFlockController["update"] = (
    dt,
    sceneTime,
    playerPos,
    playerYaw,
    playerSpeed,
    playerVerticalSpeed,
    cameraPos,
    grid,
    openWater,
    wooded,
    flying,
    paused,
    reducedMotion,
  ) => {
    root.visible = flying && enabled;
    if (!flying || !enabled) return;

    if (!templatesStarted) ensureSpeciesTemplates();
    if (!initializedAroundPlayer) reseedAround(playerPos, playerYaw);
    if (paused || dt <= 0) return;

    // Animate expanding 3D acoustic call rings and nest sky indicators.
    for (const ring of rings) {
      if (!ring.active) continue;
      ring.age += dt;
      const frac = ring.age / ring.duration;
      if (frac >= 1) {
        ring.active = false;
        ring.mesh.visible = false;
      } else {
        const eased = 1 - Math.pow(1 - frac, 2);
        ring.mesh.scale.setScalar(2.5 + eased * ring.maxScale);
        ring.mesh.material.opacity = (1 - frac) * 0.58;
      }
    }

    const pulse = reducedMotion ? 1 : 0.9 + Math.sin(sceneTime * 1.9) * 0.14;
    for (const nest of nests) {
      const camDist = nest.position.distanceTo(cameraPos);
      nest.glowRing.scale.setScalar(pulse);
      nest.beacon.visible = camDist < 1_750;
      const alpha = camDist < 22
        ? THREE.MathUtils.smoothstep(camDist, 10, 22)
        : 1 - THREE.MathUtils.smoothstep(camDist, 720, 1_550);
      const spriteMat = nest.sprite.material as THREE.SpriteMaterial;
      nest.sprite.visible = alpha > 0.03;
      spriteMat.opacity = alpha * 0.88;
      // Gently scale pill with distance so nest markers stay readable from across a district.
      const scaleW = clamp(24 + camDist * 0.055, 24, 92);
      nest.sprite.scale.set(scaleW, scaleW * (84 / 448), 1);
    }

    // Hero ambient foraging when skimming parks, water, or low rooftops.
    heroForageCooldown -= dt;
    if (heroForageCooldown <= 0) {
      if (openWater(playerPos.x, playerPos.z) && playerPos.y < 36) {
        heroBag.food = Math.min(20, heroBag.food + 1);
        heroForageCooldown = 14;
      } else if (wooded && playerPos.y < 52) {
        heroBag.twigs = Math.min(20, heroBag.twigs + 1);
        heroForageCooldown = 14;
      } else if (playerPos.y < 68 && Math.hypot(playerPos.x + 980, playerPos.z - 6740) < 1600) {
        heroBag.shinies = Math.min(20, heroBag.shinies + 1);
        heroForageCooldown = 16;
      }
    }

    // Autonomous bird-to-bird acoustic signaling: birds initiate spontaneous group activities!
    const count = activeBirdCount();
    autonomousCallCooldown -= dt;
    if (autonomousCallCooldown <= 0 && count > 0) {
      autonomousCallCooldown = 11 + Math.random() * 7;
      const nearby = birds.slice(0, count).filter((b) => !b.perched && b.position.distanceTo(playerPos) < 320);
      if (nearby.length >= 2) {
        const caller = nearby[Math.floor(Math.random() * nearby.length)];
        const callType: BirdCallType =
          caller.energy < 42 ? "roost"
          : caller.birdId === "chil" ? "soar"
          : caller.carrying ? "share"
          : caller.birdId === "tiya" ? "play"
          : "gather";
        spawnCallRing(caller.position, callType, 46);
        onBirdCall(caller.birdId, false, clamp(caller.position.distanceTo(playerPos) / 380, 0.15, 0.9));

        let joined = 0;
        for (const mate of nearby) {
          if (mate === caller || mate.position.distanceTo(caller.position) > 190) continue;
          if (callType === "soar" && (mate.birdId === "chil" || mate.birdId === "crow")) {
            mate.overrideBehavior = "soar_thermal";
            mate.thermalCenterX = caller.position.x;
            mate.thermalCenterZ = caller.position.z;
            mate.overrideTimer = 12;
            joined++;
          } else if (callType === "play" && (mate.birdId === caller.birdId || mate.birdId === "crow")) {
            mate.overrideBehavior = "aerial_play";
            mate.overrideTimer = 11;
            joined++;
          } else if (callType === "share") {
            mate.overrideBehavior = "share_trade";
            mate.overrideTimer = 10;
            joined++;
          } else if (callType === "gather" && mate.birdId === caller.birdId) {
            mate.overrideBehavior = "migrate_stream";
            mate.overrideTimer = 12;
            joined++;
          }
        }
        if (joined > 0) {
          const strings = STRINGS[currentLocale];
          const species = strings[birdById(caller.birdId).name];
          pushEvent(
            "npc_call",
            "flock",
            `${species} → ${strings[CALL_LABEL_KEYS[callType]]}`,
            currentLocale === "bn"
              ? `কাছের ${joined}টি পাখি সাড়া দিয়ে যোগ দিল`
              : `${joined} nearby bird${joined > 1 ? "s" : ""} answered and joined`,
            callType,
          );
        }
      }
    }

    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);
    const wind = FOLIAGE_WIND_TARGET;
    const windScale = activeDirective.windSensitivity;
    const perches = (scene.userData.perches as Perch[] | undefined) ?? [];
    const focusLandmark = landmarkByKind(activeDirective.focusLandmark);
    const focusWorld = focusLandmark ? coordinatesToWorld(focusLandmark.lat, focusLandmark.lon) : null;
    const playerFastPass = playerSpeed > 56 || playerVerticalSpeed < -8;

    for (let i = 0; i < birds.length; i++) {
      const bird = birds[i];
      if (i >= count) {
        bird.group.visible = false;
        continue;
      }

      const ecology = SPECIES_ECOLOGY[bird.birdId];
      const spec = birdById(bird.birdId);
      const dir = activeDirective.directives[bird.birdId];

      if (bird.overrideTimer > 0) {
        bird.overrideTimer -= dt;
        if (bird.overrideTimer <= 0) bird.overrideBehavior = null;
      }

      const baseBehavior: BirdBehavior = bird.overrideBehavior ?? dir?.behavior ?? ecology.defaultBehavior;
      // Low energy gently nudges free-will birds to eat or soar/roost naturally.
      const wantedBehavior: BirdBehavior = bird.energy < 24 ? "roost_perch" : baseBehavior;
      // With no roost in reach (water, parks), ride a thermal to recharge before searching again.
      if (bird.thermalRest > 0) bird.thermalRest = Math.max(0, bird.thermalRest - dt);
      const behavior: BirdBehavior = wantedBehavior === "roost_perch" && bird.thermalRest > 0
        ? "soar_thermal"
        : wantedBehavior;
      bird.activeBehavior = behavior;
      // A bird that gave up roosting releases its claimed spot for others.
      if (!bird.perched && bird.perchPoint && behavior !== "roost_perch") bird.perchPoint = null;

      const dxPlayer = bird.position.x - playerPos.x;
      const dzPlayer = bird.position.z - playerPos.z;
      const flatDistToPlayer = Math.hypot(dxPlayer, dzPlayer);
      const distToPlayer = bird.position.distanceTo(playerPos);
      const aheadDot = dxPlayer * fwdX + dzPlayer * fwdZ;

      if (flatDistToPlayer > 820 || (aheadDot < -360 && flatDistToPlayer > 460)) {
        placeBirdAhead(bird, playerPos, playerYaw, false);
      }

      if (bird.perchCooldown > 0) bird.perchCooldown = Math.max(0, bird.perchCooldown - dt);
      if (bird.startleTimer > 0) bird.startleTimer = Math.max(0, bird.startleTimer - dt);

      // Economic ticks: foraging, gathering twigs, building nests, collecting shinies, trading.
      bird.actionTimer -= dt;
      if (bird.actionTimer <= 0 && !bird.perched) {
        bird.actionTimer = 7 + seededUnit(bird.seed + sceneTime) * 6;
        if (behavior === "forage_food" || behavior === "skim_water") {
          flockBag.food = Math.min(99, flockBag.food + 1);
          bird.energy = Math.min(100, bird.energy + 18);
          bird.carrying = "food";
        } else if (behavior === "gather_twigs") {
          if (bird.carrying === "twigs") {
            const nest = nearestNest(bird.position.x, bird.position.z);
            nest.twigs++;
            flockBag.twigs = Math.min(99, flockBag.twigs + 1);
            bird.carrying = null;
            const needed = nest.level * 5;
            if (nest.twigs >= needed && nest.level < 5) {
              nest.twigs = 0;
              nest.level++;
              nest.mesh.scale.setScalar(1 + (nest.level - 1) * 0.22);
              drawNestPill(nest, currentLocale);
              spawnCallRing(nest.position, "gather", 44);
              const place = placeName(currentLocale, nest.areaName);
              pushEvent(
                "economy",
                "economy",
                currentLocale === "bn" ? `${place} · বাসা স্তর ${nest.level}` : `${place} nest Lv ${nest.level}`,
                currentLocale === "bn" ? "ঝাঁক মিলে ঢাকার একটি বাসা বড় করল" : "Flock upgraded a communal Dhaka nest",
              );
            }
          } else {
            bird.carrying = "twigs";
          }
        } else if (behavior === "collect_shinies") {
          flockBag.shinies = Math.min(99, flockBag.shinies + 1);
          bird.carrying = "shinies";
        } else if (behavior === "share_trade" && bird.carrying) {
          bird.carrying = null;
          bird.energy = Math.min(100, bird.energy + 10);
          totalTrades++;
        }
      }

      // Energy economy: soaring and resting recharge; fast play/hauling spends gently.
      if (bird.perched || behavior === "soar_thermal") {
        bird.energy = Math.min(100, bird.energy + dt * 3.4);
      } else {
        bird.energy = Math.max(18, bird.energy - dt * (behavior === "aerial_play" ? 1.1 : 0.45));
      }

      if (distToPlayer < 48 && playerFastPass && bird.startleTimer <= 0 && bird.birdId !== "chil") {
        bird.startleTimer = 4.2;
        if (bird.perched) {
          bird.perched = false;
          bird.perchPoint = null;
          bird.perchCooldown = 14;
          bird.position.y += 2.2;
          bird.verticalSpeed = 8;
        }
      }

      if (bird.perched && bird.perchPoint) {
        if ((behavior !== "roost_perch" && bird.energy > 68) || distToPlayer < 56) {
          bird.perched = false;
          bird.perchPoint = null;
          bird.perchCooldown = 12;
          bird.position.y += 2.5;
          bird.verticalSpeed = 7.5;
          bird.speed = ecology.speedRange[0];
        } else {
          bird.position.set(bird.perchPoint.x, bird.perchPoint.y + spec.perchHeight * 1.28, bird.perchPoint.z);
          bird.speed = 0;
          bird.verticalSpeed = 0;
          const idleTurn = reducedMotion ? 0 : Math.sin(sceneTime * 0.45 + bird.seed * 4) * 0.35;
          euler.set(0, bird.yaw + idleTurn, 0);
          bird.group.quaternion.setFromEuler(euler);
          const camDist = bird.position.distanceTo(cameraPos);
          bird.group.visible = camDist < 1_100;
          if (bird.group.visible && bird.mixer && bird.flapAction && bird.glideAction && bird.restAction) {
            bird.restWeight = THREE.MathUtils.lerp(bird.restWeight, 1, 1 - Math.exp(-5 * dt));
            bird.flapAction.setEffectiveWeight(0);
            bird.glideAction.setEffectiveWeight(1 - bird.restWeight);
            bird.restAction.setEffectiveWeight(bird.restWeight);
            bird.mixer.update(dt);
          }
          continue;
        }
      }

      // Natural Boids separation, alignment, cohesion.
      sep.set(0, 0, 0);
      align.set(0, 0, 0);
      coh.set(0, 0, 0);
      let sameCount = 0;
      let sepCount = 0;

      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const other = birds[j];
        if (other.perched) continue;
        const dx = bird.position.x - other.position.x;
        const dy = bird.position.y - other.position.y;
        const dz = bird.position.z - other.position.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 14_400 || d2 < 0.001) continue;
        const d = Math.sqrt(d2);
        if (d < 16) {
          const push = (16 - d) / 16;
          sep.x += (dx / d) * push;
          sep.y += (dy / d) * push * 0.5;
          sep.z += (dz / d) * push;
          sepCount++;
        }
        if (other.birdId === bird.birdId && d < 95) {
          align.add(other.velocity);
          coh.add(other.position);
          sameCount++;
        }
      }

      steer.set(0, 0, 0);
      if (sepCount > 0) steer.addScaledVector(sep, 26 / sepCount);
      if (sameCount > 0) {
        align.multiplyScalar(1 / sameCount);
        coh.multiplyScalar(1 / sameCount).sub(bird.position);
        steer.addScaledVector(align, 0.32 * (dir?.cohesion ?? 0.9));
        steer.addScaledVector(coh, 0.14 * (dir?.cohesion ?? 0.9));
      }

      const speedMin = ecology.speedRange[0] * (dir?.speedScale ?? 1);
      const speedMax = ecology.speedRange[1] * (dir?.speedScale ?? 1);
      let targetSpeed = (speedMin + speedMax) * 0.5;
      const baseAlt = (ecology.preferredAlt[0] + ecology.preferredAlt[1]) * 0.5 + (dir?.altitudeOffset ?? 0);
      let targetAlt = clamp(baseAlt + Math.sin(sceneTime * 0.35 + bird.seed * 3) * 14, 24, 960);

      const effectiveBehavior: BirdBehavior = bird.startleTimer > 0 ? "scatter_evade" : behavior;

      if (effectiveBehavior === "roost_perch" && bird.perchCooldown <= 0) {
        if (!bird.perchPoint) {
          bird.perchPoint = findNearbyRoofPerch(grid, perches, bird, count);
          if (!bird.perchPoint) bird.thermalRest = THERMAL_REST_SECONDS;
        }
        if (bird.perchPoint) {
          const toX = bird.perchPoint.x - bird.position.x;
          const toY = bird.perchPoint.y + spec.perchHeight * 1.28 - bird.position.y;
          const toZ = bird.perchPoint.z - bird.position.z;
          const perchDist = Math.hypot(toX, toY, toZ);
          if (perchDist < 6.5) {
            bird.perched = true;
            bird.speed = 0;
            bird.verticalSpeed = 0;
            continue;
          }
          steer.x += toX * 0.45;
          steer.z += toZ * 0.45;
          targetAlt = bird.perchPoint.y + 3;
          targetSpeed = clamp(perchDist * 0.75, 11, speedMin);
        }
      } else if (effectiveBehavior === "flock_player" || effectiveBehavior === "share_trade") {
        const rank = bird.formationRank;
        const leadDist = effectiveBehavior === "share_trade" ? 14 : 18 - rank * 5.5;
        const slotX = playerPos.x + fwdX * leadDist + rightX * (bird.wingSide * (14 + rank * 8));
        const slotZ = playerPos.z + fwdZ * leadDist + rightZ * (bird.wingSide * (14 + rank * 8));
        const bob = reducedMotion ? 0 : Math.sin(sceneTime * 0.8 + bird.seed * 5) * 2.4;
        steer.x += (slotX - bird.position.x) * 0.55 + fwdX * 16;
        steer.z += (slotZ - bird.position.z) * 0.55 + fwdZ * 16;
        targetAlt = clamp(playerPos.y + 2 + rank * 1.4 + bob, 26, 1_050);
        const gap = Math.hypot(slotX - bird.position.x, slotZ - bird.position.z);
        targetSpeed = clamp(playerSpeed + clamp((gap - 12) * 0.45, -8, 22), 20, 64);
      } else if (effectiveBehavior === "gather_twigs") {
        const nest = nearestNest(playerPos.x, playerPos.z);
        const distNest = Math.hypot(nest.position.x - bird.position.x, nest.position.z - bird.position.z);
        if (bird.carrying === "twigs" && distNest < 650) {
          steer.x += (nest.position.x - bird.position.x) * 0.32;
          steer.z += (nest.position.z - bird.position.z) * 0.32;
          targetAlt = clamp(nest.position.y + 12, 26, 160);
        } else {
          bird.orbitAngle += dt * 0.38;
          const gx = playerPos.x + fwdX * 95 + Math.cos(bird.orbitAngle) * 160;
          const gz = playerPos.z + fwdZ * 95 + Math.sin(bird.orbitAngle) * 160;
          steer.x += (gx - bird.position.x) * 0.25;
          steer.z += (gz - bird.position.z) * 0.25;
          targetAlt = clamp(46 + Math.sin(bird.orbitAngle * 2) * 14, 24, 120);
        }
      } else if (effectiveBehavior === "soar_thermal") {
        if (Math.hypot(bird.thermalCenterX - playerPos.x, bird.thermalCenterZ - playerPos.z) > 480) {
          bird.thermalCenterX = playerPos.x + fwdX * 180 + rightX * (bird.wingSide * 110);
          bird.thermalCenterZ = playerPos.z + fwdZ * 180 + rightZ * (bird.wingSide * 110);
        }
        bird.orbitAngle += dt * (targetSpeed / Math.max(bird.thermalRadius, 60));
        const goalX = bird.thermalCenterX + Math.cos(bird.orbitAngle) * bird.thermalRadius;
        const goalZ = bird.thermalCenterZ + Math.sin(bird.orbitAngle) * bird.thermalRadius;
        steer.x += (goalX - bird.position.x) * 0.35;
        steer.z += (goalZ - bird.position.z) * 0.35;
        targetAlt = clamp(Math.max(baseAlt, playerPos.y + 22) + Math.sin(bird.orbitAngle * 0.5) * 22, 75, 420);
        targetSpeed = speedMin * 1.05;
      } else if (effectiveBehavior === "skim_water") {
        const overLake = openWater(bird.position.x, bird.position.z);
        bird.orbitAngle += dt * 0.38;
        if (overLake) {
          targetAlt = clamp(12 + Math.sin(sceneTime * 1.4 + bird.seed * 4) * 5, 8, 24);
          targetSpeed = speedMax * 1.08;
          steer.x += Math.cos(bird.orbitAngle) * 14;
          steer.z += Math.sin(bird.orbitAngle) * 14;
        } else {
          const goalX = playerPos.x + fwdX * 140 + Math.cos(bird.orbitAngle) * 150;
          const goalZ = playerPos.z + fwdZ * 140 + Math.sin(bird.orbitAngle) * 150;
          steer.x += (goalX - bird.position.x) * 0.25;
          steer.z += (goalZ - bird.position.z) * 0.25;
          targetAlt = clamp(baseAlt * 0.78, 24, 95);
        }
      } else if (effectiveBehavior === "aerial_play") {
        const phase = sceneTime * 0.65 + bird.seed * 2.5;
        const goalX = playerPos.x + fwdX * (65 + Math.cos(phase) * 75) + rightX * (Math.sin(phase) * 105);
        const goalZ = playerPos.z + fwdZ * (65 + Math.cos(phase) * 75) + rightZ * (Math.sin(phase) * 105);
        steer.x += (goalX - bird.position.x) * 0.4;
        steer.z += (goalZ - bird.position.z) * 0.4;
        targetAlt = clamp(playerPos.y + Math.sin(phase * 1.6) * 26 + 6, 28, 860);
        targetSpeed = speedMax * 1.06;
      } else if (effectiveBehavior === "scatter_evade") {
        if (distToPlayer < 210 && distToPlayer > 0.1) {
          steer.x += (dxPlayer / distToPlayer) * 52 + rightX * (bird.wingSide * 18);
          steer.z += (dzPlayer / distToPlayer) * 52 + rightZ * (bird.wingSide * 18);
          targetSpeed = speedMax * 1.25;
          targetAlt = clamp(bird.position.y + 16, 36, 520);
        } else {
          bird.orbitAngle += dt * 0.26;
          steer.x += Math.cos(bird.orbitAngle) * 14;
          steer.z += Math.sin(bird.orbitAngle) * 14;
        }
      } else if (effectiveBehavior === "migrate_stream") {
        const streamAngle = playerYaw + (bird.flockId % 2 === 0 ? 0.55 : -0.55);
        steer.x += -Math.sin(streamAngle) * 26;
        steer.z += -Math.cos(streamAngle) * 26;
        if (focusWorld) {
          steer.x += clamp((focusWorld.x - bird.position.x) * 0.03, -18, 18);
          steer.z += clamp((focusWorld.y - bird.position.z) * 0.03, -18, 18);
        }
        targetAlt = clamp(THREE.MathUtils.lerp(baseAlt, playerPos.y + 12, 0.45), 36, 780);
        targetSpeed = speedMax * 0.96;
      } else {
        // `forage_food` & `collect_shinies`: active urban/park weaving.
        bird.orbitAngle += dt * (0.32 + seededUnit(bird.seed) * 0.22);
        const anchorX = playerPos.x + fwdX * 105 + Math.cos(bird.orbitAngle + bird.flockId) * 175;
        const anchorZ = playerPos.z + fwdZ * 105 + Math.sin(bird.orbitAngle * 1.3 + bird.flockId) * 175;
        steer.x += (anchorX - bird.position.x) * 0.24;
        steer.z += (anchorZ - bird.position.z) * 0.24;
        targetAlt = clamp(THREE.MathUtils.lerp(baseAlt, playerPos.y, 0.3), 28, 300);
      }

      const affinity = dir?.playerAffinity ?? 0;
      if (
        effectiveBehavior !== "flock_player"
        && effectiveBehavior !== "share_trade"
        && effectiveBehavior !== "scatter_evade"
        && effectiveBehavior !== "roost_perch"
        && affinity > 0.25
        && flatDistToPlayer > 75
        && flatDistToPlayer < 420
      ) {
        steer.x += ((playerPos.x + fwdX * 45 - bird.position.x) / flatDistToPlayer) * affinity * 12;
        steer.z += ((playerPos.z + fwdZ * 45 - bird.position.z) / flatDistToPlayer) * affinity * 12;
      }

      if (distToPlayer < 11 && distToPlayer > 0.01) {
        const push = (11 - distToPlayer) * 4.5;
        steer.x += (dxPlayer / distToPlayer) * push;
        steer.z += (dzPlayer / distToPlayer) * push;
      }

      steer.x += wind.x * wind.z * 2.2 * windScale;
      steer.z += wind.y * wind.z * 2.2 * windScale;

      desiredVel.set(steer.x, 0, steer.z);
      const desiredYaw = desiredVel.lengthSq() > 0.25
        ? Math.atan2(-desiredVel.x, -desiredVel.z)
        : bird.yaw;
      const yawErr = wrapAngle(desiredYaw - bird.yaw);
      const maxTurnRate = effectiveBehavior === "scatter_evade" ? 2.4 : effectiveBehavior === "aerial_play" ? 1.9 : 1.3;
      const yawDelta = clamp(yawErr * 2.3, -maxTurnRate, maxTurnRate) * dt;
      bird.yaw = wrapAngle(bird.yaw + yawDelta);

      bird.speed = THREE.MathUtils.lerp(bird.speed, targetSpeed, 1 - Math.exp(-2.6 * dt));

      const lookX = bird.position.x - Math.sin(bird.yaw) * 28;
      const lookZ = bird.position.z - Math.cos(bird.yaw) * 28;
      const minRoofY = Math.max(
        rooftopClearance(grid, bird.position.x, bird.position.z),
        rooftopClearance(grid, lookX, lookZ),
      );
      const safeAlt = effectiveBehavior === "skim_water" && openWater(bird.position.x, bird.position.z)
        ? Math.max(targetAlt, 8)
        : Math.max(targetAlt, minRoofY);
      const desiredVertical = clamp((safeAlt - bird.position.y) * 0.9, -11, 14);
      bird.verticalSpeed = THREE.MathUtils.lerp(bird.verticalSpeed, desiredVertical, 1 - Math.exp(-3.4 * dt));

      const vx = -Math.sin(bird.yaw) * bird.speed;
      const vz = -Math.cos(bird.yaw) * bird.speed;
      bird.velocity.set(vx, bird.verticalSpeed, vz);
      bird.position.x += vx * dt;
      bird.position.z += vz * dt;
      bird.position.y = clamp(bird.position.y + bird.verticalSpeed * dt, 7, 1_140);

      const targetPitch = clamp((bird.verticalSpeed / Math.max(bird.speed, 10)) * 0.72, -0.4, 0.38);
      const targetRoll = clamp((yawDelta / Math.max(dt, 0.001)) * 0.44, -0.68, 0.68);
      bird.pitch = THREE.MathUtils.lerp(bird.pitch, targetPitch, 1 - Math.exp(-6.5 * dt));
      bird.roll = THREE.MathUtils.lerp(bird.roll, targetRoll, 1 - Math.exp(-6.5 * dt));

      euler.set(bird.pitch, bird.yaw, bird.roll);
      bird.group.quaternion.setFromEuler(euler);

      const camDist = bird.position.distanceTo(cameraPos);
      const visibleInRange = camDist < 1_200;
      bird.group.visible = visibleInRange;

      if (visibleInRange && bird.mixer && bird.flapAction && bird.glideAction && bird.restAction) {
        const climbDrive = clamp(bird.verticalSpeed / 7.5, 0, 1);
        const burst = effectiveBehavior === "scatter_evade" ? 0.55 : effectiveBehavior === "soar_thermal" ? -0.1 : 0;
        const cadence = reducedMotion
          ? 0
          : Math.max(0, Math.sin(sceneTime * (1.35 + spec.flapRate * 0.85) + bird.seed * 4.7) - 0.32) * 1.15;
        const desiredFlap = clamp(spec.cruiseFlap + climbDrive * 0.78 + cadence * 0.48 + burst, 0.03, 0.98);
        bird.flapWeight = THREE.MathUtils.lerp(bird.flapWeight, desiredFlap, 1 - Math.exp(-5.5 * dt));
        bird.restWeight = THREE.MathUtils.lerp(bird.restWeight, 0, 1 - Math.exp(-7 * dt));
        bird.flapAction.setEffectiveWeight(bird.flapWeight);
        bird.glideAction.setEffectiveWeight(1 - bird.flapWeight);
        bird.restAction.setEffectiveWeight(bird.restWeight);
        bird.flapAction.timeScale = spec.flapRate * (0.92 + climbDrive * 0.4);
        bird.mixer.update(dt);
      }
    }
  };

  const getSnapshots = (playerPos: THREE.Vector3): NpcBirdSnapshot[] => {
    const count = activeBirdCount();
    const out: NpcBirdSnapshot[] = [];
    for (let i = 0; i < count && i < birds.length; i++) {
      const bird = birds[i];
      out.push({
        birdId: bird.birdId,
        behavior: bird.activeBehavior,
        distance: bird.position.distanceTo(playerPos),
        altitude: bird.position.y,
        worldX: bird.position.x,
        worldZ: bird.position.z,
        perched: bird.perched,
        energy: Math.round(bird.energy),
        carrying: bird.carrying,
      });
    }
    return out;
  };

  const getEconomy = (playerPos: THREE.Vector3): FlockEconomySnapshot => {
    const count = activeBirdCount();
    let energySum = 0;
    const buildersByNest = new Map<string, number>();
    for (let i = 0; i < count && i < birds.length; i++) {
      const b = birds[i];
      energySum += b.energy;
      if (b.activeBehavior === "gather_twigs") {
        const nest = nearestNest(b.position.x, b.position.z);
        buildersByNest.set(nest.nestId, (buildersByNest.get(nest.nestId) ?? 0) + 1);
      }
    }
    return {
      heroBag: { ...heroBag },
      flockBag: { ...flockBag },
      nests: nests.map((nest) => {
        const dx = nest.position.x - playerPos.x;
        const dz = nest.position.z - playerPos.z;
        const distance = Math.hypot(dx, dz);
        // Clockwise from North (-Z): atan2(dx, -dz) normalized to [0, 2π).
        const bearing = ((Math.atan2(dx, -dz) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        return {
          nestId: nest.nestId,
          areaName: nest.areaName,
          twigs: nest.twigs,
          nextLevelTwigs: nest.level * 5,
          level: nest.level,
          builders: buildersByNest.get(nest.nestId) ?? 0,
          worldX: nest.position.x,
          worldZ: nest.position.z,
          distance,
          bearing,
        };
      }),
      totalTrades,
      totalGifts,
      averageEnergy: count > 0 ? Math.round(energySum / count) : 80,
    };
  };

  const drainEvents = () => eventQueue.splice(0);

  const dispose = () => {
    disposed = true;
    for (const bird of birds) {
      if (bird.model) {
        bird.mixer?.stopAllAction();
        bird.mixer?.uncacheRoot(bird.model);
      }
    }
    for (const template of templates.values()) {
      for (const geom of template.sharedGeometries) geom.dispose();
      for (const mat of template.sharedMaterials) mat.dispose();
    }
    templates.clear();
    nestRingGeom.dispose();
    nestCupGeom.dispose();
    nestMat.dispose();
    nestGlowGeom.dispose();
    nestGlowMat.dispose();
    nestBeaconGeom.dispose();
    nestBeaconMat.dispose();
    for (const nest of nests) {
      nest.spriteTexture.dispose();
      (nest.sprite.material as THREE.SpriteMaterial).dispose();
    }
    ringGeom.dispose();
    for (const ring of rings) ring.mesh.material.dispose();
    scene.remove(root);
  };

  return {
    update,
    applyDirective,
    emitHeroCall,
    applyTrade,
    setEnabled,
    setDensity,
    reseedAround,
    relabel,
    getSnapshots,
    getEconomy,
    drainEvents,
    dispose,
  };
}
