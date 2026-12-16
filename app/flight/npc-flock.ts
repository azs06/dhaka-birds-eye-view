import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BIRDS, type BirdId, birdById } from "./birds";
import { BOOST_SPEED, CRUISE_SPEED } from "./constants";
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
  type NpcDebugState,
  type NpcSpeaker,
  type ResourceBag,
  type ResourceKind,
  type TradeTransfer,
  type WildlifeDirective,
} from "./npc-types";
import {
  BIRD_NICKNAMES,
  BIRD_PERSONALITIES,
  type BarkTrigger,
  type BirdPersonality,
  type VoiceLine,
  pickBarkLine,
} from "./npc-voices";
import { STRINGS, type Locale, placeName } from "../i18n";
import { clamp } from "../lib/math";
import { type BuildingCollider, type Perch, collisionCandidates } from "../world/colliders";
import { FOLIAGE_WIND_TARGET } from "../world/foliage";
import { coordinatesToWorld } from "../world/geo";
import { DHAKA_LANDMARKS } from "../world/landmark-data";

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
  /** Stable [en, bn] nickname and character, seeded from the slot. */
  name: VoiceLine;
  personality: BirdPersonality;
  /** Only this seeded subset obeys a directive's mass "roost_perch", so night skies stay alive. */
  roostEligible: boolean;
  /** Hero-call priority layer (HERO_* modes): while heroTimer > 0 nothing else may override it. */
  heroMode: number;
  heroTimer: number;
  /** Gather: formation slot index; soar: orbit lane; race: racer index. */
  heroSlot: number;
  heroPhase: number;
  /** Metres from the assigned formation slot, refreshed each frame for gather birds. */
  slotError: number;
  raceSpeed: number;
  /** Moment-to-moment reaction layer (REACT_* kinds) for birds not under a hero call. */
  reaction: number;
  reactionTimer: number;
  reactionCooldown: number;
  reactionPartner: WildBird | null;
  reactionX: number;
  reactionY: number;
  reactionZ: number;
  /** Seconds the hero has flown steadily close by, for tag-along. */
  nearHeroTime: number;
  barkCooldown: number;
  /** A bark waiting until this bird is on screen (expires after pendingBarkTime seconds). */
  pendingBark: BarkTrigger | null;
  pendingBarkTime: number;
  pendingBarkPriority: boolean;
  pendingBarkFeed: boolean;
};

type SpeechBubble = {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  bird: WildBird | null;
  active: boolean;
  age: number;
  duration: number;
  /** Replies and "…" thinking bubbles are larger, longer-lived and visible from further. */
  reply: boolean;
  thinking: boolean;
  /** Seconds a reply may wait (faded in, not ageing) for a far speaker to fly into view. */
  hold: number;
  /** Damped offset from the camera, so the label glides instead of copying every twitch of its bird. */
  offset: THREE.Vector3;
  /** Rate of change of `offset`, so a steadily moving bird is followed with no lag. */
  drift: THREE.Vector3;
};

type RaceState = {
  active: boolean;
  finished: boolean;
  x: number;
  y: number;
  z: number;
  label: string | null;
  timeLeft: number;
  celebrateLeft: number;
  winnerName: string | null;
  racers: number;
};

type ThermalState = {
  active: boolean;
  x: number;
  z: number;
  baseY: number;
  timeLeft: number;
  age: number;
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
    resting: boolean,
    playerSpecies: BirdId,
  ) => void;
  /** With `heroReply`, a named bird of `heroReplySpeaker` flies up and speaks the reply. */
  applyDirective: (
    directive: WildlifeDirective,
    playerPos: THREE.Vector3,
    locale: Locale,
    heroReply?: boolean,
  ) => NpcSpeaker | null;
  /** `quiet` (a message's courtesy gather) skips the empty-press line and the answer bark. */
  emitHeroCall: (
    callType: BirdCallType,
    playerPos: THREE.Vector3,
    playerSpecies: BirdId,
    locale: Locale,
    quiet?: boolean,
  ) => number;
  /** Upward speed bonus (m/s) for the hero inside a Soar-call thermal; 0 when there is none. */
  getHeroLift: (playerPos: THREE.Vector3) => number;
  showThinking: (target: BirdId | "all", playerPos: THREE.Vector3) => void;
  setAmbience: (night: boolean, wet: boolean) => void;
  getDebugState: (playerPos: THREE.Vector3) => NpcDebugState;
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

// Hero-call priority modes. Each maps to the closest existing BirdBehavior for display.
const HERO_NONE = 0;
const HERO_GATHER = 1;
const HERO_SOAR = 2;
const HERO_SHARE = 3;
const HERO_SHARE_LOOP = 4;
const HERO_RACE = 5;
const HERO_ROOST = 6;
const HERO_ESCORT = 7;
const HERO_MODE_BEHAVIOR: BirdBehavior[] = [
  "flock_player", "flock_player", "soar_thermal", "share_trade", "share_trade", "aerial_play", "roost_perch", "flock_player",
];
const HERO_MODE_CALL: BirdCallType[] = ["gather", "gather", "soar", "share", "share", "play", "roost", "gather"];

// Moment-to-moment reactions and little ambient vignettes, layered under hero calls.
const REACT_NONE = 0;
const REACT_TAG = 1;
const REACT_CHASE = 2;
const REACT_MOB = 3;
const REACT_FLEE = 4;
const REACT_PURSUE = 5;
const REACT_LOOP = 6;
const REACT_PAIR_LEAD = 7;
const REACT_PAIR_WING = 8;
const REACTION_BEHAVIOR: BirdBehavior[] = [
  "flock_player", "flock_player", "aerial_play", "aerial_play", "aerial_play", "aerial_play", "aerial_play", "migrate_stream", "migrate_stream",
];

/** Hero calls reach birds this close (metres); Gather/Play pull from further if too few answer. */
const CALL_RADIUS = 340;
const FAR_CALL_RADIUS = 900;
const GATHER_SECONDS = 25;
const GATHER_MAX_BIRDS = 9;
/** Formation birds may exceed their species range to hold a boosting, diving hero (~54 + 12). */
const FORMATION_MAX_SPEED = 80;
/** Catch-up ceiling for birds summoned from far away. */
const SUMMON_MAX_SPEED = 92;
const RACE_WIN_RADIUS = 60;
const RACE_SECONDS = 75;
const RACE_CELEBRATE_SECONDS = 5;
const RACE_MAX_RACERS = 6;
// Racers fly between a hair under the hero's cruise and a bit under full boost, so a boosting hero
// on a good line wins and a dawdling one loses.
const RACE_SPEED_MIN = CRUISE_SPEED * 0.95;
const RACE_SPEED_MAX = BOOST_SPEED * 0.9;
const THERMAL_SECONDS = 25;
const THERMAL_RADIUS = 90;
const THERMAL_CORE_LIFT = 5.5;
const THERMAL_HEIGHT = 420;
const ROOST_HERO_SECONDS = 20;
/** Speech bubbles: global pacing so chatter stays charming, not spammy. */
const BARK_RANGE = 160;
const BARK_GAP_SECONDS = 3.6;
const BARK_BIRD_COOLDOWN = 20;
const MAX_BARK_BUBBLES = 2;
const BUBBLE_W = 512;
const BUBBLE_H = 208;
const CURIOUS_SPECIES = new Set<BirdId>(["crow", "tiya", "doel", "shalik"]);

const PERSONALITY_TAG_CHANCE: Record<BirdPersonality, number> = {
  cheeky: 0.45, grumpy: 0.12, shy: 0.1, showoff: 0.7, sleepy: 0.18, gossip: 0.5,
};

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
  let autonomousCallCooldown = 7;
  const eventQueue: FlockFeedEvent[] = [];

  // Hero-call, race, thermal and chatter state (all reused; nothing here allocates per frame).
  let lastHeroCall: BirdCallType | null = null;
  let lastPlayerYaw = 0;
  let ambienceNight = false;
  let ambienceWet = false;
  let tagAlongCount = 0;
  let mobCount = 0;
  let flushCooldown = 0;
  let idleBarkTimer = 10;
  let vignetteTimer = 24;
  let globalBarkCooldown = 0;
  let lastBark: NpcDebugState["lastBark"] = null;
  let lastReply: { name: string; species: BirdId; text: string } | null = null;
  let replySpeaker: WildBird | null = null;
  let thinkingBird: WildBird | null = null;
  const pendingShare: { bird: WildBird | null; timer: number; closeTime: number; responders: number; locale: Locale } = {
    bird: null, timer: 0, closeTime: 0, responders: 0, locale: "en",
  };
  const queuedBark: { bird: WildBird | null; trigger: BarkTrigger; delay: number; partner: WildBird | null } = {
    bird: null, trigger: "idle", delay: 0, partner: null,
  };
  const lastCameraPos = new THREE.Vector3();
  const race: RaceState = {
    active: false, finished: false, x: 0, y: 0, z: 0, label: null, timeLeft: 0, celebrateLeft: 0, winnerName: null, racers: 0,
  };
  const thermal: ThermalState = { active: false, x: 0, z: 0, baseY: 0, timeLeft: 0, age: 0 };
  const landmarkSites = DHAKA_LANDMARKS.map((landmark) => {
    const world = coordinatesToWorld(landmark.lat, landmark.lon);
    return { label: landmark.label, x: world.x, z: world.y, altitude: landmark.altitude };
  });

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

  // Speech bubbles ("barks" and replies): a small pool of canvas sprites, painted only on assignment.
  const bubbles: SpeechBubble[] = Array.from({ length: 4 }, () => {
    const canvas = document.createElement("canvas");
    canvas.width = BUBBLE_W;
    canvas.height = BUBBLE_H;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
      fog: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.center.set(0.5, 0);
    sprite.visible = false;
    sprite.renderOrder = 12;
    root.add(sprite);
    return { sprite, material, canvas, texture, bird: null, active: false, age: 0, duration: 3, reply: false, thinking: false, hold: 0, offset: new THREE.Vector3(), drift: new THREE.Vector3() };
  });

  const bubbleFont = (locale: Locale, weight: number, size: number) => {
    const styles = typeof document !== "undefined" ? getComputedStyle(document.body) : null;
    const family = locale === "bn"
      ? `${styles?.getPropertyValue("--font-bangla").trim() || "sans-serif"}, sans-serif`
      : `${styles?.getPropertyValue("--font-latin-display").trim() || "sans-serif"}, system-ui, sans-serif`;
    return `${weight} ${size}px ${family}`;
  };

  // Word-wraps into at most maxLines rows, ending with an ellipsis if the text is cut short.
  const wrapText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] => {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";
    let cut = false;
    for (let w = 0; w < words.length; w++) {
      const next = current ? `${current} ${words[w]}` : words[w];
      if (ctx.measureText(next).width <= maxWidth || !current) {
        current = next;
        continue;
      }
      lines.push(current);
      current = words[w];
      if (lines.length === maxLines) {
        cut = true;
        current = "";
        break;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    if (lines.length === 0) return [""];
    let last = lines[lines.length - 1];
    if (cut || ctx.measureText(last).width > maxWidth) {
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
      lines[lines.length - 1] = `${last.trimEnd()}…`;
    }
    return lines;
  };

  const paintBubble = (bubble: SpeechBubble, title: string, text: string, locale: Locale) => {
    const ctx = bubble.canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, BUBBLE_W, BUBBLE_H);
    const pad = 22;
    const titleSize = locale === "bn" ? 21 : 19;
    const textSize = bubble.reply ? (locale === "bn" ? 27 : 25) : (locale === "bn" ? 30 : 28);
    const lineH = textSize * 1.28;
    const tail = 16;
    ctx.font = bubbleFont(locale, 500, textSize);
    const lines = bubble.thinking ? ["…"] : wrapText(ctx, text, BUBBLE_W - pad * 2 - 8, bubble.reply ? 3 : 2);
    let widest = 0;
    for (const line of lines) widest = Math.max(widest, ctx.measureText(line).width);
    ctx.font = bubbleFont(locale, 700, titleSize);
    widest = Math.max(widest, ctx.measureText(title).width);
    const boxW = clamp(widest + pad * 2, 132, BUBBLE_W - 4);
    const boxH = pad * 0.8 + titleSize + 6 + lines.length * lineH + pad * 0.6;
    const boxX = (BUBBLE_W - boxW) / 2;
    const boxY = BUBBLE_H - tail - boxH;

    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(boxX, boxY, boxW, boxH, 22);
    else ctx.rect(boxX, boxY, boxW, boxH);
    ctx.moveTo(BUBBLE_W / 2 - 12, boxY + boxH);
    ctx.lineTo(BUBBLE_W / 2, BUBBLE_H - 2);
    ctx.lineTo(BUBBLE_W / 2 + 12, boxY + boxH);
    ctx.fillStyle = "rgba(38, 31, 28, 0.86)";
    ctx.fill();
    ctx.strokeStyle = bubble.reply ? "rgba(242, 196, 109, 0.75)" : "rgba(169, 211, 203, 0.58)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#f2c46d";
    ctx.font = bubbleFont(locale, 700, titleSize);
    ctx.fillText(locale === "bn" ? title : title.toUpperCase(), boxX + pad, boxY + pad * 0.8);
    ctx.fillStyle = "#fbf5e8";
    ctx.font = bubbleFont(locale, 500, textSize);
    for (let l = 0; l < lines.length; l++) {
      ctx.fillText(lines[l], boxX + pad, boxY + pad * 0.8 + titleSize + 6 + l * lineH);
    }
    bubble.texture.needsUpdate = true;
  };

  // Race beacon: a tall soft column plus a pulsing ring marking the finish radius.
  const beaconGroup = new THREE.Group();
  beaconGroup.name = "WildRaceBeacon";
  beaconGroup.visible = false;
  const beaconOuterGeom = new THREE.CylinderGeometry(9, 12, 260, 20, 1, true);
  const beaconCoreGeom = new THREE.CylinderGeometry(2.2, 3.2, 260, 12, 1, true);
  const beaconOuterMat = new THREE.MeshBasicMaterial({
    color: CALL_COLORS.play, transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false, fog: false,
  });
  const beaconCoreMat = new THREE.MeshBasicMaterial({
    color: CALL_COLORS.play, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false, fog: false,
  });
  const beaconRingMat = new THREE.MeshBasicMaterial({
    color: CALL_COLORS.play, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, fog: false,
  });
  const beaconOuter = new THREE.Mesh(beaconOuterGeom, beaconOuterMat);
  beaconOuter.position.y = 130;
  const beaconCore = new THREE.Mesh(beaconCoreGeom, beaconCoreMat);
  beaconCore.position.y = 130;
  const beaconRing = new THREE.Mesh(ringGeom, beaconRingMat);
  beaconGroup.add(beaconOuter, beaconCore, beaconRing);
  root.add(beaconGroup);

  // Soar-call thermal: a faint column and a few rising rings (rings hidden under reduced motion).
  const thermalGroup = new THREE.Group();
  thermalGroup.name = "WildHeroThermal";
  thermalGroup.visible = false;
  const thermalColumnGeom = new THREE.CylinderGeometry(THERMAL_RADIUS * 0.55, THERMAL_RADIUS * 0.85, THERMAL_HEIGHT, 24, 1, true);
  const thermalColumnMat = new THREE.MeshBasicMaterial({
    color: CALL_COLORS.soar, transparent: true, opacity: 0.06, side: THREE.DoubleSide, depthWrite: false,
  });
  const thermalColumn = new THREE.Mesh(thermalColumnGeom, thermalColumnMat);
  thermalColumn.position.y = THERMAL_HEIGHT / 2;
  thermalGroup.add(thermalColumn);
  const thermalRingMats: THREE.MeshBasicMaterial[] = [];
  const thermalRings: THREE.Mesh[] = [];
  for (let r = 0; r < 4; r++) {
    const mat = new THREE.MeshBasicMaterial({
      color: CALL_COLORS.soar, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeom, mat);
    thermalRingMats.push(mat);
    thermalRings.push(ring);
    thermalGroup.add(ring);
  }
  root.add(thermalGroup);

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
  const speciesSeen: Partial<Record<BirdId, number>> = {};
  for (let i = 0; i < maxBirds; i++) {
    const birdId = speciesForSlot(i);
    const ecology = SPECIES_ECOLOGY[birdId];
    const speciesIndex = speciesSeen[birdId] ?? 0;
    speciesSeen[birdId] = speciesIndex + 1;
    const nicknames = BIRD_NICKNAMES[birdId];
    const personality = BIRD_PERSONALITIES[Math.floor(seededUnit((i + 1) * 41.37) * BIRD_PERSONALITIES.length)];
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
      // Repeats past the list get a numeral so two birds in one sky never share a name.
      name: speciesIndex < nicknames.length
        ? nicknames[speciesIndex % nicknames.length]
        : [
            `${nicknames[speciesIndex % nicknames.length][0]} ${Math.floor(speciesIndex / nicknames.length) + 1}`,
            `${nicknames[speciesIndex % nicknames.length][1]} ${["১", "২", "৩", "৪", "৫", "৬"][Math.floor(speciesIndex / nicknames.length)] ?? ""}`.trimEnd(),
          ],
      personality,
      roostEligible: speciesIndex % 3 === 0,
      heroMode: HERO_NONE,
      heroTimer: 0,
      heroSlot: -1,
      heroPhase: 0,
      slotError: 0,
      raceSpeed: RACE_SPEED_MIN + seededUnit((i + 1) * 9.71) * (RACE_SPEED_MAX - RACE_SPEED_MIN)
        * (personality === "showoff" ? 1.04 : personality === "sleepy" ? 0.9 : 1),
      reaction: REACT_NONE,
      reactionTimer: 0,
      reactionCooldown: 4 + (i % 5) * 2,
      reactionPartner: null,
      reactionX: 0,
      reactionY: 0,
      reactionZ: 0,
      nearHeroTime: 0,
      barkCooldown: 6 + (i % 4) * 3,
      pendingBark: null,
      pendingBarkTime: 0,
      pendingBarkPriority: false,
      pendingBarkFeed: false,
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
    centerX = bird.position.x,
    centerZ = bird.position.z,
    maxDist = 175,
    avoid: THREE.Vector3 | null = null,
  ): THREE.Vector3 | null => {
    const x = centerX;
    const z = centerZ;
    // Never pick the very spot the (perched) hero sits on.
    const nearAvoid = (px: number, pz: number) => avoid !== null && Math.hypot(px - avoid.x, pz - avoid.z) < 3;
    let bestDist = maxDist;
    let bestPerch: Perch | null = null;
    for (const perch of perches) {
      const d = Math.hypot(perch.position.x - x, perch.position.z - z);
      if (d >= bestDist) continue;
      if (nearAvoid(perch.position.x, perch.position.z)) continue;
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
        if (nearAvoid(px, pz)) continue;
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

  const birdName = (bird: WildBird, locale: Locale) => (locale === "bn" ? bird.name[1] : bird.name[0]);
  const speciesLabel = (bird: WildBird, locale: Locale) => STRINGS[locale][birdById(bird.birdId).name];
  const placeLabel = (label: string | null, locale: Locale) => (label
    ? placeName(locale, label)
    : locale === "bn" ? "আলোর মিনার" : "the beacon");

  // Hero-call frame of reference, written once per update so helpers need no per-frame closures.
  let hFwdX = 0;
  let hFwdZ = -1;
  let hRightX = 1;
  let hRightZ = 0;
  let vignetteLeft = 0;
  let raceEverStarted = false;
  const raceTarget = new THREE.Vector3();
  const callCandidates: WildBird[] = [];

  const endReaction = (bird: WildBird, cooldown = 18) => {
    if (bird.reaction === REACT_NONE) return;
    bird.reaction = REACT_NONE;
    bird.reactionTimer = 0;
    bird.reactionPartner = null;
    bird.reactionCooldown = Math.max(bird.reactionCooldown, cooldown);
  };

  const releaseHero = (bird: WildBird) => {
    bird.heroMode = HERO_NONE;
    bird.heroTimer = 0;
    bird.heroSlot = -1;
    bird.slotError = 0;
    bird.overrideBehavior = null;
    bird.overrideTimer = 0;
    bird.reactionCooldown = Math.max(bird.reactionCooldown, 14);
  };

  const assignHero = (bird: WildBird, mode: number, seconds: number, slot = -1) => {
    endReaction(bird, 10);
    bird.heroMode = mode;
    bird.heroTimer = seconds;
    bird.heroSlot = slot;
    bird.heroPhase = 0;
    bird.slotError = 0;
    bird.startleTimer = 0;
    bird.thermalRest = 0;
    bird.overrideBehavior = null;
    bird.overrideTimer = 0;
    bird.energy = Math.max(bird.energy, 40);
    if (mode === HERO_ROOST) {
      bird.perchCooldown = 0;
      if (!bird.perched) bird.perchPoint = null;
    } else if (bird.perched) {
      bird.perched = false;
      bird.perchPoint = null;
      bird.perchCooldown = 6;
      bird.position.y += 2.2;
      bird.verticalSpeed = 8;
    }
  };

  // ---- Speech bubbles -------------------------------------------------------------------
  const BUBBLE_FOLLOW_TAU = 0.22;
  const bubbleTarget = new THREE.Vector3();
  const bubbleError = new THREE.Vector3();
  const hideBubble = (bubble: SpeechBubble) => {
    bubble.active = false;
    bubble.bird = null;
    bubble.thinking = false;
    bubble.sprite.visible = false;
    bubble.material.opacity = 0;
  };

  const countBarkBubbles = () => {
    let n = 0;
    for (const bubble of bubbles) if (bubble.active && !bubble.reply) n++;
    return n;
  };

  /** evict: 0 = only a free bubble, 1 = may replace the oldest bark, 2 = may replace anything. */
  const acquireBubble = (bird: WildBird, evict: 0 | 1 | 2): SpeechBubble | null => {
    for (const bubble of bubbles) if (bubble.active && bubble.bird === bird) return bubble;
    let oldest: SpeechBubble | null = null;
    for (const bubble of bubbles) {
      if (!bubble.active) return bubble;
      if (evict === 0 || (evict === 1 && bubble.reply)) continue;
      if (!oldest || bubble.age > oldest.age) oldest = bubble;
    }
    return oldest;
  };

  // Approximate chase-camera frustum test (no camera object here): the chase and bird's-eye
  // cameras look along the hero's heading, pitched ~8.5 deg down, with a vertical half-FOV of
  // ~27.5 deg (tan 0.52) and, at 16:9, a horizontal half-FOV of ~43 deg (tan 0.93).
  const inCameraView = (x: number, y: number, z: number, margin: number): boolean => {
    const rx = x - lastCameraPos.x;
    const rz = z - lastCameraPos.z;
    const depth = rx * hFwdX + rz * hFwdZ;
    if (depth < 1) return false;
    const lateral = rx * hRightX + rz * hRightZ;
    if (Math.abs(lateral) > 0.93 * depth * margin) return false;
    const vertical = y - lastCameraPos.y + 0.15 * depth;
    return Math.abs(vertical) < 0.52 * depth * margin;
  };

  const deferBark = (bird: WildBird, trigger: BarkTrigger, priority: boolean, feed: boolean, seconds: number) => {
    bird.pendingBark = trigger;
    bird.pendingBarkTime = seconds;
    bird.pendingBarkPriority = priority;
    bird.pendingBarkFeed = feed;
  };

  const oldestBarkBubble = (bird: WildBird): SpeechBubble | null => {
    let oldest: SpeechBubble | null = null;
    for (const bubble of bubbles) {
      if (!bubble.active || bubble.reply) continue;
      if (bubble.bird === bird) return bubble;
      if (!oldest || bubble.age > oldest.age) oldest = bubble;
    }
    return oldest;
  };

  /** A short in-character line over a bird, paced globally; `feed` also records it in the flock feed. */
  const tryBark = (
    bird: WildBird,
    trigger: BarkTrigger,
    priority = false,
    feed = false,
    partner: WildBird | null = null,
    place: string | null = null,
    callType?: BirdCallType,
  ): boolean => {
    if (!enabled || disposed) return false;
    const locale = currentLocale;
    if (bird.position.distanceTo(lastCameraPos) >= BARK_RANGE) return false;
    // Never spend the bubble budget on a bird the player can't see.
    if (!inCameraView(bird.position.x, bird.position.y + 2, bird.position.z, 0.85)) return false;
    const atCap = countBarkBubbles() >= MAX_BARK_BUBBLES;
    if (!priority && (globalBarkCooldown > 0 || bird.barkCooldown > 0 || atCap)) return false;
    // Priority barks skip the pacing but still never put up more than two bark bubbles:
    // at the cap they take over the oldest bark instead of a free slot.
    const bubble = atCap ? oldestBarkBubble(bird) : acquireBubble(bird, priority ? 1 : 0);
    if (!bubble) return false;
    const line = pickBarkLine(trigger, bird.personality, Math.random());
    let text = locale === "bn" ? line[1] : line[0];
    if (partner) text = text.replace("{name}", birdName(partner, locale));
    text = text.replace("{place}", placeLabel(place, locale));
    bubble.bird = bird;
    bubble.active = true;
    bubble.age = 0;
    bubble.duration = 3.2;
    bubble.hold = 0;
    bubble.reply = false;
    bubble.thinking = false;
    paintBubble(bubble, birdName(bird, locale), text, locale);
    globalBarkCooldown = BARK_GAP_SECONDS;
    bird.barkCooldown = BARK_BIRD_COOLDOWN;
    lastBark = { name: birdName(bird, locale), species: bird.birdId, text };
    // Notable barks also go to the feed, but only when they were actually shown.
    if (feed) {
      pushEvent("npc_call", "flock", `${birdName(bird, locale)} · ${speciesLabel(bird, locale)}`, text, callType);
    }
    return true;
  };

  /** Bark now if the bird is on screen, else as soon as it flies into view (within `seconds`). */
  const barkSoon = (bird: WildBird, trigger: BarkTrigger, priority: boolean, feed: boolean, seconds: number) => {
    if (!tryBark(bird, trigger, priority, feed, null, race.label)) deferBark(bird, trigger, priority, feed, seconds);
  };

  const queueBark = (bird: WildBird | null, trigger: BarkTrigger, delay: number, partner: WildBird | null = null) => {
    queuedBark.bird = bird;
    queuedBark.trigger = trigger;
    queuedBark.delay = delay;
    queuedBark.partner = partner;
  };

  // The bird most likely to answer a message: nearest of the asked species, else nearest of any.
  const pickSpeaker = (target: BirdId | "all", playerPos: THREE.Vector3): WildBird | null => {
    const count = activeBirdCount();
    let best: WildBird | null = null;
    let bestDist = Infinity;
    let any: WildBird | null = null;
    let anyDist = Infinity;
    for (let i = 0; i < count && i < birds.length; i++) {
      const bird = birds[i];
      if (race.active && bird.heroMode === HERO_RACE) continue;
      const d = bird.position.distanceToSquared(playerPos);
      if (d < anyDist) {
        anyDist = d;
        any = bird;
      }
      if (target !== "all" && bird.birdId === target && d < bestDist) {
        bestDist = d;
        best = bird;
      }
    }
    return best ?? any;
  };

  const showThinking = (target: BirdId | "all", playerPos: THREE.Vector3) => {
    if (!enabled) return;
    const bird = pickSpeaker(target, playerPos);
    if (!bird) return;
    // Bring the likely speaker up in front of the hero while it "thinks", so the "…" is seen.
    if (bird.heroMode === HERO_GATHER) bird.heroTimer = Math.max(bird.heroTimer, 12);
    else if (bird.heroMode !== HERO_RACE) assignHero(bird, HERO_ESCORT, 12);
    thinkingBird = bird;
    const bubble = acquireBubble(bird, 2);
    if (!bubble) return;
    bubble.bird = bird;
    bubble.active = true;
    bubble.age = 0;
    bubble.duration = 12;
    bubble.hold = 0;
    bubble.reply = true;
    bubble.thinking = true;
    paintBubble(bubble, birdName(bird, currentLocale), "…", currentLocale);
  };

  const speakReply = (bird: WildBird, text: string, locale: Locale, playerPos: THREE.Vector3): NpcSpeaker => {
    for (const bubble of bubbles) if (bubble.active && bubble.thinking) hideBubble(bubble);
    const bubble = acquireBubble(bird, 2);
    const title = `${birdName(bird, locale)} · ${speciesLabel(bird, locale)}`;
    if (bubble) {
      bubble.bird = bird;
      bubble.active = true;
      bubble.age = 0;
      bubble.duration = 9.5;
      bubble.hold = 10;
      bubble.reply = true;
      bubble.thinking = false;
      paintBubble(bubble, title, text, locale);
    }
    bird.barkCooldown = BARK_BIRD_COOLDOWN;
    lastReply = { name: birdName(bird, locale), species: bird.birdId, text };
    replySpeaker = bird;
    spawnCallRing(bird.position, "gather", 30);
    onBirdCall(bird.birdId, false, clamp(bird.position.distanceTo(playerPos) / 360, 0.1, 0.85));
    pushEvent("flock", "flock", title, text);
    return { name: birdName(bird, locale), birdId: bird.birdId, text };
  };

  // ---- Race ------------------------------------------------------------------------------
  const endRace = () => {
    race.active = false;
    race.finished = false;
    beaconGroup.visible = false;
    for (const bird of birds) if (bird.heroMode === HERO_RACE) releaseHero(bird);
  };

  const finishRace = (winner: WildBird | null) => {
    if (!race.active || race.finished) return;
    race.finished = true;
    race.celebrateLeft = RACE_CELEBRATE_SECONDS;
    const locale = currentLocale;
    const place = placeLabel(race.label, locale);
    raceTarget.set(race.x, race.y, race.z);
    // The first finish ring grows exactly to the win circle the beacon ring marks.
    spawnCallRing(raceTarget, "play", RACE_WIN_RADIUS - 2.5);
    raceTarget.y += 14;
    spawnCallRing(raceTarget, "play", 60);
    raceTarget.y -= 24;
    spawnCallRing(raceTarget, "gather", 130);
    let lead: WildBird | null = null;
    let second: WildBird | null = null;
    for (const bird of birds) {
      if (bird.heroMode !== HERO_RACE) continue;
      bird.heroTimer = RACE_CELEBRATE_SECONDS + 0.5;
      bird.heroPhase = Math.atan2(bird.position.z - race.z, bird.position.x - race.x);
      if (bird === winner) continue;
      if (!lead) lead = bird;
      else if (!second) second = bird;
    }
    if (winner === null) {
      heroBag.shinies = Math.min(20, heroBag.shinies + 1);
      race.winnerName = "hero";
      pushEvent(
        "economy",
        "hero",
        locale === "bn" ? "পাল্লায় জয়!" : "Race won!",
        locale === "bn"
          ? `${place}-এর পাল্লায় তুমি জিতেছ! +১ চকচকে জিনিস`
          : `You won the race to ${place}! +1 shiny`,
        "play",
      );
      if (lead) {
        barkSoon(lead, "heroWin", true, false, 4);
        onBirdCall(lead.birdId, false, 0.4);
      }
      if (second) queueBark(second, "raceLose", 1.8);
    } else {
      race.winnerName = birdName(winner, "en");
      const species = speciesLabel(winner, locale);
      pushEvent(
        "flock",
        "flock",
        `${birdName(winner, locale)} · ${species}`,
        locale === "bn"
          ? `${species} ${birdName(winner, locale)} তোমাকে হারিয়ে আগে ${place}-এ পৌঁছে গেল`
          : `${species} ${birdName(winner, locale)} beat you to ${place}`,
        "play",
      );
      barkSoon(winner, "raceWin", true, false, 4);
      onBirdCall(winner.birdId, false, 0.5);
    }
  };

  const cancelRace = () => {
    const locale = currentLocale;
    const place = placeLabel(race.label, locale);
    pushEvent(
      "flock",
      "flock",
      locale === "bn" ? "পাল্লা থেমে গেল" : "Race called off",
      locale === "bn"
        ? `সময়মতো কেউ ${place}-এ পৌঁছাল না, সবাই যে যার পথে।`
        : `Nobody reached ${place} in time — the racers drift off.`,
      "play",
    );
    endRace();
  };

  const pickRaceTarget = (playerPos: THREE.Vector3) => {
    let bestScore = Infinity;
    let bestIndex = -1;
    for (let s = 0; s < landmarkSites.length; s++) {
      const site = landmarkSites[s];
      const dx = site.x - playerPos.x;
      const dz = site.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 500 || dist > 1600) continue;
      const ahead = (dx * hFwdX + dz * hFwdZ) / dist;
      if (ahead < 0.35) continue;
      const score = dist * (1.6 - ahead);
      if (score < bestScore) {
        bestScore = score;
        bestIndex = s;
      }
    }
    if (bestIndex >= 0) {
      const site = landmarkSites[bestIndex];
      race.x = site.x;
      race.z = site.z;
      race.y = Math.max(45, site.altitude + 20);
      race.label = site.label;
    } else {
      race.x = playerPos.x + hFwdX * 900;
      race.z = playerPos.z + hFwdZ * 900;
      race.y = clamp(playerPos.y, 50, 160);
      race.label = null;
    }
  };

  // ---- Share -----------------------------------------------------------------------------
  // Hero `share` drops a resource to nearby birds & earns reciprocal goodwill/gifts, once the
  // nearest responder has flown its little loop round the hero.
  const applyShareGift = (locale: Locale, responders: number, sharer: WildBird | null, playerPos: THREE.Vector3) => {
    if (sharer) {
      spawnCallRing(sharer.position, "share", 34);
      onBirdCall(sharer.birdId, false, clamp(sharer.position.distanceTo(playerPos) / 360, 0.1, 0.8));
    }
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
  };

  const flushPendingShare = (playerPos: THREE.Vector3) => {
    if (!pendingShare.bird) return;
    const sharer = pendingShare.bird;
    pendingShare.bird = null;
    applyShareGift(pendingShare.locale, pendingShare.responders, sharer, playerPos);
    if (sharer.heroMode === HERO_SHARE_LOOP) {
      // Stay alongside a moment after the gift, then peel off.
      sharer.heroMode = HERO_ESCORT;
      sharer.heroTimer = 3;
    }
  };

  // ---- Thermal ---------------------------------------------------------------------------
  const endThermal = () => {
    thermal.active = false;
    thermalGroup.visible = false;
    for (const bird of birds) if (bird.heroMode === HERO_SOAR) releaseHero(bird);
  };

  const getHeroLift = (playerPos: THREE.Vector3): number => {
    if (!thermal.active || !enabled) return 0;
    const r = Math.hypot(playerPos.x - thermal.x, playerPos.z - thermal.z);
    if (r >= THERMAL_RADIUS) return 0;
    const radial = 1 - (r / THERMAL_RADIUS) * (r / THERMAL_RADIUS);
    const envelope = Math.min(1, thermal.age / 1.5) * Math.min(1, thermal.timeLeft / 3);
    const top = thermal.baseY + THERMAL_HEIGHT;
    const heightFade = 1 - THREE.MathUtils.smoothstep(playerPos.y, top - 60, top + 40);
    return THERMAL_CORE_LIFT * radial * envelope * heightFade;
  };

  const resetHeroState = () => {
    for (const bird of birds) {
      if (bird.heroMode !== HERO_NONE) releaseHero(bird);
      endReaction(bird, 0);
      bird.pendingBark = null;
    }
    replySpeaker = null;
    thinkingBird = null;
    race.active = false;
    race.finished = false;
    beaconGroup.visible = false;
    thermal.active = false;
    thermalGroup.visible = false;
    pendingShare.bird = null;
    queuedBark.bird = null;
    vignetteLeft = 0;
    for (const bubble of bubbles) hideBubble(bubble);
  };

  const reseedAround = (pos: THREE.Vector3, yaw: number) => {
    initializedAroundPlayer = true;
    resetHeroState();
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

  const applyDirective = (
    directive: WildlifeDirective,
    playerPos: THREE.Vector3,
    locale: Locale,
    heroReply = false,
  ): NpcSpeaker | null => {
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
        .filter((b) => b.birdId === plan.initiator && b.heroMode === HERO_NONE)
        .sort((a, b) => a.position.distanceTo(playerPos) - b.position.distanceTo(playerPos))[0];

      if (initiatorBird) {
        const dist01 = clamp(initiatorBird.position.distanceTo(playerPos) / 480, 0.1, 0.9);
        spawnCallRing(initiatorBird.position, plan.callType, 58);
        onBirdCall(initiatorBird.birdId, false, dist01);
      }

      // A roost the hero asked for by message applies to everyone; the director's own (night,
      // storm) roost only to each species' seeded subset, so the sky never falls asleep at once.
      const roostPlan = plan.activity === "roost_perch";
      const participantSet = new Set(plan.participants);
      let echoed = 0;
      for (let i = 0; i < count && i < birds.length; i++) {
        const b = birds[i];
        if (!participantSet.has(b.birdId)) continue;
        // Hero calls outrank the director.
        if (b.heroMode !== HERO_NONE) continue;
        if (roostPlan && !heroReply && !b.roostEligible) continue;
        b.overrideBehavior = plan.activity;
        b.overrideTimer = 18;
        if (!roostPlan) b.perched = false;
        if (b !== initiatorBird && echoed < 2 && b.position.distanceTo(playerPos) < 340) {
          echoed++;
          spawnCallRing(b.position, plan.callType, 34);
        }
      }
    }

    if (!heroReply || !enabled) return null;
    const text = (locale === "bn" ? directive.heroReplyBn : directive.heroReplyEn)?.trim();
    if (!text) return null;
    const target = directive.heroReplySpeaker ?? directive.groupPlan?.initiator ?? "all";
    // The bird already "thinking" in front of the hero answers if it is the right species.
    const thinker = thinkingBird;
    thinkingBird = null;
    const speaker = thinker && thinker.slot < activeBirdCount() && (target === "all" || thinker.birdId === target)
      ? thinker
      : pickSpeaker(target, playerPos);
    if (thinker && thinker !== speaker && thinker.heroMode === HERO_ESCORT) releaseHero(thinker);
    if (!speaker) return null;
    // A bird already in the hero's V keeps its slot; anyone else flies up alongside to talk.
    if (speaker.heroMode === HERO_GATHER) speaker.heroTimer = Math.max(speaker.heroTimer, 10);
    else assignHero(speaker, HERO_ESCORT, 10);
    return speakReply(speaker, text, locale, playerPos);
  };

  // Nearest-first candidates within a radius, into a reused array (sorting is fine at call time).
  const collectCandidates = (playerPos: THREE.Vector3, radius: number): WildBird[] => {
    callCandidates.length = 0;
    const count = activeBirdCount();
    for (let i = 0; i < count && i < birds.length; i++) {
      const bird = birds[i];
      if (race.active && bird.heroMode === HERO_RACE) continue;
      if (bird.heroMode === HERO_ESCORT) continue;
      if (bird.position.distanceTo(playerPos) <= radius) callCandidates.push(bird);
    }
    callCandidates.sort((a, b) => a.position.distanceToSquared(playerPos) - b.position.distanceToSquared(playerPos));
    return callCandidates;
  };

  const emitHeroCall = (
    callType: BirdCallType,
    playerPos: THREE.Vector3,
    playerSpecies: BirdId,
    locale: Locale,
    quiet = false,
  ): number => {
    if (!enabled) return 0;
    spawnCallRing(playerPos, callType, 70);
    onBirdCall(playerSpecies, true, 0.08);
    hFwdX = -Math.sin(lastPlayerYaw);
    hFwdZ = -Math.cos(lastPlayerYaw);
    hRightX = Math.cos(lastPlayerYaw);
    hRightZ = -Math.sin(lastPlayerYaw);

    let responders = 0;
    let answerer: WildBird | null = null;

    if (callType === "gather") {
      for (const bird of birds) if (bird.heroMode === HERO_GATHER) releaseHero(bird);
      let list = collectCandidates(playerPos, CALL_RADIUS);
      let n = Math.min(list.length, GATHER_MAX_BIRDS);
      if (n < 4) {
        // Too few in earshot: the nearest handful from further out fly in fast.
        list = collectCandidates(playerPos, FAR_CALL_RADIUS);
        n = Math.min(list.length, Math.max(n, 5));
      }
      for (let k = 0; k < n; k++) {
        const bird = list[k];
        const dist = bird.position.distanceTo(playerPos);
        assignHero(bird, HERO_GATHER, GATHER_SECONDS + Math.max(0, dist - CALL_RADIUS) / 45, k);
      }
      responders = n;
      answerer = n > 0 ? list[0] : null;
    } else if (callType === "soar") {
      for (const bird of birds) if (bird.heroMode === HERO_SOAR) releaseHero(bird);
      thermal.active = true;
      thermal.x = playerPos.x;
      thermal.z = playerPos.z;
      thermal.baseY = Math.max(0, playerPos.y - 180);
      thermal.timeLeft = THERMAL_SECONDS;
      thermal.age = 0;
      thermalGroup.visible = true;
      const list = collectCandidates(playerPos, CALL_RADIUS);
      // Natural soarers first; if few answer, anyone else nearby joins the spiral.
      let taken = 0;
      for (let k = 0; k < list.length && taken < 10; k++) {
        const bird = list[k];
        if (bird.birdId !== "chil" && bird.birdId !== "crow" && bird.birdId !== "tiya") continue;
        assignHero(bird, HERO_SOAR, THERMAL_SECONDS, taken);
        bird.heroPhase = Math.atan2(bird.position.z - thermal.z, bird.position.x - thermal.x);
        if (!answerer) answerer = bird;
        taken++;
      }
      for (let k = 0; k < list.length && taken < 6; k++) {
        const bird = list[k];
        if (bird.heroMode === HERO_SOAR) continue;
        assignHero(bird, HERO_SOAR, THERMAL_SECONDS, taken);
        bird.heroPhase = Math.atan2(bird.position.z - thermal.z, bird.position.x - thermal.x);
        if (!answerer) answerer = bird;
        taken++;
      }
      responders = taken;
      if (answerer) {
        for (let k = 0; k < list.length; k++) {
          if (list[k] !== answerer && list[k].heroMode === HERO_SOAR) {
            queueBark(list[k], "thermal", 5);
            break;
          }
        }
      }
    } else if (callType === "share") {
      flushPendingShare(playerPos);
      const list = collectCandidates(playerPos, CALL_RADIUS);
      const n = Math.min(list.length, 6);
      for (let k = 0; k < n; k++) {
        const bird = list[k];
        if (k === 0) {
          assignHero(bird, HERO_SHARE_LOOP, 9, 0);
          bird.heroPhase = Math.atan2(
            (bird.position.x - playerPos.x) * hFwdX + (bird.position.z - playerPos.z) * hFwdZ,
            (bird.position.x - playerPos.x) * hRightX + (bird.position.z - playerPos.z) * hRightZ,
          );
        } else {
          assignHero(bird, HERO_SHARE, 12, k - 1);
        }
      }
      responders = n;
      answerer = n > 0 ? list[0] : null;
      if (n > 0) {
        pendingShare.bird = list[0];
        pendingShare.timer = 9;
        pendingShare.closeTime = 0;
        pendingShare.responders = n;
        pendingShare.locale = locale;
      }
    } else if (callType === "play") {
      // A second Play during a race is ignored; the race already running is the answer.
      if (race.active && !race.finished) return race.racers;
      if (race.active) endRace();
      let list = collectCandidates(playerPos, CALL_RADIUS);
      if (list.length < 2) list = collectCandidates(playerPos, 700);
      // Show-offs never miss a race.
      list.sort((a, b) => (
        a.position.distanceTo(playerPos) - (a.personality === "showoff" ? 150 : 0)
        - (b.position.distanceTo(playerPos) - (b.personality === "showoff" ? 150 : 0))
      ));
      const n = Math.min(list.length, RACE_MAX_RACERS);
      if (n > 0) {
        pickRaceTarget(playerPos);
        race.active = true;
        race.finished = false;
        race.timeLeft = RACE_SECONDS;
        race.celebrateLeft = 0;
        race.winnerName = null;
        race.racers = n;
        raceEverStarted = true;
        beaconGroup.position.set(race.x, 0, race.z);
        beaconRing.position.y = race.y;
        beaconGroup.visible = true;
        for (let k = 0; k < n; k++) assignHero(list[k], HERO_RACE, RACE_SECONDS + RACE_CELEBRATE_SECONDS + 1, k);
        const place = placeLabel(race.label, locale);
        pushEvent(
          "flock",
          "hero",
          locale === "bn" ? `পাল্লা: ${place}` : `Race to ${place}!`,
          locale === "bn"
            ? `${n}টি পাখির সাথে ${place}-এর দিকে পাল্লা শুরু! আগে পৌঁছালে জিত—জোরে ওড়ো!`
            : `${n} bird${n > 1 ? "s" : ""} racing you to ${place}. First there wins — boost!`,
          "play",
        );
        if (!quiet) barkSoon(list[0], "raceStart", true, false, 6);
        if (n > 1) queueBark(list[1], "call_play", 2.6);
      }
      responders = n;
    } else if (callType === "roost") {
      const list = collectCandidates(playerPos, CALL_RADIUS);
      const n = Math.min(list.length, 10);
      for (let k = 0; k < n; k++) assignHero(list[k], HERO_ROOST, ROOST_HERO_SECONDS, k);
      responders = n;
      answerer = n > 0 ? list[0] : null;
    }

    // Echo rings and calls from the first couple of responders.
    let echoed = 0;
    for (let i = 0; i < birds.length && echoed < 2; i++) {
      const bird = birds[i];
      if (bird.heroMode === HERO_NONE || HERO_MODE_CALL[bird.heroMode] !== callType) continue;
      if (bird.position.distanceTo(playerPos) > CALL_RADIUS) continue;
      echoed++;
      spawnCallRing(bird.position, callType, 36);
      onBirdCall(bird.birdId, false, clamp(bird.position.distanceTo(playerPos) / 360, 0.15, 0.85));
    }

    // The answer is spoken once the bird is on screen (gather birds fly into view within seconds).
    if (!quiet && answerer) barkSoon(answerer, `call_${callType}`, true, false, 6);
    if (!quiet && responders === 0) {
      pushEvent(
        "hero_call",
        "hero",
        locale === "bn" ? "সাড়া নেই" : "No answer",
        locale === "bn" ? "কাছে কোনো পাখি নেই, তোমার ডাক কেউ শুনল না" : "No birds close enough to hear you",
        callType,
      );
    }
    lastHeroCall = callType;
    return responders;
  };

  const setEnabled = (nextEnabled: boolean) => {
    enabled = nextEnabled;
    root.visible = enabled && templatesStarted;
    if (!enabled) resetHeroState();
  };

  const setDensity = (nextDensity: FlockDensity) => {
    density = nextDensity;
  };

  const setAmbience = (night: boolean, wet: boolean) => {
    ambienceNight = night;
    ambienceWet = wet;
  };

  const relabel = (locale: Locale) => {
    currentLocale = locale;
    for (const nest of nests) {
      nest.lastPaintKey = "";
      drawNestPill(nest, locale);
    }
  };

  // Velocity-matching slot follower: hero velocity plus a bounded pull toward the slot, split
  // into along-track (never reverses past 40% of hero speed) and cross-track parts.
  const steerToSlot = (bird: WildBird, slotX: number, slotZ: number, heroSpeed: number, gain: number, maxCatch: number) => {
    const ex = slotX - bird.position.x;
    const ez = slotZ - bird.position.z;
    const along = ex * hFwdX + ez * hFwdZ;
    const cross = ex * hRightX + ez * hRightZ;
    const a = heroSpeed + clamp(along * gain, -heroSpeed * 0.6, maxCatch);
    const c = clamp(cross * gain * 1.15, -maxCatch, maxCatch);
    steer.x = hFwdX * a + hRightX * c;
    steer.z = hFwdZ * a + hRightZ * c;
    return Math.hypot(steer.x, steer.z);
  };

  // A burst of perched birds lifting off together when the hero skims low and fast past them.
  const flushGroup = (origin: WildBird, count: number, playerPos: THREE.Vector3) => {
    flushCooldown = 4;
    let lifted = 0;
    for (let j = 0; j < count && j < birds.length; j++) {
      const other = birds[j];
      if (!other.perched || other.heroMode === HERO_ROOST) continue;
      if (Math.hypot(other.position.x - origin.position.x, other.position.z - origin.position.z) > 45) continue;
      other.perched = false;
      other.perchPoint = null;
      other.perchCooldown = 14;
      other.position.y += 2.2;
      other.verticalSpeed = 9;
      other.startleTimer = 3 + seededUnit(other.seed * 5.3) * 1.2;
      lifted++;
    }
    spawnCallRing(origin.position, "roost", 42);
    onBirdCall(origin.birdId, false, clamp(origin.position.distanceTo(playerPos) / 360, 0.1, 0.8));
    barkSoon(origin, "flushed", true, lifted >= 3, 3);
  };

  // One bounded bit of ambient business between two birds near the hero.
  const startVignette = (playerPos: THREE.Vector3, count: number) => {
    let a: WildBird | null = null;
    let b: WildBird | null = null;
    for (let i = 0; i < count && i < birds.length; i++) {
      const bird = birds[i];
      if (bird.heroMode !== HERO_NONE || bird.reaction !== REACT_NONE || bird.perched || bird.startleTimer > 0) continue;
      const d = bird.position.distanceTo(playerPos);
      if (d < 40 || d > 240 || bird.position.distanceTo(lastCameraPos) > BARK_RANGE - 20) continue;
      // Only scenes the player can actually watch.
      if (!inCameraView(bird.position.x, bird.position.y, bird.position.z, 0.8)) continue;
      if (!a) a = bird;
      else if (!b) b = bird;
      else break;
    }
    if (!a) return;
    const roll = Math.random();
    if (!b || a.personality === "showoff" || roll < 0.3) {
      a.reaction = REACT_LOOP;
      a.reactionTimer = 6;
      a.reactionX = a.position.x - Math.sin(a.yaw) * 14;
      a.reactionZ = a.position.z - Math.cos(a.yaw) * 14;
      a.reactionY = a.position.y;
      a.orbitAngle = Math.atan2(a.position.z - a.reactionZ, a.position.x - a.reactionX);
      vignetteLeft = 6;
      tryBark(a, "vigLoop", true, true);
    } else if (roll < 0.68) {
      a.reaction = REACT_FLEE;
      a.reactionTimer = 8;
      a.reactionX = 0;
      a.reactionPartner = b;
      b.reaction = REACT_PURSUE;
      b.reactionTimer = 8;
      b.reactionPartner = a;
      vignetteLeft = 8;
      tryBark(a, "vigBicker", true, true, b);
      queueBark(b, "vigBickerReply", 2.4, a);
    } else {
      a.reaction = REACT_PAIR_LEAD;
      a.reactionTimer = 10;
      // Heading away from the hero (forward is (-sin yaw, -cos yaw)), with a little spread.
      a.reactionX = Math.atan2(-(a.position.x - playerPos.x), -(a.position.z - playerPos.z)) + (roll - 0.84) * 1.2;
      a.reactionY = clamp(a.position.y + 15, 40, 300);
      a.reactionPartner = b;
      b.reaction = REACT_PAIR_WING;
      b.reactionTimer = 10;
      b.reactionPartner = a;
      vignetteLeft = 10;
      tryBark(a, "vigPair", true, true, b);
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
    resting,
    playerSpecies,
  ) => {
    root.visible = flying && enabled;
    if (!flying || !enabled) return;

    if (!templatesStarted) ensureSpeciesTemplates();
    if (!initializedAroundPlayer) reseedAround(playerPos, playerYaw);
    lastPlayerYaw = playerYaw;
    lastCameraPos.copy(cameraPos);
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

    const count = activeBirdCount();
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);
    hFwdX = fwdX;
    hFwdZ = fwdZ;
    hRightX = rightX;
    hRightZ = rightZ;
    globalBarkCooldown = Math.max(0, globalBarkCooldown - dt);
    flushCooldown = Math.max(0, flushCooldown - dt);
    vignetteLeft = Math.max(0, vignetteLeft - dt);

    // Speech bubbles ride above their bird and fade with camera distance (no repaint here).
    for (const bubble of bubbles) {
      if (!bubble.active) continue;
      const bird = bubble.bird;
      if (!bird || bird.slot >= count) {
        hideBubble(bubble);
        continue;
      }
      const fresh = bubble.age === 0;
      const camDist = bird.position.distanceTo(cameraPos);
      if (bubble.hold > 0 && camDist > 120) {
        // A reply from a bird still flying in: show it, but don't start its clock yet.
        bubble.hold -= dt;
        bubble.age = Math.min(bubble.age + dt, 0.3);
      } else {
        bubble.hold = 0;
        bubble.age += dt;
      }
      if (bubble.age >= bubble.duration) {
        hideBubble(bubble);
        continue;
      }
      const near = bubble.reply ? 380 : BARK_RANGE;
      const far = bubble.reply ? 650 : BARK_RANGE + 70;
      const fade = Math.min(1, bubble.age / 0.2)
        * Math.min(1, (bubble.duration - bubble.age) / 0.5)
        * (1 - THREE.MathUtils.smoothstep(camDist, near, far));
      bubble.sprite.visible = fade > 0.02;
      bubble.material.opacity = fade;
      // Constant on-screen size: with a ~58 deg FOV at 16:9 the view is ~1.86 x distance wide, so
      // barks take ~22% and replies ~28% of the screen width (canvas incl. transparent margins).
      // The label is UI: it eases toward its bird in camera space (so the hero's own speed adds no
      // lag) and sizes from that eased distance, instead of copying every wingbeat and steering twitch.
      bubbleTarget.set(bird.position.x - cameraPos.x, bird.position.y + 1.4 - cameraPos.y, bird.position.z - cameraPos.z);
      bubbleError.copy(bubbleTarget).sub(bubble.offset).addScaledVector(bubble.drift, -dt);
      if (fresh || dt <= 0 || bubbleError.length() > 12 + bubbleTarget.length() * 0.3) {
        // First frame, or a camera cut / teleport: snap rather than sweep across the screen.
        if (fresh || dt > 0) { bubble.offset.copy(bubbleTarget); bubble.drift.set(0, 0, 0); }
      } else {
        // Position-and-velocity follower: it tracks steady relative motion (a perched bird sliding
        // past, a wingman holding station) exactly and only filters the frame-to-frame twitching.
        const gain = 1 - Math.exp(-dt / BUBBLE_FOLLOW_TAU);
        bubble.offset.addScaledVector(bubble.drift, dt).addScaledVector(bubbleError, gain);
        bubble.drift.addScaledVector(bubbleError, (gain * gain) / ((2 - gain) * dt));
      }
      const width = Math.max(2.5, bubble.offset.length() * (bubble.reply ? 0.52 : 0.42));
      bubble.sprite.scale.set(width, width * (BUBBLE_H / BUBBLE_W), 1);
      bubble.sprite.position.copy(cameraPos).add(bubble.offset);
    }

    // Race: beacon pulse, hero finish check, timeout and the celebration loop.
    if (race.active) {
      const ringPulse = reducedMotion ? 1 : 1 + Math.sin(sceneTime * 3.1) * 0.08;
      beaconRing.scale.setScalar(RACE_WIN_RADIUS * ringPulse);
      beaconRingMat.opacity = reducedMotion ? 0.45 : 0.36 + Math.sin(sceneTime * 3.1) * 0.14;
      beaconCoreMat.opacity = race.finished ? 0.5 : 0.34;
      if (!race.finished) {
        race.timeLeft -= dt;
        if (Math.hypot(playerPos.x - race.x, playerPos.z - race.z) < RACE_WIN_RADIUS) finishRace(null);
        else if (race.timeLeft <= 0) cancelRace();
      } else {
        race.celebrateLeft -= dt;
        if (race.celebrateLeft <= 0) endRace();
      }
    }

    // Thermal: a faint column and gently rising rings while it lasts.
    if (thermal.active) {
      thermal.age += dt;
      thermal.timeLeft -= dt;
      if (thermal.timeLeft <= 0) {
        endThermal();
      } else {
        const envelope = Math.min(1, thermal.age / 1.5) * Math.min(1, thermal.timeLeft / 3);
        thermalGroup.position.set(thermal.x, thermal.baseY, thermal.z);
        thermalColumnMat.opacity = 0.06 * envelope;
        for (let r = 0; r < thermalRings.length; r++) {
          const ring = thermalRings[r];
          if (reducedMotion) {
            ring.visible = false;
            continue;
          }
          const phase = (thermal.age * 0.16 + r / thermalRings.length) % 1;
          ring.visible = true;
          ring.position.y = phase * THERMAL_HEIGHT;
          ring.scale.setScalar(THERMAL_RADIUS * (0.5 + phase * 0.35));
          thermalRingMats[r].opacity = Math.sin(phase * Math.PI) * 0.2 * envelope;
        }
      }
    }

    // Share: the gift lands once the sharer has looped close round the hero for a moment.
    if (pendingShare.bird) {
      pendingShare.timer -= dt;
      const sharer = pendingShare.bird;
      if (sharer.position.distanceTo(playerPos) < 20) pendingShare.closeTime += dt;
      if (pendingShare.closeTime > 2.2 || pendingShare.timer <= 0 || sharer.heroMode !== HERO_SHARE_LOOP) {
        flushPendingShare(playerPos);
        tryBark(sharer, "call_share", true);
      }
    }

    if (queuedBark.bird) {
      queuedBark.delay -= dt;
      if (queuedBark.delay <= 0) {
        const bird = queuedBark.bird;
        queuedBark.bird = null;
        if (bird.slot < count) tryBark(bird, queuedBark.trigger, true, false, queuedBark.partner);
      }
    }

    // Autonomous bird-to-bird acoustic signaling: birds initiate spontaneous group activities,
    // never touching birds that answer the hero or are busy reacting to it.
    autonomousCallCooldown -= dt;
    if (autonomousCallCooldown <= 0 && count > 0) {
      autonomousCallCooldown = 7 + Math.random() * 5;
      const nearby = birds.slice(0, count).filter((b) => (
        !b.perched
        && b.heroMode === HERO_NONE
        && b.reaction === REACT_NONE
        && b.position.distanceTo(playerPos) < 320
      ));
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

    // Idle chatter: now and then a nearby bird (gossips most of all) says something in character.
    idleBarkTimer -= dt;
    if (idleBarkTimer <= 0) {
      idleBarkTimer = 8 + Math.random() * 7;
      let speaker: WildBird | null = null;
      let bestScore = 0;
      for (let i = 0; i < count && i < birds.length; i++) {
        const bird = birds[i];
        if (bird.heroMode === HERO_RACE || bird.barkCooldown > 0) continue;
        if (bird.position.distanceTo(playerPos) > 120 || bird.position.distanceTo(cameraPos) > BARK_RANGE) continue;
        if (!inCameraView(bird.position.x, bird.position.y + 2, bird.position.z, 0.85)) continue;
        const score = Math.random() * (bird.personality === "gossip" ? 3 : 1);
        if (score > bestScore) {
          bestScore = score;
          speaker = bird;
        }
      }
      if (speaker) {
        const roll = Math.random();
        const trigger: BarkTrigger = ambienceWet && roll < 0.5 ? "rain"
          : ambienceNight && roll < 0.5 ? "night"
          : speaker.heroMode === HERO_SOAR ? "thermal"
          : playerSpecies === "chil" && speaker.birdId === "crow" && roll < 0.7 ? "kiteHero"
          : "idle";
        tryBark(speaker, trigger);
      }
    }

    // Ambient vignettes: one little scene at a time between two birds near the hero.
    vignetteTimer -= dt;
    if (vignetteTimer <= 0) {
      vignetteTimer = 22 + Math.random() * 16;
      if (vignetteLeft <= 0 && !resting) startVignette(playerPos, count);
    }

    const wind = FOLIAGE_WIND_TARGET;
    const windScale = activeDirective.windSensitivity;
    const perches = (scene.userData.perches as Perch[] | undefined) ?? [];
    const focusLandmark = landmarkByKind(activeDirective.focusLandmark);
    const focusWorld = focusLandmark ? coordinatesToWorld(focusLandmark.lat, focusLandmark.lon) : null;
    // A boost (54 m/s at full throttle) or a dive counts as a fast pass.
    const playerFastPass = !resting && (playerSpeed > 46 || playerVerticalSpeed < -8);
    const heroSteady = !resting && playerSpeed > 16 && playerSpeed < 50 && Math.abs(playerVerticalSpeed) < 4;
    let tagBudget = 3 - tagAlongCount;
    let mobBudget = 4 - mobCount;
    let tagsThisFrame = 0;
    let mobsThisFrame = 0;
    let mobFed = false;

    for (let i = 0; i < birds.length; i++) {
      const bird = birds[i];
      if (i >= count) {
        if (bird.heroMode !== HERO_NONE) releaseHero(bird);
        if (bird.reaction !== REACT_NONE) endReaction(bird, 0);
        bird.pendingBark = null;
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
      if (bird.heroMode !== HERO_NONE) {
        bird.heroTimer -= dt;
        if (bird.heroTimer <= 0) releaseHero(bird);
      }
      if (bird.reaction !== REACT_NONE) {
        bird.reactionTimer -= dt;
        const partner = bird.reactionPartner;
        if (
          bird.reactionTimer <= 0
          || bird.heroMode !== HERO_NONE
          || (partner !== null && (partner.reaction === REACT_NONE || partner.heroMode !== HERO_NONE || partner.slot >= count))
          || ((bird.reaction === REACT_TAG || bird.reaction === REACT_MOB || bird.reaction === REACT_CHASE) && resting)
        ) {
          endReaction(bird, bird.reaction === REACT_TAG ? 25 : 18);
        }
      }
      if (bird.reactionCooldown > 0) bird.reactionCooldown -= dt;
      if (bird.barkCooldown > 0) bird.barkCooldown -= dt;
      if (bird.pendingBark !== null) {
        bird.pendingBarkTime -= dt;
        if (
          bird.pendingBarkTime <= 0
          || tryBark(bird, bird.pendingBark, bird.pendingBarkPriority, bird.pendingBarkFeed, null, race.label)
        ) {
          bird.pendingBark = null;
        }
      }
      const heroMode = bird.heroMode;
      const heroLocked = heroMode !== HERO_NONE;

      let baseBehavior: BirdBehavior = bird.overrideBehavior ?? dir?.behavior ?? ecology.defaultBehavior;
      // Only a seeded third of each species obeys a director's mass roost; the rest stay aloft.
      if (baseBehavior === "roost_perch" && bird.overrideBehavior === null && !bird.roostEligible) {
        baseBehavior = ecology.defaultBehavior;
      }
      // Low energy gently nudges free-will birds to eat or soar/roost naturally (never a hero call).
      const wantedBehavior: BirdBehavior = !heroLocked && bird.energy < 24 ? "roost_perch" : baseBehavior;
      // With no roost in reach (water, parks), ride a thermal to recharge before searching again.
      if (bird.thermalRest > 0) bird.thermalRest = Math.max(0, bird.thermalRest - dt);
      let behavior: BirdBehavior = wantedBehavior === "roost_perch" && bird.thermalRest > 0
        ? "soar_thermal"
        : wantedBehavior;
      if (heroLocked) {
        behavior = heroMode === HERO_ROOST && bird.thermalRest > 0 ? "soar_thermal" : HERO_MODE_BEHAVIOR[heroMode];
      } else if (bird.reaction !== REACT_NONE) {
        behavior = REACTION_BEHAVIOR[bird.reaction];
      }
      bird.activeBehavior = behavior;
      // A bird that gave up roosting releases its claimed spot for others.
      if (!bird.perched && bird.perchPoint && behavior !== "roost_perch") bird.perchPoint = null;

      const dxPlayer = bird.position.x - playerPos.x;
      const dzPlayer = bird.position.z - playerPos.z;
      const flatDistToPlayer = Math.hypot(dxPlayer, dzPlayer);
      const distToPlayer = bird.position.distanceTo(playerPos);
      const aheadDot = dxPlayer * fwdX + dzPlayer * fwdZ;

      // Birds answering the hero or reacting to it are never teleported, unless absurdly far;
      // racers never are (the race timeout bounds them).
      const anchored = heroLocked || bird.reaction !== REACT_NONE;
      const tooFar = anchored
        ? heroMode !== HERO_RACE && flatDistToPlayer > 1500
        : flatDistToPlayer > 820 || (aheadDot < -360 && flatDistToPlayer > 460);
      if (tooFar) {
        if (heroLocked) releaseHero(bird);
        endReaction(bird, 0);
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
          if (Math.random() < 0.25) tryBark(bird, "found_food");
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
            if (Math.random() < 0.25) tryBark(bird, "found_twigs");
          }
        } else if (behavior === "collect_shinies") {
          flockBag.shinies = Math.min(99, flockBag.shinies + 1);
          bird.carrying = "shinies";
          if (Math.random() < 0.25) tryBark(bird, "found_shinies");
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
        bird.energy = Math.max(heroLocked ? 30 : 18, bird.energy - dt * (behavior === "aerial_play" ? 1.1 : 0.45));
      }
      // Under a hero call energy never sags into the forced-roost band.
      if (heroLocked && bird.energy < 30) bird.energy = 30;

      // Moment-to-moment reactions to the hero, for free birds only.
      if (!heroLocked && !bird.perched && bird.reaction === REACT_NONE && bird.reactionCooldown <= 0 && bird.startleTimer <= 0) {
        const curiousCrow = bird.birdId === "crow" || bird.birdId === "tiya";
        const bold = bird.personality === "cheeky" || bird.personality === "showoff";
        if (playerSpecies === "chil" && bird.birdId === "crow" && flatDistToPlayer < 200 && !resting && mobBudget > 0) {
          // Hero is a kite: crows mob it playfully instead of fleeing.
          bird.reaction = REACT_MOB;
          bird.reactionTimer = 8 + Math.random() * 4;
          bird.reactionX = Math.atan2(dzPlayer, dxPlayer);
          mobBudget--;
          barkSoon(bird, "kiteHero", false, !mobFed && mobCount === 0, 6);
          mobFed = true;
        } else if (playerFastPass && curiousCrow && distToPlayer < 110 && (distToPlayer > 30 || bold)) {
          // Dive-along / race-along: parakeets and crows chase alongside a boosting, diving hero.
          const chance = bold ? 0.8 : bird.personality === "shy" ? 0.1 : 0.45;
          if (Math.random() < chance) {
            bird.reaction = REACT_CHASE;
            bird.reactionTimer = 5 + Math.random() * 2.5;
            if (Math.random() < 0.4) barkSoon(bird, "chase", false, false, 4);
          } else {
            bird.reactionCooldown = 8;
          }
        } else if (heroSteady && CURIOUS_SPECIES.has(bird.birdId) && flatDistToPlayer < 120 && Math.abs(bird.position.y - playerPos.y) < 60) {
          // Tag-along: a curious bird joins as a loose wingman after a couple of steady seconds nearby.
          bird.nearHeroTime += dt;
          if (bird.nearHeroTime > 2 && tagBudget > 0) {
            bird.nearHeroTime = 0;
            if (seededUnit(bird.seed * 13.7 + Math.floor(sceneTime)) < PERSONALITY_TAG_CHANCE[bird.personality]) {
              bird.reaction = REACT_TAG;
              bird.reactionTimer = 10 + Math.random() * 10;
              tagBudget--;
              barkSoon(bird, "tagAlong", false, true, 8);
            } else {
              bird.reactionCooldown = 14;
            }
          }
        } else {
          bird.nearHeroTime = 0;
        }
      }
      if (bird.reaction === REACT_TAG) tagsThisFrame++;
      else if (bird.reaction === REACT_MOB) mobsThisFrame++;

      // Startle: a fast pass scatters small birds, except those flying with or for the hero.
      const startleImmune = heroLocked
        || bird.reaction === REACT_TAG
        || bird.reaction === REACT_CHASE
        || bird.reaction === REACT_MOB;
      if (bird.perched && !heroLocked && playerFastPass && flushCooldown <= 0
        && flatDistToPlayer < 70 && playerPos.y < bird.position.y + 40) {
        flushGroup(bird, count, playerPos);
      } else if (!startleImmune && distToPlayer < 48 && playerFastPass && bird.startleTimer <= 0 && bird.birdId !== "chil") {
        bird.startleTimer = 4.2;
        if (bird.reaction !== REACT_NONE) endReaction(bird);
        if (bird.perched) {
          bird.perched = false;
          bird.perchPoint = null;
          bird.perchCooldown = 14;
          bird.position.y += 2.2;
          bird.verticalSpeed = 8;
        } else if (distToPlayer < 30 && (bird.personality === "grumpy" || Math.random() < 0.35)) {
          tryBark(bird, "buzzed", false, bird.personality === "grumpy");
        }
      }

      if (bird.perched && bird.perchPoint) {
        // Hero-called roosters hold their roof; and a perched hero never shoos its neighbours.
        const holdRoost = heroMode === HERO_ROOST;
        const crowded = !resting && distToPlayer < 56;
        if (!holdRoost && ((behavior !== "roost_perch" && bird.energy > 68) || crowded)) {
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

      const layered = heroLocked || bird.reaction !== REACT_NONE;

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
        // Formation slots are only ~5 m apart: let the slots, not separation, space the V.
        if (heroMode === HERO_GATHER && other.heroMode === HERO_GATHER) continue;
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
      if (sepCount > 0 && !layered) steer.addScaledVector(sep, 26 / sepCount);
      if (sameCount > 0 && !layered) {
        align.multiplyScalar(1 / sameCount);
        coh.multiplyScalar(1 / sameCount).sub(bird.position);
        steer.addScaledVector(align, 0.32 * (dir?.cohesion ?? 0.9));
        steer.addScaledVector(coh, 0.14 * (dir?.cohesion ?? 0.9));
      }

      // Hero calls ignore the director's speed scaling.
      const speedScale = heroLocked ? 1 : (dir?.speedScale ?? 1);
      const speedMin = ecology.speedRange[0] * speedScale;
      const speedMax = ecology.speedRange[1] * speedScale;
      let targetSpeed = (speedMin + speedMax) * 0.5;
      const baseAlt = (ecology.preferredAlt[0] + ecology.preferredAlt[1]) * 0.5 + (dir?.altitudeOffset ?? 0);
      let targetAlt = clamp(baseAlt + Math.sin(sceneTime * 0.35 + bird.seed * 3) * 14, 24, 960);

      const effectiveBehavior: BirdBehavior = bird.startleTimer > 0 && !layered ? "scatter_evade" : behavior;

      // Tuning for layered (hero-call / reaction) flight; plain behaviours keep the old feel.
      let custom = false;
      let maxTurnRate = effectiveBehavior === "scatter_evade" ? 2.4 : effectiveBehavior === "aerial_play" ? 1.9 : 1.3;
      let yawGain = 2.3;
      let speedResponse = 2.6;
      let vertGain = 0.9;
      let vertMin = -11;
      let vertMax = 14;
      let vertFeed = 0;
      let vertResponse = 3.4;
      let minSpeed = 0;
      let maxSpeed = 200;
      let relaxRoof = false;
      let closePush = true;

      if (heroLocked && heroMode !== HERO_ROOST) {
        custom = true;
        closePush = false;
        if (heroMode === HERO_GATHER || heroMode === HERO_SHARE || heroMode === HERO_ESCORT || heroMode === HERO_SHARE_LOOP) {
          const k = Math.max(0, bird.heroSlot);
          const row = Math.floor(k / 2);
          if (resting || playerSpeed < 6) {
            // Hero perched: wheel in a loose ring out in front of it, where the perched chase
            // camera (4.2 m behind, looking along the hero's heading) can see them.
            bird.heroPhase += dt * 0.55;
            const ang = bird.heroPhase + k * 0.7;
            const r = 8 + row * 2.5;
            const gx = playerPos.x + fwdX * 28 + Math.cos(ang) * r;
            const gz = playerPos.z + fwdZ * 28 + Math.sin(ang) * r;
            steer.x = (gx - bird.position.x) * 0.8 - Math.sin(ang) * 14;
            steer.z = (gz - bird.position.z) * 0.8 + Math.cos(ang) * 14;
            targetSpeed = 18;
            targetAlt = playerPos.y + 6 + row;
            bird.slotError = 0;
            maxTurnRate = 2.4;
            minSpeed = 14;
            maxSpeed = FORMATION_MAX_SPEED;
          } else {
            // Every slot sits AHEAD of the hero: the chase camera is only ~5-6.5 m behind it
            // (FOV ~55-61 deg, 16:9), so anything level with or behind the hero is off screen.
            let lateral: number;
            let ahead: number;
            let lift: number;
            if (heroMode === HERO_ESCORT) {
              // Reply speaker: ahead and to the right, a touch above, bubble clear of centre.
              lateral = 5;
              ahead = 9;
              lift = 0.8;
            } else if (heroMode === HERO_SHARE_LOOP) {
              // A small loop centred a few metres in front of the hero.
              bird.heroPhase += dt * 2.1;
              lateral = Math.cos(bird.heroPhase) * 4.5;
              ahead = 9 + Math.sin(bird.heroPhase) * 4.5;
              lift = 1.2 + (reducedMotion ? 0 : Math.sin(bird.heroPhase * 0.5));
            } else if (heroMode === HERO_SHARE) {
              lateral = (k % 2 === 0 ? -1 : 1) * (7 + 3 * row);
              ahead = 14 + 4 * row;
              lift = 2.5;
            } else {
              // Gather wedge: hero at the rear point, slot k alternating left/right, each row
              // further ahead, wider and a little higher so the birds read against the sky.
              lateral = (k % 2 === 0 ? -1 : 1) * (3.5 + 3 * row);
              ahead = 5 + 5 * row;
              lift = 0.6 + 0.6 * row;
              if (bird.heroTimer < 3) {
                // Peel away gracefully over the last few seconds: fan out, forward and up.
                const peel = 3 - bird.heroTimer;
                lateral *= 1 + peel * 0.9;
                ahead += peel * 4;
                lift += peel * 3;
              }
            }
            const slotX = playerPos.x + fwdX * ahead + rightX * lateral;
            const slotZ = playerPos.z + fwdZ * ahead + rightZ * lateral;
            const slotY = playerPos.y + lift;
            const gap = Math.hypot(slotX - bird.position.x, slotZ - bird.position.z);
            const catchUp = gap > 120 ? 60 : 30;
            targetSpeed = steerToSlot(bird, slotX, slotZ, playerSpeed, heroMode === HERO_SHARE_LOOP ? 1.1 : 0.75, catchUp);
            targetAlt = slotY;
            vertFeed = playerVerticalSpeed;
            bird.slotError = heroMode === HERO_GATHER ? Math.hypot(gap, slotY - bird.position.y) : 0;
            maxTurnRate = 3;
            yawGain = 4.2;
            speedResponse = 4.5;
            minSpeed = 12;
            maxSpeed = gap > 120 ? SUMMON_MAX_SPEED : FORMATION_MAX_SPEED;
          }
          vertGain = 1.4;
          vertMin = -26;
          vertMax = 24;
          vertResponse = 5.5;
          relaxRoof = true;
        } else if (heroMode === HERO_SOAR) {
          const lane = Math.max(0, bird.heroSlot);
          const radius = 26 + (lane % 4) * 14;
          const cx = thermal.active ? thermal.x : bird.thermalCenterX;
          const cz = thermal.active ? thermal.z : bird.thermalCenterZ;
          const toCenter = Math.hypot(cx - bird.position.x, cz - bird.position.z);
          targetSpeed = clamp(speedMin * 1.05, 20, 30);
          bird.heroPhase += dt * (targetSpeed / radius);
          const goalX = cx + Math.cos(bird.heroPhase) * radius;
          const goalZ = cz + Math.sin(bird.heroPhase) * radius;
          steer.x = (goalX - bird.position.x) * 0.6 - Math.sin(bird.heroPhase) * targetSpeed * 0.6;
          steer.z = (goalZ - bird.position.z) * 0.6 + Math.cos(bird.heroPhase) * targetSpeed * 0.6;
          const top = (thermal.active ? thermal.baseY : bird.position.y) + THERMAL_HEIGHT - 10;
          targetAlt = toCenter > radius + 40
            ? Math.max(bird.position.y, playerPos.y - 10)
            : Math.min(bird.position.y + 6, top);
          if (toCenter > radius + 40) targetSpeed = clamp(speedMax * 1.1, 30, 48);
          maxTurnRate = 1.9;
          vertMax = 8;
        } else if (heroMode === HERO_RACE) {
          if (!race.finished) {
            const dx = race.x - bird.position.x;
            const dz = race.z - bird.position.z;
            const d = Math.max(0.1, Math.hypot(dx, dz));
            if (race.active && d < RACE_WIN_RADIUS) finishRace(bird);
            steer.x = (dx / d) * bird.raceSpeed;
            steer.z = (dz / d) * bird.raceSpeed;
            targetSpeed = bird.raceSpeed;
            targetAlt = d < 250 ? race.y + 12 : clamp(bird.position.y, race.y + 12, race.y + 160);
          } else {
            // Victory laps round the target before the racers disperse.
            bird.heroPhase += dt * 1.3;
            const ang = bird.heroPhase + bird.heroSlot * 1.05;
            const r = 34 + (bird.heroSlot % 3) * 8;
            const gx = race.x + Math.cos(ang) * r;
            const gz = race.z + Math.sin(ang) * r;
            steer.x = (gx - bird.position.x) * 0.6 - Math.sin(ang) * 20;
            steer.z = (gz - bird.position.z) * 0.6 + Math.cos(ang) * 20;
            targetAlt = race.y + 25 + (reducedMotion ? 0 : Math.sin(ang * 2 + bird.heroSlot) * 8);
            targetSpeed = 30;
          }
          maxTurnRate = 2.2;
          speedResponse = 2;
          maxSpeed = 60;
          vertMin = -16;
          vertMax = 16;
        }
      } else if (!heroLocked && bird.reaction !== REACT_NONE) {
        custom = true;
        const reaction = bird.reaction;
        const partner = bird.reactionPartner;
        if (reaction === REACT_TAG || reaction === REACT_CHASE || reaction === REACT_MOB) {
          closePush = false;
          // Positions are ahead of the hero so the chase camera actually sees them.
          let lateral: number;
          let ahead: number;
          let lift: number;
          let gain: number;
          let catchUp: number;
          if (reaction === REACT_TAG) {
            lateral = bird.wingSide * (5 + bird.formationRank * 2 + (bird.personality === "shy" ? 3 : 0));
            ahead = 10 + bird.formationRank * 3;
            lift = 2.5 + bird.formationRank * 0.3;
            if (bird.reactionTimer < 2.5) {
              const peel = 2.5 - bird.reactionTimer;
              lateral *= 1 + peel * 0.8;
              lift += peel * 3;
            }
            gain = 0.45;
            catchUp = 26;
            maxTurnRate = 2.4;
            yawGain = 3.2;
            speedResponse = 3.4;
            maxSpeed = 70;
            vertFeed = playerVerticalSpeed * 0.6;
          } else if (reaction === REACT_CHASE) {
            lateral = bird.wingSide * (4 + bird.formationRank * 1.8);
            ahead = 5 + bird.formationRank * 2.5;
            lift = 1 + bird.formationRank * 0.3;
            gain = 0.8;
            catchUp = 40;
            maxTurnRate = 2.8;
            yawGain = 4;
            speedResponse = 4.2;
            maxSpeed = 78;
            vertFeed = playerVerticalSpeed;
          } else {
            // Crows mobbing a kite hero wheel round a point 14 m ahead of it.
            bird.reactionX += dt * 1.7;
            const r = 5 + bird.formationRank;
            lateral = Math.cos(bird.reactionX) * r;
            ahead = 14 + Math.sin(bird.reactionX) * r;
            lift = 2 + (reducedMotion ? 0 : Math.sin(bird.reactionX * 1.5) * 2);
            gain = 0.9;
            catchUp = 40;
            maxTurnRate = 3;
            yawGain = 4;
            speedResponse = 4;
            maxSpeed = 76;
            vertFeed = playerVerticalSpeed * 0.8;
          }
          const slotX = playerPos.x + fwdX * ahead + rightX * lateral;
          const slotZ = playerPos.z + fwdZ * ahead + rightZ * lateral;
          targetSpeed = steerToSlot(bird, slotX, slotZ, Math.max(playerSpeed, 14), gain, catchUp);
          targetAlt = playerPos.y + lift;
          minSpeed = 14;
          vertGain = 1.2;
          vertMin = -22;
          vertMax = 22;
          vertResponse = 5;
          relaxRoof = true;
        } else if (reaction === REACT_FLEE) {
          bird.reactionX += dt;
          const goalX = playerPos.x + fwdX * 90 + rightX * Math.sin(bird.reactionX * 1.6) * 70;
          const goalZ = playerPos.z + fwdZ * 90 + rightZ * Math.sin(bird.reactionX * 1.6) * 70;
          steer.x = (goalX - bird.position.x) * 0.5;
          steer.z = (goalZ - bird.position.z) * 0.5;
          targetSpeed = speedMax * 1.12;
          targetAlt = clamp(playerPos.y + 8 + Math.sin(bird.reactionX * 2.2) * 10, 30, 600);
          maxTurnRate = 2.6;
        } else if (reaction === REACT_PURSUE && partner) {
          const goalX = partner.position.x + partner.velocity.x * 0.6;
          const goalZ = partner.position.z + partner.velocity.z * 0.6;
          const gap = Math.hypot(goalX - bird.position.x, goalZ - bird.position.z);
          steer.x = goalX - bird.position.x;
          steer.z = goalZ - bird.position.z;
          targetSpeed = clamp(partner.speed * 1.06 + (gap > 20 ? 6 : 0), speedMin, speedMax * 1.3);
          targetAlt = partner.position.y;
          maxTurnRate = 2.6;
        } else if (reaction === REACT_LOOP) {
          bird.orbitAngle += dt * 2.3;
          const goalX = bird.reactionX + Math.cos(bird.orbitAngle) * 14;
          const goalZ = bird.reactionZ + Math.sin(bird.orbitAngle) * 14;
          steer.x = (goalX - bird.position.x) * 0.9 - Math.sin(bird.orbitAngle) * 22;
          steer.z = (goalZ - bird.position.z) * 0.9 + Math.cos(bird.orbitAngle) * 22;
          targetAlt = bird.reactionY + Math.sin(bird.orbitAngle) * 12;
          targetSpeed = 30;
          maxTurnRate = 3.2;
          vertMin = -18;
          vertMax = 18;
        } else if (reaction === REACT_PAIR_LEAD) {
          steer.x = -Math.sin(bird.reactionX) * 30;
          steer.z = -Math.cos(bird.reactionX) * 30;
          targetAlt = bird.reactionY;
          targetSpeed = speedMax;
        } else if (reaction === REACT_PAIR_WING && partner) {
          const pfX = -Math.sin(partner.yaw);
          const pfZ = -Math.cos(partner.yaw);
          const slotX = partner.position.x + -pfZ * 6 - pfX * 3;
          const slotZ = partner.position.z + pfX * 6 - pfZ * 3;
          steer.x = partner.velocity.x + (slotX - bird.position.x) * 0.8;
          steer.z = partner.velocity.z + (slotZ - bird.position.z) * 0.8;
          targetSpeed = clamp(Math.hypot(steer.x, steer.z), speedMin, speedMax * 1.4);
          targetAlt = partner.position.y;
          maxTurnRate = 2.4;
        }
      } else if (effectiveBehavior === "roost_perch" && bird.perchCooldown <= 0) {
        if (!bird.perchPoint) {
          if (heroMode === HERO_ROOST) {
            // Roost near the hero; when the hero is itself perched, the first few settle close by.
            // ...searching around a point 25 m ahead of it, inside the perched camera's view.
            const closeBy = resting && bird.heroSlot < 4;
            bird.perchPoint = closeBy
              ? findNearbyRoofPerch(grid, perches, bird, count, playerPos.x + fwdX * 25, playerPos.z + fwdZ * 25, 40, playerPos)
              : findNearbyRoofPerch(grid, perches, bird, count, playerPos.x, playerPos.z, 175, resting ? playerPos : null);
            if (!bird.perchPoint && closeBy) {
              bird.perchPoint = findNearbyRoofPerch(grid, perches, bird, count, playerPos.x, playerPos.z, 175, playerPos);
            }
          } else {
            bird.perchPoint = findNearbyRoofPerch(grid, perches, bird, count);
          }
          if (!bird.perchPoint) bird.thermalRest = THERMAL_REST_SECONDS;
        }
        if (bird.perchPoint) {
          const toX = bird.perchPoint.x - bird.position.x;
          const toY = bird.perchPoint.y + spec.perchHeight * 1.28 - bird.position.y;
          const toZ = bird.perchPoint.z - bird.position.z;
          const perchDist = Math.hypot(toX, toY, toZ);
          if (perchDist < 6.5) {
            bird.perched = true;
            // Hero-called roosters sit the full hold from the moment they land.
            if (heroMode === HERO_ROOST) bird.heroTimer = ROOST_HERO_SECONDS;
            bird.speed = 0;
            bird.verticalSpeed = 0;
            continue;
          }
          steer.x += toX * 0.45;
          steer.z += toZ * 0.45;
          targetAlt = bird.perchPoint.y + 3;
          targetSpeed = clamp(perchDist * 0.75, 11, Math.max(speedMin, heroMode === HERO_ROOST ? 30 : 0));
          if (heroMode === HERO_ROOST) closePush = false;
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
        targetSpeed = clamp(playerSpeed + clamp((gap - 12) * 0.45, -8, 22), 20, 70);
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

      // Light separation for layered birds (formation mates already skipped in the boids pass).
      if (layered && sepCount > 0) steer.addScaledVector(sep, 6 / sepCount);

      const affinity = dir?.playerAffinity ?? 0;
      if (
        !layered
        && effectiveBehavior !== "flock_player"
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

      if (closePush && distToPlayer < 11 && distToPlayer > 0.01) {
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
      const yawDelta = clamp(yawErr * yawGain, -maxTurnRate, maxTurnRate) * dt;
      bird.yaw = wrapAngle(bird.yaw + yawDelta);

      if (custom) targetSpeed = clamp(targetSpeed, minSpeed, maxSpeed);
      bird.speed = THREE.MathUtils.lerp(bird.speed, targetSpeed, 1 - Math.exp(-speedResponse * dt));

      const lookX = bird.position.x - Math.sin(bird.yaw) * 28;
      const lookZ = bird.position.z - Math.cos(bird.yaw) * 28;
      const minRoofY = Math.max(
        rooftopClearance(grid, bird.position.x, bird.position.z),
        rooftopClearance(grid, lookX, lookZ),
      );
      // Layered flight follows the hero low over roofs: clearance top+6 instead of top+10.
      const roofFloor = relaxRoof ? minRoofY - 4 : minRoofY;
      const safeAlt = effectiveBehavior === "skim_water" && openWater(bird.position.x, bird.position.z)
        ? Math.max(targetAlt, 8)
        : Math.max(targetAlt, roofFloor);
      const feed = safeAlt === targetAlt ? vertFeed : Math.max(0, vertFeed);
      const desiredVertical = clamp((safeAlt - bird.position.y) * vertGain + feed, vertMin, vertMax);
      bird.verticalSpeed = THREE.MathUtils.lerp(bird.verticalSpeed, desiredVertical, 1 - Math.exp(-vertResponse * dt));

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
        const burst = effectiveBehavior === "scatter_evade" || (custom && bird.speed > 45)
          ? 0.55
          : effectiveBehavior === "soar_thermal" ? -0.1 : 0;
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
    tagAlongCount = tagsThisFrame;
    mobCount = mobsThisFrame;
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

  // On-demand diagnostics (allocates; never called per frame).
  const getDebugState = (playerPos: THREE.Vector3): NpcDebugState => {
    const count = activeBirdCount();
    let responders = 0;
    let secondsLeft = 0;
    let formationCount = 0;
    let slotErrorSum = 0;
    let slotErrorMax = 0;
    let perched = 0;
    let roosting = 0;
    let tagAlongs = 0;
    let climbers = 0;
    let racers = 0;
    let formationInView = 0;
    for (let i = 0; i < count && i < birds.length; i++) {
      const bird = birds[i];
      if (bird.heroMode === HERO_GATHER && inCameraView(bird.position.x, bird.position.y, bird.position.z, 1)) {
        formationInView++;
      }
      if (bird.heroMode !== HERO_NONE && HERO_MODE_CALL[bird.heroMode] === lastHeroCall) {
        responders++;
        secondsLeft = Math.max(secondsLeft, bird.heroTimer);
      }
      if (bird.heroMode === HERO_GATHER) {
        formationCount++;
        slotErrorSum += bird.slotError;
        slotErrorMax = Math.max(slotErrorMax, bird.slotError);
      }
      if (bird.heroMode === HERO_RACE) racers++;
      if (bird.perched) perched++;
      if (bird.activeBehavior === "roost_perch") roosting++;
      if (bird.reaction === REACT_TAG) tagAlongs++;
      if (
        bird.heroMode === HERO_SOAR
        && thermal.active
        && Math.hypot(bird.position.x - thermal.x, bird.position.z - thermal.z) < THERMAL_RADIUS + 20
      ) climbers++;
    }
    let visibleBubbles = 0;
    for (const bubble of bubbles) if (bubble.active && bubble.sprite.visible) visibleBubbles++;
    const speaker = replySpeaker;
    const speakerVisible = speaker !== null
      && inCameraView(speaker.position.x, speaker.position.y, speaker.position.z, 1);
    let replyBubble: SpeechBubble | null = null;
    for (const bubble of bubbles) {
      if (bubble.active && bubble.reply && !bubble.thinking && bubble.bird === speaker) replyBubble = bubble;
    }
    let replyBubbleInView: boolean | null = null;
    if (replyBubble && speaker) {
      // Check the bubble sprite's bottom corners and top centre (sprite is anchored at its bottom).
      const w = replyBubble.sprite.scale.x;
      const h = replyBubble.sprite.scale.y;
      const bx = replyBubble.sprite.position.x;
      const by = replyBubble.sprite.position.y;
      const bz = replyBubble.sprite.position.z;
      replyBubbleInView = inCameraView(bx - hRightX * w * 0.5, by, bz - hRightZ * w * 0.5, 1)
        && inCameraView(bx + hRightX * w * 0.5, by, bz + hRightZ * w * 0.5, 1)
        && inCameraView(bx, by + h, bz, 1);
    }
    const round1 = (value: number) => Math.round(value * 10) / 10;
    return {
      heroCall: lastHeroCall && responders > 0
        ? { type: lastHeroCall, responders, secondsLeft: round1(secondsLeft) }
        : null,
      formation: {
        count: formationCount,
        meanSlotError: formationCount > 0 ? round1(slotErrorSum / formationCount) : 0,
        maxSlotError: round1(slotErrorMax),
        inView: formationInView,
      },
      race: raceEverStarted
        ? {
            active: race.active && !race.finished,
            target: race.label ?? "beacon",
            targetDistance: Math.round(Math.hypot(playerPos.x - race.x, playerPos.z - race.z)),
            racers,
            winner: race.winnerName,
          }
        : null,
      thermal: thermal.active
        ? { active: true, lift: round1(getHeroLift(playerPos)), climbers }
        : null,
      perched,
      roosting,
      tagAlongs,
      bubbles: visibleBubbles,
      lastBark,
      lastReply: lastReply ? { ...lastReply, inView: speakerVisible } : null,
      speakerInView: replyBubble ? speakerVisible : null,
      replyBubbleInView,
    };
  };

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
    for (const bubble of bubbles) {
      bubble.texture.dispose();
      bubble.material.dispose();
    }
    beaconOuterGeom.dispose();
    beaconCoreGeom.dispose();
    beaconOuterMat.dispose();
    beaconCoreMat.dispose();
    beaconRingMat.dispose();
    thermalColumnGeom.dispose();
    thermalColumnMat.dispose();
    for (const mat of thermalRingMats) mat.dispose();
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
    getHeroLift,
    showThinking,
    setAmbience,
    getDebugState,
    drainEvents,
    dispose,
  };
}
