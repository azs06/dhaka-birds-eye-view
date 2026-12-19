import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { BIRDS, type BirdId, birdById } from "./birds";
import { BOOST_SPEED, CRUISE_SPEED, TREE_PERCH_CELL_SIZE } from "./constants";
import { generateLocalWildlifeDirective, landmarkByKind } from "./npc-brain";
import {
  BIRD_BEHAVIORS,
  FLOCK_DENSITY_COUNTS,
  MAX_BIRD_LINES,
  MAX_BIRD_LINE_LENGTH,
  MAX_SCENE_BIRDS,
  MAX_SCENE_EVENTS,
  SPECIES_ECOLOGY,
  type BirdBehavior,
  type BirdCallType,
  type FlockDensity,
  type FlockEconomySnapshot,
  type FlockFeedEvent,
  type NpcBirdSnapshot,
  type NpcDebugState,
  type NpcScene,
  type NpcSceneActivity,
  type NpcSceneBird,
  type NpcSceneEvent,
  type NpcSceneEventKind,
  type NpcSpeaker,
  type ResourceBag,
  type ResourceKind,
  type TradeTransfer,
  type WildlifeDirective,
  NPC_BUBBLES_ENABLED,
  NPC_CHAT_ENABLED,
} from "./npc-types";
import type { NpcDirectorDebugState, NpcJournal, NpcSurfaceDebug } from "./types";
import { WATER_LEVEL } from "./water-dive";
import {
  BIRD_NICKNAMES,
  BIRD_PERSONALITIES,
  type BarkTrigger,
  type BirdPersonality,
  type VoiceLine,
  pickBarkLine,
} from "./npc-voices";
import { STRINGS, type Locale, placeName } from "../i18n";
import { clamp, distanceToSegmentSquared, pointInPolygon } from "../lib/math";
import { type BuildingCollider, COLLISION_CELL_SIZE, type Perch, collisionCandidates } from "../world/colliders";
import { FOLIAGE_WIND_TARGET } from "../world/foliage";
import { coordinatesToWorld, worldToCoordinates } from "../world/geo";
import { DHAKA_OPEN_GROUNDS, DHAKA_PARKS, inDhakaOpenGround, inDhakaPark } from "../world/green-space";
import { inAirportClearance } from "../world/airfields";
import { TEJGAON_AIRPORT } from "../world/ground-infrastructure";
import type { GroundFeedOpen } from "../world/procedural-districts/spatial-index";
import type { ProceduralDistrictTile } from "../world/procedural-districts/tile-detail";
import { DHAKA_LANDMARKS } from "../world/landmark-data";
import type { MapPoint } from "../world/types";
import type { CanalRuns } from "../world/waterways";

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
  /** Nest origin (centre of the rim ring); its cup bottom sits NEST_BASE_DROP × scale below. */
  position: THREE.Vector3;
  /** Configured lat/lon in world metres: where the nest looks for a surface. */
  homeX: number;
  homeZ: number;
  /** Parks and lakes nest in trees first; the city on roofs first. */
  prefersTree: boolean;
  /** How far from home it looks for a roof or crown (NEST_SEARCH_RADIUS unless its config says). */
  searchRadius: number;
  /** Hidden and inert until it sits on a real roof or tree crown. */
  anchored: boolean;
  anchorKind: number;
  anchorCollider: BuildingCollider | null;
  anchorTree: Perch | null;
  /** Height of the roof or crown it rests on. */
  surfaceY: number;
  /** Rim slots builders land on to deliver. */
  site: LandingSite;
  twigs: number;
  level: number;
  mesh: THREE.Group;
  /** The scaled nest itself (ring, cup, glow); beacon and label stay unscaled on `mesh`. */
  body: THREE.Group;
  glowRing: THREE.Mesh;
  beacon: THREE.Mesh;
  /** The floating label: made on the nest's first anchor (most nests are never near the hero). */
  sprite: THREE.Sprite | null;
  spriteCanvas: HTMLCanvasElement | null;
  spriteTexture: THREE.CanvasTexture | null;
  lastPaintKey: string;
  /** flockTime before which the anchoring scheduler leaves this nest alone. */
  nextAnchorAt: number;
  /** flockTime the camera guard first held this nest back (-1: not waiting). */
  guardSince: number;
  /** 0→1 while it grows in after appearing in view; 1 when fully shown. */
  fade: number;
};

/**
 * A place birds stand together: a patch of park lawn, one roof, a landmark perch, a stand of
 * trees or a nest rim. Slots are absolute world spots with a facing; `owners` is the only record
 * of who holds which (occupancy is always counted from it, never kept in a counter).
 */
type LandingSite = {
  id: number;
  active: boolean;
  kind: number;
  x: number;
  y: number;
  z: number;
  collider: BuildingCollider | null;
  /** Grid the roof was found in: a different grid means the map was swapped under it. */
  grid: ColliderGrid | null;
  perch: Perch | null;
  nest: NestSite | null;
  capacity: number;
  slotX: Float32Array;
  slotY: Float32Array;
  slotZ: Float32Array;
  slotYaw: Float32Array;
  owners: Array<WildBird | null>;
  /** Seconds with nobody holding a slot; the site is recycled after a few. */
  idle: number;
  /** Ground sites: what kind of place the party feeds on (PLACE_*). */
  place: number;
  /** Roof slots came from the real (procedural) footprint and its parapet, not the AABB. */
  parapet: boolean;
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
  /** True only while standing on a surface (LAND_LANDED). */
  perched: boolean;
  perchCooldown: number;
  /** Model origin above the feet at this bird's scale (perchHeight × 1.28 × size variance). */
  footOffset: number;
  /** LAND_* phase: flying, approaching a slot, flying the final metres in, standing, lifting off. */
  landPhase: number;
  site: LandingSite | null;
  siteSlot: number;
  /** PURPOSE_* the slot was taken for. */
  sitePurpose: number;
  /** Seconds in the current landing phase. */
  phaseTime: number;
  /** Seconds left on the surface (forage, loaf, nest delivery); roosts have none. */
  landTimer: number;
  landedFor: number;
  /** Seconds before this bird looks for ground to forage on again. */
  landCooldown: number;
  /**
   * The flying bout: seconds of flight (stretched by FLIGHT_FACTOR) before it wants a rest; at or
   * below 0 the bird is looking for somewhere to sit, for `restKind`.
   */
  loafTimer: number;
  /**
   * The bout in `loafTimer` is a whole one (after a completed rest, or drawn at a placement), not a
   * short re-arm after a cut-short sit or a given-up search: only a whole one counts as a rest due.
   */
  fullBout: boolean;
  /** PURPOSE_FORAGE or PURPOSE_LOAF: what the rest that came due is for (rolled once per bout). */
  restKind: number;
  /** Failed rest searches in a row (widens the next search; gives up after a few). */
  restMisses: number;
  /** Seconds on the surface this visit must last before anything but a disturbance ends it. */
  dwellMin: number;
  /** The intention the visit was made with: held while approaching and standing (a visit is a commitment). */
  visitBehavior: BirdBehavior;
  /** The intention this frame before any visit hold (for the queue, and to see when a held change lapses). */
  intent: BirdBehavior;
  /** The species' director behaviour as this bird has adopted it (each bird after its own delay). */
  followBehavior: BirdBehavior;
  /** >= 0: seconds until it adopts the director's new behaviour; -1: nothing pending. */
  followDelay: number;
  /** A group-plan / call override waiting for this bird's own reaction delay. */
  planBehavior: BirdBehavior | null;
  planDelay: number;
  planSeconds: number;
  /** The waiting plan is the hero's own ask (a message reply): it does not wait behind a twig run. */
  planFromHero: boolean;
  /** Turned in for the night (flips after a per-bird delay at dusk and dawn). */
  sleeping: boolean;
  sleepDelay: number;
  /** One or two per flock ignore a director's (daytime) mass roost; at night they sleep like the rest. */
  wakeful: boolean;
  /** Seconds left in the final metres before the landing is given up (set from distance and height). */
  finalBudget: number;
  /** Seconds the final metres' budget has been extended for climbing over boxes in the way. */
  finalClimb: number;
  /** Kingfishers: the last perch by water, which short sorties circle back to. */
  homeX: number;
  homeZ: number;
  homeSet: boolean;
  /** Kingfishers wanting to skim: a point on open water it flies to, then patrols along (see WATER_SEEK_*). */
  waterX: number;
  waterZ: number;
  waterSet: boolean;
  /** Seconds before the next water search (none set) or patrol pick / leash check (set). */
  waterT: number;
  /** The last water search found nothing in reach (cleared by a hit). */
  waterNone: boolean;
  /**
   * The water held is a drawn canal (found only when no open water was in reach): the run nearest the
   * bird when it was last over it (index into CanalRuns, -1 when the water is open water or none is held), and which way along
   * its chain the patrol goes (+1 / -1; 0 until the first patrol pick).
   */
  canalRun: number;
  canalDir: number;
  /** The run the water point (waterX / waterZ) lies on while a canal is held, else -1. */
  canalAim: number;
  /** >0 on a standing bird: it lifts off when this runs out (staggered group departures). */
  takeoffDelay: number;
  /** Seconds before this bird may run another surface search. */
  searchCooldown: number;
  /** Ground pottering: current offset from the slot, the hop in flight and the pecks. */
  walkX: number;
  walkZ: number;
  hopFromX: number;
  hopFromZ: number;
  hopToX: number;
  hopToZ: number;
  hopT: number;
  hopTimer: number;
  peckT: number;
  peckTimer: number;
  /** Seconds left soaring a thermal instead of roosting, after a perch search found nothing. */
  thermalRest: number;
  startleTimer: number;
  energy: number;
  carrying: ResourceKind | null;
  /** Flying seconds left to take a picked-up twig to a nest rim; while > 0 its gather_twigs intention is held. */
  twigRunLeft: number;
  /** ≥ 0: seconds circling a full nest rim near its nest, waiting for a slot; -1 when not waiting. */
  nestWait: number;
  actionTimer: number;
  overrideBehavior: BirdBehavior | null;
  overrideTimer: number;
  activeBehavior: BirdBehavior;
  /** Stable [en, bn] nickname and character, seeded from the slot. */
  name: VoiceLine;
  personality: BirdPersonality;
  /** Obeys a directive's mass "roost_perch" (everyone but the `wakeful` few). */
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
  /** A director-written line (bark-sized, but up to three rows and a longer read). */
  directed: boolean;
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
  /** Who stands where, with each bird's and nest's measured gap above the real surface (allocates). */
  getSurfaceDebug: () => NpcSurfaceDebug;
  /** The real birds near the hero and what just happened, for the director (allocates; call rarely). */
  readScene: (playerPos: THREE.Vector3, cameraPos: THREE.Vector3, playerYaw: number) => NpcScene;
  /** Where the last directive came from and how its lines fared (allocates; diagnostics only). */
  getDirectorDebug: () => NpcDirectorDebugState;
  /** What each bird tried to do and what the world refused, since the last reset (allocates; call rarely). */
  getJournal: () => NpcJournal;
  resetJournal: () => void;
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

/**
 * The free-flight floor at a point: rooftopClearance, except that a box whose top is above the bird
 * (`y`) is left out unless `over` and the point is on its footprint. Those are walls beside or ahead,
 * flown round (or climbed early) by the obstacle avoidance, not reasons to haul the bird up 100 m.
 */
function flightClearance(grid: ColliderGrid, x: number, y: number, z: number, over: boolean): number {
  let highest = 14;
  for (const collider of collisionCandidates(grid, x, z)) {
    const dx = Math.abs(collider.x - x);
    const dz = Math.abs(collider.z - z);
    if (dx > collider.halfWidth + 12 || dz > collider.halfDepth + 12) continue;
    if (collider.top > y && !(over && dx <= collider.halfWidth && dz <= collider.halfDepth)) continue;
    highest = Math.max(highest, collider.top + 10);
  }
  return highest;
}

/** Metres along the unit (ux, uz) from (x, z), within `look`, at which the box padded `pad` is entered (0 if already in); Infinity: missed. */
function rayBoxEntry(
  x: number, z: number, ux: number, uz: number, look: number, c: BuildingCollider, pad: number,
): number {
  let t0 = 0;
  let t1 = look;
  const minX = c.x - c.halfWidth - pad;
  const maxX = c.x + c.halfWidth + pad;
  if (Math.abs(ux) > 1e-6) {
    const a = (minX - x) / ux;
    const b = (maxX - x) / ux;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  } else if (x < minX || x > maxX) {
    return Infinity;
  }
  const minZ = c.z - c.halfDepth - pad;
  const maxZ = c.z + c.halfDepth + pad;
  if (Math.abs(uz) > 1e-6) {
    const a = (minZ - z) / uz;
    const b = (maxZ - z) / uz;
    t0 = Math.max(t0, Math.min(a, b));
    t1 = Math.min(t1, Math.max(a, b));
  } else if (z < minZ || z > maxZ) {
    return Infinity;
  }
  return t0 <= t1 ? t0 : Infinity;
}

/** The approach floor: tops of colliders right under (or 3 m round) a point, plus a small margin; 0 over open ground. */
function approachClearance(grid: ColliderGrid, x: number, z: number): number {
  let highest = 0;
  for (const collider of collisionCandidates(grid, x, z)) {
    if (
      Math.abs(collider.x - x) <= collider.halfWidth + 3
      && Math.abs(collider.z - z) <= collider.halfDepth + 3
    ) {
      highest = Math.max(highest, collider.top + APPROACH_ROOF_CLEARANCE);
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

// ---- Surfaces: where wild birds stand ----------------------------------------------------
const LAND_NONE = 0;
const LAND_APPROACH = 1;
const LAND_FINAL = 2;
const LAND_LANDED = 3;
const LAND_TAKEOFF = 4;

const SITE_GROUND = 1;
const SITE_ROOF = 2;
const SITE_LANDMARK = 3;
const SITE_TREE = 4;
const SITE_NEST = 5;

const PURPOSE_NONE = 0;
const PURPOSE_ROOST = 1;
const PURPOSE_LOAF = 2;
const PURPOSE_FORAGE = 3;
const PURPOSE_NEST = 4;

/** Park lawns are drawn at 0.22 m (world/city/parks.ts), open grounds at 0.19 m, the city plane at 0. */
const PARK_GROUND_Y = 0.22;
const OPEN_GROUND_Y = 0.19;
/**
 * Where a feeding party stands (LandingSite.place; journal `groundPlaces`, debug `groundGroups[].place`),
 * lawns first. Outside the parks: a lake or river bank, airfield grass, bare city ground between
 * buildings, and — last, where a block is solid buildings — a low flat roof used as a feeding floor.
 */
const PLACE_PARK = 0;
const PLACE_OPEN_GROUND = 1;
const PLACE_BANK = 2;
const PLACE_AIRFIELD = 3;
const PLACE_CITY_GROUND = 4;
const PLACE_ROOF = 5;
const GROUND_PLACE_NAMES = ["park", "open_ground", "bank", "airfield_grass", "city_ground", "low_roof"];
/** Banks and bare city ground stand on the city plane (world/city/ground.ts, y 0): water (0.48+) and roads (0.7+) are kept off. */
const CITY_GROUND_Y = 0;
/** Shahjalal's grass infield: a 0.1 m box at local y −0.57 in a group at 0.9 (builders/airport.ts), so its top is 0.38. */
const SHAHJALAL_GRASS_Y = 0.38;
/** Tejgaon's mown grass fills its fence at local y 0.36 in a group at 0.9, GROUND −0.9 (builders/tejgaon-airport.ts). */
const TEJGAON_GRASS_Y = 0.36;
/** Feeding ground outside the parks is looked for within this (metres; lawns keep CREATE_RANGE_FORAGE). */
const CITY_FORAGE_RANGE = 380;
/** Searching order (metres added to the distance): banks and airfield grass, then bare ground, then a low roof. */
const PLACE_SCORE_PENALTY = [0, 0, 0, 0, 45, 130];
/** A joining forager counts a party outside the lawns this much further away (and skips it with a lawn in reach). */
const CITY_JOIN_PENALTY = 90;
/** A party outside the lawns needs room for the smallest feeding party, or the site is not made. */
const CITY_MIN_SLOTS = 5;
/** Banks: rays marched out from the bird (this many, this step in metres) to the first shoreline of open water. */
const BANK_RAYS = 6;
const BANK_RAY_STEP = 22;
/** A bank party's centre stands this far inland of the shoreline the ray found (metres). */
const BANK_SETBACK = 6.5;
/** Every slot outside the lawns keeps this clear of a road's shoulder, water's edge, khal or viaduct (metres). */
const CITY_SLOT_PAD = 1.6;
/** A candidate centre outside the lawns needs this much clear ground round it (metres; a party scatters ~3.5 m). */
const CITY_CENTRE_PAD = 4;
/** Random probes for bare city ground per search (bounded: the shared search tokens pay for these). */
const CITY_GROUND_PROBES = 10;
/** Tree roots (trunks, bananas, bushes) are kept this far from a slot (metres; lawns use 2.4 for crowns). */
const CITY_TRUNK_CLEAR = 2.4;
/** Low roofs only: 1–3 storeys, under the chhad-bagan gardens and water tanks (≥ 10.92 m, build-tile.ts). */
const ROOF_FEED_MIN_TOP = 4;
const ROOF_FEED_MAX_TOP = 10.9;
/** Roof feeders stand this far inside the roof edge and potter at most ROOF_FEED_WALK from their slot (metres). */
const ROOF_FEED_INSET = 2;
const ROOF_FEED_WALK = 0.6;
const ROOF_FEED_SPACING = 2;
/** Nearest candidate roofs a roof-feeding search tries. */
const ROOF_FEED_TRIES = 3;
/** Procedural district tiles are 460 m (procedural-districts/context.ts): a point belongs to one within half that. */
const DISTRICT_TILE_HALF = 230;

/**
 * Airfield grass, in each field's own frame (as world/airfields.ts: origin at its landmark, local +Z down
 * the runway). Shahjalal: bands of the grass infield box (x −460…540, z −1465…1915) clear by 25 m of
 * the runway and its shoulders (|x − 2.5| ≤ 32), both parallel taxiways (x 541…564, −442…−419), the link
 * taxiways (22 m rows), the west apron (x ≤ −380) and the airliner on the east taxiway. Tejgaon: inside
 * its fence, off the runway and shoulders (|x| ≤ 30.5), the taxiway strips (23 m), aprons and windsock.
 */
const SHAHJALAL_GRASS_BANDS = [
  { minX: 60, maxX: 500, minZ: -1275, maxZ: -425 },
  { minX: 60, maxX: 500, minZ: -375, maxZ: 204 },
  { minX: 60, maxX: 500, minZ: 254, maxZ: 875 },
  { minX: 60, maxX: 500, minZ: 925, maxZ: 1720 },
  { minX: -355, maxX: -60, minZ: -275, maxZ: 1075 },
  { minX: -355, maxX: -60, minZ: 1125, maxZ: 1735 },
];
const AIRFIELD_FRAMES = (() => {
  const frame = (lat: number, lon: number, heading: number) => {
    const w = coordinatesToWorld(lat, lon);
    return { x: w.x, z: w.y, cos: Math.cos(heading), sin: Math.sin(heading) };
  };
  const shahjalal = DHAKA_LANDMARKS.find((l) => l.kind === "airport");
  const world = (points: Array<[number, number]>): MapPoint[] => points.map(([lat, lon]) => {
    const w = coordinatesToWorld(lat, lon);
    return [w.x, w.y];
  });
  const sock = coordinatesToWorld(TEJGAON_AIRPORT.windsock[0], TEJGAON_AIRPORT.windsock[1]);
  return {
    shahjalal: shahjalal ? frame(shahjalal.lat, shahjalal.lon, shahjalal.heading ?? 0) : null,
    tejgaon: {
      ...frame(TEJGAON_AIRPORT.centre[0], TEJGAON_AIRPORT.centre[1], TEJGAON_AIRPORT.heading),
      fence: world(TEJGAON_AIRPORT.boundary),
      aprons: TEJGAON_AIRPORT.aprons.map(world),
      taxiways: TEJGAON_AIRPORT.taxiways.map(world),
      runwayHalfX: (TEJGAON_AIRPORT.runway.width + 15) / 2,
      runwayHalfZ: (TEJGAON_AIRPORT.runway.length + 60) / 2,
      sockX: sock.x,
      sockZ: sock.y,
    },
  };
})();
/** Tejgaon's taxiway strips are 23 m wide (builders/tejgaon-airport.ts). */
const TEJGAON_TAXIWAY_HALF = 11.5;

/** Height of the airfield grass at (x, z) with `pad` metres of grass all round it, else −1 (not grass). */
const airfieldGrassY = (x: number, z: number, pad: number): number => {
  const s = AIRFIELD_FRAMES.shahjalal;
  if (s && Math.abs(x - s.x) < 2_000 && Math.abs(z - s.z) < 2_000) {
    const dx = x - s.x;
    const dz = z - s.z;
    const lx = dx * s.cos - dz * s.sin;
    const lz = dx * s.sin + dz * s.cos;
    for (const b of SHAHJALAL_GRASS_BANDS) {
      if (lx > b.minX + pad && lx < b.maxX - pad && lz > b.minZ + pad && lz < b.maxZ - pad) return SHAHJALAL_GRASS_Y;
    }
    return -1;
  }
  const t = AIRFIELD_FRAMES.tejgaon;
  if (Math.abs(x - t.x) > 1_600 || Math.abs(z - t.z) > 1_600) return -1;
  const dx = x - t.x;
  const dz = z - t.z;
  const lx = dx * t.cos - dz * t.sin;
  const lz = dx * t.sin + dz * t.cos;
  if (Math.abs(lx) < t.runwayHalfX + pad && Math.abs(lz) < t.runwayHalfZ + pad) return -1;
  if (Math.hypot(x - t.sockX, z - t.sockZ) < 4 + pad) return -1;
  for (let k = 0; k < 5; k++) {
    const px = x + (k === 1 ? pad : k === 2 ? -pad : 0);
    const pz = z + (k === 3 ? pad : k === 4 ? -pad : 0);
    if (!pointInPolygon(px, pz, t.fence)) return -1;
    for (const apron of t.aprons) if (pointInPolygon(px, pz, apron)) return -1;
  }
  const reach = (TEJGAON_TAXIWAY_HALF + pad) ** 2;
  for (const way of t.taxiways) {
    for (let i = 1; i < way.length; i++) {
      if (distanceToSegmentSquared(x, z, way[i - 1][0], way[i - 1][1], way[i][0], way[i][1]) < reach) return -1;
    }
  }
  return TEJGAON_GRASS_Y;
};

/** The drawn height of open ground at (x, z): park lawn, open ground, airfield grass, else the city plane. */
const groundYAt = (x: number, z: number): number => {
  if (inDhakaPark(x, z, 0)) return PARK_GROUND_Y;
  if (inDhakaOpenGround(x, z, 0)) return OPEN_GROUND_Y;
  const grass = airfieldGrassY(x, z, 0);
  return grass >= 0 ? grass : CITY_GROUND_Y;
};
/** Shared landing sites: settled birds hold sites for minutes now, and night roosts spread over many roofs. */
const MAX_SITES = 32;
const MAX_SITE_SLOTS = 24;
const MAX_GROUND_SLOTS = 16;
const MAX_TREE_SLOTS = 10;
/**
 * Side-by-side spacing on a roof. The models are 1.28 × a 2–3 m wingspan (folded about 0.7 m wide
 * and 1.4 m long), so the brief's 0.6–1.2 m would put birds inside each other; roosters all face
 * the same way, so ~1.3 m reads as a tight row without overlap.
 */
const ROOF_SLOT_SPACING = 1.3;
/** Ground birds face every which way and potter about ~1 m, so they stand further apart. */
const GROUND_SLOT_SPACING = 2.6;
/** Within this many metres of its slot, a bird stops steering and flies itself in. */
const FINAL_RANGE = 28;
/** Approach glide path: metres of height above the slot per metre out (~11°), never below GLIDE_MIN. */
const GLIDE_SLOPE = 0.2;
const GLIDE_MIN = 2.5;
/** Higher than the glide path by this much near the slot: circle down round it first. */
const SPIRAL_EXCESS = 10;
const SPIRAL_RADIUS = 38;
/** Hand over to the final metres only once within this of the glide path. */
const FINAL_EXCESS = 8;
/** Clearance kept over rooftops while approaching a slot (free flight keeps top + 10 m). */
const APPROACH_ROOF_CLEARANCE = 2.5;
/** Approaches give up after this long (spiralling kites from 250 m need ~30 s). */
const APPROACH_LIMIT = 70;
/**
 * The approach floor also samples approachClearance this far along the line to the slot (metres),
 * stopping APPROACH_LINE_SLOT_GAP short of it (the final metres keep their own floor round the slot).
 */
const APPROACH_LINE_SAMPLES = [8, 16, 28];
const APPROACH_LINE_SLOT_GAP = 6;
/**
 * Final metres: a box padded by this much across the path just ahead holds the bird above its top +
 * FINAL_BLOCK_CLEAR (it slows to a crawl and climbs while below), so it goes over, then down.
 */
const FINAL_BLOCK_PAD = 0.6;
const FINAL_BLOCK_CLEAR = 0.5;
/** How far ahead the final metres look for a box in the way: this, plus half a second of flight (metres). */
const FINAL_BLOCK_LOOK = 4;
/** Most extra seconds a final's budget is stretched for time spent climbing over (or held above) boxes (~75 m of climb). */
const FINAL_CLIMB_EXTRA = 20;
const TAKEOFF_SECONDS = 0.8;
/**
 * Take-off: below the tallest box within TAKEOFF_LOOK ahead (padded TAKEOFF_PAD) + TAKEOFF_CLEAR, the
 * bird climbs near-vertically first, for at most TAKEOFF_CLIMB_MAX seconds.
 */
const TAKEOFF_LOOK = 6;
const TAKEOFF_PAD = 0.6;
const TAKEOFF_CLEAR = 1;
const TAKEOFF_CLIMB_MAX = 3;
/** Take-off also looks this many seconds of its current speed further ahead (a faster lift-off sees further). */
const TAKEOFF_LOOK_SECONDS = 0.6;
/**
 * Free flight (and approaches): boxes the bird is below the top of, within AVOID_LOOK_SECONDS of travel
 * (clamped to AVOID_LOOK_MIN..MAX metres), padded AVOID_PAD. One it can climb to top + AVOID_OVER by the
 * time it gets there lifts the floor (top + 10 as before); a taller one is flown round: the bird takes the
 * clear heading nearest the one it wants (AVOID_STEP_COUNT steps of AVOID_STEP radians each way), and keeps
 * the side it picked for AVOID_SIDE_HOLD seconds so it doesn't dither into the wall.
 */
const AVOID_LOOK_SECONDS = 2.5;
const AVOID_LOOK_MIN = 30;
const AVOID_LOOK_MAX = 110;
const AVOID_PAD = 5;
const AVOID_OVER = 4;
const AVOID_STEP = 0.35;
const AVOID_STEP_COUNT = 6;
const AVOID_SIDE_HOLD = 1;
/** Climb assumed for "can it clear it in time": this share of its max climb rate, after this lag (s). */
const AVOID_CLIMB_SHARE = 0.8;
const AVOID_CLIMB_LAG = 0.35;
/** Hero-layered flight (formations, reactions, races) only swerves for a hit this close in time (s), padded less. */
const AVOID_LAYERED_SECONDS = 0.8;
const AVOID_LAYERED_MIN = 12;
const AVOID_LAYERED_PAD = 2.5;
/** A hit on the current heading within this many seconds is imminent: turn rate up to AVOID_TURN_RATE, speed eased. */
const AVOID_URGENT_SECONDS = 1.6;
const AVOID_TURN_RATE = 2.8;
/** Eased speed never drops below this share of the species' slowest cruise (no hovering). */
const AVOID_MIN_SPEED_SHARE = 0.6;
/** Beside a wall (inside its padding), headings within this cosine of straight at it count as blocked. */
const AVOID_SLIDE_DOT = 0.17;
/** A slot (or nest) this close to a taller box's wall, horizontally, counts as inside it (metres). */
const SLOT_WALL_CLEAR = 0.35;
/** Communal nests: ring and cup geometry is ~9.2 m across at scale 1, so it is scaled to ~4.2 m (Lv1). */
const NEST_SCALE = 0.45;
const NEST_LEVEL_GROWTH = 0.12;
/** Cup bottom below the nest origin, and rim top above it, at scale 1 (torus tube 0.82, cup 1.2 tall at -0.35). */
const NEST_BASE_DROP = 0.95;
const NEST_RIM_TOP = 0.82;
const NEST_RIM_RADIUS = 3.8;
const NEST_OUTER_RADIUS = 4.62;
const NEST_SEARCH_RADIUS = 150;
/** A twig carrier only lands on an anchored nest this close (metres). */
const NEST_CARRY_RANGE = 650;
/**
 * A carrier claims a rim slot only this close to its nest (metres; under the 0.2 glide slope's 24 m, so it
 * never has to circle down): further out it just flies there, so the flight in holds no slot from the others.
 */
const NEST_CLAIM_RANGE = 120;
/** A carrier finding the rim full circles the nest at this radius (metres), retrying for a slot. */
const NEST_HOLD_RADIUS: [number, number] = [24, 36];
/** Flying seconds a twig run (pick-up to rim) lasts before the old remote delivery may take the twig. */
const TWIG_RUN_SECONDS = 60;
/** Rim slots beyond the first six, by nest level (the ring grows; they go into the gaps, 1.1 m+ apart). */
const NEST_RIM_EXTRA = [0, 0, 0, 1, 2, 3];
/**
 * Birds are re-placed once 820 m from the hero, so a nest further than this from the hero can't be
 * reached by any carrier: it isn't searched for a surface (an anchored one is still hidden if its
 * surface goes away).
 */
const NEST_ACTIVE_RANGE = 1_600;
/** Anchoring runs one surface search per tick at most (nearest unanchored nest first). */
const NEST_ANCHOR_TICK = 0.4;
/** Retry times (s): an unanchored nest near the hero, one further off, a settled or held nest, a far one. */
const NEST_RETRY_NEAR = 1.5;
const NEST_NEAR_RANGE = 900;
const NEST_RETRY_FAR = 3.5;
const NEST_RETRY_SETTLED = 3;
/** A validly anchored nest that would rather be on the other kind of surface looks again this rarely. */
const NEST_RETRY_BETTER_KIND = 15;
/** No nest appears in view within this of the camera... */
const NEST_CAMERA_GUARD = 160;
/** ...until it has waited this long (s); then it grows in over NEST_FADE_IN seconds. */
const NEST_GUARD_WAIT = 10;
const NEST_FADE_IN = 1.6;
/** How readily each species drops onto open ground to forage (kites never; kingfishers perch by water). */
const GROUND_FORAGE_CHANCE: Record<BirdId, number> = {
  crow: 0.85, shalik: 0.95, doel: 0.8, tiya: 0.35, machhranga: 0, chil: 0,
};
/** Tiles are 460 m (world/procedural-districts/context.ts); a collider's tile centre is within half that. */
const TILE_REACH = 240;

/** Seconds a tired bird soars on a thermal after failing to find a roost before searching again. */
const THERMAL_REST_SECONDS = 20;

// ---- Settling: each bird's own rest/flight rhythm ------------------------------------------
/**
 * Per species, in seconds: `active` is a flying bout between rests (the director's behaviour sets
 * what the bird does in it and stretches it, see FLIGHT_FACTOR); `loaf` a sit on a roof edge,
 * landmark or crown; `forage` a feeding visit (ground; parakeets also feed in crowns; kingfishers
 * "forage" from a hunting perch by water). `ground` is the share of rests spent foraging.
 * The first number of each dwell range is that visit's minimum: nothing but a disturbance ends it sooner.
 */
const REST_HABIT: Record<BirdId, { active: [number, number]; loaf: [number, number]; forage: [number, number]; ground: number }> = {
  // Crows: the robins' bout (was 45–110, the longest of the small birds; with their feeding visits no longer
  // cut short by a shiny it put them near 33% standing by day against 35–45% wanted).
  crow: { active: [40, 95], loaf: [60, 150], forage: [40, 110], ground: 0.5 },
  tiya: { active: [70, 150], loaf: [50, 130], forage: [35, 90], ground: 0.35 },
  chil: { active: [140, 260], loaf: [60, 150], forage: [60, 150], ground: 0 },
  shalik: { active: [35, 85], loaf: [50, 120], forage: [45, 120], ground: 0.65 },
  machhranga: { active: [30, 70], loaf: [50, 120], forage: [40, 100], ground: 0.6 },
  doel: { active: [40, 95], loaf: [60, 140], forage: [35, 90], ground: 0.5 },
};
/**
 * THE tuning knob for how busy the sky is: scales every rest dwell (1 = the habits above;
 * 0.6 ≈ a third more birds aloft, 1.4 ≈ a quieter sky). Active bouts are not scaled.
 */
const SETTLE_REST_SCALE = 1;
/** How much a director behaviour stretches the flying bout (its species' own default counts as 1). */
const FLIGHT_FACTOR: Partial<Record<BirdBehavior, number>> = {
  forage_food: 0.8,
  collect_shinies: 0.9,
  gather_twigs: 1,
  skim_water: 1.1,
  soar_thermal: 1.5,
  migrate_stream: 1.6,
  aerial_play: 1.8,
  share_trade: 1.6,
  flock_player: 2.2,
  scatter_evade: 1.2,
};
/** Per-species caps on FLIGHT_FACTOR (crows: following the hero, trading and play keep them aloft only a little longer). */
const FLIGHT_FACTOR_CAP: Partial<Record<BirdId, Partial<Record<BirdBehavior, number>>>> = {
  // Soaring and streaming come to crows mostly as kites' and their own flock's calls: capped likewise.
  crow: { flock_player: 1.2, share_trade: 1.2, aerial_play: 1.2, soar_thermal: 1.2, migrate_stream: 1.2 },
};
/** A night roost (and a daytime roost) is held at least this long before the bird may leave it. */
const ROOST_MIN_DWELL = 45;
/** A casual reaction to the hero (tag-along up to 20 s, mob, chase) starts only with this much flying bout left. */
const REACTION_REST_MARGIN = 20;
/** Spread of per-bird delays when a species' director behaviour changes (seconds). */
const FOLLOW_DELAY_MIN = 1.5;
const FOLLOW_DELAY_SPREAD = 10;
/** Spread of per-bird delays before turning in at dusk / waking at dawn (seconds). */
const SLEEP_DELAY_MIN = 3;
const SLEEP_DELAY_SPREAD = 40;
/** A group plan identical to the last one applied within this window changes nothing. */
const PLAN_REPEAT_WINDOW = 150;
/** Spread of per-bird delays before a participant answers a group plan (seconds). */
const PLAN_DELAY_SPREAD = 6;
/** Join ranges (metres) when looking for an existing site to share. */
const JOIN_RANGE_FORAGE = 500;
const JOIN_RANGE_LOAF = 320;
const JOIN_RANGE_ROOST = 450;
/** Empty sites linger this long so a group that just left can be re-joined. */
const SITE_IDLE_SECONDS = 15;
/** Where a forage search makes a new ground site (metres; joining reaches JOIN_RANGE_FORAGE). */
const CREATE_RANGE_FORAGE = 420;
/** A ground feeder that picks up a twig stays on for this share of what was left of its visit (then flies it to a nest). */
const FIND_STAY_SHARE = 0.65;
/** A feeder goes along when its party moves on only once this share of its own visit is behind it. */
const PARTY_LEAVE_SHARE = 0.6;
/** Size a feeding party on a lawn grows to (seeded per site): seated companions and birds drawn in stop there. */
const GROUND_GROUP_SIZE: [number, number] = [5, 8];
/** Seconds between draws of one more bird to an occupied lawn (one bird per draw, across all lawns). */
const DRAW_IN_INTERVAL: [number, number] = [4, 7];
/** A ground feeder in flight this close to an occupied lawn, with this share of an average bout or less left, may be drawn down. */
const DRAW_IN_FLIER_RANGE = 400;
const DRAW_IN_BOUT_LEFT = 0.5;
/** A bird loafing on a roof or crown this close, past its minimum dwell, may drop down to join the feeders. */
const DRAW_IN_PERCH_RANGE = 300;
/** A flier is only drawn down if at least this share of the flock is still flying free after it (12 of 26; perched birds always may be). */
const DRAW_IN_AIRBORNE_SHARE = 0.44;
/** Lowest roof a kite sits on (was 28 m, which rejected most of the city: `too_low_for_species`). */
const CHIL_MIN_ROOF = 12;

// ---- Kingfishers find water ------------------------------------------------------------------
/** Rings (metres) and directions probed for open water round a kingfisher that wants to skim. */
const WATER_SEEK_RINGS = [30, 60, 100, 150, 220, 300, 400, 520, 650, 800];
const WATER_SEEK_DIRS = 16;
/** A water point is only taken this near the hero, and not this far behind it: the flock retires free fliers beyond ~820 m, or 460 m behind. */
const FLIER_HERO_LEASH = 650;
const FLIER_HERO_BEHIND = 300;
/** Seconds between searches while none is in reach, and between leash checks while one is held. */
const WATER_SEARCH_EVERY = 3;
const WATER_LEASH_EVERY = 4;
/** Over the water: the next patrol point this far ahead (then nearer), or after this many seconds. */
const WATER_PATROL_AHEAD = [75, 45];
const WATER_PATROL_EVERY = 3.5;
const WATER_PATROL_ANGLES = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, Math.PI];
/** A rest perch is looked for round the water point while it is this near (so it sits beside the water). */
const WATER_PERCH_REACH = 150;
/**
 * Within this of its held canal run's centreline a kingfisher counts as over the canal: the ribbon
 * is 8 m wide, and a bird at cruise speed weaves a little either side of it.
 */
const CANAL_OVER_REACH = 11;
/** A kingfisher this near (m) its canal's line follows it: it is given points ahead along the canal. */
const CANAL_FOLLOW_REACH = 45;
/** Runs either side of the held one checked each frame, so the held run follows the bird along the canal. */
const CANAL_TRACK_RUNS = 3;

// ---- Small parties ---------------------------------------------------------------------------
/**
 * How tightly a species keeps together in free flight: `spread` (radians) of each bird's own offset
 * round its party's shared orbit phase (0: every bird keeps its own phase, as before); `cohesion`
 * scales the boids pull to mates within 95 m; `sep` is the same-species separation radius (16 m
 * for everyone else); `kin` pulls a bird with no mate within 95 m toward the nearest flying one
 * within KIN_RANGE. Parakeets: tight, noisy parties; mynas pairs and small groups; crows loosely.
 */
const PARTY: Record<BirdId, { spread: number; cohesion: number; sep: number; kin: number }> = {
  tiya: { spread: 0.1, cohesion: 1.8, sep: 8, kin: 1 },
  shalik: { spread: 0.16, cohesion: 1.4, sep: 10, kin: 0.8 },
  crow: { spread: 0.45, cohesion: 1, sep: 16, kin: 0.45 },
  doel: { spread: 0, cohesion: 1, sep: 16, kin: 0 },
  machhranga: { spread: 0, cohesion: 1, sep: 16, kin: 0 },
  chil: { spread: 0, cohesion: 1, sep: 16, kin: 0 },
};
/** Seeds each species' parties apart (their shared orbit phases and rates). */
const PARTY_KEY: Record<BirdId, number> = { crow: 1, tiya: 2, chil: 3, shalik: 4, machhranga: 5, doel: 6 };
const KIN_RANGE = 450;
/** Steering (m/s-ish, like the behaviours' own) toward the nearest flying mate, times PARTY.kin. */
const KIN_PULL = 16;
/** A re-placed social bird goes beside a flying mate (this far off it) when that spot is allowed. */
const KIN_PLACE_OFFSET: [number, number] = [10, 28];
/**
 * The mate must be this near the hero (and not this far behind it): under the ~820 m / 360 m behind
 * recycle rule, but wide enough that a spot more than POP_GUARD_DIST from the camera can qualify.
 */
const KIN_PLACE_LEASH = 780;
const KIN_PLACE_BEHIND = 340;
/** Party birds ease their speed to close an along-track gap to their mates (m/s per metre, and at most). */
const KIN_SPEED_GAIN = 0.15;
const KIN_SPEED_MAX = 4;

// ---- Soaring ---------------------------------------------------------------------------------
// (Undirected cruising heights are SPECIES_ECOLOGY.preferredAlt, applied after the behaviour chain.)
/** A soaring kite strokes its wings now and then: a seeded pulse about this often (rad/s), this rare. */
const SOAR_STROKE_RATE = 0.33;
const SOAR_STROKE_GATE = 0.94;
/** Climb rate (m/s) of a kite lifted by its thermal on set wings. */
const SOAR_LIFT_CLIMB = 3.2;
/** Journal flap bands (desired flap weight): gliding below the first, flapping at or above the second. */
const J_FLAP_GLIDE = 0.15;
const J_FLAP_FLAP = 0.4;

// ---- Recycling without pop-in --------------------------------------------------------------
/** No bird is placed or removed inside the camera's view closer than this (metres). */
const POP_GUARD_DIST = 600;
/**
 * A bird on a surface, landing or lifting off is never recycled because the hero flew on; it is
 * only retired once this far from the camera (beyond the ~1,100 m draw distance) and out of frame.
 */
const SETTLED_RETIRE_DIST = 1250;
/** Share of daytime re-placements that seat the bird on a real site ahead instead of in the air (night: all). */
const SEED_SETTLED_DAY = 0.45;
/** Where a seated re-placement looks for its site: this far ahead of the hero (metres), ± the lateral spread. */
const SEED_AHEAD_MIN = 640;
const SEED_AHEAD_SPREAD = 200;
const SEED_LATERAL = 300;
/**
 * After a reseed (first population, teleport) the world may not be in yet: for this long, birds not
 * yet seated are seated on real sites round where they were placed (SEED_SETTLED_DAY of them by day, all at night).
 */
const START_SEAT_WINDOW = 8;
/** A grid swap (the real map revealed) this soon after a reseed seats the start's share again, for another window. */
const START_SEAT_REARM = 45;

// ---- Night ---------------------------------------------------------------------------------
/** A sleeping bird is only flushed by a pass this close (daytime: 70 m, and 20 m for a perched hero). */
const SLEEP_FLUSH_DIST = 22;
const SLEEP_FLUSH_ABOVE = 14;
const SLEEP_CLOSE_DIST = 8;
const SLEEP_STARTLE_DIST = 15;
/** Robins and kingfishers roost alone or in pairs, close to where they are. */
const SOLITARY_ROOST_JOIN_RANGE = 150;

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

/**
 * Communal nests, about one per 1–1.2 km over the built-up city (none closer than ~950 m to another),
 * with one near each launch site and test start. Coordinates come from the district, landmark and
 * park tables (world/landmark-data.ts, world/green-space.ts); each areaName has a Bengali entry in
 * i18n PLACE_NAMES_BN. Parks and lakes nest in trees first, the rest on roofs (see prefersTree).
 * `alt` only places a nest before it is anchored (it is hidden until then).
 */
const NEST_CONFIGS: Array<{ nestId: string; areaName: string; lat: number; lon: number; alt: number; searchRadius?: number }> = [
  { nestId: "nest-hatirjheel", areaName: "Hatirjheel Lake", lat: 23.7668, lon: 90.4132, alt: 46 },
  { nestId: "nest-ramna", areaName: "Ramna Park", lat: 23.7358, lon: 90.4012, alt: 32 },
  { nestId: "nest-dhanmondi", areaName: "Dhanmondi", lat: 23.7485, lon: 90.3765, alt: 38 },
  { nestId: "nest-old-dhaka", areaName: "Old Dhaka", lat: 23.7155, lon: 90.3992, alt: 42 },
  // Old Dhaka, the river and the business district.
  { nestId: "nest-motijheel", areaName: "Motijheel", lat: 23.72726, lon: 90.4212, alt: 40 },
  { nestId: "nest-sadarghat", areaName: "Sadarghat", lat: 23.70615, lon: 90.41124, alt: 40 },
  { nestId: "nest-lalbagh", areaName: "Lalbagh", lat: 23.71825, lon: 90.38809, alt: 40 },
  { nestId: "nest-wari", areaName: "Wari", lat: 23.7167, lon: 90.4167, alt: 40 },
  { nestId: "nest-gulistan", areaName: "Gulistan", lat: 23.7240, lon: 90.4110, alt: 40 },
  { nestId: "nest-hazaribagh", areaName: "Hazaribagh", lat: 23.7320, lon: 90.3684, alt: 40 },
  // The middle city.
  { nestId: "nest-malibagh", areaName: "Malibagh", lat: 23.74991, lon: 90.41326, alt: 40 },
  { nestId: "nest-karwan-bazar", areaName: "Karwan Bazar", lat: 23.75144, lon: 90.39706, alt: 40 },
  { nestId: "nest-farmgate", areaName: "Farmgate", lat: 23.75904, lon: 90.38711, alt: 40 },
  { nestId: "nest-tejgaon", areaName: "Tejgaon I/A", lat: 23.76535, lon: 90.40062, alt: 40 },
  { nestId: "nest-mohammadpur", areaName: "Mohammadpur", lat: 23.76541, lon: 90.35872, alt: 40 },
  // Parliament: its park (Zia Udyan, ~430 m north of the Sangsad launch site), not the landmark's own box.
  { nestId: "nest-zia-udyan", areaName: "Zia Udyan", lat: 23.7661, lon: 90.3793, alt: 30 },
  { nestId: "nest-agargaon", areaName: "Agargaon", lat: 23.77843, lon: 90.38005, alt: 40 },
  { nestId: "nest-mohakhali", areaName: "Mohakhali", lat: 23.77923, lon: 90.3989, alt: 40 },
  // Gulshan, Banani and the north.
  { nestId: "nest-gulshan-1", areaName: "Gulshan 1", lat: 23.77512, lon: 90.41607, alt: 40 },
  { nestId: "nest-korail", areaName: "Korail", lat: 23.7846, lon: 90.4095, alt: 30 },
  { nestId: "nest-gulshan-2", areaName: "Gulshan 2", lat: 23.79483, lon: 90.41424, alt: 40 },
  { nestId: "nest-mirpur-10", areaName: "Mirpur 10", lat: 23.80673, lon: 90.36856, alt: 40 },
  // The airfield is kept clear of buildings and trees for ~540 m round its landmark point (world/airfields.ts
  // AIRFIELD_CLEARANCES): this nest looks further out for the nearest roof or crown beside it.
  { nestId: "nest-airport", areaName: "Hazrat Shahjalal Airport", lat: 23.845004, lon: 90.396455, alt: 40, searchRadius: 800 },
  { nestId: "nest-uttara", areaName: "Uttara", lat: 23.87532, lon: 90.39679, alt: 40 },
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
    // No label yet (never anchored): it is painted when it is made.
    if (!nest.spriteCanvas || !nest.spriteTexture) return;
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

  const makeSite = (id: number): LandingSite => ({
    id,
    active: false,
    kind: 0,
    x: 0,
    y: 0,
    z: 0,
    collider: null,
    grid: null,
    perch: null,
    nest: null,
    capacity: 0,
    slotX: new Float32Array(MAX_SITE_SLOTS),
    slotY: new Float32Array(MAX_SITE_SLOTS),
    slotZ: new Float32Array(MAX_SITE_SLOTS),
    slotYaw: new Float32Array(MAX_SITE_SLOTS),
    owners: new Array<WildBird | null>(MAX_SITE_SLOTS).fill(null),
    idle: 0,
    place: PLACE_PARK,
    parapet: false,
  });
  const sites: LandingSite[] = Array.from({ length: MAX_SITES }, (_, i) => makeSite(i));

  const nests: NestSite[] = NEST_CONFIGS.map((cfg, nestIndex) => {
    const world = coordinatesToWorld(cfg.lat, cfg.lon);
    const mesh = new THREE.Group();
    mesh.name = `DhakaNest:${cfg.nestId}`;
    mesh.position.set(world.x, cfg.alt, world.y);
    // Hidden until it is anchored on a real roof or tree crown.
    mesh.visible = false;
    const body = new THREE.Group();
    body.scale.setScalar(NEST_SCALE);
    mesh.add(body);
    body.add(new THREE.Mesh(nestRingGeom, nestMat));
    const cup = new THREE.Mesh(nestCupGeom, nestMat);
    cup.position.y = -0.35;
    body.add(cup);
    const glowRing = new THREE.Mesh(nestGlowGeom, nestGlowMat);
    glowRing.position.y = 0.28;
    body.add(glowRing);
    const beacon = new THREE.Mesh(nestBeaconGeom, nestBeaconMat);
    beacon.position.y = 17;
    mesh.add(beacon);

    root.add(mesh);
    const rim = makeSite(MAX_SITES + nestIndex);
    rim.kind = SITE_NEST;
    const site: NestSite = {
      nestId: cfg.nestId,
      areaName: cfg.areaName,
      position: mesh.position,
      homeX: world.x,
      homeZ: world.y,
      prefersTree: inDhakaPark(world.x, world.y, 60),
      searchRadius: cfg.searchRadius ?? NEST_SEARCH_RADIUS,
      anchored: false,
      anchorKind: 0,
      anchorCollider: null,
      anchorTree: null,
      surfaceY: 0,
      site: rim,
      twigs: 2,
      level: 1,
      mesh,
      body,
      glowRing,
      beacon,
      sprite: null,
      spriteCanvas: null,
      spriteTexture: null,
      lastPaintKey: "",
      nextAnchorAt: 0,
      guardSince: -1,
      fade: 1,
    };
    rim.nest = site;
    return site;
  });

  /** The nest's floating label (canvas, texture, sprite), made once on its first anchor. */
  const ensureNestLabel = (nest: NestSite) => {
    if (nest.sprite) return;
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
    nest.mesh.add(sprite);
    nest.sprite = sprite;
    nest.spriteCanvas = spriteCanvas;
    nest.spriteTexture = spriteTexture;
    nest.lastPaintKey = "";
    drawNestPill(nest, currentLocale);
  };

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
    return { sprite, material, canvas, texture, bird: null, active: false, age: 0, duration: 3, reply: false, thinking: false, directed: false, hold: 0, offset: new THREE.Vector3(), drift: new THREE.Vector3() };
  });

  const bubbleFont = (locale: Locale, weight: number, size: number) => {
    const styles = typeof document !== "undefined" ? getComputedStyle(document.body) : null;
    const family = locale === "bn"
      ? `${styles?.getPropertyValue("--font-bangla").trim() || "sans-serif"}, sans-serif`
      : `${styles?.getPropertyValue("--font-latin-display").trim() || "sans-serif"}, system-ui, sans-serif`;
    return `${weight} ${size}px ${family}`;
  };

  // Grapheme clusters, so a Bangla vowel sign or conjunct is never split from its consonant.
  const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" })
    : null;
  const graphemes = (text: string): string[] => (
    segmenter ? Array.from(segmenter.segment(text), (part) => part.segment) : Array.from(text)
  );
  /** Longest grapheme prefix of `word` that still fits `maxWidth` (at least one grapheme). */
  const fittingPrefix = (ctx: CanvasRenderingContext2D, word: string, maxWidth: number, suffix = ""): string => {
    const parts = graphemes(word);
    let n = parts.length;
    while (n > 1 && ctx.measureText(`${parts.slice(0, n).join("")}${suffix}`).width > maxWidth) n--;
    return parts.slice(0, n).join("");
  };

  // Word-wraps into at most maxLines rows (hard-breaking a word wider than a row), ending with
  // an ellipsis if the text is cut short. `wrapCut` reports whether it was.
  let wrapCut = false;
  const wrapText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] => {
    const words = text.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";
    let cut = false;
    for (let w = 0; w < words.length && !cut; w++) {
      let word = words[w];
      const next = current ? `${current} ${word}` : word;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
        continue;
      }
      if (current) {
        lines.push(current);
        current = "";
        if (lines.length === maxLines) {
          cut = true;
          break;
        }
      }
      // A single word wider than a whole row: break it across rows.
      while (ctx.measureText(word).width > maxWidth) {
        if (lines.length === maxLines - 1) break;
        const head = fittingPrefix(ctx, word, maxWidth);
        lines.push(head);
        word = word.slice(head.length);
      }
      current = word;
    }
    if (current && !cut) lines.push(current);
    if (lines.length === 0) {
      wrapCut = false;
      return [""];
    }
    let last = lines[lines.length - 1];
    if (cut || ctx.measureText(last).width > maxWidth) {
      last = fittingPrefix(ctx, last, maxWidth, "…");
      lines[lines.length - 1] = `${last.trimEnd()}…`;
      cut = true;
    }
    wrapCut = cut;
    return lines;
  };

  const paintBubble = (bubble: SpeechBubble, title: string, text: string, locale: Locale) => {
    const ctx = bubble.canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, BUBBLE_W, BUBBLE_H);
    const pad = 22;
    const titleSize = locale === "bn" ? 21 : 19;
    let textSize = bubble.reply ? (locale === "bn" ? 27 : 25) : (locale === "bn" ? 30 : 28);
    const tail = 16;
    const maxWidth = BUBBLE_W - pad * 2 - 8;
    ctx.font = bubbleFont(locale, 500, textSize);
    let lines = bubble.thinking ? ["…"] : wrapText(ctx, text, maxWidth, bubble.reply || bubble.directed ? 3 : 2);
    // A director's line that doesn't fit three rows steps its type down a little before it
    // falls back to an ellipsis (painted once per bubble, so the retries are cheap).
    const minSize = locale === "bn" ? 22 : 20;
    while (bubble.directed && wrapCut && textSize - 2 >= minSize) {
      textSize -= 2;
      ctx.font = bubbleFont(locale, 500, textSize);
      lines = wrapText(ctx, text, maxWidth, 3);
    }
    const lineH = textSize * 1.28;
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
      // A party within its own species (was the global slot / flockSize, which split one parakeet
      // and one myna off from the rest of their kind onto a different stream and orbit).
      flockId: Math.floor(speciesIndex / Math.max(2, ecology.flockSize)),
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
      perchCooldown: 0,
      footOffset: birdById(birdId).perchHeight * 1.28 * (0.94 + seededUnit((i + 1) * 1.6180339 * 3.1) * 0.14),
      landPhase: LAND_NONE,
      site: null,
      siteSlot: -1,
      sitePurpose: PURPOSE_NONE,
      phaseTime: 0,
      landTimer: 0,
      landedFor: 0,
      landCooldown: 4 + seededUnit((i + 1) * 3.77) * 20,
      // Overwritten when the bird is first placed: placeBirdAhead() draws it over the whole bout.
      loafTimer: REST_HABIT[birdId].active[1],
      fullBout: true,
      restKind: PURPOSE_LOAF,
      restMisses: 0,
      dwellMin: 0,
      visitBehavior: ecology.defaultBehavior,
      intent: ecology.defaultBehavior,
      followBehavior: activeDirective.directives[birdId]?.behavior ?? ecology.defaultBehavior,
      followDelay: -1,
      planBehavior: null,
      planDelay: 0,
      planSeconds: 0,
      planFromHero: false,
      sleeping: false,
      sleepDelay: -1,
      wakeful: (birdId === "crow" && speciesIndex === 2) || (birdId === "tiya" && speciesIndex === 3),
      finalBudget: 12,
      finalClimb: 0,
      homeX: 0,
      homeZ: 0,
      homeSet: false,
      waterX: 0,
      waterZ: 0,
      waterSet: false,
      waterT: seededUnit((i + 1) * 5.03) * 2,
      waterNone: false,
      canalRun: -1,
      canalDir: 0,
      canalAim: -1,
      takeoffDelay: 0,
      searchCooldown: seededUnit((i + 1) * 2.41) * 2,
      walkX: 0,
      walkZ: 0,
      hopFromX: 0,
      hopFromZ: 0,
      hopToX: 0,
      hopToZ: 0,
      hopT: -1,
      hopTimer: 1,
      peckT: -1,
      peckTimer: 1,
      thermalRest: 0,
      startleTimer: 0,
      energy: 65 + (i % 7) * 5,
      carrying: null,
      twigRunLeft: 0,
      nestWait: -1,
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
      roostEligible: !((birdId === "crow" && speciesIndex === 2) || (birdId === "tiya" && speciesIndex === 3)),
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

  // ---- Journal (measurement only) ----------------------------------------------------------
  // What each wild bird was trying to do and what the world would not let it do. Always on: per
  // frame it only writes typed arrays and plain counters, and the event ring is pre-allocated.
  // Nothing here feeds back into behaviour. Hooks into the simulation are tagged
  // `journal:<family>` (families A–G as in NpcJournal); getJournal() builds the JSON on demand.
  const J_SPECIES = Object.keys(SPECIES_ECOLOGY) as BirdId[];
  const J_NSP = J_SPECIES.length;
  const J_SP_INDEX = {} as Record<BirdId, number>;
  for (let k = 0; k < J_NSP; k++) J_SP_INDEX[J_SPECIES[k]] = k;
  /** Species whose flocks are meant to stay together (flockSize ≥ 4): crows, parakeets, mynas. */
  const J_SOCIAL = J_SPECIES.map((id) => SPECIES_ECOLOGY[id].flockSize >= 4);
  const J_NBEH = BIRD_BEHAVIORS.length;
  const J_BEH_INDEX = {} as Record<BirdBehavior, number>;
  for (let k = 0; k < J_NBEH; k++) J_BEH_INDEX[BIRD_BEHAVIORS[k]] = k;
  const JB_ROOST = J_BEH_INDEX.roost_perch;
  const JB_TWIGS = J_BEH_INDEX.gather_twigs;
  const JB_SKIM = J_BEH_INDEX.skim_water;
  const J_STATES = ["flying", "approaching", "final_metres", "on_ground", "on_roof", "on_landmark", "in_tree", "on_nest_rim", "taking_off"];
  const J_NST = J_STATES.length;
  const J_SOURCES = ["hero_call", "reaction_to_hero", "low_energy", "override", "director", "director_roost_ineligible_default", "species_default", "night_roost"];
  const J_NSRC = J_SOURCES.length;
  /** How a twig fly-in ended short of claim range (the run's own endings first, in jRunEnd's order). */
  const J_FLYIN_LOST = [
    "other", "hero_call", "startled", "timed_out", "dropped_at_dusk", "retired_out_of_view", "reaction", "nest_out_of_reach",
    "landed_elsewhere",
  ];
  const JF_HERO = 1;
  const JF_STARTLED = 2;
  const JF_TIMED_OUT = 3;
  const JF_DUSK = 4;
  const JF_RETIRED = 5;
  const JF_REACTION = 6;
  const JF_OUT_OF_REACH = 7;
  const JF_ELSEWHERE = 8;
  const JS_NIGHT = 7;
  const JS_HERO = 0;
  const JS_REACTION = 1;
  const JS_LOW_ENERGY = 2;
  const JS_OVERRIDE = 3;
  const JS_DIRECTOR = 4;
  const JS_ROOST_INELIGIBLE = 5;
  const JS_DEFAULT = 6;
  /** Indexed by PURPOSE_* − 1. */
  const J_PURPOSES = ["roost", "loaf", "forage", "nest"];
  const J_PURPOSE_NAMES = ["none", ...J_PURPOSES];
  const J_REASONS = [
    "none",
    "no_search_token",
    "site_pool_full",
    "no_lawn_bank_airfield_grass_bare_ground_or_low_roof_in_range",
    "ground_spots_rejected",
    "ground_site_no_slots",
    "no_tree_crown_in_range",
    "no_tree_crown_near_water",
    "tree_crowns_all_taken",
    "no_roof_landmark_or_tree_in_range",
    "all_roost_candidates_rejected",
    "no_anchored_nest_within_650m",
    "nest_rim_full",
    "species_roll_declined",
    "slot_blocked_by_perched_hero",
    "gate_busy_hero_reaction_or_startle",
    "gate_night_no_ground_forage",
    "gate_land_cooldown_after_visit",
    "gate_perch_cooldown",
    "searching",
    "feeding_ground_tiles_not_loaded",
    "flying_to_nest",
  ];
  const J_NR = J_REASONS.length;
  const JR_TOKEN = 1;
  const JR_POOL = 2;
  const JR_NO_GROUND = 3;
  const JR_GROUND_REJECTED = 4;
  const JR_GROUND_NO_SLOTS = 5;
  const JR_NO_TREE = 6;
  const JR_NO_TREE_WATER = 7;
  const JR_TREES_TAKEN = 8;
  const JR_NO_SURFACE = 9;
  const JR_ROOST_REJECTED = 10;
  const JR_NO_NEST = 11;
  const JR_RIM_FULL = 12;
  const JR_HERO_SLOT = 14;
  const JR_GATE_BUSY = 15;
  const JR_GATE_NIGHT = 16;
  const JR_GATE_PERCH_COOLDOWN = 18;
  const JR_SEARCHING = 19;
  const JR_GROUND_TILES = 20;
  /** Not a failure: a twig carrier still beyond NEST_CLAIM_RANGE of its nest (it claims a rim slot on the way in). */
  const JR_TO_NEST = 21;
  const J_CAUSES = [
    "unattributed",
    "plans_changed",
    "approach_timeout_45s",
    "approach_slot_over_900m",
    "final_timeout_12s",
    "final_lost_site",
    "map_grid_swap",
    "hero_flush",
    "hero_fast_pass_startle",
    "hero_within_20m",
    "hero_low_over_lawn",
    "hero_call",
    "recycled_ahead_of_hero",
    "nest_re_anchored",
    "density_reduced",
    "director_line",
    "director_group_plan",
    "visit_done",
    "party_moves_on",
    "landed_without_site",
    "drawn_to_feeders",
  ];
  const J_NCAUSE = J_CAUSES.length;
  const JC_NONE = 0;
  const JC_PLANS = 1;
  const JC_APPROACH_TIMEOUT = 2;
  const JC_APPROACH_FAR = 3;
  const JC_FINAL_TIMEOUT = 4;
  const JC_FINAL_LOST = 5;
  const JC_GRID_SWAP = 6;
  const JC_FLUSH = 7;
  const JC_STARTLE = 8;
  const JC_HERO_CLOSE = 9;
  const JC_HERO_LAWN = 10;
  const JC_HERO_CALL = 11;
  const JC_RECYCLED = 12;
  const JC_NEST_MOVED = 13;
  const JC_DENSITY = 14;
  const JC_GROUP_PLAN = 16;
  const JC_VISIT_DONE = 17;
  const JC_PARTY = 18;
  const JC_NO_SITE = 19;
  const JC_DRAWN = 20;
  /** journal:S — how a bird came to a ground site (its own rest, recruited at a landing, drawn in from flight / a perch, seated). */
  const J_GROUND_VIA = ["ownRest", "recruitedAtLanding", "drawnInFromFlight", "drawnInFromPerch", "seated"];
  const JV_OWN = 0;
  const JV_RECRUITED = 1;
  const JV_DRAWN_FLIGHT = 2;
  const JV_DRAWN_PERCH = 3;
  const JV_SEATED = 4;
  const J_INTERRUPTED = ["nothing", "standing_on_ground", "standing_elsewhere", "landing", "carrying"];
  const J_NINT = J_INTERRUPTED.length;
  const J_GROUND_REJECT = [
    "outside_park_or_ground_inset", "open_water", "building", "tree_trunk",
    "road_water_or_viaduct", "district_tile_not_loaded", "airfield_paving_or_lawn_airfield_edge", "low_roof_unsuitable",
  ];
  const JG_OUTSIDE = 0;
  const JG_WATER = 1;
  const JG_BUILDING = 2;
  const JG_TREE = 3;
  const JG_ROAD = 4;
  const JG_TILE = 5;
  const JG_PAVING = 6;
  const JG_ROOF = 7;
  const J_ROOF_TALLY = [
    "landmark_column_collider",
    "elevated_road_deck",
    "flat_clearing_no_height",
    "too_low_for_species",
    "too_high_for_species",
    "previously_rejected_cache",
    "footprint_half_under_3.5m",
    "already_a_site",
    "passed_filters_in_range",
    "no_slots_parapet_furniture_or_small",
    "no_slots_fallback_disc",
  ];
  const JRF_TAKEN = 7;
  const JRF_PASSED = 8;
  const JRF_PARAPET_EMPTY = 9;
  const JRF_DISC_EMPTY = 10;
  const J_LANDMARK_TALLY = ["perches_in_range", "too_low_under_6m", "already_a_site", "only_spot_under_perched_hero"];
  const J_TREE_TALLY = ["no_tree_grid_yet", "crowns_in_range", "result_none_in_range", "result_all_taken", "result_none_near_water", "result_ok"];
  const J_SITE_KINDS = ["none", "ground", "roof", "landmark", "tree", "nest_rim"];
  const J_CAP_BUCKETS = ["1", "2-3", "4-7", "8-15", "16+"];
  const J_WATER_BUCKETS = ["over_water", "lt_50m", "lt_150m", "lt_300m", "lt_600m", "lt_1000m", "none_within_1000m"];
  const J_WATER_RINGS = [25, 50, 100, 150, 225, 300, 450, 600, 800, 1000];
  /** A skimmer's water this frame: no reading, no search made yet, none in reach, flying to it, over it. */
  const J_WS_NONE = 0;
  const J_WS_SEARCHING = 1;
  const J_WS_NONE_IN_RANGE = 2;
  const J_WS_TO_WATER = 3;
  const J_WS_OVER = 4;
  /** Over the drawn canal it holds (a kingfisher only); counted in overWaterSeconds too. */
  const J_WS_OVER_CANAL = 5;
  const J_WS_NAMES = ["unread", "not_searched_yet", "none_in_range", "flying_to_water", "over_water", "over_canal"];
  /** Height above the surface under the bird (metres): band upper edges, and their names. */
  const J_HEIGHT_EDGES = [10, 20, 40, 80, 150];
  const J_HEIGHT_BANDS = ["lt_10m", "lt_20m", "lt_40m", "lt_80m", "lt_150m", "ge_150m"];
  /** Party size of a flier: itself plus same-species fliers within J_PARTY_RADIUS. */
  const J_PARTY_RADIUS = 40;
  const J_PARTY_BUCKETS = ["1", "2", "3-6", "7+"];
  const J_WATER_RING_BUCKET = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5];
  const J_WATER_DIRS = 12;
  const jWaterCos = new Float64Array(J_WATER_DIRS);
  const jWaterSin = new Float64Array(J_WATER_DIRS);
  for (let a = 0; a < J_WATER_DIRS; a++) {
    jWaterCos[a] = Math.cos((a / J_WATER_DIRS) * Math.PI * 2);
    jWaterSin[a] = Math.sin((a / J_WATER_DIRS) * Math.PI * 2);
  }
  const J_GEO_CLASSES = ["flying", "approaching", "final_metres", "taking_off"];
  const J_NGEO = J_GEO_CLASSES.length;
  const J_GEO_KINDS = ["building", "landmark_collider", "inside_road_deck", "under_road_deck"];
  const J_GOALS = ["none", "slot_ground", "slot_roof", "slot_landmark", "slot_tree", "slot_nest_rim", "twig_nest_anchored", "twig_nest_unanchored", "race_target"];
  const J_NEST_FIELDS = [
    "secondsAnchored",
    "secondsUnanchoredWhileCarriersWantIt",
    "anchorSearches",
    "anchored",
    "reAnchored",
    "unanchoredSurfaceLost",
    "heldOnMissingSurface",
    "cameraGuardSkips",
    "failNoRoofCandidate",
    "failRoofNoClearSpot",
    "failRoofDiscTooSmall",
    "failNoTree",
    "rimDeliveries",
    "remoteDeliveries",
    "rimFull",
    "anchoredInStartWindow",
    "anchoredOutOfView",
    "anchoredInViewFadedIn",
    "cameraGuardWaitedOut",
    "skippedBeyondRange",
    "betterKindSearches",
    "rimClaimsAfterNearestFull",
  ];
  const J_NNF = J_NEST_FIELDS.length;
  const JN_ANCHORED_SEC = 0;
  const JN_UNANCHORED_WANTED_SEC = 1;
  const JN_SEARCHES = 2;
  const JN_ANCHORED = 3;
  const JN_REANCHORED = 4;
  const JN_UNANCHORED = 5;
  const JN_HELD_INVALID = 6;
  const JN_CAMERA_GUARD = 7;
  const JN_FAIL_NO_ROOF = 8;
  const JN_FAIL_NO_CLEAR = 9;
  const JN_FAIL_DISC = 10;
  const JN_FAIL_NO_TREE = 11;
  const JN_RIM = 12;
  const JN_REMOTE = 13;
  const JN_RIM_FULL = 14;
  const JN_START_WINDOW = 15;
  const JN_OUT_OF_VIEW = 16;
  const JN_FADED_IN = 17;
  const JN_GUARD_WAITED = 18;
  const JN_BEYOND_RANGE = 19;
  const JN_BETTER_KIND = 20;
  const JN_FALL_THROUGH = 21;
  const J_EVENT_KINDS = [
    "inside_building",
    "inside_landmark_collider",
    "inside_road_deck",
    "under_road_deck",
    "perch_gap",
    "perch_orphaned",
    "below_ground_or_water",
    "stuck_on_goal",
    "approach_aborted",
    "search_failed",
    "recycle_pop_in",
    "recycle_vanished_in_view",
    "nest_anchor_failed",
  ];
  const JE_INSIDE = 0;
  const JE_GAP = 4;
  const JE_ORPHAN = 5;
  const JE_BELOW = 6;
  const JE_STUCK = 7;
  const JE_ABORT = 8;
  const JE_SEARCH = 9;
  const JE_POP_IN = 10;
  const JE_VANISH = 11;
  const JE_NEST = 12;
  const J_EVENTS_PER_KIND = 3;
  // Thresholds (also reported in getJournal().thresholds).
  const J_GEO_SAMPLE = 0.25;
  const J_SOCIAL_SAMPLE = 0.5;
  const J_HERO_SAMPLE = 0.25;
  const J_WATER_SAMPLE = 2;
  const J_GAP = 0.6;
  const J_DECK_DEPTH = 2;
  const J_LOW_ENERGY = 24;
  const J_SHORT_SIT = 5;
  const J_STUCK_SECONDS = 8;
  const J_STUCK_PROGRESS = 1;
  const J_OVERLAP = 1.5;
  const J_PERCH_OVERLAP = 0.6;
  /** Folded birds are ~0.7 m wide and 1.4 m long (ROOF_SLOT_SPACING is 1.3 m for that reason). */
  const J_PERCH_TIGHT = 1;
  const J_ALONE_RADIUS = 150;
  const J_POP_RADIUS = 200;
  const J_DENSE_RADIUS = 90;
  const J_DENSE_MIN = 12;
  const J_FLOOR_PUSH_MIN = 0.5;
  const J_TELEPORT = 150;

  const jCounters: Float64Array[] = [];
  const jf = (n: number) => {
    const a = new Float64Array(n);
    jCounters.push(a);
    return a;
  };
  // A
  const jBudget = jf(J_NSP * J_NBEH * J_NST);
  const jSrcSec = jf(J_NSP * J_NSRC);
  const jThermalRestSec = jf(J_NSP);
  const jStartleSec = jf(J_NSP);
  const jBirdSec = jf(J_NSP);
  // B
  const jWantSec = jf(J_NSP * 4);
  const jBlockSec = jf(J_NSP * 4 * J_NR);
  const jFail = jf(J_NSP * 4 * J_NR);
  // Candidate tallies are per species (the species of the bird whose createSite() call is running).
  const jGroundSpotRej = jf(J_NSP * J_GROUND_REJECT.length);
  const jGroundSlotRej = jf(J_NSP * J_GROUND_REJECT.length);
  const jRoofTally = jf(J_NSP * J_ROOF_TALLY.length);
  const jLandTally = jf(J_NSP * J_LANDMARK_TALLY.length);
  const jTreeTally = jf(J_NSP * J_TREE_TALLY.length);
  const jSitesKind = jf(J_SITE_KINDS.length);
  const jSitesCap = jf(J_SITE_KINDS.length * J_CAP_BUCKETS.length);
  const jSkimWant = jf(J_NSP);
  const jSkimBucketSec = jf(J_NSP * J_WATER_BUCKETS.length);
  const jCarrySec = jf(J_NSP * 3);
  const jNest = jf(nests.length * J_NNF);
  const jStarted = jf(J_NSP * J_SITE_KINDS.length);
  const jCompleted = jf(J_NSP * J_SITE_KINDS.length);
  const jAbort = jf(J_NCAUSE);
  const jAbortSp = jf(J_NSP);
  const jPlans = jf(5 * 5);
  // C
  const jGeoSec = jf(J_NSP * J_NGEO * 4);
  const jGeoInc = jf(J_NSP * J_NGEO * 4);
  const jInsideBeh = jf(J_NBEH);
  const jFloorSec = jf(J_NSP);
  const jFloorSum = jf(J_NSP);
  const jFloorMax = jf(J_NSP);
  const jFloorAboveBand = jf(J_NSP);
  const jBandFly = jf(J_NSP);
  const jBandAbove = jf(J_NSP);
  const jBandBelow = jf(J_NSP);
  const jClampLow = jf(J_NSP);
  const jClampHigh = jf(J_NSP);
  const jGapSec = jf(J_NSP);
  const jGapInc = jf(J_NSP);
  const jOrphanSec = jf(J_NSP);
  const jOrphanInc = jf(J_NSP);
  const jOrphanKind = jf(J_SITE_KINDS.length);
  // D
  const jDep = jf(J_NCAUSE);
  const jDepSit = jf(J_NCAUSE);
  const jDepShort = jf(J_NCAUSE);
  const jSitN = jf(J_NSP);
  const jSitSum = jf(J_NSP);
  const jSitShort = jf(J_NSP);
  const jRecycleSp = jf(J_NSP);
  const jYank = jf(J_NSRC * J_NINT);
  const jSyncSum = jf(J_NSP);
  const jSyncN = jf(J_NSP);
  // E
  const jEnergySum = jf(J_NSP);
  const jEnergyMin = new Float64Array(J_NSP).fill(Infinity);
  const jLowEnergy = jf(J_NSP);
  const jNightFly = jf(J_NSP);
  const jNightPerch = jf(J_NSP);
  const jSlow = jf(J_NSP);
  const jFast = jf(J_NSP);
  const jSpeedClampSec = jf(J_NSP);
  const jTurnSatSec = jf(J_NSP);
  const jStuckSec = jf(J_NSP);
  const jStuckInc = jf(J_NSP);
  const jStuckGoal = jf(J_GOALS.length);
  // F
  const jNnSum = jf(J_NSP);
  const jNnN = jf(J_NSP);
  const jOverlapSec = jf(J_NSP);
  const jAloneSec = jf(J_NSP);
  // F (appended): every species — sampled air seconds, alone from fliers, and party size of fliers.
  const jAirSec = jf(J_NSP);
  const jAloneFlySec = jf(J_NSP);
  const jPartySec = jf(J_NSP * J_PARTY_BUCKETS.length);
  const jKinNearSum = jf(J_NSP);
  // B (appended): skimmers and water.
  const jSkimState = jf(J_NSP * J_WS_NAMES.length);
  const jWaterFound = jf(J_NSP);
  const jWaterMissed = jf(J_NSP);
  const jSkimPerchBeside = jf(J_NSP);
  const jSkimPerchAway = jf(J_NSP);
  // C (appended): height above the surface under the bird (sampled), undirected cruising and all free flight.
  const jCruiseSec = jf(J_NSP);
  const jCruiseHSum = jf(J_NSP);
  const jCruiseBand = jf(J_NSP * J_HEIGHT_BANDS.length);
  const jFreeHSec = jf(J_NSP);
  const jFreeHSum = jf(J_NSP);
  // E (appended): soaring a thermal in free flight, by flap weight.
  const jSoarSec = jf(J_NSP);
  const jSoarGlideSec = jf(J_NSP);
  const jSoarLightSec = jf(J_NSP);
  const jSoarFlapSec = jf(J_NSP);
  const jSoarFlapSum = jf(J_NSP);
  // S (settling): dwell by site kind, visits ended before their minimum dwell, surface share, rests due.
  const jDwellN = jf(J_SITE_KINDS.length);
  const jDwellSum = jf(J_SITE_KINDS.length);
  const jDwellShort = jf(J_SITE_KINDS.length);
  const jDwellMinMet = jf(J_SITE_KINDS.length);
  const jEarly = jf(J_NCAUSE);
  const jDaySurf = jf(J_NSP);
  const jDayAll = jf(J_NSP);
  const jRestDue = jf(J_NSP * 2);
  /** Birds seated straight onto a site (start of a reseed, re-placements), by species × forage/loaf/roost. */
  const jSeated = jf(J_NSP * 3);
  /** Arrivals on ground sites by how the bird came there (J_GROUND_VIA). */
  const jGroundVia = jf(J_GROUND_VIA.length);
  /** journal:B/F — ground sites made, and bird-seconds standing on them, by GROUND_PLACE_NAMES. */
  const jPlaceSites = jf(GROUND_PLACE_NAMES.length);
  const jPlaceSec = jf(GROUND_PLACE_NAMES.length);
  /** journal:B — twig runs: changes held back until the twig was delivered, and changes that cut a twig carry, by J_SOURCES. */
  const jTwigDefer = jf(J_NSRC);
  const jTwigYank = jf(J_NSRC);
  /** journal:B — twig fly-ins (a carrier on its way to its nest, no slot yet) that ended without reaching claim range, by J_FLYIN_LOST. */
  const jFlyInLost = jf(J_FLYIN_LOST.length);
  /**
   * journal:S — per species: seconds a rest was due while a reaction, hero call or startle kept the bird up;
   * casual reactions not started because the bird's rest was near; birds standing when the journal was reset.
   */
  const jRestDueBusy = jf(J_NSP);
  const jReactHeld = jf(J_NSP);
  const jAtReset = jf(J_NSP);
  /** journal:S — day seconds standing, by species and how the sit began (J_ARRIVALS). */
  const J_ARRIVALS = ["own_rest", "recruited", "drawn_from_flight", "drawn_from_perch", "seated", "standing_at_reset", "nest_rim"];
  const JA_AT_RESET = 5;
  const JA_NEST = 6;
  const jSurfVia = jf(J_NSP * J_ARRIVALS.length);
  /** journal:C — largest standing gap (feet over the highest surface under them) by place. */
  const J_STAND_PLACES = [...GROUND_PLACE_NAMES, "roof", "landmark", "tree", "nest_rim"];
  const jGapMaxPlace = jf(J_STAND_PLACES.length);
  /** journal:B (appended) — water searches that found a drawn canal (no open water in reach; also counted in jWaterFound). */
  const jCanalFound = jf(J_NSP);
  // Scalars (G and a few singletons); reset zeroes every field.
  const jc = {
    t0: 0, sim: 0, birdSec: 0, heroDist: 0, teleports: 0, heroPark: 0, heroOpen: 0, heroWater: 0, heroDense: 0,
    heroResting: 0, day: 0, night: 0, model: 0, local: 0, flushes: 0, flushBirds: 0, poolFull: 0, recycles: 0,
    popIn: 0, vanish: 0, dropPerched: 0, dropLanding: 0, reseeds: 0, parapet: 0, disc: 0, approachDone: 0,
    approachDurSum: 0, approachDurMax: 0, finalN: 0, finalHSum: 0, finalHMax: 0, finalBelow: 0, belowSec: 0,
    belowInc: 0, perchOverlapSec: 0, perchTightSec: 0, twigRim: 0, twigRemote: 0, twigSteerUnanchored: 0, twigSteerDiffers: 0,
    twigNoNest: 0, rimFull: 0, joinFull: 0, insideSpeedSum: 0, insideSpeedN: 0, groundGroup: 0, groundGroupX: 0, groundGroupZ: 0, groundGroupT: 0,
    surfaceGroup: 0, surfaceGroupKind: 0, surfaceGroupX: 0, surfaceGroupZ: 0, surfaceGroupT: 0,
    qN: 0, qApplied: 0, qLapsed: 0, qWaitSum: 0, qWaitMax: 0, adoptN: 0, adoptSum: 0, adoptMax: 0,
    planJoinN: 0, planDelaySum: 0, planDelayMax: 0, planRepeats: 0, planSkipBusy: 0, planApplied: 0,
    forageFallback: 0, restGiveUp: 0, spiralSec: 0, sleepTurns: 0, roostUpgrades: 0,
    seededSettled: 0, seatedAtStart: 0, retiredSettled: 0, recycleRefused: 0, recycleDeferred: 0, sleepWakes: 0,
    rimFullSearches: 0, rimWaitSec: 0, rimWaitEnds: 0, rimWaitSum: 0, rimWaitMax: 0, rimWaitGaveUp: 0,
    rimFullHoldApproach: 0, rimFullHoldFinal: 0, rimFullHoldStanding: 0, rimHeldN: 0, rimHeldSum: 0,
    twigRuns: 0, twigRunDelivered: 0, twigRunHero: 0, twigRunStartled: 0, twigRunTimedOut: 0, twigRunDusk: 0,
    flyIns: 0, flyInReached: 0, flyInKept: 0, flyInSec: 0, flyInStartDistSum: 0, flyInReachSum: 0, flyInReachMax: 0,
    twigRemoteNoNest: 0, twigRemoteRunOver: 0, twigRemoteRunOverInReach: 0,
  };
  const jLocalReasons: Record<string, number> = {};
  // Directive synchrony: a pending 1 s window after each directive, then a small ring of results.
  const J_SYNC_RING = 12;
  const jSyncT = new Float64Array(J_SYNC_RING);
  const jSyncSrc = new Uint8Array(J_SYNC_RING);
  const jSyncFrac = new Float64Array(J_SYNC_RING * J_NSP);
  const jSyncDir = new Uint8Array(J_SYNC_RING * J_NSP);
  let jSyncNext = 0;
  let jSyncCount = 0;
  let jSyncPendingT0 = -1;
  let jSyncPendingSrc = 0;
  const jSyncPendingDir = new Uint8Array(J_NSP);
  const jTmpN = new Float64Array(J_NSP);
  const jTmpC = new Float64Array(J_NSP);
  // Event ring: J_EVENTS_PER_KIND recent samples per kind, each kind at most once a second.
  // Inside-collider events also carry the phase, the box's top, how deep in from its nearest wall, and the site kind.
  const jEvents = Array.from({ length: J_EVENT_KINDS.length * J_EVENTS_PER_KIND }, () => ({
    used: false, t: 0, slot: -1, nest: -1, x: 0, y: 0, z: 0, detail: "", value: 0,
    phase: "", top: 0, depth: 0, site: "",
  }));
  const jEventCursor = new Uint8Array(J_EVENT_KINDS.length);
  const jEventNextT = new Float64Array(J_EVENT_KINDS.length);
  // Per-bird state (not counters; survives a reset).
  const jSp = new Uint8Array(maxBirds);
  for (const bird of birds) jSp[bird.slot] = J_SP_INDEX[bird.birdId];
  const jIntent = new Uint8Array(maxBirds).fill(255);
  const jSrc = new Uint8Array(maxBirds);
  const jPurpose = new Uint8Array(maxBirds);
  const jSteered = new Uint8Array(maxBirds);
  const jFloorPush = new Float32Array(maxBirds);
  const jRoofFloor = new Float32Array(maxBirds);
  const jTurnSat = new Uint8Array(maxBirds);
  const jSpeedClamp = new Uint8Array(maxBirds);
  const jYClamp = new Uint8Array(maxBirds);
  /** journal:C — 1: the undirected cruise band held this bird's altitude target this frame. */
  const jCruise = new Uint8Array(maxBirds);
  /** journal:E — the flap weight the animation asked for this frame (written visible or not), and 1 while soaring a thermal. */
  const jFlap = new Float32Array(maxBirds);
  const jSoar = new Uint8Array(maxBirds);
  /** journal:B — a skimmer's water this frame (J_WS_*), and whether its perch is beside water (sampled). */
  const jWaterState = new Uint8Array(maxBirds);
  const jBesideWater = new Uint8Array(maxBirds);
  const jLastFail = new Uint8Array(maxBirds * 4);
  const jDepCause = new Uint8Array(maxBirds);
  /** JV_* of the bird's current trip to a site (cleared when it lets a slot go, read at touchdown). */
  const jVia = new Uint8Array(maxBirds);
  const jApproachT0 = new Float64Array(maxBirds);
  /** Kind of the site the bird last claimed a slot on (a take-off has already let its slot go). */
  const jLastSite = new Uint8Array(maxBirds);
  /** When the bird's live intention first differed from the one its visit holds (-1: nothing queued). */
  const jQueuedSince = new Float64Array(maxBirds).fill(-1);
  /** 1: a recycle is being refused (committed visit); 2: deferred (in view): counted once per episode. */
  const jRecycleHold = new Uint8Array(maxBirds);
  const jChangedAt = new Float64Array(maxBirds).fill(-1);
  /** State and carrying at the end of the last journal pass, so a change of mind is classified by what it interrupted. */
  const jPrevState = new Uint8Array(maxBirds);
  /** 1: carrying something, 2: a twig on a live twig run. */
  const jPrevCarry = new Uint8Array(maxBirds);
  /** journal:B — bits (by J_SOURCES) of the changes this twig run has held back, so each counts once per run. */
  const jTwigMask = new Uint16Array(maxBirds);
  /** journal:B — 1 while the bird is on a twig fly-in (bit 2: already counted as kept from recycling); and since when. */
  const jFlyIn = new Uint8Array(maxBirds);
  const jFlyInT0 = new Float64Array(maxBirds);
  /** journal:B — how the bird's last twig run ended (a J_FLYIN_LOST index; 0 delivered). */
  const jRunEnd = new Uint8Array(maxBirds);
  /** journal:S — J_ARRIVALS index of the bird's current sit. */
  const jArrive = new Uint8Array(maxBirds);
  const jGeoNext = new Float64Array(maxBirds);
  const jGeoLast = new Float64Array(maxBirds);
  for (let i = 0; i < maxBirds; i++) jGeoNext[i] = (i % 10) * (J_GEO_SAMPLE / 10);
  const jInside = new Uint8Array(maxBirds);
  const jWaterNext = new Float64Array(maxBirds);
  for (let i = 0; i < maxBirds; i++) jWaterNext[i] = (i % 8) * (J_WATER_SAMPLE / 8);
  const jWaterBucket = new Uint8Array(maxBirds).fill(255);
  const jGoalId = new Int32Array(maxBirds).fill(-1);
  const jGoalBest = new Float64Array(maxBirds);
  const jGoalBestT = new Float64Array(maxBirds);
  const jGoalStuck = new Uint8Array(maxBirds);
  const jNestWanted = new Uint8Array(nests.length);
  let jHeroInit = false;
  let jHeroX = 0;
  let jHeroZ = 0;
  let jHeroSampleT = 0;
  let jSocialT = 0;
  // Search scratch: what the last createSite() call found, so a failure can name its reason.
  const js = {
    sp: 0, pool: 0, groundInRange: 0, groundNoSlots: 0, groundTileMissing: 0, treeResult: 0, treeInRange: 0, roofInRange: 0, landmarkInRange: 0,
  };
  /** 0: groundSpotClear() is judging a forage spot; 1: a slot inside a ground site. */
  let jGroundCtx = 0;
  let jNestRoofAny = 0;
  let jNestRoofMask = 0;

  /** Records an event (at most one per kind a second) and returns it for extra fields, or null when throttled. */
  const jEvent = (kind: number, bird: WildBird | null, nest: number, x: number, y: number, z: number, detail: string, value: number) => {
    if (flockTime < jEventNextT[kind]) return null;
    jEventNextT[kind] = flockTime + 1;
    const e = jEvents[kind * J_EVENTS_PER_KIND + jEventCursor[kind]];
    jEventCursor[kind] = (jEventCursor[kind] + 1) % J_EVENTS_PER_KIND;
    e.used = true;
    e.t = flockTime;
    e.slot = bird ? bird.slot : -1;
    e.nest = nest;
    e.x = x;
    e.y = y;
    e.z = z;
    e.detail = detail;
    e.value = value;
    e.phase = "";
    e.top = 0;
    e.depth = 0;
    e.site = "";
    return e;
  };

  const jStateOf = (bird: WildBird): number => {
    switch (bird.landPhase) {
      case LAND_APPROACH: return 1;
      case LAND_FINAL: return 2;
      case LAND_TAKEOFF: return 8;
      case LAND_LANDED: {
        const kind = bird.site ? bird.site.kind : 0;
        return kind === SITE_GROUND ? 3 : kind === SITE_ROOF ? 4 : kind === SITE_LANDMARK ? 5 : kind === SITE_TREE ? 6 : kind === SITE_NEST ? 7 : 0;
      }
      default: return 0;
    }
  };

  /** journal:B — a change (by J_SOURCES) held back by the bird's twig run: counted once per run per source. */
  const journalTwigDefer = (bird: WildBird, src: number) => {
    const bit = 1 << src;
    if (jTwigMask[bird.slot] & bit) return;
    jTwigMask[bird.slot] |= bit;
    jTwigDefer[src]++;
  };
  /** journal:A — the bird's intention this frame and who set it; also clears the per-frame flight scratch. */
  const journalIntent = (
    bird: WildBird, intent: BirdBehavior, heroLocked: boolean, baseBehavior: BirdBehavior, dirBehavior: BirdBehavior | undefined,
    held: boolean,
  ) => {
    const i = bird.slot;
    // A held visit keeps the source that set its intention.
    const src = held && jIntent[i] !== 255 ? jSrc[i]
      : heroLocked ? JS_HERO
      : bird.reaction !== REACT_NONE ? JS_REACTION
      : bird.energy < 24 ? JS_LOW_ENERGY
      : bird.sleeping ? JS_NIGHT
      : bird.overrideBehavior !== null ? JS_OVERRIDE
      : dirBehavior === "roost_perch" && !bird.roostEligible ? JS_ROOST_INELIGIBLE
      : dirBehavior !== undefined && baseBehavior === dirBehavior ? JS_DIRECTOR
      : JS_DEFAULT;
    const idx = J_BEH_INDEX[intent];
    const prev = jIntent[i];
    if (prev !== 255 && prev !== idx) {
      // journal:D — what the change of mind interrupted.
      // Read from last frame's state: a hero call or director line has already lifted the bird off by now.
      jChangedAt[i] = flockTime;
      const ps = jPrevState[i];
      const what = ps === 3 ? 1
        : ps >= 4 && ps <= 7 ? 2
        : ps === 1 || ps === 2 ? 3
        : jPrevCarry[i] ? 4 : 0;
      jYank[src * J_NINT + what]++;
      if (what === 4 && jPrevCarry[i] === 2) jTwigYank[src]++; // a twig carry cut (should only be hero_call)
    }
    jIntent[i] = idx;
    jSrc[i] = src;
    jSteered[i] = 0;
    jFloorPush[i] = 0;
    jTurnSat[i] = 0;
    jSpeedClamp[i] = 0;
    jYClamp[i] = 0;
    jCruise[i] = 0;
    jSoar[i] = 0;
    jWaterState[i] = J_WS_NONE;
  };

  /** journal:B — a search came back empty (or was deferred); remembered until the want ends or a search succeeds. */
  const journalSeekFail = (bird: WildBird, purpose: number, reason: number, event = true) => {
    const p = purpose - 1;
    jFail[(jSp[bird.slot] * 4 + p) * J_NR + reason]++;
    jLastFail[bird.slot * 4 + p] = reason;
    if (event) jEvent(JE_SEARCH, bird, -1, bird.position.x, bird.position.y, bird.position.z, J_REASONS[reason], purpose);
  };
  const journalSeekOk = (bird: WildBird, purpose: number) => {
    jLastFail[bird.slot * 4 + purpose - 1] = 0;
  };
  const journalSeekReset = () => {
    js.pool = 0;
    js.groundInRange = 0;
    js.groundNoSlots = 0;
    js.groundTileMissing = 0;
    js.treeResult = 0;
    js.treeInRange = 0;
    js.roofInRange = 0;
    js.landmarkInRange = 0;
  };
  /** Why the createSite() call just made found nothing, from what it saw on the way. */
  const journalCreateReason = (bird: WildBird, purpose: number): number => {
    if (js.pool) return JR_POOL;
    if (purpose === PURPOSE_FORAGE) {
      if (bird.birdId === "machhranga") return js.treeResult || JR_NO_TREE;
      if (js.groundInRange === 0) return js.groundTileMissing ? JR_GROUND_TILES : JR_NO_GROUND;
      return js.groundNoSlots ? JR_GROUND_NO_SLOTS : JR_GROUND_REJECTED;
    }
    return js.roofInRange + js.landmarkInRange + js.treeInRange === 0 ? JR_NO_SURFACE : JR_ROOST_REJECTED;
  };
  const journalGroundReject = (reason: number) => {
    (jGroundCtx === 0 ? jGroundSpotRej : jGroundSlotRej)[js.sp * J_GROUND_REJECT.length + reason]++;
  };
  /** journal:B — a collider makeRoofSite() skipped on its first pass, by reason (only those within range). */
  const journalRoofCandidate = (c: BuildingCollider, cx: number, cz: number, range: number, minTop: number, maxTop: number) => {
    if (Math.hypot(c.x - cx, c.z - cz) > range) return;
    if (c.top > 0.3) js.roofInRange++;
    const reason = c.gap !== undefined ? 0
      : deckSet.has(c) ? 1
      : c.top <= 0 ? 2
      : c.top < minTop ? 3
      : c.top > maxTop ? 4
      : rejectedRoofs.has(c) ? 5
      : 6;
    jRoofTally[js.sp * J_ROOF_TALLY.length + reason]++;
  };
  const journalSiteCreated = (site: LandingSite) => {
    jSitesKind[site.kind]++;
    const cap = site.capacity;
    const bucket = cap <= 1 ? 0 : cap <= 3 ? 1 : cap <= 7 ? 2 : cap <= 15 ? 3 : 4;
    jSitesCap[site.kind * J_CAP_BUCKETS.length + bucket]++;
    if (site.kind === SITE_GROUND) jPlaceSites[site.place]++; // journal:B — by place
    if (site.kind === SITE_ROOF) {
      if (site.parapet) jc.parapet++;
      else jc.disc++;
    }
  };
  const journalNest = (nest: NestSite, field: number) => {
    jNest[nests.indexOf(nest) * J_NNF + field]++;
  };

  /** journal:B — a landing approach began (claimSlot from flight). */
  const journalApproachStart = (bird: WildBird, site: LandingSite) => {
    jApproachT0[bird.slot] = flockTime;
    if (bird.sitePurpose > 0) jLastFail[bird.slot * 4 + bird.sitePurpose - 1] = 0;
    // A roof/tree sit of either kind answers a failed loaf (and roost) search.
    if (bird.sitePurpose === PURPOSE_LOAF || bird.sitePurpose === PURPOSE_ROOST) {
      jLastFail[bird.slot * 4] = 0;
      jLastFail[bird.slot * 4 + 1] = 0;
    }
    jStarted[jSp[bird.slot] * J_SITE_KINDS.length + site.kind]++;
  };
  /** journal:B — the hand-over from steering to the flown-in final metres: height above the slot. */
  const journalFinalStart = (bird: WildBird) => {
    const site = bird.site;
    if (!site) return;
    const dy = bird.position.y - (site.slotY[bird.siteSlot] + bird.footOffset);
    if (jc.finalN === 0 || dy > jc.finalHMax) jc.finalHMax = dy;
    jc.finalN++;
    jc.finalHSum += dy;
    if (dy < -0.5) jc.finalBelow++;
  };
  const journalTouchDown = (bird: WildBird) => {
    const site = bird.site;
    if (!site) return;
    const i = bird.slot;
    jCompleted[jSp[i] * J_SITE_KINDS.length + site.kind]++;
    const dur = flockTime - jApproachT0[i];
    jc.approachDone++;
    jc.approachDurSum += dur;
    if (dur > jc.approachDurMax) jc.approachDurMax = dur;
    jDepCause[i] = JC_NONE;
    if (site.kind === SITE_GROUND) jGroundVia[jVia[i]]++;
    jArrive[i] = site.kind === SITE_NEST ? JA_NEST : jVia[i]; // J_ARRIVALS shares the JV_* indices
    jVia[i] = JV_OWN;
  };
  /** journal:B/D — the one funnel every slot release passes: a departure if standing, else an aborted landing. */
  const journalRelease = (bird: WildBird, cause: number) => {
    const sp = jSp[bird.slot];
    // B: how long a rim slot was held, claim to lift-off (approach, final metres and the sit).
    if (bird.site?.kind === SITE_NEST) {
      jc.rimHeldN++;
      jc.rimHeldSum += flockTime - jApproachT0[bird.slot];
    }
    if (bird.perched) {
      const sat = bird.landedFor;
      // S: dwell by the kind of surface, and visits cut short of their minimum.
      const kind = bird.site ? bird.site.kind : 0;
      jDwellN[kind]++;
      jDwellSum[kind] += sat;
      if (sat < J_SHORT_SIT) jDwellShort[kind]++;
      if (sat >= bird.dwellMin) jDwellMinMet[kind]++;
      else jEarly[cause]++;
      jDep[cause]++;
      jDepSit[cause] += sat;
      jSitN[sp]++;
      jSitSum[sp] += sat;
      if (sat < J_SHORT_SIT) {
        jDepShort[cause]++;
        jSitShort[sp]++;
      }
      return;
    }
    jAbort[cause]++;
    jAbortSp[sp]++;
    const site = bird.site;
    const d = site ? Math.hypot(site.slotX[bird.siteSlot] - bird.position.x, site.slotZ[bird.siteSlot] - bird.position.z) : -1;
    jEvent(JE_ABORT, bird, -1, bird.position.x, bird.position.y, bird.position.z, J_CAUSES[cause], d);
  };
  const journalPlans = (from: number, to: number) => {
    jPlans[from * 5 + to]++;
  };
  /** journal:D/G — a new directive: where it came from, and open a 1 s synchrony window. */
  const journalDirective = (next: WildlifeDirective) => {
    if (next.source === "model") jc.model++;
    else {
      jc.local++;
      const reason = typeof next.sourceReason === "string" ? next.sourceReason : "none";
      jLocalReasons[reason] = (jLocalReasons[reason] ?? 0) + 1;
    }
    jSyncPendingT0 = flockTime;
    jSyncPendingSrc = next.source === "model" ? 1 : 0;
    for (let k = 0; k < J_NSP; k++) {
      const id = J_SPECIES[k];
      jSyncPendingDir[k] = activeDirective.directives[id]?.behavior !== next.directives[id]?.behavior ? 1 : 0;
    }
  };
  /** journal:D — placeBirdAhead() re-placing a bird: `before` at the old spot, then at the new one. */
  const journalRecycle = (bird: WildBird, before: boolean) => {
    const p = bird.position;
    const seen = p.distanceTo(lastCameraPos) < J_POP_RADIUS && inCameraView(p.x, p.y, p.z, 1);
    if (before) {
      jc.recycles++;
      jRecycleSp[jSp[bird.slot]]++;
      if (bird.landPhase === LAND_LANDED) jc.dropPerched++;
      else if (bird.landPhase === LAND_APPROACH || bird.landPhase === LAND_FINAL) jc.dropLanding++;
      if (seen) {
        jc.vanish++;
        jEvent(JE_VANISH, bird, -1, p.x, p.y, p.z, J_STATES[jStateOf(bird)], p.distanceTo(lastCameraPos));
      }
    } else if (seen) {
      jc.popIn++;
      jEvent(JE_POP_IN, bird, -1, p.x, p.y, p.z, "placed_in_view", p.distanceTo(lastCameraPos));
    }
  };

  /** Coarse distance to open water: the first ring of 12 probes that hits water. */
  const jWaterBucketAt = (x: number, z: number): number => {
    if (lastOpenWater(x, z)) return 0;
    for (let r = 0; r < J_WATER_RINGS.length; r++) {
      const rad = J_WATER_RINGS[r];
      for (let a = 0; a < J_WATER_DIRS; a++) {
        if (lastOpenWater(x + jWaterCos[a] * rad, z + jWaterSin[a] * rad)) return J_WATER_RING_BUCKET[r];
      }
    }
    return J_WATER_BUCKETS.length - 1;
  };

  /** A standing bird whose surface is no longer in the world (collider swapped out, crown streamed away, nest unseated). */
  const jSurfaceGone = (bird: WildBird): boolean => {
    const site = bird.site;
    if (!site) return true;
    if (site.kind === SITE_ROOF || (site.kind === SITE_GROUND && site.place === PLACE_ROOF)) {
      const c = site.collider;
      if (!c || !lastGrid) return true;
      for (const other of collisionCandidates(lastGrid, c.x, c.z)) if (other === c) return false;
      return true;
    }
    if (site.kind === SITE_TREE) {
      const trees = treePerchGrid();
      if (!trees) return true;
      const sx = site.slotX[bird.siteSlot];
      const sz = site.slotZ[bird.siteSlot];
      for (const p of trees.get(treeCell(sx, sz)) ?? EMPTY_PERCHES) {
        if (Math.abs(p.position.x - sx) < 0.3 && Math.abs(p.position.z - sz) < 0.3) return false;
      }
      return true;
    }
    if (site.kind === SITE_LANDMARK) return !site.perch || !lastPerches.includes(site.perch);
    if (site.kind === SITE_NEST) {
      const nest = site.nest;
      return !nest || !nest.anchored || (nest.anchorKind === SITE_ROOF && !anchorColliderPresent(nest));
    }
    return false;
  };

  /** journalGeometry scratch: per inside kind, the deepest box's top and the bird's depth in from its nearest wall. */
  const jHitTop = new Float64Array(4);
  const jHitDepth = new Float64Array(4);
  /** journal:C — throttled per-bird geometry check: inside a collider, under a deck, below ground, or standing on air. */
  const journalGeometry =(bird: WildBird, i: number, sp: number, st: number, el: number) => {
    const p = bird.position;
    let flags = 0;
    let gap = 0;
    if (bird.landPhase === LAND_LANDED) {
      if (bird.site) {
        const feet = p.y - bird.footOffset;
        gap = feet - surfaceBelow(p.x, feet, p.z, true);
        if (gap > J_GAP) flags |= 16;
        if (jSurfaceGone(bird)) flags |= 32;
        // The largest gap by place, under the threshold too (a hop lifts the feet up to 0.2 m).
        const site = bird.site;
        const place = site.kind === SITE_GROUND ? site.place
          : GROUND_PLACE_NAMES.length + (site.kind === SITE_ROOF ? 0 : site.kind === SITE_LANDMARK ? 1 : site.kind === SITE_TREE ? 2 : 3);
        if (gap > jGapMaxPlace[place]) jGapMaxPlace[place] = gap;
      }
    } else {
      if (lastGrid) {
        jHitDepth.fill(-1);
        for (const c of collisionCandidates(lastGrid, p.x, p.z)) {
          if (p.y > c.top || Math.abs(p.x - c.x) > c.halfWidth || Math.abs(p.z - c.z) > c.halfDepth) continue;
          let k = -1;
          if (deckSet.has(c)) k = p.y >= c.top - J_DECK_DEPTH ? 2 : 3;
          else if (c.top > 0.3) k = c.gap !== undefined ? 1 : 0;
          if (k < 0) continue;
          flags |= 1 << k;
          // The deepest box of each kind: its top, and how far in from its nearest wall the bird is.
          const depth = Math.min(c.halfWidth - Math.abs(p.x - c.x), c.halfDepth - Math.abs(p.z - c.z));
          if (depth > jHitDepth[k]) {
            jHitDepth[k] = depth;
            jHitTop[k] = c.top;
          }
        }
      }
      if (p.y - bird.footOffset < -0.05 || (p.y < WATER_LEVEL + 0.3 && lastOpenWater(p.x, p.z))) flags |= 64;
      if (bird.landPhase === LAND_NONE) {
        // Height over what is under it: ground, the roof, landmark perch or crown it is over.
        const h = p.y - surfaceBelow(p.x, p.y, p.z, false);
        jFreeHSec[sp] += el;
        jFreeHSum[sp] += h * el;
        if (jCruise[i]) {
          jCruiseSec[sp] += el;
          jCruiseHSum[sp] += h * el;
          let b = 0;
          while (b < J_HEIGHT_EDGES.length && h >= J_HEIGHT_EDGES[b]) b++;
          jCruiseBand[sp * J_HEIGHT_BANDS.length + b] += el;
        }
      }
    }
    const prev = jInside[i];
    jInside[i] = flags;
    if (flags === 0) return;
    const cls = st === 8 ? 3 : st === 0 ? 0 : st === 1 ? 1 : 2;
    if ((flags & 1) !== 0 && cls === 0) {
      jInsideBeh[jIntent[i]] += el;
      jc.insideSpeedSum += bird.speed;
      jc.insideSpeedN++;
    }
    for (let k = 0; k < 4; k++) {
      const bit = 1 << k;
      if (!(flags & bit)) continue;
      const idx = (sp * J_NGEO + cls) * 4 + k;
      jGeoSec[idx] += el;
      if (!(prev & bit)) {
        jGeoInc[idx]++;
        const e = jEvent(JE_INSIDE + k, bird, -1, p.x, p.y, p.z, BIRD_BEHAVIORS[jIntent[i]] ?? "unknown", bird.speed);
        if (e) {
          e.phase = J_GEO_CLASSES[cls];
          e.top = jHitTop[k];
          e.depth = jHitDepth[k];
          e.site = cls === 0 ? "" : J_SITE_KINDS[bird.site ? bird.site.kind : jLastSite[i]];
        }
      }
    }
    if (flags & 16) {
      jGapSec[sp] += el;
      if (!(prev & 16)) {
        jGapInc[sp]++;
        jEvent(JE_GAP, bird, -1, p.x, p.y, p.z, J_SITE_KINDS[bird.site?.kind ?? 0], gap);
      }
    }
    if (flags & 32) {
      jOrphanSec[sp] += el;
      if (!(prev & 32)) {
        jOrphanInc[sp]++;
        jOrphanKind[bird.site?.kind ?? 0]++;
        jEvent(JE_ORPHAN, bird, -1, p.x, p.y, p.z, J_SITE_KINDS[bird.site?.kind ?? 0], bird.landedFor);
      }
    }
    if (flags & 64) {
      jc.belowSec += el;
      if (!(prev & 64)) {
        jc.belowInc++;
        jEvent(JE_BELOW, bird, -1, p.x, p.y, p.z, J_STATES[st], p.y);
      }
    }
  };

  /** journal:F — every J_SOCIAL_SAMPLE seconds: spacing in the air, overlap on perches, alone-ness, biggest groups. */
  const journalSocial = (count: number) => {
    const n = Math.min(count, birds.length);
    const r2 = J_ALONE_RADIUS * J_ALONE_RADIUS;
    for (let i = 0; i < n; i++) {
      const b = birds[i];
      if (jIntent[i] === 255) continue;
      const sp = jSp[i];
      const air = b.landPhase === LAND_NONE || b.landPhase === LAND_TAKEOFF || b.landPhase === LAND_APPROACH;
      if (air) {
        let nn = Infinity;
        let mate = false;
        let flyingMate = false;
        let party = 1;
        for (let j = 0; j < n; j++) {
          if (j === i || jIntent[j] === 255) continue;
          const o = birds[j];
          const dx = o.position.x - b.position.x;
          const dz = o.position.z - b.position.z;
          const kin = o.birdId === b.birdId;
          if (o.landPhase === LAND_NONE || o.landPhase === LAND_TAKEOFF || o.landPhase === LAND_APPROACH) {
            const dy = o.position.y - b.position.y;
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d < nn) nn = d;
            if (kin) {
              if (d < J_PARTY_RADIUS) party++;
              if (dx * dx + dz * dz < r2) flyingMate = true;
            }
          }
          if (!mate && kin && dx * dx + dz * dz < r2) mate = true;
        }
        if (nn < Infinity) {
          jNnSum[sp] += nn;
          jNnN[sp]++;
          if (nn < J_OVERLAP) jOverlapSec[sp] += J_SOCIAL_SAMPLE;
        }
        if (J_SOCIAL[sp] && !mate) jAloneSec[sp] += J_SOCIAL_SAMPLE;
        // Appended: every species; company counted among fliers only (aloneSeconds also counts a perched mate).
        jAirSec[sp] += J_SOCIAL_SAMPLE;
        if (!flyingMate) jAloneFlySec[sp] += J_SOCIAL_SAMPLE;
        jKinNearSum[sp] += (party - 1) * J_SOCIAL_SAMPLE;
        jPartySec[sp * J_PARTY_BUCKETS.length + (party === 1 ? 0 : party === 2 ? 1 : party <= 6 ? 2 : 3)] += J_SOCIAL_SAMPLE;
      } else if (b.landPhase === LAND_LANDED) {
        for (let j = i + 1; j < n; j++) {
          const o = birds[j];
          if (o.landPhase !== LAND_LANDED || jIntent[j] === 255) continue;
          if (Math.abs(o.position.y - b.position.y) >= J_PERCH_OVERLAP) continue;
          const dh = Math.hypot(o.position.x - b.position.x, o.position.z - b.position.z);
          if (dh < J_PERCH_OVERLAP) jc.perchOverlapSec += J_SOCIAL_SAMPLE;
          if (dh < J_PERCH_TIGHT) jc.perchTightSec += J_SOCIAL_SAMPLE;
        }
      }
    }
    for (const site of sites) {
      if (!site.active) continue;
      let landed = 0;
      for (let k = 0; k < site.capacity; k++) if (site.owners[k]?.landPhase === LAND_LANDED) landed++;
      if (site.kind === SITE_GROUND) {
        jPlaceSec[site.place] += landed * J_SOCIAL_SAMPLE; // journal:F — bird-seconds standing, by place
        if (landed > jc.groundGroup) {
          jc.groundGroup = landed;
          jc.groundGroupX = site.x;
          jc.groundGroupZ = site.z;
          jc.groundGroupT = flockTime;
        }
      } else if (landed > jc.surfaceGroup) {
        jc.surfaceGroup = landed;
        jc.surfaceGroupKind = site.kind;
        jc.surfaceGroupX = site.x;
        jc.surfaceGroupZ = site.z;
        jc.surfaceGroupT = flockTime;
      }
    }
  };

  /** The once-per-frame journal pass over the active birds (after the simulation step). */
  const journalTick = (dt: number, playerPos: THREE.Vector3, count: number, resting: boolean) => {
    jc.sim += dt;
    jc.birdSec += count * dt;
    // G: the hero's own context.
    if (jHeroInit) {
      const step = Math.hypot(playerPos.x - jHeroX, playerPos.z - jHeroZ);
      if (step > J_TELEPORT) jc.teleports++;
      else jc.heroDist += step;
    }
    jHeroInit = true;
    jHeroX = playerPos.x;
    jHeroZ = playerPos.z;
    if (ambienceNight) jc.night += dt;
    else jc.day += dt;
    if (resting) jc.heroResting += dt;
    jHeroSampleT -= dt;
    if (jHeroSampleT <= 0) {
      jHeroSampleT = J_HERO_SAMPLE;
      const hx = playerPos.x;
      const hz = playerPos.z;
      if (inDhakaPark(hx, hz, 0)) jc.heroPark += J_HERO_SAMPLE;
      if (inDhakaOpenGround(hx, hz, 0)) jc.heroOpen += J_HERO_SAMPLE;
      if (lastOpenWater(hx, hz)) jc.heroWater += J_HERO_SAMPLE;
      if (lastGrid) {
        let near = 0;
        for (const c of collisionCandidates(lastGrid, hx, hz)) {
          if (isRoof(c) && c.top > 3 && Math.hypot(c.x - hx, c.z - hz) < J_DENSE_RADIUS) near++;
        }
        if (near >= J_DENSE_MIN) jc.heroDense += J_HERO_SAMPLE;
      }
    }
    // D: close the synchrony window one second after a directive.
    if (jSyncPendingT0 >= 0 && flockTime - jSyncPendingT0 >= 1) {
      jTmpN.fill(0);
      jTmpC.fill(0);
      for (let i = 0; i < count && i < birds.length; i++) {
        const sp = jSp[i];
        jTmpN[sp]++;
        if (jChangedAt[i] > jSyncPendingT0) jTmpC[sp]++;
      }
      const r = jSyncNext;
      jSyncNext = (jSyncNext + 1) % J_SYNC_RING;
      jSyncCount = Math.min(J_SYNC_RING, jSyncCount + 1);
      jSyncT[r] = jSyncPendingT0;
      jSyncSrc[r] = jSyncPendingSrc;
      for (let k = 0; k < J_NSP; k++) {
        const frac = jTmpN[k] > 0 ? jTmpC[k] / jTmpN[k] : Number.NaN;
        jSyncFrac[r * J_NSP + k] = frac;
        jSyncDir[r * J_NSP + k] = jSyncPendingDir[k];
        if (jTmpN[k] > 0) {
          jSyncSum[k] += frac;
          jSyncN[k]++;
        }
      }
      jSyncPendingT0 = -1;
    }
    jSocialT -= dt;
    if (jSocialT <= 0) {
      jSocialT = J_SOCIAL_SAMPLE;
      journalSocial(count);
    }
    jNestWanted.fill(0);
    for (let i = 0; i < count && i < birds.length; i++) {
      const intent = jIntent[i];
      if (intent === 255) continue;
      const bird = birds[i];
      const sp = jSp[i];
      const st = jStateOf(bird);
      const lp = bird.landPhase;
      const p = bird.position;
      const eco = SPECIES_ECOLOGY[bird.birdId];
      // A
      jBudget[(sp * J_NBEH + intent) * J_NST + st] += dt;
      jSrcSec[sp * J_NSRC + jSrc[i]] += dt;
      jBirdSec[sp] += dt;
      if (intent === JB_ROOST && bird.activeBehavior === "soar_thermal") jThermalRestSec[sp] += dt;
      if (bird.startleTimer > 0 && bird.heroMode === HERO_NONE && bird.reaction === REACT_NONE && lp === LAND_NONE) jStartleSec[sp] += dt;
      // E
      jEnergySum[sp] += bird.energy * dt;
      if (bird.energy < jEnergyMin[sp]) jEnergyMin[sp] = bird.energy;
      if (bird.energy < J_LOW_ENERGY) jLowEnergy[sp] += dt;
      if (ambienceNight) {
        if (lp === LAND_LANDED) jNightPerch[sp] += dt;
        else jNightFly[sp] += dt;
      } else {
        jDayAll[sp] += dt;
        if (lp === LAND_LANDED) jDaySurf[sp] += dt;
      }
      if (bird.carrying) jCarrySec[sp * 3 + (bird.carrying === "food" ? 0 : bird.carrying === "twigs" ? 1 : 2)] += dt;
      if (jSteered[i]) {
        // C/E: values stashed by the steering pass this frame.
        const push = jFloorPush[i];
        if (push > J_FLOOR_PUSH_MIN) {
          jFloorSec[sp] += dt;
          jFloorSum[sp] += push * dt;
          if (push > jFloorMax[sp]) jFloorMax[sp] = push;
        }
        if (jRoofFloor[i] > eco.preferredAlt[1]) jFloorAboveBand[sp] += dt;
        if (lp === LAND_NONE) {
          jBandFly[sp] += dt;
          if (p.y > eco.preferredAlt[1]) jBandAbove[sp] += dt;
          else if (p.y < eco.preferredAlt[0]) jBandBelow[sp] += dt;
        }
        if (bird.speed < eco.speedRange[0] * 0.9) jSlow[sp] += dt;
        else if (bird.speed > eco.speedRange[1] * 1.1) jFast[sp] += dt;
        if (jSpeedClamp[i]) jSpeedClampSec[sp] += dt;
        if (jTurnSat[i]) jTurnSatSec[sp] += dt;
        if (jYClamp[i] === 1) jClampLow[sp] += dt;
        else if (jYClamp[i] === 2) jClampHigh[sp] += dt;
      }
      // B: wants, and why an unserved want is unserved right now. One primary want (roost, forage
      // or nest) from the intention; loaf is tracked alongside it, from the loaf purpose and kept
      // after a failed loaf search (which resets loafTimer and so hides the want) until a loaf or
      // roost approach starts or the intention can no longer loaf.
      const carryingTwigs = bird.carrying === "twigs";
      const airborne = lp === LAND_NONE || lp === LAND_TAKEOFF;
      const busy = (bird.heroMode !== HERO_NONE && bird.heroMode !== HERO_ROOST) || bird.reaction !== REACT_NONE || bird.startleTimer > 0;
      // Forage and loaf are the two kinds of rest every bird's own rhythm asks for (jPurpose).
      let want = -1;
      if (intent === JB_TWIGS && carryingTwigs) want = 3;
      else if (intent === JB_ROOST) want = 0;
      else if (jPurpose[i] === PURPOSE_FORAGE) want = 2;
      for (let w = 0; w < 4; w++) if (w !== 1 && w !== want) jLastFail[i * 4 + w] = 0;
      const loafCapable = intent !== JB_ROOST && !carryingTwigs;
      if (!loafCapable) jLastFail[i * 4 + 1] = 0;
      if (loafCapable && (jPurpose[i] === PURPOSE_LOAF || jLastFail[i * 4 + 1] !== 0)) {
        jWantSec[sp * 4 + 1] += dt;
        if (airborne) {
          const fail = jLastFail[i * 4 + 1];
          jBlockSec[(sp * 4 + 1) * J_NR + (busy ? JR_GATE_BUSY : fail !== 0 ? fail : bird.perchCooldown > 0 ? JR_GATE_PERCH_COOLDOWN : JR_SEARCHING)] += dt;
        }
      }
      if (want >= 0) {
        jWantSec[sp * 4 + want] += dt;
        if (airborne) {
          const fail = jLastFail[i * 4 + want];
          const reason = busy ? JR_GATE_BUSY
            : want === 3 && !nestForBird(bird) ? JR_NO_NEST
            : want === 2 && ambienceNight ? JR_GATE_NIGHT
            : fail !== 0 ? fail
            : bird.perchCooldown > 0 ? JR_GATE_PERCH_COOLDOWN
            : JR_SEARCHING;
          jBlockSec[(sp * 4 + want) * J_NR + reason] += dt;
        }
      }
      // B: twig carriers — the nest they steer by (the one they land on; else nearest the hero) vs the
      // one they can land on.
      let steerNest: NestSite | null = null;
      if (carryingTwigs && bird.activeBehavior === "gather_twigs" && lp === LAND_NONE && !bird.site) {
        jNestWanted[nests.indexOf(nearestNest(p.x, p.z))] = 1;
        const landNest = nestForBird(bird);
        if (!landNest) jc.twigNoNest += dt;
        if (bird.startleTimer <= 0) {
          const nest = landNest ?? nearestNest(playerPos.x, playerPos.z);
          // (A carrier queueing at a full rim circles on purpose: not a goal it is stuck on.)
          if (Math.hypot(nest.position.x - p.x, nest.position.z - p.z) < 650 && bird.nestWait < 0) {
            steerNest = nest;
            if (!nest.anchored) jc.twigSteerUnanchored += dt;
            else if (landNest !== nest) jc.twigSteerDiffers += dt;
          }
        }
      }
      // B: water for those that want to skim it.
      if (intent === JB_SKIM && lp === LAND_NONE) {
        if (flockTime >= jWaterNext[i]) {
          jWaterNext[i] = flockTime + J_WATER_SAMPLE;
          jWaterBucket[i] = jWaterBucketAt(p.x, p.z);
        }
        jSkimWant[sp] += dt;
        const b = jWaterBucket[i];
        if (b !== 255) jSkimBucketSec[sp * J_WATER_BUCKETS.length + b] += dt;
        jSkimState[sp * J_WS_NAMES.length + jWaterState[i]] += dt;
      } else if (intent === JB_SKIM && lp === LAND_LANDED) {
        // Sitting out a skim between sorties: beside the water (open water within ~50 m) or not.
        if (flockTime >= jWaterNext[i]) {
          jWaterNext[i] = flockTime + J_WATER_SAMPLE;
          jBesideWater[i] = jWaterBucketAt(p.x, p.z) <= 1 ? 1 : 0;
        }
        if (jBesideWater[i]) jSkimPerchBeside[sp] += dt;
        else jSkimPerchAway[sp] += dt;
      }
      // E: soaring a thermal in free flight, by the flap weight the animation asked for.
      if (jSoar[i]) {
        const f = jFlap[i];
        jSoarSec[sp] += dt;
        jSoarFlapSum[sp] += f * dt;
        if (f < J_FLAP_GLIDE) jSoarGlideSec[sp] += dt;
        else if (f < J_FLAP_FLAP) jSoarLightSec[sp] += dt;
        else jSoarFlapSec[sp] += dt;
      }
      // E: a goal it keeps not getting closer to.
      let gid = -1;
      let gk = 0;
      let gx = 0;
      let gz = 0;
      if (lp === LAND_APPROACH && bird.site) {
        const s = bird.site;
        gid = s.id * 64 + bird.siteSlot;
        gk = s.kind;
        gx = s.slotX[bird.siteSlot];
        gz = s.slotZ[bird.siteSlot];
      } else if (steerNest) {
        gid = 100_000 + nests.indexOf(steerNest);
        gk = steerNest.anchored ? 6 : 7;
        gx = steerNest.position.x;
        gz = steerNest.position.z;
      } else if (bird.heroMode === HERO_RACE && race.active && !race.finished) {
        gid = 200_000;
        gk = 8;
        gx = race.x;
        gz = race.z;
      }
      if (gid !== jGoalId[i]) {
        jGoalId[i] = gid;
        jGoalBest[i] = Infinity;
        jGoalBestT[i] = flockTime;
        jGoalStuck[i] = 0;
      }
      if (gid >= 0) {
        const d = Math.hypot(gx - p.x, gz - p.z);
        if (d < jGoalBest[i] - J_STUCK_PROGRESS) {
          jGoalBest[i] = d;
          jGoalBestT[i] = flockTime;
          jGoalStuck[i] = 0;
        } else if (flockTime - jGoalBestT[i] > J_STUCK_SECONDS) {
          jStuckSec[sp] += dt;
          jStuckGoal[gk] += dt;
          if (!jGoalStuck[i]) {
            jGoalStuck[i] = 1;
            jStuckInc[sp]++;
            jEvent(JE_STUCK, bird, -1, p.x, p.y, p.z, J_GOALS[gk], d);
          }
        }
      }
      // C: throttled, staggered geometry checks.
      if (flockTime >= jGeoNext[i]) {
        const el = Math.min(J_GEO_SAMPLE * 2, flockTime - jGeoLast[i]);
        jGeoLast[i] = flockTime;
        jGeoNext[i] = flockTime + J_GEO_SAMPLE;
        journalGeometry(bird, i, sp, st, el);
      }
      // B: a carrier circling a full rim; S: a due rest kept waiting by a reaction, hero call or startle,
      // and day seconds standing by how the sit began.
      if (bird.nestWait >= 0) jc.rimWaitSec += dt;
      if (bird.loafTimer <= 0 && lp === LAND_NONE && !bird.site && busy) jRestDueBusy[sp] += dt;
      if (lp === LAND_LANDED && !ambienceNight) jSurfVia[sp * J_ARRIVALS.length + jArrive[i]] += dt;
      jPrevState[i] = st;
      // 2: a twig on a live run (a startle ends the run, so the change after it is not a cut carry).
      jPrevCarry[i] = bird.carrying === "twigs" && bird.twigRunLeft > 0 && bird.startleTimer <= 0 ? 2 : bird.carrying ? 1 : 0;
    }
    for (let n = 0; n < nests.length; n++) {
      if (nests[n].anchored) jNest[n * J_NNF + JN_ANCHORED_SEC] += dt;
      else if (jNestWanted[n]) jNest[n * J_NNF + JN_UNANCHORED_WANTED_SEC] += dt;
    }
  };

  const resetJournal = () => {
    for (const a of jCounters) a.fill(0);
    jEnergyMin.fill(Infinity);
    for (const key of Object.keys(jc) as Array<keyof typeof jc>) jc[key] = 0;
    jc.t0 = flockTime;
    for (const key of Object.keys(jLocalReasons)) delete jLocalReasons[key];
    for (const e of jEvents) e.used = false;
    jEventCursor.fill(0);
    jEventNextT.fill(0);
    jSyncNext = 0;
    jSyncCount = 0;
    jSyncPendingT0 = -1;
    jInside.fill(0);
    jGoalStuck.fill(0);
    // B: a fly-in under way at the reset is counted as started on the next frame.
    jFlyIn.fill(0);
    jHeroInit = false;
    // S: who is already standing as the window opens (the start's seating happens before it).
    for (const bird of birds) {
      if (bird.landPhase !== LAND_LANDED || jIntent[bird.slot] === 255) continue;
      jAtReset[jSp[bird.slot]]++;
      jArrive[bird.slot] = JA_AT_RESET;
    }
  };

  const getJournal = (): NpcJournal => {
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const bySpecies = <T,>(f: (k: number) => T): Record<BirdId, T> => {
      const out = {} as Record<BirdId, T>;
      for (let k = 0; k < J_NSP; k++) out[J_SPECIES[k]] = f(k);
      return out;
    };
    const named = (names: string[], arr: Float64Array, offset = 0): Record<string, number> => {
      const out: Record<string, number> = {};
      for (let k = 0; k < names.length; k++) {
        const v = arr[offset + k];
        if (v !== 0) out[names[k]] = r2(v);
      }
      return out;
    };
    const perPurpose = (arr: Float64Array, sp: number) => {
      const out: Record<string, Record<string, number>> = {};
      for (let p = 0; p < 4; p++) {
        const row = named(J_REASONS, arr, (sp * 4 + p) * J_NR);
        if (Object.keys(row).length > 0) out[J_PURPOSES[p]] = row;
      }
      return out;
    };
    const minutes = jc.sim / 60;
    const plansChangedPairs: Record<string, number> = {};
    for (let a = 0; a < 5; a++) {
      for (let b = 0; b < 5; b++) {
        const v = jPlans[a * 5 + b];
        if (v !== 0) plansChangedPairs[`${J_PURPOSE_NAMES[a]}→${J_PURPOSE_NAMES[b]}`] = v;
      }
    }
    const intentionChanges: Record<string, Record<string, number>> = {};
    for (let s = 0; s < J_NSRC; s++) {
      const row = named(J_INTERRUPTED, jYank, s * J_NINT);
      if (Object.keys(row).length > 0) intentionChanges[J_SOURCES[s]] = row;
    }
    const meanSitSecondsByCause: Record<string, number> = {};
    for (let c = 0; c < J_NCAUSE; c++) if (jDep[c] > 0) meanSitSecondsByCause[J_CAUSES[c]] = r2(jDepSit[c] / jDep[c]);
    const recentSync: NpcJournal["churn"]["directiveSynchrony"]["recent"] = [];
    for (let k = 0; k < jSyncCount; k++) {
      const r = (jSyncNext - 1 - k + J_SYNC_RING) % J_SYNC_RING;
      recentSync.push({
        t: r2(jSyncT[r]),
        source: jSyncSrc[r] ? "model" : "local",
        fraction: bySpecies((sp) => {
          const v = jSyncFrac[r * J_NSP + sp];
          return Number.isNaN(v) ? null : r2(v);
        }),
        directorBehaviourChanged: bySpecies((sp) => jSyncDir[r * J_NSP + sp] === 1),
      });
    }
    const events: NpcJournal["events"] = [];
    for (let k = 0; k < J_EVENT_KINDS.length; k++) {
      for (let s = 0; s < J_EVENTS_PER_KIND; s++) {
        const e = jEvents[k * J_EVENTS_PER_KIND + s];
        if (!e.used) continue;
        events.push({
          t: r2(e.t),
          ref: e.slot >= 0 ? `b${e.slot}` : e.nest >= 0 ? nests[e.nest].nestId : "",
          species: e.slot >= 0 ? J_SPECIES[jSp[e.slot]] : null,
          kind: J_EVENT_KINDS[k],
          x: r2(e.x),
          y: r2(e.y),
          z: r2(e.z),
          detail: e.detail,
          value: r2(e.value),
          ...(e.phase !== ""
            ? { phase: e.phase, colliderTop: r2(e.top), depthInside: r2(e.depth), ...(e.site !== "" ? { siteKind: e.site } : {}) }
            : {}),
        });
      }
    }
    events.sort((a, b) => a.t - b.t);
    const sitesCreated: NpcJournal["blocked"]["sitesCreated"] = {};
    for (let kind = 1; kind < J_SITE_KINDS.length; kind++) {
      if (jSitesKind[kind] === 0) continue;
      sitesCreated[J_SITE_KINDS[kind]] = { count: jSitesKind[kind], capacity: named(J_CAP_BUCKETS, jSitesCap, kind * J_CAP_BUCKETS.length) };
    }
    return {
      version: 1,
      glossary: {
        intention: "What the bird is trying to do: its hero-call mode or reaction first, else the director/override/species behaviour (with low energy turning it into roost_perch). Unlike activeBehavior it is NOT swapped to soar_thermal while resting after a failed roost search (see thermalRestSeconds).",
        timeBudget: "species → intention → actual state → seconds. States: flying (incl. hero calls), approaching (steering to a claimed slot), final_metres (kinematic glide onto it), on_ground/on_roof/on_landmark/in_tree/on_nest_rim (standing), taking_off.",
        intentSources: "Who set the intention: hero_call, reaction_to_hero (tag/chase/mob/vignettes), low_energy (<24 forces roost_perch), override (group calls, recruitment, director lines/plans), director (the species directive), director_roost_ineligible_default (director said roost but this bird is one of the wakeful one or two per flock that stay up; the rest obey), species_default, night_roost (the bird's own bedtime: at night every bird roosts, each turning in after its own 3–43 s delay, and rising likewise at dawn; director/override behaviours wait for dawn). While a visit is held (approaching or standing) the source that set the visit's intention is kept.",
        wantSeconds: "Seconds the bird wanted a surface: roost (roost_perch intention: director, night, low energy, override), forage and loaf (the bird's own rest rhythm: its flying bout ran out and it rolled a feeding visit or a sit; any intention can rest, flight-heavy ones less often), nest (gather_twigs carrying twigs). loaf is also kept after a failed loaf search until a sit starts.",
        secondsByReason: `Of the want seconds, those spent airborne (not standing, not flying to a slot), by the first reason that applies: gate_busy_* (hero call/reaction/startle), no_anchored_nest_within_650m (nest want), gate_night_no_ground_forage, else the last failed search's reason (kept until it succeeds or the want ends), else gate_perch_cooldown, else searching (no failure yet: waiting on the 0.4–0.8 s search timer). flying_to_nest (nest want): a twig carrier still beyond ${NEST_CLAIM_RANGE} m of its nest, flying there (it claims a rim slot on the way in; not a failure). gate_land_cooldown_after_visit is no longer produced (the cooldown only biases the next rest towards a sit).`,
        failures: `Failed or deferred searches by purpose and reason. no_search_token: the flock-wide budget (~4 site creations/s) was empty, retried in 0.4–0.8 s. species_roll_declined is no longer produced (the kind of rest is rolled once per bout; a failed forage search falls back to a sit). site_pool_full: all ${MAX_SITES} shared landing sites were in use. no_lawn_bank_airfield_grass_bare_ground_or_low_roof_in_range (forage): no park lawn or open ground within ${CREATE_RANGE_FORAGE} m, and within ${CITY_FORAGE_RANGE} m no lake/river bank (${BANK_RAYS} rays to the first shoreline), no airfield grass, no bare city ground (${CITY_GROUND_PROBES} probes) and no low flat roof (${ROOF_FEED_MIN_TOP}–${ROOF_FEED_MAX_TOP} m) was even a candidate. ground_spots_rejected / ground_site_no_slots: candidates were found but every one failed its checks (see candidateRejections) or held fewer than ${CITY_MIN_SLOTS} slots outside the lawns. feeding_ground_tiles_not_loaded: nothing else in range, and some candidates lay where the district tile is not built at full detail yet (never trusted). no_roof_landmark_or_tree_in_range: nothing with height within range at all. all_roost_candidates_rejected: there were buildings/perches/crowns but every one was filtered (see candidateRejections). slot_blocked_by_perched_hero: a site was made but its only free slots were within 2.6 m of the perched hero.`,
        candidateRejections: "Per species (the searching bird's), tallies of individual candidates skipped while searching. groundSpot: forage spot probes; groundSlot: slot positions inside a new ground site (pad 1.6 m). Ground reasons: outside_park_or_ground_inset (lawns), open_water (lawns), building (any collider box incl. decks and landmark clearings, or a taller neighbour over a roof slot), tree_trunk (lawn crowns; outside the lawns any tree root of the district tiles, bananas included, or crown perch), road_water_or_viaduct (outside lawns: within the slot pad of a road and its shoulder, mapped water, a drawn khal or a metro/flyover viaduct), district_tile_not_loaded (the tile under it, or under a neighbouring slot, is not at full detail), airfield_paving_or_lawn_airfield_edge (on the airfields: runway, taxiway, apron; elsewhere: within the pad of a lawn or an airfield), low_roof_unsuitable (no procedural footprint, a nest on it, or the edge/roof-furniture inset). roof: colliders within range on the first of makeRoofSite's passes, by first failing filter (plus passed_filters_in_range, and roofs whose slot layout came out empty). landmark: perches within range. tree: crowns within range and each buildTreeSite() result.",
        sitesCreated: "Landing sites created, by kind, with how many slots each had (capacity buckets). roofSiteLayout: parapetRows = real procedural footprint with rows along the parapets; fallbackDisc = OSM/fallback box where only a central disc of radius 0.3×min half-extent − 0.35 m is used (a 7 m wide roof gets 1 slot).",
        groundPlaces: `Ground sites by place: park, open_ground (the lawns, preferred: a forager only looks elsewhere when no lawn spot works, and with a lawn within ${CREATE_RANGE_FORAGE} m it never joins a party elsewhere), bank (bare ground ${BANK_SETBACK} m inland of a lake/river shoreline), airfield_grass (Shahjalal and Tejgaon grass clear of runway, taxiways and aprons), city_ground (bare ground between buildings with no collider, road, water, viaduct or tree within its pads), low_roof (a flat procedural roof ${ROOF_FEED_MIN_TOP}–${ROOF_FEED_MAX_TOP} m, slots ${ROOF_FEED_INSET} m inside its edge, feeders pottering within ${ROOF_FEED_WALK} m). sitesCreated: sites made; standingBirdSeconds: bird-seconds standing on them (sampled every 0.5 s). Outside the lawns a site needs ${CITY_MIN_SLOTS} slots and is only searched within ${CITY_FORAGE_RANGE} m, and joining counts it ${CITY_JOIN_PENALTY} m further away.`,
        sitesFullWhenJoining: "Each time a search found an existing site in reach that would serve the purpose but had no free slot (counted once per site per search). When joining fails the bird then spends a search token creating a NEW site, which may sit right next to the full one (a second party on the same lawn) or fail.",
        skimWater: "Seconds wanting skim_water while flying, binned by the nearest open water found by a coarse probe (12 directions on rings 25–1000 m, every 2 s per bird). Kingfishers now look for open water (area polygons: lakes, rivers, ponds) on rings 30–800 m round them (16 directions, every 3 s while none is in reach), taking only a point within 650 m of the hero and not more than 300 m behind it, fly to it and patrol along it (a point 75 m, else 45 m, ahead on water every 3.5 s). With no open water in reach, a kingfisher takes the nearest point within 800 m (and the same hero leash) on a drawn 8 m canal line instead (runs on bridges and under road clearances left out; stretches under 150 m ignored), flies to it, and patrols along the canal 75 m at a time, turning round at its end or at a gap over 40 m; it counts as over that canal within ~11 m of its line, and keeps the usual rooftop height floor there (buildings stand close to canals). Narrow 3 m khal lines are still not water. Other skimmers orbit ahead of the hero as before. overWaterSeconds / flyingToWaterSeconds / noWaterInRangeSeconds / notSearchedYetSeconds split the free-flight want seconds by that state (per frame); overCanalSeconds is the part of overWaterSeconds over a held canal. waterSearches: searches that found a point (foundCanal: of those, on a canal) vs none in reach. secondsByNearestWater and the perched probes below still see open water (polygons) only. perchedBesideWaterSeconds / perchedAwayFromWaterSeconds: standing with a skim_water intention with open water within ~50 m of the perch (the same ring probe, every 2 s) or not; rest perches are looked for round the water point (a canal point too).",
        carryingSeconds: "Seconds holding food, twigs or shinies. Twigs go to a nest (rim or the remote timer path); food and shinies are only ever handed on by share_trade (or replaced by the next find), so long food/shinies seconds mean the bird has nowhere to take them.",
        twigs: `rimDeliveries: twig delivered by landing on an anchored nest's rim. remoteDeliveries: the old timer path (no landing; the twig is credited to the nearest nest, anchored or not). carrierSecondsSteeringToUnanchoredNest: a twig carrier flying toward a hidden, unanchored nest (steering picks the nest nearest the HERO). carrierSecondsSteeringNestDiffersFromLandingNest: steering toward one anchored nest while landing would pick another. carrierSecondsNoAnchoredNestIn650m: no anchored nest within 650 m, so it cannot land to deliver. Carriers steer to the anchored nest they will land on (else, with none in reach, the nest nearest the hero) and claim a rim slot only within ${NEST_CLAIM_RANGE} m of it. rimFull: carriers that found their nest's rim full, once per wait (was once per search, every 1.5 s, so it counted waiting time); rimFullSearches: every such search (one per 0.5–0.9 s while queueing). A carrier finding the rim full circles the nest (${NEST_HOLD_RADIUS[0]}–${NEST_HOLD_RADIUS[1]} m out) and retries; it takes another anchored nest with room only within ${NEST_CLAIM_RANGE} m. rimWaitSeconds / rimWaitMeanSeconds / rimWaitMaxSeconds: bird-seconds queueing, and per ended wait; rimWaitGaveUp: waits ended by the twig run timing out (${TWIG_RUN_SECONDS} s of flight; the twig then goes by the remote path). rimFullHolders*: at each full-rim wait, what the slot holders were doing (approaching from up to ${NEST_CLAIM_RANGE} m, flying the final metres, standing). rimSlotHeldMeanSeconds: claim to lift-off per rim slot (approach + final metres + delivery). The rim has 6 slots, 7/8/9 at levels 3/4/5 (the extras in the gaps; the first six never move). remoteDeliveries now only happen with no anchored nest in reach or once the run has timed out: remoteNoNestInReach (none in reach; credited to the nearest nest, which may be an anchored one further out), remoteRunOver (the run had ended: timed out, startled or a hero call), remoteRunOverNestInReach (of those, with an anchored nest in reach). A live run with a nest in reach never delivers remotely.`,
        nests: "Per nest: seconds anchored, seconds unanchored while some twig carrier's nearest nest was it, anchor searches (at most one per 0.4 s over all nests, nearest unanchored nest first; an unseated nest within 900 m of the hero is retried every ~1.5 s, a further one every ~3.5 s), outcomes and failure reasons; heldOnMissingSurface: checks (every ~3 s) that found its roof gone while the camera was within 450 m or a builder was on it, so it was left in place; cameraGuardSkips: a place was found in view within 160 m of the camera and it had waited under 10 s; cameraGuardWaitedOut: it then appeared anyway (growing in). Each anchor is also counted by how it was allowed: anchoredInStartWindow (the first seconds after a reseed or map swap), anchoredOutOfView (outside the camera's view), anchoredInViewFadedIn (in view: grown in over ~1.6 s). skippedBeyondRange: an unseated nest over 1,600 m from the hero was not searched (no carrier can reach it). betterKindSearches: a validly seated nest searched for its preferred surface (tree or roof); it then waits 15–20 s. rimClaimsAfterNearestFull: a carrier whose nearest nest's rim was full claimed a slot here instead (rimFull is still counted on the full one). rimFull here counts waits, like twigs.rimFull.",
        approaches: "started/completed by species and site kind; aborted by cause (approach and final metres). finalHandover: height above the slot when steering hands over to the kinematic final metres (fromBelow: below the slot by >0.5 m, so it climbs toward the roof edge). plansChangedPairs: from→to purpose when a plan change aborted a landing or sent a sitter away. forage→nest is a success (a twig picked up on the ground; it now flies it to a nest). A held visit never changes purpose under itself, so loaf→forage no longer occurs; pairs now only come from visits that were not held (hero-locked birds). final_timeout_12s keeps its key but the budget is now distance-aware: max(12, 6 + 0.3 × metres out + 0.5 × metres of height) at handover. Approaches give up after 70 s (key approach_timeout_45s kept).",
        settling: "dwellBySiteKind: completed sits by surface kind (nest_rim = twig deliveries, kept apart from rests), with how many reached the visit's minimum dwell (the first number of the species' REST_HABIT range; 45 s for a roost). endedBeforeMinimumDwellByCause: sits ended early, by cause — only disturbances (hero flush/startle/close pass/low over lawn, hero call, grid swap, recycling, density) should appear. surfaceShare: fraction of day/night bird-seconds standing. restsDue: whole flying bouts (fresh after a completed rest, or drawn when the bird was placed) that ran out in flight, by the rest kind rolled — the short re-arms after a cut-short sit or a given-up search, and seated placements, are not counted; seatedPlacements: birds seated straight onto a site (after a reseed while the world comes in, or a re-placement ahead), by species and forage/loaf/roost; seatedAtStart: how many of those came from a reseed, or the real map arriving within 45 s of one (the rest are churn.seededSettledAhead); forageFellBackToLoaf: a forage search found no ground and the bird looked for a sit instead; groundArrivals: birds that came onto a ground site, by how — ownRest (its own forage search), recruitedAtLanding (called along when a forager made the site), drawnInFromFlight / drawnInFromPerch (an occupied lawn drew one more every 4–7 s, up to a party of 5–8: a ground feeder late in its flying bout within 400 m, or a loafer past its minimum within 300 m that lifted off to join — its departure is churn cause drawn_to_feeders), seated (placed straight onto the lawn, with its party at a start); restSearchesGivenUp: a sit search failed 3 times (it flies a short bout then tries again). queuedIntentions: a held visit whose live intention differed (count), and how it ended: applied when the visit ended naturally, lapsed when the live intention came back first; waits in seconds. staggered: per-bird delays adopting a species' new director behaviour, and before answering a group plan or a call; repeatedPlansIgnored: a plan identical to the last one within 150 s changed nothing; planParticipantsSkippedBusyVisiting: sitters and approaching birds a non-roost plan left alone. spiralDescentSeconds: approach seconds spent circling down because the bird was too high for the glide path. Night: every bird turns in 3–43 s after dusk (sleepTurns counts both turning in and waking), roosts until dawn and is only lifted by a pass within 22 m (15 m startle, 8 m for a perched hero) or a hero call; sleepersWoken counts sleepers that lifted off; a woken one resettles after ~6 s. Target surfaceShare.night ≥ 0.9. standingAtReset: birds already standing when the window opened (the start seats some birds before the journal's reset, so their share starts there). surfaceSecondsByArrival: day seconds standing by how the sit began — own_rest (its own search), recruited, drawn_from_flight, drawn_from_perch, seated (placed onto a site), standing_at_reset (a sit already under way when the window opened), nest_rim (twig deliveries). restDueWhileBusySeconds: seconds a bird's flying bout had run out while a reaction, hero call or startle kept it up (its rest waited). reactionsHeldForRest: casual reactions (tag-along, chase, mob) not started because less than 20 s of the bird's flying bout was left (and a tag-along whose rest falls due now ends), so no reaction keeps a due rest waiting.",
        geometry: "Sampled every 0.25 s per bird (seconds are sample-weighted). inside*: bird origin inside a collider's AABB and below its top. Classes: flying (free flight), approaching (steering to a claimed slot), final_metres (flown in from FINAL_RANGE; floor-aware: it climbs before crossing any building between it and the slot), taking_off (climbs clear of boxes just ahead before turning away). Decks: inside_road_deck within 2 m under the deck top, under_road_deck lower. insideBuildingFlyingSecondsByIntention / insideBuildingFlyingMeanSpeed: free-flight building hits by what the bird intended, and its speed there. Steered flight (free and approaching) looks 2.5 s ahead (30–110 m; hero-layered flight 0.8 s): a box it can climb over in time lifts the floor early, a taller one is flown round, and a step into a box it was not already in stops at the wall; so these should be ~0. Inside-collider events carry phase, colliderTop, depthInside (metres in from the box's nearest wall) and, in landing phases, siteKind. rooftopFloor: altitude target raised by the rooftop clearance (collider top + 10 m, +6 for hero-layered flight, under the bird (12 m pad) or 28 m ahead, leaving out walls above the bird it is not over, or climbable boxes on its heading within the look-ahead); floorAboveBandTopSeconds: the floor itself was above the species' preferred band. altitudeBand: seconds in free flight above/below SPECIES_ECOLOGY.preferredAlt (lowered for crows 36–90, parakeets 30–70, mynas 16–38, robins 14–32; was 42–145, 48–155, 34–115, 28–98). heightAboveSurface: free-flight height over the highest surface under the bird (ground, roof, landmark perch, crown; the getSurfaceDebug test), sample-weighted; cruising* only while the undirected cruise band held the altitude target (no hero call or reaction, not flock_player/share_trade, not soaring a thermal, not skimming, not carrying twigs, not an aerial_play plan or call override, not on a landing); freeFlight* is all free flight.",
        perchGap: "Standing birds whose feet are more than 0.6 m above the highest surface under them (same test as getSurfaceDebug). A tin-sheeted low roof counts at the sheet's top (0.55 m over the roof box; roof slots and nests stand on the sheet), while its tile is at full detail; before this the test read the box top, so feeders on such a roof showed 0.55 m plus a hop (up to 0.2 m). geometry.standingGapMaxByPlace: the largest sampled standing gap by place (ground places, roof, landmark, tree, nest_rim), under the threshold too (a hop alone reads up to 0.2 m). perchOrphaned: standing on a site whose surface left the world (roof collider not in the grid, crown not in the tree grid, landmark perch gone, nest unanchored).",
        churn: "departuresByCause: standing birds leaving, by what set them off; shortSitsByCause: of those, sits under 5 s. recycles: placeBirdAhead re-placements of flying birds left >820 m away or >360 m behind; popInWithin200mInView / vanishedWithin200mInView: the new/old spot was within 200 m of the camera and inside the approximate chase-camera frustum (both should now be 0: nothing is placed or removed in frame within 600 m). A bird on a surface, landing or lifting off is never recycled for distance: refusedCommitted counts those episodes; it is retired only beyond 1,250 m of the camera and out of frame (retiredWhileSettledOutOfView; droppedWhilePerched/droppedWhileLanding now only count these). deferredInView: a flying bird due for recycling but in frame within 600 m (waits). seededSettledAhead: a re-placed bird seated straight onto a real site 640–840 m ahead (by day 45% of re-placements, at night all, asleep on a roost); it counts in total like any recycle.",
        intentionChanges: "Each time a bird's intention changed: who changed it → what it was doing at the end of the previous frame (standing on ground/elsewhere, landing, carrying, nothing). Read from the previous frame because a hero call or director line lifts the bird off before the change is seen. carrying is any load (food, shinies or a twig); the twig-only count is blocked.twigRuns.carryCutBySource.",
        twigRuns: "A twig run lasts from picking up a twig to its delivery; meanwhile the bird's gather_twigs intention is held, as a visit holds its own. started; ended: delivered (on a rim, or by the remote path with no anchored nest in reach), heroCall (a hero call, keys 1–5), startled (a fast hero pass), timedOut (60 s of flight without a slot claimed), droppedAtDusk (turning in for the night before a slot was claimed). deferredBySource: runs in which a change was held back until delivery, once per run per source: director (a new species behaviour, or an override running out), override (a group plan, a mate's call or a director line — applied after delivery; a reply to the hero's own message is not held), low_energy, night_roost, reaction_to_hero (a tag-along, chase, mob or vignette not started). carryCutBySource: intention changes while flying on a live twig run (not after a startle or a timed-out run), by source (expected: hero_call only).",
        twigFlyIns: `A fly-in: a carrier on a live twig run, flying to the anchored nest it will land on (within ${NEST_CARRY_RANGE} m) with no rim slot yet, and no hero call, reaction or startle; queueing at a full rim counts. While flying in it is kept from distance recycling as a landing bird is (only retired once over ${SETTLED_RETIRE_DIST} m from the camera and out of view), flies at its top speed, is not pulled toward the hero or its kin, and its flying bout does not run down (as on a landing approach). started (one under way at the journal reset counts); reachedClaimRange: claimed a rim slot (within ${NEST_CLAIM_RANGE} m); lostBeforeClaimRange: ended without a slot — hero_call, startled, timed_out, dropped_at_dusk (the run ended), retired_out_of_view, reaction, nest_out_of_reach (no anchored nest within ${NEST_CARRY_RANGE} m any more: the nest unseated, or it drifted out), landed_elsewhere (a slot that is not on a nest rim; expected 0), other; stillFlyingIn at the read. started = reachedClaimRange + lostBeforeClaimRange + stillFlyingIn. keptFromRecycling: fly-ins that would have been recycled (far from or behind the hero), once each. seconds: bird-seconds flying in; meanStartMetres: distance to the nest when it began; mean/maxSecondsToClaimRange.`,
        directiveSynchrony: "For each applied directive: the fraction of each species' active birds whose intention changed within 1 s (directorBehaviourChanged: the species' directive behaviour differed from the previous directive).",
        wellbeing: "energyMean is time-weighted. slow/fast: steered flight below 0.9× / above 1.1× the species speed range. speedClampSeconds: a hero-layered target speed was clamped to its min/max. turnSaturatedSeconds: wanted to turn faster than its max turn rate. stuckOnGoal: same goal (landing slot, twig nest, race target) and no 1 m of progress for 8 s.",
        social: "Sampled every 0.5 s. nearestNeighbourMeanMetres: 3D, flying birds only. overlappingFlightSeconds: nearest flier under 1.5 m. aloneSeconds: flying with no bird of its own species within 150 m (social species only: flockSize ≥ 4). perchedOverlapPairSeconds: pairs of standing birds within 0.6 m (and 0.6 m in height); perchedTightPairSeconds: within 1 m (a folded bird is ~0.7 m wide, 1.4 m long). Approaching birds count as fliers for spacing. airSeconds: sampled seconds in the air (free flight, approaching, taking off) — the denominator for aloneSeconds, every species. aloneFromFliersSeconds: in the air with no same-species flier within 150 m (aloneSeconds also counts a perched or standing mate as company), every species. flyingSecondsByPartySize: in the air, by itself plus same-species fliers within 40 m (3D). meanKinWithin40m: mean count of those mates.",
        approximations: "Geometry, perch gap/orphan, crowding and hero-context seconds are sample-weighted (0.25–0.5 s), not exact. slow/fast use the raw species speed range, ignoring the director's speedScale. Roof tallies count only makeRoofSite's first pass; previously_rejected_cache hides the original reason a roof was rejected on an earlier search. rooftopFloor seconds include birds approaching a slot. overDenseBuildings looks only at the hero's own 180 m collider cell. Water distance is a 12-direction ring probe (can miss narrow water between rays). Inside-collider tests use AABBs (a landmark's box is bigger than its dome or tower) and the bird's origin point.",
        notMeasurable: "No code path exists for: a ground spot rejected for being too close to the hero; an approach aborted because its slot was taken (slots are exclusive) or by an obstacle (approaches steer round obstacles but never give up for one); a free-flying bird below 7 m (its height is clamped). These keys are absent rather than zero.",
        soaringFlap: "Free flight soaring a thermal (soar_thermal, including the hero's soar call), by the flap weight the animation asked for that frame (computed whether or not the bird is drawn; 0 = set wings, 1 = full flapping): gliding under 0.15, lightFlap 0.15–0.4, flapping 0.4 and over. Soaring kites hold set wings and stroke only in a rare seeded pulse (~2 s in 19 s), or when climbing out of a turn (speed bled below the range) or when a roof pushes them up; the thermal lifts them to the ring at about 3 m/s.",
      },
      thresholds: {
        geometrySampleSeconds: J_GEO_SAMPLE,
        socialSampleSeconds: J_SOCIAL_SAMPLE,
        heroSampleSeconds: J_HERO_SAMPLE,
        waterProbeSeconds: J_WATER_SAMPLE,
        perchGapMetres: J_GAP,
        roadDeckDepthMetres: J_DECK_DEPTH,
        lowEnergy: J_LOW_ENERGY,
        shortSitSeconds: J_SHORT_SIT,
        stuckSeconds: J_STUCK_SECONDS,
        stuckProgressMetres: J_STUCK_PROGRESS,
        overlapMetres: J_OVERLAP,
        perchedOverlapMetres: J_PERCH_OVERLAP,
        perchedTightMetres: J_PERCH_TIGHT,
        aloneRadiusMetres: J_ALONE_RADIUS,
        popInRadiusMetres: J_POP_RADIUS,
        denseBuildingsRadiusMetres: J_DENSE_RADIUS,
        denseBuildingsMinRoofs: J_DENSE_MIN,
        floorPushMinMetres: J_FLOOR_PUSH_MIN,
        heroTeleportMetres: J_TELEPORT,
        maxSites: MAX_SITES,
        partyRadiusMetres: J_PARTY_RADIUS,
        flapGlideBelow: J_FLAP_GLIDE,
        flapFlappingFrom: J_FLAP_FLAP,
        waterSeekMaxMetres: WATER_SEEK_RINGS[WATER_SEEK_RINGS.length - 1],
        waterHeroLeashMetres: FLIER_HERO_LEASH,
      },
      context: {
        simulatedSeconds: r2(jc.sim),
        activeBirdsMean: jc.sim > 0 ? r2(jc.birdSec / jc.sim) : 0,
        birdSeconds: bySpecies((sp) => r2(jBirdSec[sp])),
        heroDistanceMetres: Math.round(jc.heroDist),
        heroTeleports: jc.teleports,
        heroSeconds: {
          overPark: r2(jc.heroPark),
          overOpenGround: r2(jc.heroOpen),
          overWater: r2(jc.heroWater),
          overDenseBuildings: r2(jc.heroDense),
          resting: r2(jc.heroResting),
        },
        skySeconds: { day: r2(jc.day), night: r2(jc.night) },
        directives: { model: jc.model, local: jc.local, localReasons: { ...jLocalReasons } },
      },
      timeBudget: bySpecies((sp) => {
        const out: Record<string, Record<string, number>> = {};
        for (let b = 0; b < J_NBEH; b++) {
          const row = named(J_STATES, jBudget, (sp * J_NBEH + b) * J_NST);
          if (Object.keys(row).length > 0) out[BIRD_BEHAVIORS[b]] = row;
        }
        return out;
      }),
      intentSources: bySpecies((sp) => named(J_SOURCES, jSrcSec, sp * J_NSRC)),
      thermalRestSeconds: bySpecies((sp) => r2(jThermalRestSec[sp])),
      startledSeconds: bySpecies((sp) => r2(jStartleSec[sp])),
      blocked: {
        wantSeconds: bySpecies((sp) => named(J_PURPOSES, jWantSec, sp * 4)),
        secondsByReason: bySpecies((sp) => perPurpose(jBlockSec, sp)),
        failures: bySpecies((sp) => perPurpose(jFail, sp)),
        candidateRejections: {
          groundSpot: bySpecies((sp) => named(J_GROUND_REJECT, jGroundSpotRej, sp * J_GROUND_REJECT.length)),
          groundSlot: bySpecies((sp) => named(J_GROUND_REJECT, jGroundSlotRej, sp * J_GROUND_REJECT.length)),
          roof: bySpecies((sp) => named(J_ROOF_TALLY, jRoofTally, sp * J_ROOF_TALLY.length)),
          landmark: bySpecies((sp) => named(J_LANDMARK_TALLY, jLandTally, sp * J_LANDMARK_TALLY.length)),
          tree: bySpecies((sp) => named(J_TREE_TALLY, jTreeTally, sp * J_TREE_TALLY.length)),
        },
        sitesCreated,
        groundPlaces: Object.fromEntries(GROUND_PLACE_NAMES.map((name, k) => [
          name, { sitesCreated: jPlaceSites[k], standingBirdSeconds: r2(jPlaceSec[k]) },
        ])),
        roofSiteLayout: { parapetRows: jc.parapet, fallbackDisc: jc.disc },
        sitePoolFull: jc.poolFull,
        sitesFullWhenJoining: jc.joinFull,
        skimWater: bySpecies((sp) => ({
          wantSeconds: r2(jSkimWant[sp]),
          secondsByNearestWater: named(J_WATER_BUCKETS, jSkimBucketSec, sp * J_WATER_BUCKETS.length),
          overWaterSeconds: r2(jSkimState[sp * J_WS_NAMES.length + J_WS_OVER] + jSkimState[sp * J_WS_NAMES.length + J_WS_OVER_CANAL]),
          overCanalSeconds: r2(jSkimState[sp * J_WS_NAMES.length + J_WS_OVER_CANAL]),
          flyingToWaterSeconds: r2(jSkimState[sp * J_WS_NAMES.length + J_WS_TO_WATER]),
          noWaterInRangeSeconds: r2(jSkimState[sp * J_WS_NAMES.length + J_WS_NONE_IN_RANGE]),
          notSearchedYetSeconds: r2(jSkimState[sp * J_WS_NAMES.length + J_WS_SEARCHING]),
          waterSearches: { found: jWaterFound[sp], foundCanal: jCanalFound[sp], noneInRange: jWaterMissed[sp] },
          perchedBesideWaterSeconds: r2(jSkimPerchBeside[sp]),
          perchedAwayFromWaterSeconds: r2(jSkimPerchAway[sp]),
        })),
        carryingSeconds: bySpecies((sp) => named(["food", "twigs", "shinies"], jCarrySec, sp * 3)),
        twigs: {
          rimDeliveries: jc.twigRim,
          remoteDeliveries: jc.twigRemote,
          rimFull: jc.rimFull,
          carrierSecondsSteeringToUnanchoredNest: r2(jc.twigSteerUnanchored),
          carrierSecondsSteeringNestDiffersFromLandingNest: r2(jc.twigSteerDiffers),
          carrierSecondsNoAnchoredNestIn650m: r2(jc.twigNoNest),
          rimFullSearches: jc.rimFullSearches,
          rimWaitSeconds: r2(jc.rimWaitSec),
          rimWaitMeanSeconds: jc.rimWaitEnds > 0 ? r2(jc.rimWaitSum / jc.rimWaitEnds) : 0,
          rimWaitMaxSeconds: r2(jc.rimWaitMax),
          rimWaitGaveUp: jc.rimWaitGaveUp,
          rimFullHoldersApproaching: jc.rimFullHoldApproach,
          rimFullHoldersFinalMetres: jc.rimFullHoldFinal,
          rimFullHoldersStanding: jc.rimFullHoldStanding,
          rimSlotHeldMeanSeconds: jc.rimHeldN > 0 ? r2(jc.rimHeldSum / jc.rimHeldN) : 0,
          remoteNoNestInReach: jc.twigRemoteNoNest,
          remoteRunOver: jc.twigRemoteRunOver,
          remoteRunOverNestInReach: jc.twigRemoteRunOverInReach,
        },
        nests: nests.map((nest, n) => ({
          id: nest.nestId,
          anchoredNow: nest.anchored,
          kindNow: (nest.anchored ? (nest.anchorKind === SITE_TREE ? "tree" : "roof") : "none") as "roof" | "tree" | "none",
          counts: named(J_NEST_FIELDS, jNest, n * J_NNF),
        })),
        approaches: {
          startedBySpecies: bySpecies((sp) => named(J_SITE_KINDS, jStarted, sp * J_SITE_KINDS.length)),
          completedBySpecies: bySpecies((sp) => named(J_SITE_KINDS, jCompleted, sp * J_SITE_KINDS.length)),
          abortedByCause: named(J_CAUSES, jAbort),
          abortedBySpecies: bySpecies((sp) => jAbortSp[sp]),
          durationSeconds: {
            completed: jc.approachDone,
            mean: jc.approachDone > 0 ? r2(jc.approachDurSum / jc.approachDone) : 0,
            max: r2(jc.approachDurMax),
          },
          finalHandover: {
            count: jc.finalN,
            meanHeightAboveSlot: jc.finalN > 0 ? r2(jc.finalHSum / jc.finalN) : 0,
            maxHeightAboveSlot: r2(jc.finalHMax),
            fromBelow: jc.finalBelow,
          },
          plansChangedPairs,
        },
        twigRuns: {
          started: jc.twigRuns,
          ended: {
            delivered: jc.twigRunDelivered,
            heroCall: jc.twigRunHero,
            startled: jc.twigRunStartled,
            timedOut: jc.twigRunTimedOut,
            droppedAtDusk: jc.twigRunDusk,
          },
          deferredBySource: named(J_SOURCES, jTwigDefer),
          carryCutBySource: named(J_SOURCES, jTwigYank),
        },
        twigFlyIns: {
          started: jc.flyIns,
          reachedClaimRange: jc.flyInReached,
          lostBeforeClaimRange: named(J_FLYIN_LOST, jFlyInLost),
          stillFlyingIn: (() => {
            let n = 0;
            for (const bird of birds) if (jFlyIn[bird.slot] & 1) n++;
            return n;
          })(),
          keptFromRecycling: jc.flyInKept,
          seconds: r2(jc.flyInSec),
          meanStartMetres: jc.flyIns > 0 ? Math.round(jc.flyInStartDistSum / jc.flyIns) : 0,
          meanSecondsToClaimRange: jc.flyInReached > 0 ? r2(jc.flyInReachSum / jc.flyInReached) : 0,
          maxSecondsToClaimRange: r2(jc.flyInReachMax),
        },
      },
      geometry: {
        insideSeconds: bySpecies((sp) => {
          const out: Record<string, Record<string, number>> = {};
          for (let c = 0; c < J_NGEO; c++) {
            const row = named(J_GEO_KINDS, jGeoSec, (sp * J_NGEO + c) * 4);
            if (Object.keys(row).length > 0) out[J_GEO_CLASSES[c]] = row;
          }
          return out;
        }),
        insideBuildingFlyingSecondsByIntention: named(BIRD_BEHAVIORS, jInsideBeh),
        insideBuildingFlyingMeanSpeed: jc.insideSpeedN > 0 ? r2(jc.insideSpeedSum / jc.insideSpeedN) : null,
        insideIncidents: bySpecies((sp) => {
          const out: Record<string, Record<string, number>> = {};
          for (let c = 0; c < J_NGEO; c++) {
            const row = named(J_GEO_KINDS, jGeoInc, (sp * J_NGEO + c) * 4);
            if (Object.keys(row).length > 0) out[J_GEO_CLASSES[c]] = row;
          }
          return out;
        }),
        rooftopFloor: bySpecies((sp) => ({
          pushedSeconds: r2(jFloorSec[sp]),
          meanPushMetres: jFloorSec[sp] > 0 ? r2(jFloorSum[sp] / jFloorSec[sp]) : 0,
          maxPushMetres: r2(jFloorMax[sp]),
          floorAboveBandTopSeconds: r2(jFloorAboveBand[sp]),
        })),
        altitudeBand: bySpecies((sp) => ({
          flyingSeconds: r2(jBandFly[sp]),
          aboveSeconds: r2(jBandAbove[sp]),
          belowSeconds: r2(jBandBelow[sp]),
        })),
        altitudeClampSeconds: bySpecies((sp) => ({ floor7m: r2(jClampLow[sp]), ceiling1140m: r2(jClampHigh[sp]) })),
        belowGroundOrWater: { seconds: r2(jc.belowSec), incidents: jc.belowInc },
        perchGap: bySpecies((sp) => ({ seconds: r2(jGapSec[sp]), incidents: jGapInc[sp] })),
        perchOrphaned: bySpecies((sp) => ({ seconds: r2(jOrphanSec[sp]), incidents: jOrphanInc[sp] })),
        perchOrphanedBySiteKind: named(J_SITE_KINDS, jOrphanKind),
        heightAboveSurface: bySpecies((sp) => ({
          cruisingSeconds: r2(jCruiseSec[sp]),
          cruisingMeanMetres: jCruiseSec[sp] > 0 ? r2(jCruiseHSum[sp] / jCruiseSec[sp]) : null,
          cruisingSecondsByBand: named(J_HEIGHT_BANDS, jCruiseBand, sp * J_HEIGHT_BANDS.length),
          freeFlightSeconds: r2(jFreeHSec[sp]),
          freeFlightMeanMetres: jFreeHSec[sp] > 0 ? r2(jFreeHSum[sp] / jFreeHSec[sp]) : null,
        })),
        standingGapMaxByPlace: named(J_STAND_PLACES, jGapMaxPlace),
      },
      churn: {
        heroFlushes: jc.flushes,
        heroFlushBirds: jc.flushBirds,
        departuresByCause: named(J_CAUSES, jDep),
        meanSitSecondsByCause,
        shortSitsByCause: named(J_CAUSES, jDepShort),
        sitsBySpecies: bySpecies((sp) => ({
          count: jSitN[sp],
          meanSeconds: jSitN[sp] > 0 ? r2(jSitSum[sp] / jSitN[sp]) : 0,
          shorterThan5s: jSitShort[sp],
        })),
        recycles: {
          total: jc.recycles,
          perMinute: minutes > 0 ? r2(jc.recycles / minutes) : 0,
          bySpecies: bySpecies((sp) => jRecycleSp[sp]),
          popInWithin200mInView: jc.popIn,
          vanishedWithin200mInView: jc.vanish,
          droppedWhilePerched: jc.dropPerched,
          droppedWhileLanding: jc.dropLanding,
          reseeds: jc.reseeds,
          retiredWhileSettledOutOfView: jc.retiredSettled,
          seededSettledAhead: jc.seededSettled,
          refusedCommitted: jc.recycleRefused,
          deferredInView: jc.recycleDeferred,
        },
        intentionChanges,
        directiveSynchrony: {
          meanFractionChangedWithin1s: bySpecies((sp) => (jSyncN[sp] > 0 ? r2(jSyncSum[sp] / jSyncN[sp]) : null)),
          recent: recentSync,
        },
      },
      wellbeing: bySpecies((sp) => ({
        energyMean: jBirdSec[sp] > 0 ? r2(jEnergySum[sp] / jBirdSec[sp]) : null,
        energyMin: Number.isFinite(jEnergyMin[sp]) ? r2(jEnergyMin[sp]) : null,
        lowEnergySeconds: r2(jLowEnergy[sp]),
        nightFlyingSeconds: r2(jNightFly[sp]),
        nightPerchedSeconds: r2(jNightPerch[sp]),
        slowSeconds: r2(jSlow[sp]),
        fastSeconds: r2(jFast[sp]),
        speedClampSeconds: r2(jSpeedClampSec[sp]),
        turnSaturatedSeconds: r2(jTurnSatSec[sp]),
        stuckOnGoalSeconds: r2(jStuckSec[sp]),
        stuckOnGoalIncidents: jStuckInc[sp],
      })),
      stuckOnGoalSecondsByGoal: named(J_GOALS, jStuckGoal),
      social: {
        nearestNeighbourMeanMetres: bySpecies((sp) => (jNnN[sp] > 0 ? r2(jNnSum[sp] / jNnN[sp]) : null)),
        overlappingFlightSeconds: bySpecies((sp) => r2(jOverlapSec[sp])),
        aloneSeconds: bySpecies((sp) => (J_SOCIAL[sp] ? r2(jAloneSec[sp]) : null)),
        perchedOverlapPairSeconds: r2(jc.perchOverlapSec),
        perchedTightPairSeconds: r2(jc.perchTightSec),
        largestGroundGroup: jc.groundGroup > 0
          ? { count: jc.groundGroup, x: r2(jc.groundGroupX), z: r2(jc.groundGroupZ), t: r2(jc.groundGroupT) }
          : null,
        largestSurfaceGroup: jc.surfaceGroup > 0
          ? { count: jc.surfaceGroup, kind: J_SITE_KINDS[jc.surfaceGroupKind], x: r2(jc.surfaceGroupX), z: r2(jc.surfaceGroupZ), t: r2(jc.surfaceGroupT) }
          : null,
        airSeconds: bySpecies((sp) => r2(jAirSec[sp])),
        aloneFromFliersSeconds: bySpecies((sp) => r2(jAloneFlySec[sp])),
        flyingSecondsByPartySize: bySpecies((sp) => named(J_PARTY_BUCKETS, jPartySec, sp * J_PARTY_BUCKETS.length)),
        meanKinWithin40m: bySpecies((sp) => (jAirSec[sp] > 0 ? r2(jKinNearSum[sp] / jAirSec[sp]) : null)),
      },
      settling: {
        dwellBySiteKind: (() => {
          const out: NpcJournal["settling"]["dwellBySiteKind"] = {};
          for (let kind = 1; kind < J_SITE_KINDS.length; kind++) {
            if (jDwellN[kind] === 0) continue;
            out[J_SITE_KINDS[kind]] = {
              count: jDwellN[kind],
              meanSeconds: r2(jDwellSum[kind] / jDwellN[kind]),
              shorterThan5s: jDwellShort[kind],
              reachedMinimumDwell: jDwellMinMet[kind],
            };
          }
          return out;
        })(),
        endedBeforeMinimumDwellByCause: named(J_CAUSES, jEarly),
        surfaceShare: bySpecies((sp) => ({
          day: jDayAll[sp] > 0 ? r2(jDaySurf[sp] / jDayAll[sp]) : null,
          night: jNightPerch[sp] + jNightFly[sp] > 0 ? r2(jNightPerch[sp] / (jNightPerch[sp] + jNightFly[sp])) : null,
        })),
        restsDue: bySpecies((sp) => named(["forage", "loaf"], jRestDue, sp * 2)),
        seatedPlacements: bySpecies((sp) => named(["forage", "loaf", "roost"], jSeated, sp * 3)),
        seatedAtStart: jc.seatedAtStart,
        forageFellBackToLoaf: jc.forageFallback,
        groundArrivals: named(J_GROUND_VIA, jGroundVia),
        restSearchesGivenUp: jc.restGiveUp,
        loafTurnedRoost: jc.roostUpgrades,
        sleepTurns: jc.sleepTurns,
        sleepersWoken: jc.sleepWakes,
        queuedIntentions: {
          count: jc.qN,
          applied: jc.qApplied,
          lapsed: jc.qLapsed,
          meanWaitSeconds: jc.qApplied + jc.qLapsed > 0 ? r2(jc.qWaitSum / (jc.qApplied + jc.qLapsed)) : 0,
          maxWaitSeconds: r2(jc.qWaitMax),
        },
        staggered: {
          directorAdoptions: jc.adoptN,
          adoptionDelayMeanSeconds: jc.adoptN > 0 ? r2(jc.adoptSum / jc.adoptN) : 0,
          adoptionDelayMaxSeconds: r2(jc.adoptMax),
          planJoins: jc.planJoinN,
          planJoinDelayMeanSeconds: jc.planJoinN > 0 ? r2(jc.planDelaySum / jc.planJoinN) : 0,
          planJoinDelayMaxSeconds: r2(jc.planDelayMax),
          plansApplied: jc.planApplied,
          repeatedPlansIgnored: jc.planRepeats,
          planParticipantsSkippedBusyVisiting: jc.planSkipBusy,
        },
        spiralDescentSeconds: r2(jc.spiralSec),
        standingAtReset: bySpecies((sp) => jAtReset[sp]),
        surfaceSecondsByArrival: bySpecies((sp) => named(J_ARRIVALS, jSurfVia, sp * J_ARRIVALS.length)),
        restDueWhileBusySeconds: bySpecies((sp) => r2(jRestDueBusy[sp])),
        reactionsHeldForRest: bySpecies((sp) => jReactHeld[sp]),
      },
      events,
      soaringFlap: bySpecies((sp) => ({
        soaringSeconds: r2(jSoarSec[sp]),
        glidingSeconds: r2(jSoarGlideSec[sp]),
        lightFlapSeconds: r2(jSoarLightSec[sp]),
        flappingSeconds: r2(jSoarFlapSec[sp]),
        meanFlapWeight: jSoarSec[sp] > 0 ? r2(jSoarFlapSum[sp] / jSoarSec[sp]) : null,
      })),
    };
  };

  const attachModel = (bird: WildBird, template: SpeciesTemplate) => {
    if (bird.model || disposed) return;
    const spec = birdById(bird.birdId);
    const clone = template.scene.clone(true);
    // Keep in step with `footOffset` (which uses the same seed) so landed feet touch the surface.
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

  // ---- Surfaces ----------------------------------------------------------------------------
  // Every place a bird may stand is found here. Joining a site that already has birds is a cheap
  // scan of MAX_SITES; creating one spends a search token (about four a second across the whole
  // flock, plus one per frame for a hero Roost call), so nothing scans the city per bird per frame.
  let lastGrid: ColliderGrid | null = null;
  let lastOpenWater: (x: number, z: number) => boolean = () => false;
  /** The drawn canals kingfishers may patrol (scene.userData.canalRuns, from the OSM world; none before it loads). */
  let lastCanals: CanalRuns | null = null;
  let lastPerches: Perch[] = [];
  let searchTokens = 2;
  let heroSearchUsed = false;
  let nestAnchorTimer = 1.5;
  /** Bumped every anchoring tick: a nest is looked at once per tick at most. */
  let nestAnchorTick = 0;
  const nestTriedTick = new Int32Array(nests.length).fill(-1);
  let deckSource: BuildingCollider[] | null = null;
  const deckSet = new Set<BuildingCollider>();
  const gatherSeen = new Set<BuildingCollider>();
  const nearColliders: BuildingCollider[] = [];
  const rejectedRoofs = new Set<BuildingCollider>();
  const EMPTY_PERCHES: Perch[] = [];
  // The real footprint of a procedural building, read back from its tile's instance matrices:
  // rotation, half extents, roof height (tin sheets raise it) and the roof furniture boxes.
  const probe = {
    cos: 1,
    sin: 0,
    hw: 0,
    hd: 0,
    top: 0,
    obstacles: 0,
    ox: new Float32Array(8),
    oz: new Float32Array(8),
    ohw: new Float32Array(8),
    ohd: new Float32Array(8),
  };
  const spot = { x: 0, y: 0, z: 0 };
  /**
   * Roofs probed with a tin sheet over them (build-tile.ts: 0.55 m, the whole roof and a little more): the
   * sheet's top, which is where roof slots and nests stand. surfaceBelow() counts it as that roof's surface.
   */
  const roofSheetTop = new WeakMap<BuildingCollider, number>();

  const treePerchGrid = () => scene.userData.treePerchGrid as Map<string, Perch[]> | undefined;
  const treeCell = (x: number, z: number) => `${Math.floor(x / TREE_PERCH_CELL_SIZE)}:${Math.floor(z / TREE_PERCH_CELL_SIZE)}`;

  const refreshDeckSet = () => {
    const decks = scene.userData.elevatedRoadColliders as BuildingCollider[] | undefined;
    if (!decks || decks === deckSource) return;
    deckSource = decks;
    deckSet.clear();
    for (const deck of decks) deckSet.add(deck);
  };

  /** A plain building roof: not a landmark column (domes, bowls), an open plaza, or a road deck. */
  const isRoof = (c: BuildingCollider) => c.gap === undefined && c.top > 0 && !deckSet.has(c);

  /**
   * Colliders of the grid cells round a point, deduplicated, into `nearColliders`: 3×3 cells (≥180 m
   * each way) unless `cells` asks for more rings.
   */
  const gatherColliders = (cx: number, cz: number, cells = 1) => {
    nearColliders.length = 0;
    if (!lastGrid) return;
    gatherSeen.clear();
    for (let ox = -cells; ox <= cells; ox++) {
      for (let oz = -cells; oz <= cells; oz++) {
        for (const c of collisionCandidates(lastGrid, cx + ox * COLLISION_CELL_SIZE, cz + oz * COLLISION_CELL_SIZE)) {
          if (gatherSeen.has(c)) continue;
          gatherSeen.add(c);
          nearColliders.push(c);
        }
      }
    }
  };

  const probeRoof = (c: BuildingCollider): boolean => {
    probe.obstacles = 0;
    probe.top = c.top;
    const tiles = scene.userData.proceduralDistrictTiles as ProceduralDistrictTile[] | undefined;
    if (!tiles) return false;
    for (const tile of tiles) {
      if (Math.abs(tile.centerX - c.x) > TILE_REACH || Math.abs(tile.centerZ - c.z) > TILE_REACH) continue;
      const mesh = tile.buildings;
      if (!mesh) continue;
      const m = mesh.instanceMatrix.array;
      const total = Math.floor(m.length / 16);
      const buildingCount = Math.min(total, (mesh.userData.buildingCount as number | undefined) ?? total);
      for (let i = 0; i < buildingCount; i++) {
        const o = i * 16;
        if (Math.abs(m[o + 12] - c.x) > 0.05 || Math.abs(m[o + 14] - c.z) > 0.05) continue;
        if (Math.abs(m[o + 13] + m[o + 5] * 0.5 - c.top) > 0.06) continue;
        const w = Math.hypot(m[o], m[o + 2]);
        const d = Math.hypot(m[o + 8], m[o + 10]);
        if (w < 0.5 || d < 0.5) return false;
        probe.cos = m[o] / w;
        probe.sin = -m[o + 2] / w;
        probe.hw = w * 0.5;
        probe.hd = d * 0.5;
        // Roof furniture (tin sheets, water tanks, stair heads) follows the buildings in the list.
        for (let j = buildingCount; j < total; j++) {
          const f = j * 16;
          const fh = m[f + 5];
          if (Math.abs(m[f + 13] - fh * 0.5 - c.top) > 0.08) continue;
          const dx = m[f + 12] - c.x;
          const dz = m[f + 14] - c.z;
          const lx = dx * probe.cos - dz * probe.sin;
          const lz = dx * probe.sin + dz * probe.cos;
          if (Math.abs(lx) > probe.hw + 0.5 || Math.abs(lz) > probe.hd + 0.5) continue;
          const fw = Math.hypot(m[f], m[f + 2]);
          const fd = Math.hypot(m[f + 8], m[f + 10]);
          if (fh < 0.6 && fw >= w * 0.9) {
            probe.top = Math.max(probe.top, c.top + fh);
            roofSheetTop.set(c, probe.top);
          } else if (probe.obstacles < 8) {
            const n = probe.obstacles++;
            probe.ox[n] = lx;
            probe.oz[n] = lz;
            probe.ohw[n] = fw * 0.5;
            probe.ohd[n] = fd * 0.5;
          }
        }
        return true;
      }
    }
    return false;
  };

  /** Inside the probed footprint by `r` and clear of its roof furniture by `r` (local frame). */
  const probeClear = (lx: number, lz: number, r: number) => {
    if (Math.abs(lx) > probe.hw - r || Math.abs(lz) > probe.hd - r) return false;
    for (let n = 0; n < probe.obstacles; n++) {
      if (Math.abs(lx - probe.ox[n]) < probe.ohw[n] + r && Math.abs(lz - probe.oz[n]) < probe.ohd[n] + r) return false;
    }
    return true;
  };

  const setSlot = (site: LandingSite, k: number, x: number, y: number, z: number, yaw: number) => {
    site.slotX[k] = x;
    site.slotY[k] = y;
    site.slotZ[k] = z;
    site.slotYaw[k] = yaw;
  };

  const slotCrowded = (site: LandingSite, n: number, x: number, z: number, min: number) => {
    for (let k = 0; k < n; k++) {
      if (Math.hypot(site.slotX[k] - x, site.slotZ[k] - z) < min) return true;
    }
    return false;
  };

  /** Roosters face into the wind; in a calm, a seeded common heading. */
  const roostYaw = (seed: number) => {
    const w = FOLIAGE_WIND_TARGET;
    return Math.hypot(w.x, w.y) > 0.05 ? Math.atan2(w.x, w.y) : seededUnit(seed) * Math.PI * 2;
  };

  const resetSite = (site: LandingSite, kind: number) => {
    site.kind = kind;
    site.collider = null;
    site.grid = lastGrid;
    site.perch = null;
    site.capacity = 0;
    site.idle = 0;
    site.place = PLACE_PARK;
    site.parapet = false;
    site.owners.fill(null);
  };

  const buildRoofSite = (site: LandingSite, c: BuildingCollider): boolean => {
    resetSite(site, SITE_ROOF);
    site.collider = c;
    site.x = c.x;
    site.z = c.z;
    let n = 0;
    if (probeRoof(c)) {
      // A row along each parapet, long edges first, each filled from its middle outwards, every
      // bird looking out over the street. Stair heads, tanks and the parapet itself are kept clear.
      site.parapet = true;
      site.y = probe.top;
      const inset = 0.75;
      const longX = probe.hw >= probe.hd;
      for (let edge = 0; edge < 4 && n < MAX_SITE_SLOTS; edge++) {
        const alongX = edge < 2 ? longX : !longX;
        const side = edge % 2 === 0 ? 1 : -1;
        const half = (alongX ? probe.hw : probe.hd) - inset - 0.35;
        if (half < 0) continue;
        const rowCount = Math.floor((half * 2) / ROOF_SLOT_SPACING) + 1;
        // Outward normal of this edge, in world space.
        const nlx = alongX ? 0 : side;
        const nlz = alongX ? side : 0;
        const nx = nlx * probe.cos + nlz * probe.sin;
        const nz = -nlx * probe.sin + nlz * probe.cos;
        const faceYaw = Math.atan2(-nx, -nz);
        for (let j = 0; j < rowCount && n < MAX_SITE_SLOTS; j++) {
          let t: number;
          if (rowCount % 2 === 1) {
            const step = (j + 1) >> 1;
            t = (j % 2 === 1 ? step : -step) * ROOF_SLOT_SPACING;
          } else {
            const step = (j >> 1) + 0.5;
            t = (j % 2 === 0 ? step : -step) * ROOF_SLOT_SPACING;
          }
          const lx = alongX ? t : side * (probe.hw - inset);
          const lz = alongX ? side * (probe.hd - inset) : t;
          if (!probeClear(lx, lz, 0.55)) continue;
          const wx = c.x + lx * probe.cos + lz * probe.sin;
          const wz = c.z - lx * probe.sin + lz * probe.cos;
          if (slotCrowded(site, n, wx, wz, ROOF_SLOT_SPACING * 0.92)) continue;
          // A taller neighbour's box over this stretch of parapet (abutting or rotated footprints).
          if (slotBlocked(wx, probe.top, wz, true)) continue;
          setSlot(site, n++, wx, probe.top, wz, faceYaw + (seededUnit(c.x * 0.37 + n * 5.1) - 0.5) * 0.4);
        }
      }
    } else {
      // Unknown footprint (an OSM polygon or a fallback box): only a central disc that any
      // plausible footprint filling this AABB still covers, everyone facing into the wind.
      site.y = c.top;
      const radius = Math.min(c.halfWidth, c.halfDepth) * 0.3 - 0.35;
      const yaw = roostYaw(c.x * 0.013 + c.z * 0.007);
      const spacing = ROOF_SLOT_SPACING * 1.1;
      const step = spacing / 1.75;
      for (let k = 0; k < MAX_SITE_SLOTS; k++) {
        const r = step * Math.sqrt(k);
        if (r > radius) break;
        const a = k * 2.39996;
        const sx = c.x + Math.cos(a) * r;
        const sz = c.z + Math.sin(a) * r;
        if (slotBlocked(sx, c.top, sz, true)) continue;
        setSlot(site, n++, sx, c.top, sz, yaw + (seededUnit(k * 3.7 + c.z) - 0.5) * 0.35);
      }
    }
    site.capacity = n;
    if (n === 0) jRoofTally[js.sp * J_ROOF_TALLY.length + (site.parapet ? JRF_PARAPET_EMPTY : JRF_DISC_EMPTY)]++; // journal:B
    return n > 0;
  };

  /** Open, dry park lawn or field with no building, trunk or water within `pad` metres. */
  const groundSpotClear = (x: number, z: number, pad: number): boolean => {
    // journal:B — each `return false` first tallies its reason.
    if (!inDhakaPark(x, z, -pad) && !inDhakaOpenGround(x, z, -pad)) {
      journalGroundReject(JG_OUTSIDE);
      return false;
    }
    if (lastOpenWater(x, z) || lastOpenWater(x + pad, z) || lastOpenWater(x - pad, z)
      || lastOpenWater(x, z + pad) || lastOpenWater(x, z - pad)) {
      journalGroundReject(JG_WATER);
      return false;
    }
    if (lastGrid) {
      for (const c of collisionCandidates(lastGrid, x, z)) {
        // Open landmark ground (plazas, lawns) and clearings carry no height.
        if (c.top <= 0.3) continue;
        if (Math.abs(x - c.x) < c.halfWidth + pad && Math.abs(z - c.z) < c.halfDepth + pad) {
          journalGroundReject(JG_BUILDING);
          return false;
        }
      }
    }
    const trees = treePerchGrid();
    if (trees) {
      for (const p of trees.get(treeCell(x, z)) ?? EMPTY_PERCHES) {
        if (Math.hypot(p.position.x - x, p.position.z - z) < 2.4) {
          journalGroundReject(JG_TREE);
          return false;
        }
      }
    }
    return true;
  };

  const buildGroundSite = (site: LandingSite, cx: number, cz: number) => {
    resetSite(site, SITE_GROUND);
    site.x = cx;
    site.z = cz;
    site.place = inDhakaPark(cx, cz, 0) ? PLACE_PARK : PLACE_OPEN_GROUND;
    site.y = site.place === PLACE_PARK ? PARK_GROUND_Y : OPEN_GROUND_Y;
    // A loose sunflower scatter (no grid), every bird facing its own way.
    const step = GROUND_SLOT_SPACING / 1.75;
    let n = 0;
    jGroundCtx = 1; // journal:B — slot-layout rejections tallied apart from spot-search ones
    for (let k = 0; k < MAX_GROUND_SLOTS * 2 && n < MAX_GROUND_SLOTS; k++) {
      const r = step * Math.sqrt(k) + (k > 0 ? (seededUnit(cx * 0.1 + k * 1.37) - 0.5) * 0.8 : 0);
      const a = k * 2.39996 + (seededUnit(cz * 0.1 + k * 2.11) - 0.5) * 0.5;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (!groundSpotClear(x, z, 1.6)) continue;
      if (slotCrowded(site, n, x, z, GROUND_SLOT_SPACING * 0.75)) continue;
      setSlot(site, n++, x, inDhakaPark(x, z, 0) ? PARK_GROUND_Y : OPEN_GROUND_Y, z, seededUnit(k * 7.3 + cx) * Math.PI * 2);
    }
    jGroundCtx = 0;
    js.groundNoSlots = n === 0 ? 1 : 0;
    site.capacity = n;
    return n > 0;
  };

  /** Nearest park lawn or open ground in reach: the clear spot nearest the bird, not a random one. */
  const findGroundSpot = (cx: number, cz: number, range: number): boolean => {
    let bestD = Infinity;
    for (const park of DHAKA_PARKS) {
      const dx = cx - park.x;
      const dz = cz - park.z;
      if (Math.hypot(dx, dz) - Math.max(park.rx, park.rz) > range) continue;
      // The point of the park's inner 70% nearest the bird, then a few jittered tries round it.
      let lx = dx * park.cos - dz * park.sin;
      let lz = dx * park.sin + dz * park.cos;
      const e = Math.sqrt((lx * lx) / (park.rx * park.rx) + (lz * lz) / (park.rz * park.rz));
      if (e > 0.7) {
        lx *= 0.7 / e;
        lz *= 0.7 / e;
      }
      const jitter = Math.min(park.rx, park.rz) * 0.5;
      for (let attempt = 0; attempt < 5; attempt++) {
        const jx = lx + (attempt === 0 ? 0 : (Math.random() - 0.5) * jitter);
        const jz = lz + (attempt === 0 ? 0 : (Math.random() - 0.5) * jitter);
        const wx = park.x + jx * park.cos + jz * park.sin;
        const wz = park.z - jx * park.sin + jz * park.cos;
        const d = Math.hypot(wx - cx, wz - cz);
        if (d <= range) js.groundInRange++; // journal:B
        if (d > range || d >= bestD) continue;
        if (!groundSpotClear(wx, wz, 4)) continue;
        bestD = d;
        spot.x = wx;
        spot.z = wz;
        break;
      }
    }
    for (const ground of DHAKA_OPEN_GROUNDS) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const wx = clamp(cx, ground.minX + 30, ground.maxX - 30) + (attempt === 0 ? 0 : (Math.random() - 0.5) * 120);
        const wz = clamp(cz, ground.minZ + 30, ground.maxZ - 30) + (attempt === 0 ? 0 : (Math.random() - 0.5) * 120);
        const d = Math.hypot(wx - cx, wz - cz);
        if (d <= range) js.groundInRange++; // journal:B
        if (d > range || d >= bestD) continue;
        if (!groundSpotClear(wx, wz, 4)) continue;
        bestD = d;
        spot.x = wx;
        spot.z = wz;
        break;
      }
    }
    return bestD < Infinity;
  };

  // ---- Feeding ground outside the parks ------------------------------------------------------
  // Lake and river banks, airfield grass, bare city ground between buildings and, last, low flat
  // roofs. Every candidate is checked when its site is made against what is in the world then: boxes
  // of every kind, roads, water, khals and viaducts (the spatial index's groundFeedOpen), tree and bush
  // roots, and — off the airfields — district tiles built at full detail under every slot.
  const feedOpen = () => scene.userData.groundFeedOpen as GroundFeedOpen | undefined;
  const districtTiles = () => scene.userData.proceduralDistrictTiles as ProceduralDistrictTile[] | undefined;
  let readyTile: ProceduralDistrictTile | null = null;

  /** A district tile at full detail (its buildings, trees and their boxes all in) covers (x, z). */
  const tileReadyAt = (x: number, z: number): boolean => {
    const t = readyTile;
    if (t && t.detail === 2 && Math.abs(t.centerX - x) <= DISTRICT_TILE_HALF && Math.abs(t.centerZ - z) <= DISTRICT_TILE_HALF) return true;
    for (const tile of districtTiles() ?? []) {
      if (tile.detail !== 2 || Math.abs(tile.centerX - x) > DISTRICT_TILE_HALF || Math.abs(tile.centerZ - z) > DISTRICT_TILE_HALF) continue;
      readyTile = tile;
      return true;
    }
    return false;
  };
  /** Every tile under the square of half-size `r` round (x, z) is ready (a slot by a tile border needs both). */
  const tilesReady = (x: number, z: number, r: number) => (
    tileReadyAt(x - r, z - r) && tileReadyAt(x + r, z - r) && tileReadyAt(x - r, z + r) && tileReadyAt(x + r, z + r)
  );

  /** A tree, banana or bush rooted on the ground within `r` of (x, z), from the tiles' own instance roots (bananas have no perch). */
  const tileRootNear = (x: number, z: number, r: number): boolean => {
    const r2 = r * r;
    for (const tile of districtTiles() ?? []) {
      if (Math.abs(tile.centerX - x) > DISTRICT_TILE_HALF + r || Math.abs(tile.centerZ - z) > DISTRICT_TILE_HALF + r) continue;
      for (const child of tile.group.children) {
        // Trunks, palm fronds and banana stems carry every tree's root; the crowns (with leafCards) repeat them,
        // and the only ground bushes are park ones (kept off by the lawn pad).
        if (!(child instanceof THREE.InstancedMesh) || "leafCards" in child.userData) continue;
        const roots = child.geometry.getAttribute("bevTreeRoot");
        if (!roots) continue;
        const a = roots.array;
        for (let o = 0; o + 3 < a.length; o += 4) {
          // Rooftop garden shrubs are rooted on their roof.
          if (a[o + 1] > 2) continue;
          const dx = a[o] - x;
          const dz = a[o + 2] - z;
          if (dx * dx + dz * dz < r2) return true;
        }
      }
    }
    const trees = treePerchGrid();
    if (trees) {
      for (const p of trees.get(treeCell(x, z)) ?? EMPTY_PERCHES) {
        if (Math.hypot(p.position.x - x, p.position.z - z) < r) return true;
      }
    }
    return false;
  };

  /** Any box (building, deck, landmark clearing or plaza: their ground height is not known) within `pad` of (x, z). */
  const boxNear = (x: number, z: number, pad: number): boolean => {
    if (!lastGrid) return true;
    let prev: BuildingCollider[] | null = null;
    // Every grid cell the pad reaches into, not just the point's own.
    for (let k = 0; k < 4; k++) {
      const list = collisionCandidates(lastGrid, x + (k & 1 ? pad : -pad), z + (k & 2 ? pad : -pad));
      if (list === prev) continue;
      prev = list;
      for (const c of list) {
        if (Math.abs(x - c.x) < c.halfWidth + pad && Math.abs(z - c.z) < c.halfDepth + pad) return true;
      }
    }
    return false;
  };

  /**
   * Ground outside the lawns with `pad` metres clear all round: airfield grass (PLACE_AIRFIELD) or bare
   * city ground (not a lawn's or an airfield's edge), nothing driving, sailing or standing over it, no box
   * of any kind, no tree or bush root within CITY_TRUNK_CLEAR, and (off the airfields) its tiles built.
   */
  const cityGroundClear = (x: number, z: number, pad: number, place: number): boolean => {
    // journal:B — each `return false` first tallies its reason.
    const open = feedOpen();
    if (!open) {
      journalGroundReject(JG_TILE);
      return false;
    }
    if (place === PLACE_AIRFIELD
      ? airfieldGrassY(x, z, pad) < 0
      : inDhakaPark(x, z, pad) || inDhakaOpenGround(x, z, pad) || inAirportClearance(x, z, pad)) {
      journalGroundReject(JG_PAVING);
      return false;
    }
    if (!open(x, z, pad)) {
      journalGroundReject(JG_ROAD);
      return false;
    }
    if (boxNear(x, z, pad)) {
      journalGroundReject(JG_BUILDING);
      return false;
    }
    if (place !== PLACE_AIRFIELD && !tilesReady(x, z, pad + CITY_TRUNK_CLEAR)) {
      journalGroundReject(JG_TILE);
      return false;
    }
    if (tileRootNear(x, z, CITY_TRUNK_CLEAR)) {
      journalGroundReject(JG_TREE);
      return false;
    }
    return true;
  };

  /** A party on a bank, airfield grass or bare city ground: the lawn scatter, each slot checked as above. */
  const buildCityGroundSite = (site: LandingSite, cx: number, cz: number, place: number): boolean => {
    resetSite(site, SITE_GROUND);
    site.x = cx;
    site.z = cz;
    site.place = place;
    site.y = groundYAt(cx, cz);
    const step = GROUND_SLOT_SPACING / 1.75;
    let n = 0;
    jGroundCtx = 1; // journal:B
    for (let k = 0; k < MAX_GROUND_SLOTS * 2 && n < MAX_GROUND_SLOTS; k++) {
      const r = step * Math.sqrt(k) + (k > 0 ? (seededUnit(cx * 0.1 + k * 1.37) - 0.5) * 0.8 : 0);
      const a = k * 2.39996 + (seededUnit(cz * 0.1 + k * 2.11) - 0.5) * 0.5;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (slotCrowded(site, n, x, z, GROUND_SLOT_SPACING * 0.75)) continue;
      if (!cityGroundClear(x, z, CITY_SLOT_PAD, place)) continue;
      setSlot(site, n++, x, groundYAt(x, z), z, seededUnit(k * 7.3 + cx) * Math.PI * 2);
    }
    jGroundCtx = 0;
    js.groundNoSlots = n < CITY_MIN_SLOTS ? 1 : 0;
    site.capacity = n;
    return n >= CITY_MIN_SLOTS;
  };

  /** An anchored nest sits on this roof. */
  const nestOnRoof = (c: BuildingCollider) => nests.some((nest) => (
    nest.anchored && Math.abs(nest.position.x - c.x) <= c.halfWidth && Math.abs(nest.position.z - c.z) <= c.halfDepth
    && nest.position.y > c.top - 3
  ));

  /** A feeding party already holds this roof (no nest is built there, no loafers line its edge). */
  const feedingRoofFor = (c: BuildingCollider) => {
    for (const site of sites) if (site.active && site.kind === SITE_GROUND && site.collider === c) return true;
    return false;
  };

  /**
   * A low flat procedural roof as a feeding floor (crows and mynas feed on Dhaka's roofs): a loose grid
   * ROOF_FEED_INSET inside the real footprint's edge, clear of roof furniture by as much and of any taller
   * neighbour's box. Never an OSM roof (unknown footprint, and city-life hangs laundry on them).
   */
  const buildRoofFeedSite = (site: LandingSite, c: BuildingCollider): boolean => {
    resetSite(site, SITE_GROUND);
    site.place = PLACE_ROOF;
    site.collider = c;
    site.x = c.x;
    site.z = c.z;
    site.y = c.top;
    let n = 0;
    jGroundCtx = 1; // journal:B
    if (!probeRoof(c) || nestOnRoof(c)) {
      journalGroundReject(JG_ROOF);
    } else {
      site.y = probe.top;
      const cols = Math.floor(((probe.hw - ROOF_FEED_INSET) * 2) / ROOF_FEED_SPACING) + 1;
      const rows = Math.floor(((probe.hd - ROOF_FEED_INSET) * 2) / ROOF_FEED_SPACING) + 1;
      for (let i = 0; i < cols && n < MAX_GROUND_SLOTS; i++) {
        for (let j = 0; j < rows && n < MAX_GROUND_SLOTS; j++) {
          const lx = (i - (cols - 1) / 2) * ROOF_FEED_SPACING + (seededUnit(c.x * 0.31 + i * 3.7 + j) - 0.5) * 0.4;
          const lz = (j - (rows - 1) / 2) * ROOF_FEED_SPACING + (seededUnit(c.z * 0.29 + j * 5.3 + i) - 0.5) * 0.4;
          if (!probeClear(lx, lz, ROOF_FEED_INSET)) {
            journalGroundReject(JG_ROOF);
            continue;
          }
          const wx = c.x + lx * probe.cos + lz * probe.sin;
          const wz = c.z - lx * probe.sin + lz * probe.cos;
          if (slotBlocked(wx, probe.top, wz, true)) {
            journalGroundReject(JG_BUILDING);
            continue;
          }
          setSlot(site, n++, wx, probe.top, wz, seededUnit(wx * 0.7 + wz * 0.3) * Math.PI * 2);
        }
      }
    }
    jGroundCtx = 0;
    js.groundNoSlots = n < CITY_MIN_SLOTS ? 1 : 0;
    site.capacity = n;
    return n >= CITY_MIN_SLOTS;
  };

  /** The last resort where a block is solid buildings: the nearest low flat roofs in reach, a few tried. */
  const makeRoofFeedSite = (site: LandingSite, cx: number, cz: number, range: number): boolean => {
    gatherColliders(cx, cz);
    let lastD = -1;
    for (let attempt = 0; attempt < ROOF_FEED_TRIES; attempt++) {
      let best: BuildingCollider | null = null;
      let bestD = range;
      for (const c of nearColliders) {
        if (!isRoof(c) || c.top < ROOF_FEED_MIN_TOP || c.top > ROOF_FEED_MAX_TOP) continue;
        if (Math.min(c.halfWidth, c.halfDepth) < ROOF_FEED_INSET + 1.5) continue;
        const d = Math.hypot(c.x - cx, c.z - cz);
        if (d <= lastD || d >= bestD || roofSiteFor(c)) continue;
        bestD = d;
        best = c;
      }
      if (!best) return false;
      lastD = bestD;
      // journal:B
      if (!tilesReady(best.x, best.z, 0)) {
        js.groundTileMissing++;
        continue;
      }
      js.groundInRange++;
      if (buildRoofFeedSite(site, best)) return true;
    }
    return false;
  };

  // Candidates for a feeding site outside the lawns, best (score) first.
  const CITY_CAND_MAX = 8;
  const cityCandX = new Float64Array(CITY_CAND_MAX);
  const cityCandZ = new Float64Array(CITY_CAND_MAX);
  const cityCandPlace = new Uint8Array(CITY_CAND_MAX);
  const cityCandScore = new Float64Array(CITY_CAND_MAX);
  let cityCandN = 0;

  /** Check a candidate centre (journal:B counts it) and keep it, in score order, if its ground is clear. */
  const offerCityCandidate = (x: number, z: number, place: number, d: number, range: number) => {
    if (d > range) return;
    if (place !== PLACE_AIRFIELD && !tilesReady(x, z, 0)) {
      js.groundTileMissing++; // journal:B
      return;
    }
    js.groundInRange++; // journal:B
    const score = d + PLACE_SCORE_PENALTY[place];
    if (cityCandN === CITY_CAND_MAX && score >= cityCandScore[CITY_CAND_MAX - 1]) return;
    if (!cityGroundClear(x, z, CITY_CENTRE_PAD, place)) return;
    let k = Math.min(cityCandN, CITY_CAND_MAX - 1);
    while (k > 0 && cityCandScore[k - 1] > score) {
      cityCandX[k] = cityCandX[k - 1];
      cityCandZ[k] = cityCandZ[k - 1];
      cityCandPlace[k] = cityCandPlace[k - 1];
      cityCandScore[k] = cityCandScore[k - 1];
      k--;
    }
    cityCandX[k] = x;
    cityCandZ[k] = z;
    cityCandPlace[k] = place;
    cityCandScore[k] = score;
    cityCandN = Math.min(cityCandN + 1, CITY_CAND_MAX);
  };

  /** Banks: BANK_RAYS rays marched out from the bird to the first shoreline of open water; its land side, BANK_SETBACK inland. */
  const offerBankCandidates = (cx: number, cz: number, range: number) => {
    const startWet = lastOpenWater(cx, cz);
    const a0 = Math.random() * Math.PI * 2;
    for (let ray = 0; ray < BANK_RAYS; ray++) {
      const a = a0 + (ray * Math.PI * 2) / BANK_RAYS;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      let lo = 0;
      let hi = -1;
      for (let t = BANK_RAY_STEP; t <= range; t += BANK_RAY_STEP) {
        if (lastOpenWater(cx + dx * t, cz + dz * t) !== startWet) {
          hi = t;
          break;
        }
        lo = t;
      }
      if (hi < 0) continue;
      // The shoreline to within ~0.7 m: lo stays on the bird's side of it, hi on the other.
      for (let b = 0; b < 5; b++) {
        const mid = (lo + hi) / 2;
        if (lastOpenWater(cx + dx * mid, cz + dz * mid) === startWet) lo = mid;
        else hi = mid;
      }
      const t = startWet ? hi + BANK_SETBACK : lo - BANK_SETBACK;
      const x = cx + dx * t;
      const z = cz + dz * t;
      offerCityCandidate(x, z, PLACE_BANK, Math.hypot(x - cx, z - cz), range);
    }
  };

  /** Airfield grass: the point of each Shahjalal band nearest the bird, and a few spots beside Tejgaon's runway. */
  const offerAirfieldCandidates = (cx: number, cz: number, range: number) => {
    const s = AIRFIELD_FRAMES.shahjalal;
    if (s && Math.hypot(cx - s.x, cz - s.z) < range + 2_000) {
      const dx = cx - s.x;
      const dz = cz - s.z;
      const lx = dx * s.cos - dz * s.sin;
      const lz = dx * s.sin + dz * s.cos;
      const pad = CITY_CENTRE_PAD + 4;
      for (const b of SHAHJALAL_GRASS_BANDS) {
        const px = clamp(lx + (Math.random() - 0.5) * 40, b.minX + pad, b.maxX - pad);
        const pz = clamp(lz + (Math.random() - 0.5) * 40, b.minZ + pad, b.maxZ - pad);
        const x = s.x + px * s.cos + pz * s.sin;
        const z = s.z - px * s.sin + pz * s.cos;
        offerCityCandidate(x, z, PLACE_AIRFIELD, Math.hypot(x - cx, z - cz), range);
      }
    }
    const t = AIRFIELD_FRAMES.tejgaon;
    if (Math.hypot(cx - t.x, cz - t.z) < range + 1_500) {
      const dx = cx - t.x;
      const dz = cz - t.z;
      const lz = clamp(dx * t.sin + dz * t.cos, -t.runwayHalfZ + 60, t.runwayHalfZ - 60);
      for (const across of [-1.8, 1.8, -3.6, 3.6]) {
        const px = across * t.runwayHalfX;
        const pz = lz + (Math.random() - 0.5) * 80;
        const x = t.x + px * t.cos + pz * t.sin;
        const z = t.z - px * t.sin + pz * t.cos;
        offerCityCandidate(x, z, PLACE_AIRFIELD, Math.hypot(x - cx, z - cz), range);
      }
    }
  };

  /** Bare city ground: CITY_GROUND_PROBES random spots in reach (most land in a building; that is the city). */
  const offerCityGroundCandidates = (cx: number, cz: number, range: number) => {
    for (let k = 0; k < CITY_GROUND_PROBES; k++) {
      const r = range * Math.sqrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      offerCityCandidate(cx + Math.cos(a) * r, cz + Math.sin(a) * r, PLACE_CITY_GROUND, r, range);
    }
  };

  /**
   * A feeding site outside the lawns, for when no lawn spot works: the best of the bank, airfield-grass
   * and bare-ground candidates that holds a party, else (last) a low flat roof.
   */
  const makeCityGroundSite = (site: LandingSite, cx: number, cz: number, range: number): boolean => {
    if (!feedOpen() || !lastGrid) {
      js.groundTileMissing++; // journal:B — the real map (and its road/water index) is not in yet
      return false;
    }
    cityCandN = 0;
    offerBankCandidates(cx, cz, range);
    offerAirfieldCandidates(cx, cz, range);
    offerCityGroundCandidates(cx, cz, range);
    for (let k = 0; k < cityCandN && k < 3; k++) {
      if (buildCityGroundSite(site, cityCandX[k], cityCandZ[k], cityCandPlace[k])) return true;
    }
    return makeRoofFeedSite(site, cx, cz, range);
  };

  /** A park lawn or open ground within `range` of (x, z) (its nearest edge). */
  const lawnInReach = (x: number, z: number, range: number) => {
    for (const park of DHAKA_PARKS) {
      if (Math.hypot(x - park.x, z - park.z) - Math.max(park.rx, park.rz) <= range) return true;
    }
    for (const g of DHAKA_OPEN_GROUNDS) {
      if (Math.hypot(Math.max(g.minX - x, 0, x - g.maxX), Math.max(g.minZ - z, 0, z - g.maxZ)) <= range) return true;
    }
    return false;
  };

  const treePerchTaken = (perch: Perch) => {
    for (const site of sites) {
      if (!site.active || site.kind !== SITE_TREE) continue;
      for (let k = 0; k < site.capacity; k++) {
        if (Math.abs(site.slotX[k] - perch.position.x) < 0.3 && Math.abs(site.slotZ[k] - perch.position.z) < 0.3) return true;
      }
    }
    return false;
  };

  const nearWater = (x: number, z: number) => (
    lastOpenWater(x + 14, z) || lastOpenWater(x - 14, z) || lastOpenWater(x, z + 14) || lastOpenWater(x, z - 14)
  );

  /** Inside the leash a free flier keeps from the hero (FLIER_HERO_LEASH / FLIER_HERO_BEHIND). */
  const inHeroLeash = (x: number, z: number, playerPos: THREE.Vector3, fwdX: number, fwdZ: number) => {
    const dx = x - playerPos.x;
    const dz = z - playerPos.z;
    const flat = Math.hypot(dx, dz);
    return flat <= FLIER_HERO_LEASH && !(dx * fwdX + dz * fwdZ < -FLIER_HERO_BEHIND && flat > 440);
  };

  /**
   * The nearest open water round (x, z) on WATER_SEEK_RINGS × WATER_SEEK_DIRS (from a seeded start
   * direction), inside the hero leash, into `waterHit`; nudged 25 m further out along the ray when
   * that is still water, so the point lies over the water rather than on its edge.
   */
  const waterHit = { x: 0, z: 0 };
  const findWater = (x: number, z: number, a0: number, playerPos: THREE.Vector3, fwdX: number, fwdZ: number): boolean => {
    for (const rad of WATER_SEEK_RINGS) {
      for (let k = 0; k < WATER_SEEK_DIRS; k++) {
        const a = a0 + (k * Math.PI * 2) / WATER_SEEK_DIRS;
        const ux = Math.cos(a);
        const uz = Math.sin(a);
        const hx = x + ux * rad;
        const hz = z + uz * rad;
        if (!lastOpenWater(hx, hz) || !inHeroLeash(hx, hz, playerPos, fwdX, fwdZ)) continue;
        const deeper = lastOpenWater(hx + ux * 25, hz + uz * 25);
        waterHit.x = deeper ? hx + ux * 25 : hx;
        waterHit.z = deeper ? hz + uz * 25 : hz;
        return true;
      }
    }
    return false;
  };

  /** The next patrol point on the water ahead of a kingfisher (into `waterHit`): ahead first, then wider, then back. */
  const pickPatrol = (bird: WildBird): boolean => {
    for (const ahead of WATER_PATROL_AHEAD) {
      for (const off of WATER_PATROL_ANGLES) {
        const a = bird.yaw + off;
        const ux = -Math.sin(a);
        const uz = -Math.cos(a);
        const hx = bird.position.x + ux * ahead;
        const hz = bird.position.z + uz * ahead;
        // The point and the way there are both water (a patrol follows the water, not across a bank).
        if (!lastOpenWater(hx, hz) || !lastOpenWater(bird.position.x + ux * ahead * 0.5, bird.position.z + uz * ahead * 0.5)) continue;
        waterHit.x = hx;
        waterHit.z = hz;
        return true;
      }
    }
    return false;
  };

  // ---- Kingfishers on the drawn canals (CanalRuns) ---------------------------------------------
  // An 8 m ribbon slips between the ring probes and fails pickPatrol's point tests, so a canal is
  // found, held and patrolled by its runs instead. Only when no open water is in reach.

  /**
   * The nearest point on any canal run within WATER_SEEK_RINGS' outer ring of (x, z) and inside the
   * hero leash, into `waterHit` (its run into `canalHitRun`). Brute force over the runs: it runs on
   * the WATER_SEARCH_EVERY cadence, for a handful of kingfishers.
   */
  let canalHitRun = -1;
  const findCanal = (x: number, z: number, playerPos: THREE.Vector3, fwdX: number, fwdZ: number): boolean => {
    canalHitRun = -1;
    const c = lastCanals;
    if (!c) return false;
    const s = c.seg;
    const reach = WATER_SEEK_RINGS[WATER_SEEK_RINGS.length - 1];
    let bestD2 = reach * reach;
    for (let r = 0, n = c.chainOf.length; r < n; r++) {
      const x1 = s[r * 4];
      const z1 = s[r * 4 + 1];
      const x2 = s[r * 4 + 2];
      const z2 = s[r * 4 + 3];
      if (x < Math.min(x1, x2) - reach || x > Math.max(x1, x2) + reach
        || z < Math.min(z1, z2) - reach || z > Math.max(z1, z2) + reach) continue;
      const dx = x2 - x1;
      const dz = z2 - z1;
      const t = clamp(((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz), 0, 1);
      const px = x1 + dx * t;
      const pz = z1 + dz * t;
      const d2 = (px - x) ** 2 + (pz - z) ** 2;
      if (d2 >= bestD2 || !inHeroLeash(px, pz, playerPos, fwdX, fwdZ)) continue;
      bestD2 = d2;
      canalHitRun = r;
      waterHit.x = px;
      waterHit.z = pz;
    }
    return canalHitRun >= 0;
  };

  /**
   * Over its held canal: within CANAL_OVER_REACH of a run near the held one or near the run its
   * target point is on. While over, the held run moves to the nearest of them, so it follows the bird
   * along the chain; while not, it stays put (tracking from afar could drift off along the canal and
   * never find the bird over it again). Cheap enough for every frame.
   */
  let canalNearRun = -1;
  let canalNearD2 = Infinity;
  /** Set by overHeldCanal for the bird it was just asked about: within CANAL_FOLLOW_REACH of its canal. */
  let canalFollowing = false;
  const nearestCanalRunAround = (c: CanalRuns, x: number, z: number, around: number) => {
    const s = c.seg;
    const chain = c.chainOf[around];
    const lo = Math.max(c.chainStart[chain], around - CANAL_TRACK_RUNS);
    const hi = Math.min(c.chainStart[chain + 1] - 1, around + CANAL_TRACK_RUNS);
    for (let r = lo; r <= hi; r++) {
      const d2 = distanceToSegmentSquared(x, z, s[r * 4], s[r * 4 + 1], s[r * 4 + 2], s[r * 4 + 3]);
      if (d2 < canalNearD2) {
        canalNearD2 = d2;
        canalNearRun = r;
      }
    }
  };
  const overHeldCanal = (bird: WildBird): boolean => {
    const c = lastCanals;
    if (!c || bird.canalRun < 0) return false;
    canalNearRun = -1;
    canalNearD2 = Infinity;
    nearestCanalRunAround(c, bird.position.x, bird.position.z, bird.canalRun);
    if (bird.canalAim >= 0) nearestCanalRunAround(c, bird.position.x, bird.position.z, bird.canalAim);
    // Close enough to follow: the held run moves with the bird and seekWater keeps a point ahead of
    // it on the line, which draws it onto the ribbon (it turns too wide to hold an 11 m strip unaided).
    canalFollowing = canalNearD2 <= CANAL_FOLLOW_REACH ** 2;
    if (canalFollowing) bird.canalRun = canalNearRun;
    return canalNearD2 <= CANAL_OVER_REACH ** 2;
  };

  /**
   * The next patrol point along a kingfisher's canal (into `waterHit`): WATER_PATROL_AHEAD[0] on from
   * its nearest point on the held run, the way it patrols (first taken from its heading), turning
   * round at an end of the chain (the canal's end, or a gap wider than a bridge). The direction is
   * kept, not read from the heading each time, or a bird still flying at the end would turn back to it.
   */
  const pickCanalPatrol = (bird: WildBird): boolean => {
    const c = lastCanals;
    let r = bird.canalRun;
    if (!c || r < 0) return false;
    const s = c.seg;
    const chain = c.chainOf[r];
    const first = c.chainStart[chain];
    const last = c.chainStart[chain + 1] - 1;
    let x1 = s[r * 4];
    let z1 = s[r * 4 + 1];
    let dx = s[r * 4 + 2] - x1;
    let dz = s[r * 4 + 3] - z1;
    let len = Math.hypot(dx, dz);
    let t = clamp(((bird.position.x - x1) * dx + (bird.position.z - z1) * dz) / (len * len), 0, 1);
    if (bird.canalDir === 0) bird.canalDir = -Math.sin(bird.yaw) * dx - Math.cos(bird.yaw) * dz >= 0 ? 1 : -1;
    let left = WATER_PATROL_AHEAD[0];
    let turns = 0;
    for (;;) {
      const room = (bird.canalDir > 0 ? 1 - t : t) * len;
      if (left <= room) {
        t += (bird.canalDir * left) / len;
        break;
      }
      left -= room;
      const next = r + bird.canalDir;
      if (next < first || next > last) {
        // The end of the chain: turn round (a chain shorter than the step stops at its far end).
        t = bird.canalDir > 0 ? 1 : 0;
        bird.canalDir = -bird.canalDir;
        if (++turns === 2) break;
        continue;
      }
      // On to the next run (a gap at a bridge is crossed, not counted).
      r = next;
      x1 = s[r * 4];
      z1 = s[r * 4 + 1];
      dx = s[r * 4 + 2] - x1;
      dz = s[r * 4 + 3] - z1;
      len = Math.hypot(dx, dz);
      t = bird.canalDir > 0 ? 0 : 1;
    }
    waterHit.x = x1 + dx * t;
    waterHit.z = z1 + dz * t;
    bird.canalAim = r;
    return true;
  };

  /**
   * A kingfisher wanting to skim: with no water held, look for the nearest in reach (every
   * WATER_SEARCH_EVERY s while none is), open water first, else a drawn canal; with one held, drop
   * it once it falls outside the hero leash, and over the water keep picking the next patrol point along it.
   */
  const seekWater = (
    bird: WildBird, overLake: boolean, playerPos: THREE.Vector3, fwdX: number, fwdZ: number, dt: number,
  ) => {
    bird.waterT -= dt;
    if (bird.waterSet) {
      // Reached the patrol point over the water: pick the next one soon.
      const along = overLake || (bird.canalRun >= 0 && canalFollowing);
      if (along && bird.waterT > 0.5
        && Math.hypot(bird.waterX - bird.position.x, bird.waterZ - bird.position.z) < 18) bird.waterT = 0;
      if (bird.waterT > 0) return;
      if (!inHeroLeash(bird.waterX, bird.waterZ, playerPos, fwdX, fwdZ)) {
        // The hero has moved on: look again (from wherever it is then) after the usual pause.
        bird.waterSet = false;
        bird.canalRun = -1;
        bird.canalDir = 0;
        bird.canalAim = -1;
        bird.waterT = WATER_SEARCH_EVERY;
        return;
      }
      if (along && (bird.canalRun >= 0 ? pickCanalPatrol(bird) : pickPatrol(bird))) {
        bird.waterX = waterHit.x;
        bird.waterZ = waterHit.z;
        bird.waterT = WATER_PATROL_EVERY;
      } else {
        bird.waterT = along ? 1 : WATER_LEASH_EVERY;
      }
      return;
    }
    if (bird.waterT > 0) return;
    const sp = jSp[bird.slot];
    if (overLake && inHeroLeash(bird.position.x, bird.position.z, playerPos, fwdX, fwdZ)) {
      // Already over water it can use: patrol from here.
      bird.waterX = bird.position.x;
      bird.waterZ = bird.position.z;
      bird.waterSet = true;
      bird.waterNone = false;
      bird.waterT = 0;
      bird.canalRun = -1;
      bird.canalDir = 0;
      bird.canalAim = -1;
      jWaterFound[sp]++; // journal:B
      return;
    }
    if (findWater(bird.position.x, bird.position.z, seededUnit(bird.seed * 4.4 + flockTime * 0.01) * Math.PI * 2, playerPos, fwdX, fwdZ)) {
      bird.waterX = waterHit.x;
      bird.waterZ = waterHit.z;
      bird.waterSet = true;
      bird.waterNone = false;
      bird.waterT = WATER_LEASH_EVERY;
      bird.canalRun = -1;
      bird.canalDir = 0;
      bird.canalAim = -1;
      jWaterFound[sp]++; // journal:B
    } else if (findCanal(bird.position.x, bird.position.z, playerPos, fwdX, fwdZ)) {
      // No open water in reach, but a canal is: fly to its nearest point, then patrol along it.
      bird.waterX = waterHit.x;
      bird.waterZ = waterHit.z;
      bird.waterSet = true;
      bird.waterNone = false;
      bird.waterT = WATER_LEASH_EVERY;
      bird.canalRun = canalHitRun;
      bird.canalDir = 0;
      bird.canalAim = canalHitRun;
      jWaterFound[sp]++; // journal:B
      jCanalFound[sp]++; // journal:B
    } else {
      bird.waterNone = true;
      bird.waterT = WATER_SEARCH_EVERY;
      jWaterMissed[sp]++; // journal:B
    }
  };

  /**
   * A slot (feet at `y`) inside, or within SLOT_WALL_CLEAR of the wall of, a box whose top is above it:
   * a taller neighbour's AABB reaching over a roof edge, a tree drawn through a building. The slot's own
   * roof never counts (its top is at or under the slot), nor road decks; landmark colliders only with
   * `landmarks` (a landmark's own perch may sit below its box's top).
   */
  const slotBlocked = (x: number, y: number, z: number, landmarks: boolean): boolean => {
    if (!lastGrid) return false;
    for (const c of collisionCandidates(lastGrid, x, z)) {
      if (y >= c.top - 0.05 || c.top <= 0.3 || deckSet.has(c) || (!landmarks && c.gap !== undefined)) continue;
      if (Math.abs(x - c.x) <= c.halfWidth + SLOT_WALL_CLEAR && Math.abs(z - c.z) <= c.halfDepth + SLOT_WALL_CLEAR) return true;
    }
    return false;
  };

  /**
   * A stand of tree crowns, one bird per crown (real crown tops from the tile builder). A crown
   * whose top lies inside (or against the wall of) a taller building's box (a tree drawn through a
   * building) is never a slot. (A landmark's boxes may cover its own grounds' trees: those stay.)
   */
  const buildTreeSite = (site: LandingSite, cx: number, cz: number, range: number, wantWater: boolean): boolean => {
    const trees = treePerchGrid();
    if (!trees) {
      // journal:B
      jTreeTally[js.sp * J_TREE_TALLY.length]++;
      js.treeResult = JR_NO_TREE;
      return false;
    }
    let first: Perch | null = null;
    let bestScore = Infinity;
    let jInRange = 0;
    const cellX = Math.floor(cx / TREE_PERCH_CELL_SIZE);
    const cellZ = Math.floor(cz / TREE_PERCH_CELL_SIZE);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        for (const p of trees.get(`${cellX + ox}:${cellZ + oz}`) ?? EMPTY_PERCHES) {
          if (p.position.y < 4) continue;
          const d = Math.hypot(p.position.x - cx, p.position.z - cz);
          if (d > range) continue;
          jInRange++; // journal:B
          const score = d + (wantWater && !nearWater(p.position.x, p.position.z) ? 400 : 0);
          if (score >= bestScore || treePerchTaken(p) || slotBlocked(p.position.x, p.position.y, p.position.z, false)) continue;
          bestScore = score;
          first = p;
        }
      }
    }
    // journal:B — crowns in reach, and what this call came to.
    jTreeTally[js.sp * J_TREE_TALLY.length + 1] += jInRange;
    js.treeInRange += jInRange;
    if (!first || (wantWater && bestScore > range)) {
      const result = !first ? (jInRange === 0 ? JR_NO_TREE : JR_TREES_TAKEN) : JR_NO_TREE_WATER;
      jTreeTally[js.sp * J_TREE_TALLY.length + (result === JR_NO_TREE ? 2 : result === JR_TREES_TAKEN ? 3 : 4)]++;
      js.treeResult = result;
      return false;
    }
    jTreeTally[js.sp * J_TREE_TALLY.length + 5]++;
    resetSite(site, SITE_TREE);
    site.perch = first;
    site.x = first.position.x;
    site.y = first.position.y;
    site.z = first.position.z;
    let n = 0;
    setSlot(site, n++, first.position.x, first.position.y, first.position.z, seededUnit(first.position.x) * Math.PI * 2);
    const fx = Math.floor(first.position.x / TREE_PERCH_CELL_SIZE);
    const fz = Math.floor(first.position.z / TREE_PERCH_CELL_SIZE);
    for (let ox = -1; ox <= 1 && n < MAX_TREE_SLOTS; ox++) {
      for (let oz = -1; oz <= 1 && n < MAX_TREE_SLOTS; oz++) {
        for (const p of trees.get(`${fx + ox}:${fz + oz}`) ?? EMPTY_PERCHES) {
          if (n >= MAX_TREE_SLOTS) break;
          if (p === first || p.position.y < 4) continue;
          if (Math.hypot(p.position.x - first.position.x, p.position.z - first.position.z) > 26) continue;
          if (slotCrowded(site, n, p.position.x, p.position.z, 1.4) || treePerchTaken(p)) continue;
          if (slotBlocked(p.position.x, p.position.y, p.position.z, false)) continue;
          setSlot(site, n++, p.position.x, p.position.y, p.position.z, seededUnit(p.position.z) * Math.PI * 2);
        }
      }
    }
    site.capacity = n;
    return true;
  };

  /** A landmark's own seated perch; a short row beside it only where it sits on a flat top. */
  const buildLandmarkSite = (site: LandingSite, perch: Perch) => {
    resetSite(site, SITE_LANDMARK);
    site.perch = perch;
    const p = perch.position;
    site.x = p.x;
    site.y = p.y;
    site.z = p.z;
    let n = 0;
    setSlot(site, n++, p.x, p.y, p.z, perch.heading);
    let flat = false;
    if (lastGrid) {
      for (const c of collisionCandidates(lastGrid, p.x, p.z)) {
        if (
          Math.abs(c.top - p.y) < 0.3
          && Math.abs(p.x - c.x) < c.halfWidth - 4
          && Math.abs(p.z - c.z) < c.halfDepth - 4
        ) flat = true;
      }
    }
    if (flat) {
      const rx = Math.cos(perch.heading);
      const rz = -Math.sin(perch.heading);
      for (let j = 1; j <= 2; j++) {
        for (const s of [1, -1]) {
          const sx = p.x + rx * s * j * ROOF_SLOT_SPACING;
          const sz = p.z + rz * s * j * ROOF_SLOT_SPACING;
          if (slotBlocked(sx, p.y, sz, false)) continue;
          setSlot(site, n++, sx, p.y, sz, perch.heading);
        }
      }
    }
    site.capacity = n;
  };

  const siteOccupancy = (site: LandingSite) => {
    let n = 0;
    for (let k = 0; k < site.capacity; k++) if (site.owners[k]) n++;
    return n;
  };

  /** A free slot beside this bird's own kind if any are there already, else the next in order. */
  const freeSlotFor = (site: LandingSite, bird: WildBird, avoidX: number, avoidZ: number, avoidR: number): number => {
    let cx = 0;
    let cz = 0;
    let same = 0;
    for (let k = 0; k < site.capacity; k++) {
      const o = site.owners[k];
      if (o && o.birdId === bird.birdId) {
        cx += site.slotX[k];
        cz += site.slotZ[k];
        same++;
      }
    }
    if (same > 0) {
      cx /= same;
      cz /= same;
    }
    let best = -1;
    let bestScore = Infinity;
    for (let k = 0; k < site.capacity; k++) {
      if (site.owners[k]) continue;
      if (avoidR > 0 && Math.hypot(site.slotX[k] - avoidX, site.slotZ[k] - avoidZ) < avoidR) continue;
      const score = same > 0 ? Math.hypot(site.slotX[k] - cx, site.slotZ[k] - cz) : k;
      if (score < bestScore) {
        bestScore = score;
        best = k;
      }
    }
    return best;
  };

  /** `cause` only labels the release for the journal (JC_*). */
  const releaseSlot = (bird: WildBird, cause = JC_NONE) => {
    const site = bird.site;
    if (site && bird.siteSlot >= 0) {
      // journal:B/D
      journalRelease(bird, cause);
      jVia[bird.slot] = JV_OWN;
    }
    if (site && bird.siteSlot >= 0 && site.owners[bird.siteSlot] === bird) site.owners[bird.siteSlot] = null;
    bird.site = null;
    bird.siteSlot = -1;
    bird.sitePurpose = PURPOSE_NONE;
    if (bird.landPhase === LAND_APPROACH || bird.landPhase === LAND_FINAL) bird.landPhase = LAND_NONE;
  };

  /** True while trySeedSettled() is claiming: claimSlot then starts no approach. */
  let seatingBird = false;
  const claimSlot = (bird: WildBird, site: LandingSite, k: number, purpose: number) => {
    releaseSlot(bird);
    site.owners[k] = bird;
    site.idle = 0;
    bird.site = site;
    bird.siteSlot = k;
    bird.sitePurpose = purpose;
    jLastSite[bird.slot] = site.kind; // journal:C
    if (seatingBird) {
      // A re-placement is seated straight onto the slot (touchDown follows): no approach.
      bird.visitBehavior = bird.intent;
    } else if (bird.landPhase === LAND_NONE) {
      bird.landPhase = LAND_APPROACH;
      bird.phaseTime = 0;
      // A visit is a commitment: this intention is held until the visit ends. A rim visit is the twig run's
      // (its gather_twigs is held while the live intention waits behind it).
      bird.visitBehavior = purpose === PURPOSE_NEST ? "gather_twigs" : bird.intent;
      journalApproachStart(bird, site); // journal:B
    }
  };

  /**
   * Leave the surface (or abort a landing) with a short flap-up instead of a teleport. With an
   * `awayX/Z` (the hero), the bird lifts off away from it.
   */
  const takeOff = (bird: WildBird, cooldown: number, awayX = Number.NaN, awayZ = Number.NaN, cause = JC_NONE) => {
    const wasLanded = bird.landPhase === LAND_LANDED;
    // A landing aborted while still flying fast just carries on flying.
    const wasDown = wasLanded || (bird.landPhase === LAND_FINAL && bird.speed < 9);
    const purpose = bird.sitePurpose;
    if (wasLanded && bird.sleeping) jc.sleepWakes++; // journal:S — a sleeper lifted off (flush, call, map swap)
    if (purpose === PURPOSE_FORAGE || purpose === PURPOSE_LOAF || purpose === PURPOSE_ROOST) {
      // A rest that ran its course starts a fresh flying bout; one cut short (a flush, a call)
      // leaves the bird wanting to settle again soon.
      const done = wasLanded && bird.landedFor >= bird.dwellMin;
      bird.loafTimer = done ? activeBout(bird) : 8 + seededUnit(bird.seed * 2.3 + flockTime) * 22;
      bird.fullBout = done;
      if (purpose === PURPOSE_FORAGE && wasLanded) bird.landCooldown = Math.max(bird.landCooldown, 40 + seededUnit(bird.seed * 1.9 + flockTime) * 50);
    }
    if (wasLanded) bird.landPhase = LAND_FINAL;
    // journal:B/D — `perched` is still set here, so the journal tells a departure from an abort.
    releaseSlot(bird, cause);
    bird.perched = false;
    bird.takeoffDelay = 0;
    bird.perchCooldown = Math.max(bird.perchCooldown, cooldown);
    bird.hopT = -1;
    bird.peckT = -1;
    bird.walkX = 0;
    bird.walkZ = 0;
    if (!wasDown) return;
    bird.landPhase = LAND_TAKEOFF;
    bird.phaseTime = 0;
    if (!Number.isNaN(awayX)) {
      const dx = bird.position.x - awayX;
      const dz = bird.position.z - awayZ;
      if (dx * dx + dz * dz > 0.01) bird.yaw = wrapAngle(Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.9);
    }
    if (wasLanded) bird.speed = 0.5;
    bird.verticalSpeed = Math.max(bird.verticalSpeed, 4.5);
  };

  /**
   * Everyone standing on `site` lifts off within a moment of each other (a flush or a move-on).
   * `respectDwell`: a party moving on takes only those that have sat their own minimum and are
   * most of the way (PARTY_LEAVE_SHARE) through their own visit; the rest feed on, so a lawn
   * turns over in parts instead of emptying at once.
   */
  const departSite = (site: LandingSite, minLanded: number, spread: number, cause = JC_NONE, respectDwell = false) => {
    for (let k = 0; k < site.capacity; k++) {
      const o = site.owners[k];
      if (!o || o.landPhase !== LAND_LANDED || o.landedFor < minLanded || o.takeoffDelay > 0) continue;
      if (respectDwell && (
        o.landedFor < o.dwellMin || o.sitePurpose !== PURPOSE_FORAGE
        || o.landedFor < (o.landedFor + o.landTimer) * PARTY_LEAVE_SHARE
      )) continue;
      if (o.heroMode === HERO_ROOST) continue;
      o.takeoffDelay = 0.02 + Math.random() * spread;
      jDepCause[o.slot] = cause; // journal:D
    }
  };

  const allocSite = (): LandingSite | null => {
    for (const site of sites) if (!site.active) return site;
    return null;
  };

  const roofSiteFor = (c: BuildingCollider) => {
    for (const site of sites) if (site.active && site.collider === c) return true;
    return false;
  };

  const landmarkSiteFor = (perch: Perch) => {
    for (const site of sites) if (site.active && site.kind === SITE_LANDMARK && site.perch === perch) return true;
    return false;
  };

  const makeRoofSite = (
    site: LandingSite, cx: number, cz: number, range: number, minTop: number, maxTop: number, preferTop: number,
    wantWater = false,
  ): boolean => {
    for (let attempt = 0; attempt < 3; attempt++) {
      gatherColliders(cx, cz);
      let best: BuildingCollider | null = null;
      let bestScore = Infinity;
      for (const c of nearColliders) {
        if (!isRoof(c) || c.top < minTop || c.top > maxTop || rejectedRoofs.has(c)) {
          if (attempt === 0) journalRoofCandidate(c, cx, cz, range, minTop, maxTop); // journal:B
          continue;
        }
        if (Math.min(c.halfWidth, c.halfDepth) < 3.5) {
          if (attempt === 0) journalRoofCandidate(c, cx, cz, range, minTop, maxTop); // journal:B
          continue;
        }
        const d = Math.hypot(c.x - cx, c.z - cz);
        if (d > range) continue;
        if (attempt === 0) {
          // journal:B
          js.roofInRange++;
          jRoofTally[js.sp * J_ROOF_TALLY.length + JRF_PASSED]++;
        }
        let score = d + Math.abs(c.top - preferTop) * 0.4;
        if (score >= bestScore) continue;
        // Kingfishers: a roof edge over the water beats a nearer one inland.
        if (wantWater && !nearWater(c.x, c.z)) score += 150;
        if (score >= bestScore) continue;
        if (roofSiteFor(c)) {
          if (attempt === 0) jRoofTally[js.sp * J_ROOF_TALLY.length + JRF_TAKEN]++; // journal:B
          continue;
        }
        bestScore = score;
        best = c;
      }
      if (!best) return false;
      if (buildRoofSite(site, best)) return true;
      if (rejectedRoofs.size > 2_000) rejectedRoofs.clear();
      rejectedRoofs.add(best);
    }
    return false;
  };

  const makeLandmarkSite = (site: LandingSite, cx: number, cz: number, range: number, avoidX: number, avoidZ: number, avoidR: number) => {
    let best: Perch | null = null;
    let bestD = range;
    for (const perch of lastPerches) {
      const d = Math.hypot(perch.position.x - cx, perch.position.z - cz);
      if (d < range) {
        // journal:B — perches in reach and why they don't serve (pure re-checks).
        js.landmarkInRange++;
        jLandTally[js.sp * J_LANDMARK_TALLY.length]++;
        if (perch.position.y < 6) jLandTally[js.sp * J_LANDMARK_TALLY.length + 1]++;
        else if (landmarkSiteFor(perch)) jLandTally[js.sp * J_LANDMARK_TALLY.length + 2]++;
      }
      if (d >= bestD || perch.position.y < 6 || landmarkSiteFor(perch)) continue;
      // A perch inside (or against) a building's box: its own landmark boxes aside.
      if (slotBlocked(perch.position.x, perch.position.y, perch.position.z, false)) continue;
      // A landmark whose only spot is under the (perched) hero has no room.
      if (avoidR > 0 && Math.hypot(perch.position.x - avoidX, perch.position.z - avoidZ) < avoidR) {
        const flat = lastGrid !== null && collisionCandidates(lastGrid, perch.position.x, perch.position.z)
          .some((c) => Math.abs(c.top - perch.position.y) < 0.3);
        if (!flat) {
          jLandTally[js.sp * J_LANDMARK_TALLY.length + 3]++; // journal:B
          continue;
        }
      }
      bestD = d;
      best = perch;
    }
    if (!best) return false;
    buildLandmarkSite(site, best);
    return true;
  };

  const activateSite = (site: LandingSite) => {
    site.active = true;
    site.idle = 0;
    journalSiteCreated(site); // journal:B
    return site;
  };

  /** Make a new site for this bird's purpose, species by species (kites up high, kingfishers by water). */
  const createSite = (
    bird: WildBird, purpose: number, cx: number, cz: number, range: number, avoidX: number, avoidZ: number, avoidR: number,
  ): LandingSite | null => {
    journalSeekReset(); // journal:B
    js.sp = jSp[bird.slot];
    const site = allocSite();
    if (!site) {
      // journal:B
      js.pool = 1;
      jc.poolFull++;
      return null;
    }
    const species = bird.birdId;
    if (purpose === PURPOSE_FORAGE) {
      if (species === "machhranga") return buildTreeSite(site, cx, cz, Math.min(range, 240), true) ? activateSite(site) : null;
      if (species === "tiya" && Math.random() < 0.6 && buildTreeSite(site, cx, cz, Math.min(range, 240), false)) return activateSite(site);
      if (findGroundSpot(cx, cz, range) && buildGroundSite(site, spot.x, spot.z)) return activateSite(site);
      // No lawn spot works: a bank, airfield grass, bare city ground or a low roof (never kites or kingfishers).
      if (GROUND_FORAGE_CHANCE[species] > 0 && makeCityGroundSite(site, cx, cz, Math.min(range, CITY_FORAGE_RANGE))) {
        return activateSite(site);
      }
      return null;
    }
    if (species === "chil") {
      // Kites take the tallest thing about: a landmark, else a roof (most of Dhaka's are 12–30 m,
      // so the floor is 12 m and taller ones score better), else a crown.
      if (makeLandmarkSite(site, cx, cz, range * 1.5, avoidX, avoidZ, avoidR)) return activateSite(site);
      if (makeRoofSite(site, cx, cz, range * 1.5, CHIL_MIN_ROOF, 400, 60)) return activateSite(site);
      return buildTreeSite(site, cx, cz, range, false) ? activateSite(site) : null;
    }
    if (species === "machhranga") {
      if (buildTreeSite(site, cx, cz, range, true)) return activateSite(site);
      return makeRoofSite(site, cx, cz, range, 6, 30, 12, true) ? activateSite(site) : null;
    }
    if (species === "tiya" && buildTreeSite(site, cx, cz, range, false)) return activateSite(site);
    if (makeRoofSite(site, cx, cz, range, 8, 90, 22)) return activateSite(site);
    if (makeLandmarkSite(site, cx, cz, range, avoidX, avoidZ, avoidR)) return activateSite(site);
    return buildTreeSite(site, cx, cz, range, false) ? activateSite(site) : null;
  };

  const siteServes = (site: LandingSite, bird: WildBird, purpose: number) => {
    if (purpose === PURPOSE_FORAGE) {
      if (site.kind === SITE_GROUND) return !ambienceNight && GROUND_FORAGE_CHANCE[bird.birdId] > 0;
      return site.kind === SITE_TREE && (bird.birdId === "tiya" || bird.birdId === "machhranga");
    }
    if (purpose !== PURPOSE_ROOST && purpose !== PURPOSE_LOAF) return false;
    if (site.kind === SITE_GROUND || site.kind === SITE_NEST) return false;
    if (bird.birdId === "chil") return site.kind !== SITE_ROOF || site.y >= CHIL_MIN_ROOF;
    if (bird.birdId === "machhranga") return site.kind === SITE_TREE || (site.kind === SITE_ROOF && site.y <= 30);
    return true;
  };

  /**
   * Join the best site that already has room in reach; ones with birds on them win, its own kind
   * most of all. Kites keep to themselves (and the small birds keep away from kites).
   */
  const joinSite = (
    bird: WildBird, purpose: number, cx: number, cz: number, range: number, avoidX: number, avoidZ: number, avoidR: number,
  ): boolean => {
    let best: LandingSite | null = null;
    let bestSlot = -1;
    let bestScore = Infinity;
    const isKite = bird.birdId === "chil";
    // Robins and kingfishers roost alone or as a pair; the social species crowd in.
    const solitaryRoost = purpose === PURPOSE_ROOST && SPECIES_ECOLOGY[bird.birdId].flockSize <= 2;
    // Lawns first: with one in reach, a forager makes (or joins) a lawn party rather than join one elsewhere.
    const lawnNear = purpose === PURPOSE_FORAGE && lawnInReach(cx, cz, CREATE_RANGE_FORAGE);
    for (const site of sites) {
      if (!site.active || !siteServes(site, bird, purpose)) continue;
      const elsewhere = site.kind === SITE_GROUND && site.place > PLACE_OPEN_GROUND;
      if (elsewhere && lawnNear) continue;
      const d = Math.hypot(site.x - cx, site.z - cz);
      if (d > range) continue;
      let same = 0;
      let other = 0;
      let mixedWithKite = false;
      for (let s = 0; s < site.capacity; s++) {
        const o = site.owners[s];
        if (!o) continue;
        if (o.birdId === bird.birdId) same++;
        else {
          other++;
          if (isKite || o.birdId === "chil") mixedWithKite = true;
        }
      }
      if (mixedWithKite) continue;
      if (solitaryRoost && (other > 0 || same >= 2)) continue;
      const k = freeSlotFor(site, bird, avoidX, avoidZ, avoidR);
      if (k < 0) {
        jc.joinFull++; // journal:B — a site that would serve, in reach, with no free slot
        continue;
      }
      // Party species sit with their own kind more readily (lawn parties, mixed by design, keep the old weights).
      const sameWeight = purpose !== PURPOSE_FORAGE && PARTY[bird.birdId].kin > 0 ? 110 : 70;
      const score = d - sameWeight * same - 30 * other + (elsewhere ? CITY_JOIN_PENALTY : 0);
      if (score < bestScore) {
        bestScore = score;
        best = site;
        bestSlot = k;
      }
    }
    if (!best) return false;
    claimSlot(bird, best, bestSlot, purpose);
    return true;
  };

  /**
   * A new site draws company: a forager's party (its own kind from further, a couple of other
   * ground feeders from close by), or — for the social species — mates of its own kind to a sit or
   * a roost. Only birds whose own flying bout is nearly over (or who want to roost) come along, so
   * this is a call answered, not a plan imposed; their intentions are untouched.
   */
  const recruitTo = (site: LandingSite, leader: WildBird, count: number, purpose: number) => {
    const forage = purpose === PURPOSE_FORAGE;
    if (!forage && SPECIES_ECOLOGY[leader.birdId].flockSize < 4) return;
    const cap = forage ? 6 : 4;
    let same = 0;
    let mixed = 0;
    for (let i = 0; i < count && i < birds.length && same + mixed < cap; i++) {
      const b = birds[i];
      if (b === leader || b.site || b.landPhase !== LAND_NONE || b.carrying === "twigs") continue;
      if (b.heroMode !== HERO_NONE || b.reaction !== REACT_NONE || b.startleTimer > 0 || b.perchCooldown > 0) continue;
      if (purpose === PURPOSE_ROOST ? b.intent !== "roost_perch" : b.loafTimer > (forage ? 30 : 20) || b.intent === "roost_perch") continue;
      const isSame = b.birdId === leader.birdId;
      if (!isSame && (!forage || site.kind !== SITE_GROUND || mixed >= 2 || GROUND_FORAGE_CHANCE[b.birdId] < 0.5)) continue;
      const d = Math.hypot(b.position.x - leader.position.x, b.position.z - leader.position.z);
      if (d > (isSame ? 320 : 150)) continue;
      const k = freeSlotFor(site, b, 0, 0, 0);
      if (k < 0) return;
      b.loafTimer = 0;
      b.restKind = forage ? PURPOSE_FORAGE : PURPOSE_LOAF;
      claimSlot(b, site, k, purpose);
      jVia[b.slot] = JV_RECRUITED; // journal:S
      if (isSame) same++;
      else mixed++;
    }
  };

  const nestForBird = (bird: WildBird): NestSite | null => {
    let best: NestSite | null = null;
    let bestD = NEST_CARRY_RANGE;
    for (const nest of nests) {
      if (!nest.anchored) continue;
      const d = Math.hypot(nest.position.x - bird.position.x, nest.position.z - bird.position.z);
      if (d < bestD) {
        bestD = d;
        best = nest;
      }
    }
    return best;
  };

  /**
   * The anchored nest a twig carrier is flying in to (a live run, no rim slot yet, nothing else
   * steering it), or null. Such a bird is as committed as one on a landing approach.
   */
  const twigFlyInNest = (bird: WildBird, behavior: BirdBehavior): NestSite | null =>
    bird.twigRunLeft > 0 && bird.carrying === "twigs" && behavior === "gather_twigs"
      && bird.site === null && bird.landPhase === LAND_NONE
      && bird.heroMode === HERO_NONE && bird.reaction === REACT_NONE && bird.startleTimer <= 0
      ? nestForBird(bird)
      : null;

  /** Find (or join) somewhere to land for `purpose`; on failure, fall back to flying as before. */
  const seekSite = (bird: WildBird, purpose: number, playerPos: THREE.Vector3, resting: boolean, count: number) => {
    bird.searchCooldown = 0.4 + Math.random() * 0.4;
    if (purpose === PURPOSE_NEST) {
      const nest = nestForBird(bird);
      if (!nest) {
        journalSeekFail(bird, purpose, JR_NO_NEST); // journal:B
        return;
      }
      // Still on its way in: it flies to the nest (the gather_twigs steering) and claims a rim slot once
      // close, so its flight in holds no slot the birds already there could use.
      if (Math.hypot(nest.position.x - bird.position.x, nest.position.z - bird.position.z) > NEST_CLAIM_RANGE) {
        jLastFail[bird.slot * 4 + purpose - 1] = JR_TO_NEST; // journal:B — not a failure, so not tallied
        return;
      }
      let target: NestSite | null = nest;
      let k = freeSlotFor(nest.site, bird, 0, 0, 0);
      if (k < 0) {
        // journal:B — every search (rimFullSearches); once per wait on the nearest nest (rimFull), with
        // what the slots' holders were doing then (approaching / final metres / standing).
        jc.rimFullSearches++;
        if (bird.nestWait < 0) {
          jc.rimFull++;
          journalNest(nest, JN_RIM_FULL);
          for (let s = 0; s < nest.site.capacity; s++) {
            const o = nest.site.owners[s];
            if (!o) continue;
            if (o.landPhase === LAND_LANDED) jc.rimFullHoldStanding++;
            else if (o.landPhase === LAND_FINAL) jc.rimFullHoldFinal++;
            else jc.rimFullHoldApproach++;
          }
        }
        // A full rim: another anchored nest close enough to claim on, with room (rare: nests stand ~1 km apart).
        target = null;
        let bestD = NEST_CLAIM_RANGE;
        for (const other of nests) {
          if (other === nest || !other.anchored) continue;
          const d = Math.hypot(other.position.x - bird.position.x, other.position.z - bird.position.z);
          if (d >= bestD) continue;
          const slot = freeSlotFor(other.site, bird, 0, 0, 0);
          if (slot < 0) continue;
          bestD = d;
          target = other;
          k = slot;
        }
      }
      if (target) {
        claimSlot(bird, target.site, k, purpose);
        journalSeekOk(bird, purpose); // journal:B
        if (target !== nest) journalNest(target, JN_FALL_THROUGH); // journal:B
      } else {
        // Every rim in reach is full: it queues, circling the nest (the gather_twigs steering), and tries
        // again in a moment; the twig waits for a slot (no remote delivery while it does).
        bird.searchCooldown = 0.5 + Math.random() * 0.4;
        // journal:B — one failure per wait; the airborne seconds go to nest_rim_full meanwhile.
        if (bird.nestWait < 0) journalSeekFail(bird, purpose, JR_RIM_FULL);
        else jLastFail[bird.slot * 4 + purpose - 1] = JR_RIM_FULL;
        if (bird.nestWait < 0) bird.nestWait = 0;
      }
      return;
    }
    let cx = bird.position.x;
    let cz = bird.position.z;
    // Create within the old reach; join from further (company is worth a longer flight). Each
    // failed rest search widens the next one.
    const widen = 1 + Math.min(bird.restMisses, 3) * 0.4;
    let range = (purpose === PURPOSE_FORAGE ? 420 : purpose === PURPOSE_LOAF ? 200 : 240) * widen;
    let joinRange = (purpose === PURPOSE_FORAGE ? JOIN_RANGE_FORAGE : purpose === PURPOSE_LOAF ? JOIN_RANGE_LOAF
      : SPECIES_ECOLOGY[bird.birdId].flockSize <= 2 ? SOLITARY_ROOST_JOIN_RANGE : JOIN_RANGE_ROOST) * widen;
    let avoidX = 0;
    let avoidZ = 0;
    let avoidR = 0;
    const heroCall = bird.heroMode === HERO_ROOST;
    const closeBy = heroCall && resting && bird.heroSlot < 4;
    // A kingfisher out skimming rests beside its water (buildTreeSite / makeRoofSite then favour the bank).
    if (
      !heroCall && bird.birdId === "machhranga" && bird.waterSet && bird.activeBehavior === "skim_water"
      && Math.hypot(bird.waterX - cx, bird.waterZ - cz) < WATER_PERCH_REACH
    ) {
      cx = bird.waterX;
      cz = bird.waterZ;
    }
    if (heroCall) {
      // Roost near the hero; when the hero is itself perched, the first few settle close by,
      // round a point 25 m ahead of it, inside the perched camera's view.
      cx = closeBy ? playerPos.x + hFwdX * 25 : playerPos.x;
      cz = closeBy ? playerPos.z + hFwdZ * 25 : playerPos.z;
      range = closeBy ? 40 : 175;
      joinRange = range;
      if (resting) {
        avoidX = playerPos.x;
        avoidZ = playerPos.z;
        avoidR = 2.6;
      }
    }
    if (joinSite(bird, purpose, cx, cz, joinRange, avoidX, avoidZ, avoidR)) {
      journalSeekOk(bird, purpose); // journal:B
      bird.restMisses = 0;
      return;
    }
    const free = heroCall && !heroSearchUsed;
    if (!free && searchTokens < 1) {
      journalSeekFail(bird, purpose, JR_TOKEN, false); // journal:B
      return;
    }
    if (free) heroSearchUsed = true;
    else searchTokens -= 1;
    const site = createSite(bird, purpose, cx, cz, range, avoidX, avoidZ, avoidR);
    if (site) {
      const k = freeSlotFor(site, bird, avoidX, avoidZ, avoidR);
      if (k >= 0) {
        claimSlot(bird, site, k, purpose);
        journalSeekOk(bird, purpose); // journal:B
        bird.restMisses = 0;
        if (!heroCall) recruitTo(site, bird, count, purpose);
        return;
      }
    }
    // Nothing in reach.
    journalSeekFail(bird, purpose, site ? JR_HERO_SLOT : journalCreateReason(bird, purpose)); // journal:B
    bird.searchCooldown = 1.2 + Math.random();
    if (closeBy) {
      // Nothing right in front of the perched hero: look round the hero instead.
      bird.heroSlot = 99;
      bird.searchCooldown = 0;
    } else if (purpose === PURPOSE_ROOST) {
      // At night a bird doesn't soar a while before trying again: it widens the search at once.
      bird.thermalRest = bird.sleeping ? 4 : THERMAL_REST_SECONDS;
      bird.restMisses = Math.min(bird.restMisses + 1, 3);
    } else if (purpose === PURPOSE_FORAGE) {
      // No ground in reach: rest on a roof or in a crown instead of circling.
      bird.restKind = PURPOSE_LOAF;
      bird.landCooldown = 30 + Math.random() * 30;
      bird.searchCooldown = 0.3;
      jc.forageFallback++; // journal:S
    } else if (purpose === PURPOSE_LOAF) {
      bird.restMisses++;
      bird.searchCooldown = 3 + Math.random() * 3;
      if (bird.restMisses >= 3) {
        // Nowhere to sit even further out (open water, a park's middle): a short bout, then again.
        bird.restMisses = 0;
        bird.loafTimer = 15 + seededUnit(bird.seed * 6.7 + flockTime) * 25;
        bird.fullBout = false;
        jc.restGiveUp++; // journal:S
      }
    }
  };

  /** What this bird would land for right now (hero calls first, then the director's behaviour). */
  const landingPurpose = (bird: WildBird, behavior: BirdBehavior): number => {
    if (bird.heroMode === HERO_ROOST) return bird.thermalRest > 0 ? PURPOSE_NONE : PURPOSE_ROOST;
    if (bird.heroMode !== HERO_NONE || bird.reaction !== REACT_NONE || bird.startleTimer > 0) return PURPOSE_NONE;
    if (behavior === "roost_perch") return bird.perchCooldown > 0 ? PURPOSE_NONE : PURPOSE_ROOST;
    if (behavior === "gather_twigs" && bird.carrying === "twigs") return nestForBird(bird) ? PURPOSE_NEST : PURPOSE_NONE;
    if (bird.perchCooldown > 0) return PURPOSE_NONE;
    // Every behaviour rests: the bird's own flying bout (stretched by flight-heavy behaviours) ran out.
    if (bird.loafTimer > 0) return PURPOSE_NONE;
    return bird.restKind === PURPOSE_FORAGE && ambienceNight ? PURPOSE_LOAF : bird.restKind;
  };

  /** Length of a fresh flying bout for this bird (seconds before FLIGHT_FACTOR stretching). */
  const activeBout = (bird: WildBird) => {
    const a = REST_HABIT[bird.birdId].active;
    return a[0] + seededUnit(bird.seed * 7.13 + flockTime * 0.173) * (a[1] - a[0]);
  };

  /** The flying bout ran out: what kind of rest this one is (a feeding visit or a sit). */
  const rollRestKind = (bird: WildBird, behavior: BirdBehavior): number => {
    const habit = REST_HABIT[bird.birdId];
    const foraging = behavior === "forage_food" || behavior === "collect_shinies" || behavior === "gather_twigs"
      || (behavior === "skim_water" && bird.birdId === "machhranga");
    // Just fed: a sit next. Directed foragers feed more often.
    // (Kites never feed on the ground: their habit's share is 0 and stays 0.)
    const chance = habit.ground <= 0 ? 0
      : bird.landCooldown > 0 ? habit.ground * 0.3
      : Math.min(0.95, habit.ground + (foraging ? 0.25 : 0));
    return !ambienceNight && seededUnit(bird.seed * 5.71 + flockTime * 0.137) < chance ? PURPOSE_FORAGE : PURPOSE_LOAF;
  };

  // ---- Nests on real surfaces -------------------------------------------------------------
  const nestScale = (nest: NestSite) => NEST_SCALE * (1 + (nest.level - 1) * NEST_LEVEL_GROWTH);
  /** Cup radius at the top level, plus a margin: the part that must stand on the roof. */
  const NEST_FOOTPRINT = 2.9 * NEST_SCALE * (1 + 4 * NEST_LEVEL_GROWTH) + 0.3;
  /** Outer ring radius at the top level, plus SLOT_WALL_CLEAR: what must stay clear of taller boxes round a nest. */
  const NEST_REACH = NEST_OUTER_RADIUS * NEST_SCALE * (1 + 4 * NEST_LEVEL_GROWTH) + SLOT_WALL_CLEAR;

  /**
   * No box but `own` (the roof it sits on) rises above a nest's surface `y` within NEST_REACH of (x, z), so
   * the nest and all its rim slots (six, up to nine) stay clear at every level (fixed per anchor; owners hold slot
   * indices). A crown nest, like a crown slot, ignores landmark boxes (a landmark's grounds keep their trees).
   */
  const nestSpotClear = (x: number, y: number, z: number, own: BuildingCollider | null, landmarks: boolean): boolean => {
    if (!lastGrid) return true;
    for (const c of collisionCandidates(lastGrid, x, z)) {
      if (c === own || y >= c.top - 0.05 || c.top <= 0.3 || deckSet.has(c) || (!landmarks && c.gap !== undefined)) continue;
      if (Math.abs(x - c.x) <= c.halfWidth + NEST_REACH && Math.abs(z - c.z) <= c.halfDepth + NEST_REACH) return false;
    }
    return true;
  };

  /** Seat the nest on its surface at its current level, and lay its rim slots out round it. */
  const layoutNest = (nest: NestSite) => {
    const s = nestScale(nest);
    nest.body.scale.setScalar(s);
    nest.position.y = nest.surfaceY + NEST_BASE_DROP * s;
    const site = nest.site;
    site.x = nest.position.x;
    site.y = nest.position.y + NEST_RIM_TOP * s;
    site.z = nest.position.z;
    // Six round the rim; as the ring grows (level 3+) more go into the gaps between them (one in every
    // other gap: 30°, 150°, 270°), so slots 0–5 never move round the ring under a bird that holds one.
    const extra = NEST_RIM_EXTRA[Math.min(nest.level, NEST_RIM_EXTRA.length - 1)];
    site.capacity = 6 + extra;
    site.active = nest.anchored;
    const r = NEST_RIM_RADIUS * s;
    for (let k = 0; k < 6 + extra; k++) {
      const a = (k < 6 ? k * (Math.PI / 3) : (k - 6) * ((2 * Math.PI) / 3) + Math.PI / 6) + 0.4;
      setSlot(site, k, site.x + Math.cos(a) * r, site.y, site.z + Math.sin(a) * r, Math.atan2(Math.cos(a), Math.sin(a)));
    }
  };

  /** Best roof for a nest within its search radius of home, into `spot`; returns its collider. */
  const findNestRoof = (nest: NestSite): BuildingCollider | null => {
    // journal:B — whether any roof qualified, and how the qualifying ones failed (1: no clear spot, 2: disc too small).
    jNestRoofAny = 0;
    jNestRoofMask = 0;
    gatherColliders(nest.homeX, nest.homeZ, Math.max(1, Math.ceil(nest.searchRadius / COLLISION_CELL_SIZE)));
    // Nearest first: a handful of passes, each taking the nearest not yet tried.
    let lastD = -1;
    for (let pass = 0; pass < 6; pass++) {
      let best: BuildingCollider | null = null;
      let bestD = nest.searchRadius;
      for (const c of nearColliders) {
        if (!isRoof(c) || c.top < 10 || c.top > 90 || Math.min(c.halfWidth, c.halfDepth) < 4 || feedingRoofFor(c)) continue;
        const d = Math.hypot(c.x - nest.homeX, c.z - nest.homeZ);
        if (d <= lastD || d >= bestD) continue;
        bestD = d;
        best = c;
      }
      if (!best) return null;
      jNestRoofAny = 1; // journal:B
      lastD = bestD;
      if (probeRoof(best)) {
        // The centre, else a quarter of the way to each corner: clear of stair heads and tanks.
        for (let t = 0; t < 5; t++) {
          const lx = t === 0 ? 0 : (t % 2 === 0 ? 1 : -1) * probe.hw * 0.25;
          const lz = t === 0 ? 0 : (t < 3 ? 1 : -1) * probe.hd * 0.25;
          if (!probeClear(lx, lz, NEST_FOOTPRINT)) continue;
          const sx = best.x + lx * probe.cos + lz * probe.sin;
          const sz = best.z - lx * probe.sin + lz * probe.cos;
          if (!nestSpotClear(sx, probe.top, sz, best, true)) continue;
          spot.x = sx;
          spot.z = sz;
          spot.y = probe.top;
          return best;
        }
        jNestRoofMask |= 1; // journal:B
      } else if (!nestSpotClear(best.x, best.top, best.z, best, true)) {
        jNestRoofMask |= 1; // journal:B — a taller neighbour's box over the centre
      } else if (Math.min(best.halfWidth, best.halfDepth) * 0.3 >= NEST_FOOTPRINT) {
        spot.x = best.x;
        spot.z = best.z;
        spot.y = best.top;
        return best;
      } else {
        jNestRoofMask |= 2; // journal:B
      }
    }
    return null;
  };

  const findNestTree = (nest: NestSite): Perch | null => {
    const trees = treePerchGrid();
    if (!trees) return null;
    let best: Perch | null = null;
    let bestD = nest.searchRadius;
    const cellX = Math.floor(nest.homeX / TREE_PERCH_CELL_SIZE);
    const cellZ = Math.floor(nest.homeZ / TREE_PERCH_CELL_SIZE);
    const cells = Math.max(1, Math.ceil(nest.searchRadius / TREE_PERCH_CELL_SIZE));
    for (let ox = -cells; ox <= cells; ox++) {
      for (let oz = -cells; oz <= cells; oz++) {
        for (const p of trees.get(`${cellX + ox}:${cellZ + oz}`) ?? EMPTY_PERCHES) {
          if (p.position.y < 6) continue;
          const d = Math.hypot(p.position.x - nest.homeX, p.position.z - nest.homeZ);
          if (d >= bestD || lastOpenWater(p.position.x, p.position.z)) continue;
          // A crown inside or against a taller box would put the nest (and its rim) in the wall.
          if (!nestSpotClear(p.position.x, p.position.y - 0.05, p.position.z, null, false)) continue;
          bestD = d;
          best = p;
        }
      }
    }
    return best;
  };

  const anchorColliderPresent = (nest: NestSite) => {
    const c = nest.anchorCollider;
    if (!c || !lastGrid) return false;
    for (const other of collisionCandidates(lastGrid, c.x, c.z)) if (other === c) return true;
    return false;
  };

  /** Its surface went away (the map swapped, a tile streamed out) and nothing replaces it: hide rather than float. */
  const unseatNest = (nest: NestSite) => {
    journalNest(nest, JN_UNANCHORED); // journal:B
    nest.anchored = false;
    nest.anchorKind = 0;
    nest.mesh.visible = false;
    nest.site.active = false;
  };

  /**
   * Seat a nest on a real roof or tree crown near its configured place. It never moves while the
   * camera is close or a builder is on it, so a better surface streaming in never makes it jump.
   * Sets the nest's next turn; returns whether it spent a surface search (the scheduler's budget).
   * Without `canSearch`, a nest that needs a search stays due for the next tick.
   */
  const anchorNest = (nest: NestSite, heroD: number, cameraPos: THREE.Vector3, canSearch: boolean): boolean => {
    // A box streamed in over the nest since it was seated (a taller neighbour) makes it re-anchor too.
    const valid = nest.anchored && (nest.anchorKind === SITE_TREE || anchorColliderPresent(nest))
      && nestSpotClear(nest.position.x, nest.surfaceY, nest.position.z, nest.anchorCollider, nest.anchorKind === SITE_ROOF);
    const camD = Math.hypot(cameraPos.x - nest.position.x, cameraPos.z - nest.position.z);
    if (nest.anchored && (camD < 450 || siteOccupancy(nest.site) > 0)) {
      if (!valid) journalNest(nest, JN_HELD_INVALID); // journal:B
      nest.nextAnchorAt = flockTime + NEST_RETRY_SETTLED;
      return false;
    }
    // Out of every carrier's reach: no search. A seated nest whose surface has gone still hides.
    if (heroD > NEST_ACTIVE_RANGE) {
      nest.guardSince = -1;
      if (nest.anchored && !valid) unseatNest(nest);
      else if (!nest.anchored) journalNest(nest, JN_BEYOND_RANGE); // journal:B
      nest.nextAnchorAt = flockTime + NEST_RETRY_FAR;
      return false;
    }
    const wantTree = nest.prefersTree || lastOpenWater(nest.homeX, nest.homeZ);
    if (valid && nest.anchorKind === (wantTree ? SITE_TREE : SITE_ROOF)) {
      nest.nextAnchorAt = flockTime + NEST_RETRY_SETTLED;
      return false;
    }
    if (!canSearch) {
      // Another nest had this tick's search: a seated nest whose surface has gone hides meanwhile.
      if (nest.anchored && !valid) unseatNest(nest);
      return false;
    }
    journalNest(nest, JN_SEARCHES); // journal:B
    // Validly seated but on its second-choice surface: look again only now and then.
    if (valid) journalNest(nest, JN_BETTER_KIND); // journal:B
    nest.nextAnchorAt = flockTime + (valid
      ? NEST_RETRY_BETTER_KIND + Math.random() * 5
      : heroD < NEST_NEAR_RANGE ? NEST_RETRY_NEAR : NEST_RETRY_FAR);
    let kind = 0;
    let collider: BuildingCollider | null = null;
    let tree: Perch | null = null;
    if (wantTree) {
      tree = findNestTree(nest);
      if (tree) kind = SITE_TREE;
      else if ((collider = findNestRoof(nest))) kind = SITE_ROOF;
    } else {
      collider = findNestRoof(nest);
      if (collider) kind = SITE_ROOF;
      else if ((tree = findNestTree(nest))) kind = SITE_TREE;
    }
    if (kind === 0) {
      // journal:B — both a roof and a tree were tried; record how each failed.
      journalNest(nest, jNestRoofAny === 0 ? JN_FAIL_NO_ROOF : (jNestRoofMask & 1) !== 0 ? JN_FAIL_NO_CLEAR : JN_FAIL_DISC);
      journalNest(nest, JN_FAIL_NO_TREE);
      jEvent(JE_NEST, null, nests.indexOf(nest), nest.homeX, 0, nest.homeZ, jNestRoofAny === 0 ? "no_roof_candidate" : "roof_unusable_and_no_tree", camD);
      if (nest.anchored && !valid) unseatNest(nest);
      // The camera guard's wait starts again the next time a place is found in front of it.
      nest.guardSince = -1;
      return true;
    }
    // Nothing better than what it has.
    if (valid && kind === nest.anchorKind) return true;
    if (tree) {
      spot.x = tree.position.x;
      spot.z = tree.position.z;
      // Crown perches sit 0.3 m under the crown top; the cup nestles a little into the leaves.
      spot.y = tree.position.y - 0.05;
    }
    // Don't pop into existence in front of the camera. In the first seconds after a reseed or map
    // swap the scene has only just appeared, and outside the view nobody sees it: it is seated at
    // once. In view it grows in; close in front, an unseated nest first waits a while for the
    // camera to turn away (a seated one moving there never does: that would be a visible jump).
    const startWindow = flockTime < seatPendingUntil;
    // The nest, or its beacon rising 34 m above it, in frame.
    const inView = !startWindow
      && (inCameraView(spot.x, spot.y + 2, spot.z, 1.15) || inCameraView(spot.x, spot.y + 34, spot.z, 1.15));
    if (inView && Math.hypot(cameraPos.x - spot.x, cameraPos.z - spot.z) < NEST_CAMERA_GUARD) {
      if (!nest.anchored && nest.guardSince < 0) nest.guardSince = flockTime;
      if (nest.anchored || flockTime - nest.guardSince < NEST_GUARD_WAIT) {
        journalNest(nest, JN_CAMERA_GUARD); // journal:B
        // An unseated nest held back here tries again soon (the camera may have turned by then).
        if (!nest.anchored) nest.nextAnchorAt = flockTime + NEST_RETRY_NEAR;
        return true;
      }
      journalNest(nest, JN_GUARD_WAITED); // journal:B
    }
    nest.guardSince = -1;
    // journal:B
    journalNest(nest, nest.anchored ? JN_REANCHORED : JN_ANCHORED);
    journalNest(nest, startWindow ? JN_START_WINDOW : inView ? JN_FADED_IN : JN_OUT_OF_VIEW);
    nest.anchored = true;
    nest.anchorKind = kind;
    nest.anchorCollider = collider;
    nest.anchorTree = tree;
    nest.surfaceY = spot.y;
    nest.position.x = spot.x;
    nest.position.z = spot.z;
    nest.fade = inView ? 0 : 1;
    nest.mesh.scale.setScalar(inView ? 0.001 : 1);
    nest.mesh.visible = true;
    nest.nextAnchorAt = flockTime + NEST_RETRY_SETTLED;
    ensureNestLabel(nest);
    for (let k = 0; k < nest.site.capacity; k++) {
      const o = nest.site.owners[k];
      if (o) releaseSlot(o, JC_NEST_MOVED);
    }
    layoutNest(nest);
    return true;
  };

  /**
   * One anchoring tick: every nest whose retry time has come is looked at, nearest the hero first
   * (unseated ones before seated ones). Cheap checks (held, settled, out of reach) always run; only
   * the first nest that needs a surface search gets one, the rest stay due for the next tick.
   */
  const scheduleNestAnchors = (playerPos: THREE.Vector3, cameraPos: THREE.Vector3) => {
    nestAnchorTick++;
    let canSearch = true;
    for (let pass = 0; pass < nests.length; pass++) {
      let best = -1;
      let bestKey = Infinity;
      let bestD = 0;
      for (let n = 0; n < nests.length; n++) {
        const nest = nests[n];
        if (nestTriedTick[n] === nestAnchorTick || flockTime < nest.nextAnchorAt) continue;
        const d = Math.hypot(nest.homeX - playerPos.x, nest.homeZ - playerPos.z);
        const key = nest.anchored ? d + 1e6 : d;
        if (key < bestKey) {
          bestKey = key;
          best = n;
          bestD = d;
        }
      }
      if (best < 0) return;
      nestTriedTick[best] = nestAnchorTick;
      if (anchorNest(nests[best], bestD, cameraPos, canSearch)) canSearch = false;
    }
  };

  /** A reseed or a new map: every nest may be looked at again at once. */
  const rearmNestAnchors = () => {
    for (const nest of nests) {
      nest.nextAnchorAt = 0;
      nest.guardSince = -1;
    }
  };

  const deliverTwig = (nest: NestSite, bird: WildBird) => {
    nest.twigs++;
    flockBag.twigs = Math.min(99, flockBag.twigs + 1);
    bird.carrying = null;
    const needed = nest.level * 5;
    if (nest.twigs >= needed && nest.level < 5) {
      nest.twigs = 0;
      nest.level++;
      if (nest.anchored) layoutNest(nest);
      else nest.body.scale.setScalar(nestScale(nest));
      drawNestPill(nest, currentLocale);
      spawnCallRing(nest.position, "gather", 44);
      recordSceneEvent("nest_upgraded", bird);
      const place = placeName(currentLocale, nest.areaName);
      pushEvent(
        "economy",
        "economy",
        currentLocale === "bn" ? `${place} · বাসা স্তর ${nest.level}` : `${place} nest Lv ${nest.level}`,
        currentLocale === "bn" ? "ঝাঁক মিলে ঢাকার একটি বাসা বড় করল" : "Flock upgraded a communal Dhaka nest",
      );
    }
  };

  /** The map's collider grid was replaced (fallback city → real map): roofs under birds are gone. */
  const onGridSwap = () => {
    rejectedRoofs.clear();
    for (const site of sites) {
      if (!site.active || (site.kind !== SITE_ROOF && site.collider === null)) continue;
      for (let k = 0; k < site.capacity; k++) {
        const o = site.owners[k];
        if (o) takeOff(o, 4, Number.NaN, Number.NaN, JC_GRID_SWAP);
      }
      site.active = false;
    }
  };

  const tickSites = (dt: number) => {
    for (const site of sites) {
      if (!site.active) continue;
      if (siteOccupancy(site) > 0) site.idle = 0;
      else if ((site.idle += dt) > SITE_IDLE_SECONDS) site.active = false;
    }
  };

  // ---- Landing, standing and lifting off (kinematic: no boids, no roof floor) --------------
  const animateBird = (
    bird: WildBird, flap: number, rest: number, timeScale: number, dt: number, cameraPos: THREE.Vector3,
  ) => {
    bird.group.visible = bird.position.distanceTo(cameraPos) < 1_100;
    if (!bird.group.visible || !bird.mixer || !bird.flapAction || !bird.glideAction || !bird.restAction) return;
    bird.flapWeight = THREE.MathUtils.lerp(bird.flapWeight, flap, 1 - Math.exp(-6 * dt));
    bird.restWeight = THREE.MathUtils.lerp(bird.restWeight, rest, 1 - Math.exp(-5 * dt));
    const air = 1 - bird.restWeight;
    bird.flapAction.setEffectiveWeight(bird.flapWeight * air);
    bird.glideAction.setEffectiveWeight((1 - bird.flapWeight) * air);
    bird.restAction.setEffectiveWeight(bird.restWeight);
    bird.flapAction.timeScale = timeScale;
    bird.mixer.update(dt);
  };

  const turnToward = (bird: WildBird, yaw: number, rate: number, dt: number) => {
    bird.yaw = wrapAngle(bird.yaw + clamp(wrapAngle(yaw - bird.yaw) * rate, -3.5, 3.5) * dt);
  };

  /** `seated`: placed straight onto the slot by a re-placement (no approach to count). */
  const touchDown = (bird: WildBird, seated = false) => {
    const site = bird.site;
    if (!site) return;
    const k = bird.siteSlot;
    if (!seated) journalTouchDown(bird); // journal:B
    else jDepCause[bird.slot] = JC_NONE;
    bird.position.set(site.slotX[k], site.slotY[k] + bird.footOffset, site.slotZ[k]);
    bird.landPhase = LAND_LANDED;
    bird.perched = true;
    bird.phaseTime = 0;
    bird.landedFor = 0;
    bird.speed = 0;
    bird.verticalSpeed = 0;
    bird.velocity.set(0, 0, 0);
    bird.walkX = 0;
    bird.walkZ = 0;
    bird.hopT = -1;
    bird.peckT = -1;
    bird.hopTimer = 0.8 + seededUnit(bird.seed * 4.3 + flockTime) * 2.5;
    bird.peckTimer = 0.5 + seededUnit(bird.seed * 6.1 + flockTime) * 1.5;
    bird.takeoffDelay = 0;
    const r = seededUnit(bird.seed * 8.9 + flockTime);
    // How long this visit lasts; its range's low end is the minimum nothing but a disturbance cuts.
    const habit = REST_HABIT[bird.birdId];
    const range = bird.sitePurpose === PURPOSE_FORAGE ? habit.forage : habit.loaf;
    if (bird.sitePurpose === PURPOSE_FORAGE || bird.sitePurpose === PURPOSE_LOAF) {
      bird.dwellMin = range[0] * SETTLE_REST_SCALE;
      bird.landTimer = (range[0] + r * (range[1] - range[0])) * SETTLE_REST_SCALE;
    } else if (bird.sitePurpose === PURPOSE_NEST) {
      bird.dwellMin = 0;
      bird.landTimer = 1.6 + r * 1.8;
    } else {
      // A roost lasts until the bird no longer wants to roost (dawn, the director), not before this.
      bird.dwellMin = ROOST_MIN_DWELL;
      bird.landTimer = 0;
    }
    // Hero-called roosters sit the full hold from the moment they land.
    if (bird.heroMode === HERO_ROOST) bird.heroTimer = ROOST_HERO_SECONDS;
    // A forager finds something soon after it lands.
    if (bird.sitePurpose === PURPOSE_FORAGE) bird.actionTimer = Math.min(bird.actionTimer, 2 + r * 3);
    // Kingfishers remember a perch by the water to make their sorties from.
    if (bird.birdId === "machhranga" && site.kind !== SITE_NEST && (lastOpenWater(site.x, site.z) || nearWater(site.x, site.z))) {
      bird.homeX = site.x;
      bird.homeZ = site.z;
      bird.homeSet = true;
    }
  };

  /** scanPath() result: see there. */
  const pathScan = { need: -Infinity, hold: -Infinity, entry: Infinity };
  /**
   * Collider boxes (padded `pad`, tops above 0.3 m) crossed by the next `look` metres of a horizontal
   * path from (x, z) along the unit (ux, uz), the bird's own spot included. `need`: the height it must
   * be above to cross them (top + `clear`); `hold`: the height to fly at over them; `entry`: how far
   * along the path the first box it is below begins (0 when already in its padding; Infinity: none).
   * With a slot (`slotY` not NaN, the bird's height on it): the slot's own surface (a box holding the
   * slot whose top is at or under it) or a landmark collider holding it (a perch below its top) only
   * needs the bird no lower than the slot; any other box holding it is crossed above its top like the
   * rest (slots are never laid inside taller boxes, see slotBlocked); a box whose padding alone reaches
   * the slot is not padded. Without one (a take-off), a landmark collider the bird is already inside
   * below its top is ignored (its perch): climbing out of it is not the point. Any other box counts.
   */
  const scanPath = (
    x: number, y: number, z: number, ux: number, uz: number, look: number, pad: number, clear: number,
    slotX: number, slotZ: number, slotY: number,
  ) => {
    pathScan.need = -Infinity;
    pathScan.hold = -Infinity;
    pathScan.entry = Infinity;
    const grid = lastGrid;
    if (!grid) return;
    const here = collisionCandidates(grid, x, z);
    const there = collisionCandidates(grid, x + ux * look, z + uz * look);
    const withSlot = !Number.isNaN(slotY);
    for (let pass = 0; pass < 2; pass++) {
      const list = pass === 0 ? here : there;
      if (pass === 1 && list === here) break;
      for (const c of list) {
        if (c.top <= 0.3) continue;
        let p = pad;
        let need = c.top + clear;
        let hold = need + 0.4;
        if (withSlot) {
          const sdx = Math.abs(slotX - c.x);
          const sdz = Math.abs(slotZ - c.z);
          const holds = sdx <= c.halfWidth && sdz <= c.halfDepth;
          if (holds && (c.gap !== undefined || slotY >= c.top - 0.3)) {
            need = Math.min(need, slotY - 0.25);
            hold = need;
          } else if (!holds && sdx <= c.halfWidth + pad && sdz <= c.halfDepth + pad) {
            p = 0;
          }
        } else if (c.gap !== undefined && y < c.top && Math.abs(x - c.x) <= c.halfWidth && Math.abs(z - c.z) <= c.halfDepth) {
          continue;
        }
        // Slab test of the segment [0, look] against the padded footprint.
        let t0 = 0;
        let t1 = look;
        const minX = c.x - c.halfWidth - p;
        const maxX = c.x + c.halfWidth + p;
        if (Math.abs(ux) > 1e-6) {
          const a = (minX - x) / ux;
          const b = (maxX - x) / ux;
          const near = a < b ? a : b;
          const far = a < b ? b : a;
          if (near > t0) t0 = near;
          if (far < t1) t1 = far;
        } else if (x < minX || x > maxX) {
          continue;
        }
        const minZ = c.z - c.halfDepth - p;
        const maxZ = c.z + c.halfDepth + p;
        if (Math.abs(uz) > 1e-6) {
          const a = (minZ - z) / uz;
          const b = (maxZ - z) / uz;
          const near = a < b ? a : b;
          const far = a < b ? b : a;
          if (near > t0) t0 = near;
          if (far < t1) t1 = far;
        } else if (z < minZ || z > maxZ) {
          continue;
        }
        if (t0 > t1) continue;
        if (need > pathScan.need) pathScan.need = need;
        if (hold > pathScan.hold) pathScan.hold = hold;
        if (y < need && t0 < pathScan.entry) pathScan.entry = t0;
      }
    }
  };

  /**
   * The last few metres: slow down, sink along a glide path onto the slot, feet on the surface.
   * Floor-aware: a box across the path just ahead is crossed above its top (climbing first at a
   * crawl when below it), so a lawn behind a building is reached over, then down.
   */
  const flyFinal = (bird: WildBird, spec: ReturnType<typeof birdById>, dt: number, cameraPos: THREE.Vector3) => {
    const site = bird.site;
    if (!site) {
      // journal:B — no slot to release, so the abort is counted here.
      jAbort[JC_FINAL_LOST]++;
      jAbortSp[jSp[bird.slot]]++;
      bird.landPhase = LAND_NONE;
      return;
    }
    const k = bird.siteSlot;
    bird.phaseTime += dt;
    if (bird.phaseTime > bird.finalBudget) {
      takeOff(bird, 8, Number.NaN, Number.NaN, JC_FINAL_TIMEOUT);
      return;
    }
    const tx = site.slotX[k];
    const ty = site.slotY[k] + bird.footOffset;
    const tz = site.slotZ[k];
    const dx = tx - bird.position.x;
    const dz = tz - bird.position.z;
    const hd = Math.hypot(dx, dz);
    const dy = ty - bird.position.y;
    // Slow enough that the height bleeds off by the time the slot is reached.
    // Coming in from below (a roof above it), it climbs first rather than flying into the wall.
    const sinkTime = Math.max(0, -dy) / 6;
    const climbTime = Math.max(0, dy) / 3.5;
    let want = clamp(hd * 1.2, 0.6, 24);
    if (sinkTime > 0.25) want = Math.min(want, hd / sinkTime + 0.4);
    if (climbTime > 0.25) want = Math.min(want, (hd / climbTime) * 0.8 + 0.2);
    bird.speed = THREE.MathUtils.lerp(bird.speed, want, 1 - Math.exp(-2.8 * dt));
    // Boxes between it and the slot: below one just ahead, crawl (stopping short of its padding)
    // while climbing over it.
    const ux = hd > 1e-4 ? dx / hd : 0;
    const uz = hd > 1e-4 ? dz / hd : 0;
    scanPath(
      bird.position.x, bird.position.y, bird.position.z, ux, uz,
      Math.min(hd, FINAL_BLOCK_LOOK + bird.speed * 0.5), FINAL_BLOCK_PAD, FINAL_BLOCK_CLEAR, tx, tz, ty,
    );
    const blocked = pathScan.entry < Infinity;
    if (blocked) {
      const climbFor = Math.max(0.3, (pathScan.need - bird.position.y) / 3.5);
      const crawl = Math.max(0, pathScan.entry - 0.3) / climbFor;
      // Braking at rate 6 covers speed / 6 metres, so it may brake rather than snap while that
      // still stops it short of the padding.
      if (bird.speed > crawl) {
        bird.speed = Math.min(
          THREE.MathUtils.lerp(bird.speed, crawl, 1 - Math.exp(-6 * dt)),
          Math.max(crawl, Math.max(0, pathScan.entry - 0.3) * 6),
        );
      }
    }
    const step = Math.min(hd, bird.speed * dt);
    if (hd > 1e-4) {
      bird.position.x += (dx / hd) * step;
      bird.position.z += (dz / hd) * step;
    }
    // The same shallow path the approach flew (a steeper one would make it climb at the handover).
    const glideY = ty + Math.min(hd * GLIDE_SLOPE, 30);
    const holdY = Math.max(glideY, pathScan.hold);
    // Time spent climbing over (or held above) boxes doesn't count against the budget, up to a point.
    if ((blocked || holdY > glideY) && bird.finalClimb < FINAL_CLIMB_EXTRA) {
      bird.finalClimb += dt;
      bird.finalBudget += dt;
    }
    const vy = clamp((holdY - bird.position.y) * 2.2, -7.5, 4);
    bird.verticalSpeed = THREE.MathUtils.lerp(bird.verticalSpeed, vy, 1 - Math.exp(-7 * dt));
    bird.position.y += bird.verticalSpeed * dt;
    if (hd < 0.6 && bird.position.y < ty && ty - bird.position.y < 0.3) bird.position.y = ty;
    bird.velocity.set(hd > 1e-4 ? (dx / hd) * bird.speed : 0, bird.verticalSpeed, hd > 1e-4 ? (dz / hd) * bird.speed : 0);
    turnToward(bird, hd > 0.9 ? Math.atan2(-dx, -dz) : site.slotYaw[k], 4, dt);
    bird.pitch = THREE.MathUtils.lerp(bird.pitch, 0.32 * clamp(bird.speed / 10, 0, 1) - (bird.verticalSpeed < -3 ? 0.08 : 0), 1 - Math.exp(-6 * dt));
    bird.roll = THREE.MathUtils.lerp(bird.roll, 0, 1 - Math.exp(-6 * dt));
    euler.set(bird.pitch, bird.yaw, bird.roll);
    bird.group.quaternion.setFromEuler(euler);
    const near = hd < 2 && Math.abs(dy) < 1.5;
    animateBird(bird, 0.85, near ? 0.6 : 0, spec.flapRate * 1.3, dt, cameraPos);
    if (hd < 0.12 && Math.abs(bird.position.y - ty) < 0.12) touchDown(bird);
  };

  /**
   * A brief flap-up off the surface before ordinary flight takes over. With a box just ahead (a wall
   * beside a lawn, a taller neighbour), it first climbs near-vertically until clear of it.
   */
  const flyTakeoff = (bird: WildBird, spec: ReturnType<typeof birdById>, dt: number, cameraPos: THREE.Vector3) => {
    const ecology = SPECIES_ECOLOGY[bird.birdId];
    bird.phaseTime += dt;
    const fx = -Math.sin(bird.yaw);
    const fz = -Math.cos(bird.yaw);
    scanPath(
      bird.position.x, bird.position.y, bird.position.z, fx, fz,
      TAKEOFF_LOOK + bird.speed * TAKEOFF_LOOK_SECONDS, TAKEOFF_PAD, TAKEOFF_CLEAR, 0, 0, Number.NaN,
    );
    const climbing = pathScan.entry < Infinity && bird.phaseTime < TAKEOFF_CLIMB_MAX;
    bird.speed = THREE.MathUtils.lerp(bird.speed, climbing ? 1 : ecology.speedRange[0] * 0.85, 1 - Math.exp(-2.2 * dt));
    if (climbing) {
      const climbFor = Math.max(0.3, (pathScan.need - bird.position.y) / 6);
      bird.speed = Math.min(bird.speed, Math.max(0, pathScan.entry - 0.3) / climbFor);
    }
    bird.verticalSpeed = THREE.MathUtils.lerp(bird.verticalSpeed, 7, 1 - Math.exp(-6 * dt));
    const vx = fx * bird.speed;
    const vz = fz * bird.speed;
    bird.velocity.set(vx, bird.verticalSpeed, vz);
    clipTo.x = bird.position.x + vx * dt;
    clipTo.y = bird.position.y + bird.verticalSpeed * dt;
    clipTo.z = bird.position.z + vz * dt;
    // A wall the short scan did not hold it back from is slid along, not entered (see clipStep).
    if (lastGrid) clipStep(lastGrid, bird, bird.position.x, bird.position.y, bird.position.z);
    bird.position.set(clipTo.x, clipTo.y, clipTo.z);
    bird.pitch = THREE.MathUtils.lerp(bird.pitch, 0.38, 1 - Math.exp(-8 * dt));
    bird.roll = THREE.MathUtils.lerp(bird.roll, 0, 1 - Math.exp(-6 * dt));
    euler.set(bird.pitch, bird.yaw, bird.roll);
    bird.group.quaternion.setFromEuler(euler);
    animateBird(bird, 1, 0, spec.flapRate * 1.35, dt, cameraPos);
    if (!climbing && bird.phaseTime >= TAKEOFF_SECONDS) bird.landPhase = LAND_NONE;
  };

  // ---- Obstacle avoidance in steered flight (free flight and approaches) -----------------------
  /** Boxes round the bird it is below the top of, this frame: flown round, with each one's wall normal and gap. */
  const avoidRound: BuildingCollider[] = [];
  const avoidBeside: number[] = [];
  const avoidNx: number[] = [];
  const avoidNz: number[] = [];
  const avoidGap: number[] = [];
  /** ... and the ones it can climb over in time. */
  const avoidOver: BuildingCollider[] = [];
  /** Side (+1 / -1 radians of offset) each bird last went round on, and seconds it keeps to it. */
  const avoidSide = new Int8Array(maxBirds);
  const avoidHold = new Float32Array(maxBirds);
  /** avoidObstacles() result: the yaw to steer for, 0–1 urgency, a speed cap and a floor (top + clearance). */
  const avoid = { yaw: 0, urgency: 0, speedCap: Infinity, floor: -Infinity };
  /** Tallest top in a grid cell's list, re-read when the list grows or shrinks (tiles stream boxes in). */
  const cellTops = new WeakMap<BuildingCollider[], { n: number; top: number }>();
  const cellTop = (list: BuildingCollider[]): number => {
    if (list.length === 0) return -Infinity;
    let e = cellTops.get(list);
    if (!e) {
      e = { n: -1, top: 0 };
      cellTops.set(list, e);
    }
    if (e.n !== list.length) {
      e.n = list.length;
      e.top = -Infinity;
      for (const c of list) if (c.top > e.top) e.top = c.top;
    }
    return e.top;
  };

  /**
   * Gather the boxes round (x, z) within `look` (padded `pad`) whose top is above `y`, sorted into
   * flown round / climbed over: one it can climb to top + `over` (at `climbRate`) by the time it reaches
   * its padding is climbed. With a slot (`slotX` not NaN), boxes whose padding holds the slot (its roof,
   * a wall beside it: the final metres' business) and boxes further than the slot are left out.
   * Each box is taken once, from the first gathered cell its footprint reaches.
   */
  const avoidGather = (
    x: number, y: number, z: number, speed: number, look: number, pad: number, climbRate: number, over: number,
    slotX: number, slotZ: number,
  ) => {
    avoidRound.length = 0;
    avoidBeside.length = 0;
    avoidNx.length = 0;
    avoidNz.length = 0;
    avoidGap.length = 0;
    avoidOver.length = 0;
    const grid = lastGrid;
    if (!grid) return;
    const withSlot = !Number.isNaN(slotX);
    const slotDist = withSlot ? Math.hypot(slotX - x, slotZ - z) : Infinity;
    const cell = COLLISION_CELL_SIZE;
    const cx0 = Math.floor((x - look) / cell);
    const cx1 = Math.floor((x + look) / cell);
    const cz0 = Math.floor((z - look) / cell);
    const cz1 = Math.floor((z + look) / cell);
    for (let gx = cx0; gx <= cx1; gx++) {
      for (let gz = cz0; gz <= cz1; gz++) {
        const list = collisionCandidates(grid, (gx + 0.5) * cell, (gz + 0.5) * cell);
        if (y >= cellTop(list)) continue;
        for (const c of list) {
          if (y >= c.top || c.top <= 0.3 || deckSet.has(c)) continue;
          if (gx !== Math.max(cx0, Math.floor((c.x - c.halfWidth) / cell))) continue;
          if (gz !== Math.max(cz0, Math.floor((c.z - c.halfDepth) / cell))) continue;
          const ex = Math.abs(x - c.x) - c.halfWidth;
          const ez = Math.abs(z - c.z) - c.halfDepth;
          // Already inside it: the floor under the bird climbs it out.
          if (ex <= 0 && ez <= 0) continue;
          const gap = Math.hypot(Math.max(ex, 0), Math.max(ez, 0));
          if (gap - pad > look) continue;
          if (withSlot) {
            if (gap > slotDist) continue;
            if (Math.abs(slotX - c.x) <= c.halfWidth + pad && Math.abs(slotZ - c.z) <= c.halfDepth + pad) continue;
          }
          const arrive = Math.max(0, gap - pad) / speed;
          if (y + climbRate * Math.max(0, arrive - AVOID_CLIMB_LAG) >= c.top + over) {
            avoidOver.push(c);
            continue;
          }
          avoidRound.push(c);
          avoidBeside.push(gap <= pad ? 1 : 0);
          // Unit vector to the nearest point of its wall.
          avoidNx.push((clamp(x, c.x - c.halfWidth, c.x + c.halfWidth) - x) / gap);
          avoidNz.push((clamp(z, c.z - c.halfDepth, c.z + c.halfDepth) - z) / gap);
          avoidGap.push(gap);
        }
      }
    }
  };

  /**
   * Metres along heading `yaw` to the first flown-round box: the edge of its padding, or for one the bird
   * is already beside (inside its padding), its wall when the heading goes into it. Infinity: clear.
   */
  const avoidHit = (n: number, x: number, z: number, ux: number, uz: number, look: number, pad: number): number => {
    if (avoidBeside[n] === 1) {
      const dot = ux * avoidNx[n] + uz * avoidNz[n];
      return dot > AVOID_SLIDE_DOT ? avoidGap[n] / dot : Infinity;
    }
    return rayBoxEntry(x, z, ux, uz, look, avoidRound[n], pad);
  };
  const avoidScan = (x: number, z: number, yaw: number, look: number, pad: number): number => {
    const ux = -Math.sin(yaw);
    const uz = -Math.cos(yaw);
    let first = Infinity;
    for (let n = 0; n < avoidRound.length; n++) first = Math.min(first, avoidHit(n, x, z, ux, uz, look, pad));
    return first;
  };

  /**
   * Buildings ahead, for steered flight. A box the bird can climb over in time and that lies on its
   * heading lifts the floor (top + `floorClear`) now; a taller one is flown round: `avoid.yaw` is the
   * clear heading nearest `desiredYaw`. Hero-layered flight looks only AVOID_LAYERED_SECONDS ahead, so
   * formations and reactions are left alone until a hit is imminent. With no clear heading at all, the
   * bird slows right down and climbs over the lot.
   */
  const avoidObstacles = (
    bird: WildBird, desiredYaw: number, layered: boolean, vertMax: number, floorClear: number, minSpeed: number,
    dt: number, slotX: number, slotZ: number,
  ) => {
    avoid.yaw = desiredYaw;
    avoid.urgency = 0;
    avoid.speedCap = Infinity;
    avoid.floor = -Infinity;
    const i = bird.slot;
    avoidHold[i] = Math.max(0, avoidHold[i] - dt);
    const x = bird.position.x;
    const z = bird.position.z;
    const speed = Math.max(bird.speed, 8);
    const look = layered
      ? Math.max(AVOID_LAYERED_MIN, speed * AVOID_LAYERED_SECONDS)
      : clamp(speed * AVOID_LOOK_SECONDS, AVOID_LOOK_MIN, AVOID_LOOK_MAX);
    const pad = layered ? AVOID_LAYERED_PAD : AVOID_PAD;
    const over = Number.isNaN(slotX) ? AVOID_OVER : Math.min(AVOID_OVER, floorClear);
    avoidGather(x, bird.position.y, z, speed, look, pad, Math.max(1, vertMax) * AVOID_CLIMB_SHARE, over, slotX, slotZ);
    if (avoidOver.length > 0) {
      const ux = -Math.sin(bird.yaw);
      const uz = -Math.cos(bird.yaw);
      for (const c of avoidOver) {
        if (c.top + floorClear > avoid.floor && rayBoxEntry(x, z, ux, uz, look, c, pad) < Infinity) avoid.floor = c.top + floorClear;
      }
    }
    if (avoidRound.length === 0) return;
    const hitNow = avoidScan(x, z, bird.yaw, look, pad);
    let best = desiredYaw;
    let boxed = false;
    const wantHit = avoidScan(x, z, desiredYaw, look, pad);
    if (wantHit < Infinity) {
      // The clear heading nearest the wanted one, AVOID_STEP at a time: the held side first (all the
      // way round), else whichever side comes clear at the smaller offset (a tie: nearer the current heading).
      let farYaw = desiredYaw;
      let farHit = wantHit;
      let side = 0;
      const held = avoidHold[i] > 0 ? avoidSide[i] : 0;
      for (let pass = 0; pass < 2 && side === 0; pass++) {
        if (held === 0 && pass === 1) break;
        const only = held === 0 ? 0 : pass === 0 ? held : -held;
        for (let k = 1; k <= AVOID_STEP_COUNT && side === 0; k++) {
          for (let s = -1; s <= 1; s += 2) {
            if (only !== 0 && s !== only) continue;
            const yaw = desiredYaw + s * k * AVOID_STEP;
            const hit = avoidScan(x, z, yaw, look, pad);
            if (hit > farHit) {
              farHit = hit;
              farYaw = yaw;
            }
            if (hit < Infinity) continue;
            if (side === 0 || Math.abs(wrapAngle(yaw - bird.yaw)) < Math.abs(wrapAngle(best - bird.yaw))) {
              side = s;
              best = yaw;
            }
          }
        }
      }
      if (side !== 0) {
        avoidSide[i] = side;
        avoidHold[i] = AVOID_SIDE_HOLD;
      } else {
        boxed = true;
        best = farYaw;
      }
    }
    avoid.yaw = wrapAngle(best);
    if (boxed) {
      // Walled in (a courtyard, a canyon of towers): crawl the least blocked way and climb over what is on it.
      const ux = -Math.sin(best);
      const uz = -Math.cos(best);
      for (let n = 0; n < avoidRound.length; n++) {
        if (avoidHit(n, x, z, ux, uz, look, pad) < Infinity) avoid.floor = Math.max(avoid.floor, avoidRound[n].top + over);
      }
      avoid.urgency = 1;
      avoid.speedCap = minSpeed;
      return;
    }
    const tHit = hitNow / speed;
    if (tHit >= AVOID_URGENT_SECONDS) return;
    // Imminent on the current heading: turn harder, and slow enough that the turn fits in the room left.
    avoid.urgency = clamp(1 - tHit / AVOID_URGENT_SECONDS, 0, 1);
    const turn = Math.abs(wrapAngle(avoid.yaw - bird.yaw));
    avoid.speedCap = Math.max(minSpeed, (hitNow * AVOID_TURN_RATE * 0.6) / Math.max(turn, 0.25));
  };

  /**
   * Last resort, after the move: a step that would take the bird into a box it was not already in
   * stops at the face it came through (it slides along the wall, or skims the roof), so nothing is
   * ever flown through. A bird already inside one is left to the floor, which climbs it out (no snap).
   */
  const clipTo = { x: 0, y: 0, z: 0 };
  const clipStep = (grid: ColliderGrid, bird: WildBird, px: number, py: number, pz: number) => {
    for (let pass = 0; pass < 2; pass++) {
      for (const c of collisionCandidates(grid, clipTo.x, clipTo.z)) {
        if (clipTo.y >= c.top || c.top <= 0.3 || deckSet.has(c)) continue;
        const minX = c.x - c.halfWidth;
        const maxX = c.x + c.halfWidth;
        const minZ = c.z - c.halfDepth;
        const maxZ = c.z + c.halfDepth;
        if (clipTo.x < minX || clipTo.x > maxX || clipTo.z < minZ || clipTo.z > maxZ) continue;
        const wasOver = px >= minX && px <= maxX && pz >= minZ && pz <= maxZ;
        if (wasOver && py < c.top) continue;
        if (wasOver) {
          clipTo.y = c.top + 0.05;
          bird.verticalSpeed = Math.max(0, bird.verticalSpeed);
        } else if (px < minX) {
          clipTo.x = minX - 0.02;
        } else if (px > maxX) {
          clipTo.x = maxX + 0.02;
        } else if (pz < minZ) {
          clipTo.z = minZ - 0.02;
        } else {
          clipTo.z = maxZ + 0.02;
        }
      }
    }
  };

  /** Standing: rest pose on the slot; on the ground, little hops, turns and pecks. */
  const poseStanding = (
    bird: WildBird, dt: number, sceneTime: number, reducedMotion: boolean, cameraPos: THREE.Vector3,
  ) => {
    const site = bird.site;
    if (!site) return;
    const k = bird.siteSlot;
    bird.landedFor += dt;
    // Asleep on a roost: hunkered down, bill dipped, no hopping, pecking or looking round, and the
    // resting clip slowed to a breath. (The models have no separate head bone to tuck.)
    const asleep = bird.sleeping && bird.sitePurpose === PURPOSE_ROOST && bird.takeoffDelay <= 0;
    let lift = asleep ? -0.03 : 0;
    let pitch = asleep ? -0.14 : 0;
    if (asleep) {
      turnToward(bird, site.slotYaw[k], 0.6, dt);
    } else if (site.kind === SITE_GROUND && !reducedMotion) {
      if (bird.hopT >= 0) {
        bird.hopT = Math.min(1, bird.hopT + dt / 0.3);
        const t = bird.hopT;
        bird.walkX = bird.hopFromX + (bird.hopToX - bird.hopFromX) * t;
        bird.walkZ = bird.hopFromZ + (bird.hopToZ - bird.hopFromZ) * t;
        lift = Math.sin(Math.PI * t) * 0.2;
        turnToward(bird, Math.atan2(-(bird.hopToX - bird.hopFromX), -(bird.hopToZ - bird.hopFromZ)), 9, dt);
        if (t >= 1) bird.hopT = -1;
      } else if (bird.peckT >= 0) {
        bird.peckT += dt / 0.4;
        pitch = -0.55 * Math.sin(Math.PI * Math.min(1, bird.peckT));
        if (bird.peckT >= 1) bird.peckT = -1;
      } else {
        bird.hopTimer -= dt;
        bird.peckTimer -= dt;
        if (bird.hopTimer <= 0) {
          const a = Math.random() * Math.PI * 2;
          const d = 0.35 + Math.random() * 0.7;
          let tx = bird.walkX + Math.cos(a) * d;
          let tz = bird.walkZ + Math.sin(a) * d;
          // On a roof, well inside its edge.
          const reach = site.place === PLACE_ROOF ? ROOF_FEED_WALK : 1.1;
          const r = Math.hypot(tx, tz);
          if (r > reach) {
            tx *= reach / r;
            tz *= reach / r;
          }
          bird.hopFromX = bird.walkX;
          bird.hopFromZ = bird.walkZ;
          bird.hopToX = tx;
          bird.hopToZ = tz;
          bird.hopT = 0;
          bird.hopTimer = 1.4 + Math.random() * 3.2;
        } else if (bird.peckTimer <= 0) {
          bird.peckT = 0;
          bird.peckTimer = 0.7 + Math.random() * 1.8;
        }
      }
    } else {
      const idleTurn = reducedMotion ? 0 : Math.sin(sceneTime * 0.45 + bird.seed * 4) * 0.35;
      turnToward(bird, site.slotYaw[k] + idleTurn, 2.5, dt);
    }
    bird.position.set(site.slotX[k] + bird.walkX, site.slotY[k] + bird.footOffset + lift, site.slotZ[k] + bird.walkZ);
    bird.speed = 0;
    bird.verticalSpeed = 0;
    bird.velocity.set(0, 0, 0);
    bird.pitch = THREE.MathUtils.lerp(bird.pitch, pitch, 1 - Math.exp(-14 * dt));
    bird.roll = 0;
    euler.set(bird.pitch, bird.yaw, 0);
    bird.group.quaternion.setFromEuler(euler);
    animateBird(bird, 0, 1, 1, asleep ? dt * 0.3 : dt, cameraPos);
  };

  /**
   * A flying mate of the same species for a (re)placed bird to go beside: free flight, not with the
   * hero, inside the recycle leash; its own party first, then the nearest to the hero. At the start,
   * only one already placed in this pass (a lower slot).
   */
  const kinToJoin = (
    bird: WildBird, playerPos: THREE.Vector3, fwdX: number, fwdZ: number, initial: boolean,
  ): WildBird | null => {
    const count = Math.min(activeBirdCount(), birds.length);
    let best: WildBird | null = null;
    let bestScore = Infinity;
    for (let j = 0; j < count; j++) {
      const o = birds[j];
      if (o === bird || o.birdId !== bird.birdId || (initial && o.slot >= bird.slot)) continue;
      if (o.landPhase !== LAND_NONE || o.heroMode !== HERO_NONE || o.reaction !== REACT_NONE) continue;
      const dx = o.position.x - playerPos.x;
      const dz = o.position.z - playerPos.z;
      const flat = Math.hypot(dx, dz);
      if (flat > KIN_PLACE_LEASH || (dx * fwdX + dz * fwdZ < -KIN_PLACE_BEHIND && flat > 440)) continue;
      const score = (o.flockId === bird.flockId ? 0 : 1_000) + flat;
      if (score < bestScore) {
        bestScore = score;
        best = o;
      }
    }
    return best;
  };

  /**
   * The orbit phase a bird of a party species flies by: its party's (time-driven, seeded per party)
   * plus its own small offset (PARTY.spread), so a party circles one anchor together. Others keep their own.
   */
  const partyPhase = (bird: WildBird, sceneTime: number, rate: number, spreadRate: number): number => {
    const spread = PARTY[bird.birdId].spread;
    if (spread <= 0) return bird.orbitAngle;
    const key = PARTY_KEY[bird.birdId] * 7.31 + bird.flockId * 1.93;
    return sceneTime * (rate + seededUnit(key) * spreadRate) + key * 2.39 + (seededUnit(bird.seed * 3.3) - 0.5) * 2 * spread;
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
    if (!initial) journalRecycle(bird, true); // journal:D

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

    let px = playerPos.x + fwdX * forwardDist + rightX * lateralDist;
    let pz = playerPos.z + fwdZ * forwardDist + rightZ * lateralDist;
    let placeY = targetAlt;
    // A party bird goes back beside a flying mate of its own kind (its own party first), where a
    // placement may appear: anywhere at the start (after the first few, which open in front of the
    // hero), else out of frame or beyond POP_GUARD_DIST of the camera.
    const mate = PARTY[bird.birdId].kin > 0 && (!initial || bird.slot >= 6)
      ? kinToJoin(bird, playerPos, fwdX, fwdZ, initial)
      : null;
    let besideMate = false;
    if (mate) {
      const a = r1 * Math.PI * 2;
      const off = KIN_PLACE_OFFSET[0] + r2 * (KIN_PLACE_OFFSET[1] - KIN_PLACE_OFFSET[0]);
      const kx = mate.position.x + Math.cos(a) * off;
      const kz = mate.position.z + Math.sin(a) * off;
      const ky = mate.position.y + (r3 - 0.5) * 6;
      if (initial || !inCameraView(kx, ky, kz, 1.05)
        || Math.hypot(kx - lastCameraPos.x, kz - lastCameraPos.z) > POP_GUARD_DIST + 20) {
        px = kx;
        pz = kz;
        placeY = ky;
        besideMate = true;
      }
    }
    if (!initial && !besideMate && inCameraView(px, targetAlt, pz, 1.05)) {
      // No pop-in: a spot in frame is pushed out along the camera's line of sight past POP_GUARD_DIST.
      const ox = px - lastCameraPos.x;
      const oz = pz - lastCameraPos.z;
      const d = Math.hypot(ox, oz);
      const want = POP_GUARD_DIST + 20 + r2 * 120;
      if (d < want && d > 1) {
        px = lastCameraPos.x + (ox / d) * want;
        pz = lastCameraPos.z + (oz / d) * want;
      }
    }

    // Never inside (or just under the roof of) a building: at least the rooftop clearance there.
    bird.position.set(px, lastGrid ? Math.max(placeY, rooftopClearance(lastGrid, px, pz)) : placeY, pz);
    bird.thermalCenterX = px + (r2 - 0.5) * 140;
    bird.thermalCenterZ = pz + (r1 - 0.5) * 140;
    bird.orbitAngle = r3 * Math.PI * 2;
    bird.yaw = mate && besideMate ? wrapAngle(mate.yaw + (r2 - 0.5) * 0.3) : wrapAngle(playerYaw + (r2 - 0.5) * 1.4);
    // A kingfisher looks for water afresh where it now is.
    bird.waterSet = false;
    bird.waterNone = false;
    bird.waterT = 0;
    bird.canalRun = -1;
    bird.canalDir = 0;
    bird.canalAim = -1;
    bird.speed = ecology.speedRange[0] + r1 * (ecology.speedRange[1] - ecology.speedRange[0]);
    bird.velocity.set(-Math.sin(bird.yaw) * bird.speed, 0, -Math.cos(bird.yaw) * bird.speed);
    bird.verticalSpeed = 0;
    releaseSlot(bird, JC_RECYCLED);
    bird.landPhase = LAND_NONE;
    bird.perched = false;
    bird.takeoffDelay = 0;
    bird.walkX = 0;
    bird.walkZ = 0;
    bird.thermalRest = 0;
    bird.startleTimer = 0;
    // A fresh flying bout drawn over the whole of it (not always a full one), so some placed birds
    // come due for a rest soon. (A bird then seated on a site sets its own.)
    bird.loafTimer = Math.max(0.5, seededUnit(bird.seed * 3.97 + flockTime * 0.37 + (initial ? 2.2 : 0)) * REST_HABIT[bird.birdId].active[1]);
    bird.fullBout = true;
    if (!initial) journalRecycle(bird, false); // journal:D
  };

  const SEAT_OK = 0;
  const SEAT_NO_TOKEN = 1;
  const SEAT_FAILED = 2;
  /**
   * Seat a flying bird on a real site round (cx, cz), found by the normal join / create search,
   * part-way through a visit: at night asleep on a roost, by day on a rest of the kind it rolls.
   * `guardView`: never where the camera would see it appear. SEAT_NO_TOKEN: nothing to join and no
   * search budget this frame (worth another try); on failure it stays a flier, on the bout it had.
   */
  const seatOnSite = (bird: WildBird, cx: number, cz: number, guardView: boolean): number => {
    const night = ambienceNight;
    const u1 = seededUnit(bird.seed * 12.7 + flockTime * 0.29);
    let purpose: number;
    const prevLoaf = bird.loafTimer;
    if (night) {
      purpose = PURPOSE_ROOST;
      bird.sleeping = true;
      bird.sleepDelay = -1;
      bird.intent = "roost_perch";
      bird.carrying = null;
    } else {
      // A bird seated mid-visit has not "just fed": the spawn / leftover feed cooldown would cut its
      // forage chance to a third and put nearly every seated bird on a roof instead of a lawn.
      bird.landCooldown = 0;
      purpose = rollRestKind(bird, bird.intent);
      bird.restKind = purpose;
      bird.loafTimer = 0;
    }
    // A feeding visit looks as far as a flying forager would (joining an existing party first).
    const range = purpose === PURPOSE_FORAGE ? CREATE_RANGE_FORAGE : 220;
    seatingBird = true;
    let ok = joinSite(bird, purpose, cx, cz, purpose === PURPOSE_FORAGE ? JOIN_RANGE_FORAGE : range, 0, 0, 0);
    const noToken = !ok && searchTokens < 1;
    if (!ok && !noToken) {
      searchTokens -= 1;
      const site = createSite(bird, purpose, cx, cz, range, 0, 0, 0);
      const k = site ? freeSlotFor(site, bird, 0, 0, 0) : -1;
      if (site && k >= 0) {
        claimSlot(bird, site, k, purpose);
        ok = true;
      }
    }
    seatingBird = false;
    // (Re-read: claimSlot set it, which TypeScript's narrowing above does not see.)
    const site = bird.site as LandingSite | null;
    if (!ok || !site) {
      bird.loafTimer = prevLoaf; // stays a flier, on the bout it had
      return noToken ? SEAT_NO_TOKEN : SEAT_FAILED;
    }
    const k = bird.siteSlot;
    const sx = site.slotX[k];
    const sy = site.slotY[k];
    const sz = site.slotZ[k];
    if (
      guardView
      && inCameraView(sx, sy, sz, 1.05)
      && Math.hypot(sx - lastCameraPos.x, sy - lastCameraPos.y, sz - lastCameraPos.z) < POP_GUARD_DIST
    ) {
      // It would appear in front of the player: let go of the slot unseen (no visit to journal).
      site.owners[k] = null;
      bird.site = null;
      bird.siteSlot = -1;
      bird.sitePurpose = PURPOSE_NONE;
      bird.loafTimer = prevLoaf;
      return SEAT_FAILED;
    }
    seatOnSlot(bird, purpose, u1);
    return SEAT_OK;
  };

  /** seatOnSite()'s last step: the bird holds its slot; put it down there part-way through its visit. */
  const seatOnSlot = (bird: WildBird, purpose: number, u1: number) => {
    touchDown(bird, true);
    // Part-way through its visit, so seated birds don't all leave together.
    if (purpose === PURPOSE_ROOST) {
      bird.landedFor = ROOST_MIN_DWELL;
    } else if (purpose === PURPOSE_FORAGE) {
      // A feeding party moves on with every member that has sat its minimum (departSite), so a seated
      // forager is credited no time on the lawn. Its visit keeps the full length it drew: shortening it
      // put every seated feeder near its 35–45 s minimum, so the first lawn emptied in one go.
    } else {
      const pre = u1 * 0.6 * bird.landTimer;
      bird.landedFor = pre;
      bird.landTimer -= pre;
    }
    bird.flapWeight = 0;
    bird.restWeight = 1;
    // journal:S
    jSeated[jSp[bird.slot] * 3 + (purpose === PURPOSE_FORAGE ? 0 : purpose === PURPOSE_LOAF ? 1 : 2)]++;
    if (bird.site?.kind === SITE_GROUND) jGroundVia[JV_SEATED]++;
    jVia[bird.slot] = JV_OWN;
    jArrive[bird.slot] = JV_SEATED;
  };

  /** How big a feeding party this lawn grows to (seeded per site, within GROUND_GROUP_SIZE). */
  const groundGroupSize = (site: LandingSite) => GROUND_GROUP_SIZE[0] + Math.min(
    GROUND_GROUP_SIZE[1] - GROUND_GROUP_SIZE[0],
    Math.floor(seededUnit(site.x * 0.013 + site.z * 0.007) * (GROUND_GROUP_SIZE[1] - GROUND_GROUP_SIZE[0] + 1)),
  );

  /**
   * After a re-placement: seat the bird on a real site ahead of the hero, so the city ahead already
   * has birds sitting in it. At night every re-placed bird is seated, asleep on a roost; by day
   * SEED_SETTLED_DAY of them. Never where the camera would see it appear. False: it stays in the air
   * where it was placed.
   */
  const trySeedSettled = (bird: WildBird, playerPos: THREE.Vector3, playerYaw: number): boolean => {
    if (bird.heroMode !== HERO_NONE || bird.reaction !== REACT_NONE || !lastGrid || bird.site) return false;
    if (!ambienceNight && seededUnit(bird.seed * 11.3 + flockTime * 0.31) >= SEED_SETTLED_DAY) return false;
    const u1 = seededUnit(bird.seed * 12.7 + flockTime * 0.29);
    const u2 = seededUnit(bird.seed * 13.9 + flockTime * 0.41);
    const fx = -Math.sin(playerYaw);
    const fz = -Math.cos(playerYaw);
    const ahead = SEED_AHEAD_MIN + u1 * SEED_AHEAD_SPREAD;
    const side = (u2 - 0.5) * 2 * SEED_LATERAL;
    const cx = playerPos.x + fx * ahead + Math.cos(playerYaw) * side;
    const cz = playerPos.z + fz * ahead - Math.sin(playerYaw) * side;
    if (seatOnSite(bird, cx, cz, true) !== SEAT_OK) return false;
    jc.seededSettled++; // journal:D
    return true;
  };

  /** Birds placed by the last reseed and not yet seated or let fly (1: undecided, 2: to be seated). */
  const seatPending = new Uint8Array(maxBirds);
  /** flockTime before which a bird whose seating found nothing tries again (the world may still be streaming in). */
  const seatRetryAt = new Float64Array(maxBirds);
  let seatPendingCount = 0;
  let seatPendingUntil = 0;
  let lastReseedAt = -Infinity;
  const armStartSeating = () => {
    seatPending.fill(1);
    seatRetryAt.fill(0);
    seatPendingCount = birds.length;
    seatPendingUntil = flockTime + START_SEAT_WINDOW;
  };
  /**
   * After a reseed (the first population, a teleport): as soon as the world is in (it may not be on
   * the first frame), seat SEED_SETTLED_DAY of the birds (at night all) on real sites round where
   * they were placed, as trySeedSettled() does for re-placed birds. Birds near the hero may be seen
   * landing there: the scene has only just appeared. Gives up after START_SEAT_WINDOW seconds.
   */
  const seatAtStart = (count: number) => {
    if (seatPendingCount === 0) return;
    if (flockTime > seatPendingUntil) {
      seatPending.fill(0);
      seatPendingCount = 0;
      return;
    }
    if (!lastGrid || lastGrid.size === 0) return;
    for (let i = 0; i < birds.length && seatPendingCount > 0; i++) {
      const state = seatPending[i];
      if (state === 0 || flockTime < seatRetryAt[i]) continue;
      const bird = birds[i];
      // Lifting off, under a hero call or a reaction: perhaps later in the window.
      if (bird.landPhase === LAND_TAKEOFF || bird.heroMode !== HERO_NONE || bird.reaction !== REACT_NONE) continue;
      let done = i >= count || bird.site !== null || bird.landPhase !== LAND_NONE;
      if (!done && state === 1) {
        if (!ambienceNight && seededUnit(bird.seed * 11.3 + flockTime * 0.31) >= SEED_SETTLED_DAY) done = true;
        else seatPending[i] = 2;
      }
      if (!done) {
        const result = seatOnSite(bird, bird.position.x, bird.position.z, false);
        if (result === SEAT_NO_TOKEN) continue; // next frame, when the search budget has refilled
        if (result === SEAT_FAILED) {
          // Nothing in reach yet (its tile may still be streaming in): try again in a couple of seconds.
          seatRetryAt[i] = flockTime + 2 + seededUnit(bird.seed * 7.7) * 0.8;
          continue;
        }
        jc.seatedAtStart++; // journal:S
        const site = bird.site as LandingSite | null;
        if (site && site.kind === SITE_GROUND && !ambienceNight) seatCompanions(site, bird, count);
      }
      seatPending[i] = 0;
      seatPendingCount--;
    }
  };

  /**
   * A forager seated on a lawn at the start brings its party: other birds the start is seating anyway
   * (so no more of the flock sits than before), of the kinds that feed on the ground (by
   * GROUND_FORAGE_CHANCE: never kites or kingfishers), from within the forage join range, are seated
   * there too, up to the lawn's group size.
   */
  const seatCompanions = (site: LandingSite, leader: WildBird, count: number) => {
    let n = siteOccupancy(site);
    const want = groundGroupSize(site);
    for (let j = 0; j < count && j < birds.length && n < want; j++) {
      const b = birds[j];
      if (b === leader || seatPending[j] === 0 || b.site !== null || b.landPhase !== LAND_NONE) continue;
      if (b.heroMode !== HERO_NONE || b.reaction !== REACT_NONE || b.carrying === "twigs") continue;
      // Undecided birds are only taken if the start's own roll would seat them.
      if (seatPending[j] === 1 && seededUnit(b.seed * 11.3 + flockTime * 0.31) >= SEED_SETTLED_DAY) continue;
      if (seededUnit(b.seed * 9.7 + flockTime * 0.23) >= GROUND_FORAGE_CHANCE[b.birdId]) continue;
      if (!siteServes(site, b, PURPOSE_FORAGE)) continue;
      if (Math.hypot(b.position.x - site.x, b.position.z - site.z) > JOIN_RANGE_FORAGE) continue;
      const k = freeSlotFor(site, b, 0, 0, 0);
      if (k < 0) return;
      b.restKind = PURPOSE_FORAGE;
      b.loafTimer = 0;
      seatingBird = true;
      claimSlot(b, site, k, PURPOSE_FORAGE);
      seatingBird = false;
      seatOnSlot(b, PURPOSE_FORAGE, seededUnit(b.seed * 12.7 + flockTime * 0.29));
      seatPending[j] = 0;
      seatPendingCount--;
      jc.seatedAtStart++; // journal:S
      n++;
    }
  };

  let drawInTimer = DRAW_IN_INTERVAL[0];
  let drawInCursor = 0;
  /**
   * Local enhancement: a lawn with birds feeding on it draws one more now and then — a ground feeder
   * in flight whose bout is well on, or a loafer perched near by that has sat its minimum (it lifts
   * off and flies down to join). One bird per draw across all lawns, every few seconds, until the
   * lawn's party has its group size. Never at night; never a bird busy with something else.
   */
  const drawInToGround = (count: number, dt: number) => {
    if (ambienceNight) return;
    drawInTimer -= dt;
    if (drawInTimer > 0) return;
    drawInTimer = DRAW_IN_INTERVAL[0] + Math.random() * (DRAW_IN_INTERVAL[1] - DRAW_IN_INTERVAL[0]);
    // The next lawn (round the sites in turn) with birds standing on it and room in its party.
    let site: LandingSite | null = null;
    for (let s = 0; s < sites.length && !site; s++) {
      const cand = sites[(drawInCursor + s) % sites.length];
      if (!cand.active || cand.kind !== SITE_GROUND) continue;
      let owned = 0;
      let standing = 0;
      for (let k = 0; k < cand.capacity; k++) {
        const o = cand.owners[k];
        if (!o) continue;
        owned++;
        if (o.landPhase === LAND_LANDED && o.takeoffDelay <= 0) standing++;
      }
      if (standing === 0 || owned >= Math.min(cand.capacity, groundGroupSize(cand))) continue;
      site = cand;
      drawInCursor = (drawInCursor + s + 1) % sites.length;
    }
    if (!site) return;
    // Fliers only while the sky keeps its share of free fliers after this one comes down (birds already
    // on their way to a site don't count); perched ones lift off, so they always may.
    let airborne = 0;
    for (let i = 0; i < count && i < birds.length; i++) {
      if (birds[i].landPhase !== LAND_LANDED && birds[i].site === null) airborne++;
    }
    const fliersOk = airborne - 1 >= count * DRAW_IN_AIRBORNE_SHARE;
    let best: WildBird | null = null;
    let bestScore = Infinity;
    for (let i = 0; i < count && i < birds.length; i++) {
      const b = birds[i];
      if (GROUND_FORAGE_CHANCE[b.birdId] <= 0 || b.sleeping || b.intent === "roost_perch" || b.carrying === "twigs") continue;
      if (b.heroMode !== HERO_NONE || b.planBehavior !== null || b.reaction !== REACT_NONE || b.startleTimer > 0) continue;
      // A bird answering a mate's call (soar, play, share, gather) is busy; one sent foraging is not.
      if (b.overrideTimer > 0 && b.overrideBehavior !== "forage_food") continue;
      if (b.landCooldown > 0 || !siteServes(site, b, PURPOSE_FORAGE)) continue;
      const d = Math.hypot(b.position.x - site.x, b.position.z - site.z);
      let score: number;
      if (b.landPhase === LAND_NONE) {
        if (!fliersOk || b.site !== null || b.perchCooldown > 0 || d > DRAW_IN_FLIER_RANGE) continue;
        const a = REST_HABIT[b.birdId].active;
        if (b.loafTimer > (a[0] + a[1]) * 0.5 * DRAW_IN_BOUT_LEFT) continue;
        score = d + 150; // a percher nearby comes first
      } else if (b.landPhase === LAND_LANDED) {
        const s = b.site;
        if (!s || s.kind === SITE_GROUND || s.kind === SITE_NEST || b.sitePurpose !== PURPOSE_LOAF) continue;
        if (b.takeoffDelay > 0 || b.landedFor < b.dwellMin || d > DRAW_IN_PERCH_RANGE) continue;
        score = d;
      } else {
        continue;
      }
      if (score >= bestScore) continue;
      // The occasional ground feeders (parakeets) come down only now and then.
      if (seededUnit(b.seed * 3.71 + flockTime * 0.11) >= GROUND_FORAGE_CHANCE[b.birdId]) continue;
      bestScore = score;
      best = b;
    }
    if (!best) return;
    const k = freeSlotFor(site, best, 0, 0, 0);
    if (k < 0) return;
    if (best.landPhase === LAND_LANDED) {
      // Off the roof or crown and down to the feeders: it lifts off now, and its forage search
      // (which prefers a site with birds on it) takes it to them once it is clear.
      takeOff(best, 0, Number.NaN, Number.NaN, JC_DRAWN);
      best.restKind = PURPOSE_FORAGE;
      best.loafTimer = 0;
      best.fullBout = false;
      best.searchCooldown = 0;
      jVia[best.slot] = JV_DRAWN_PERCH; // journal:S
      return;
    }
    best.restKind = PURPOSE_FORAGE;
    best.loafTimer = 0;
    claimSlot(best, site, k, PURPOSE_FORAGE);
    jVia[best.slot] = JV_DRAWN_FLIGHT; // journal:S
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

  /**
   * A casual reaction to the hero that would start now is let go: a twig carrier delivers first (it may
   * react once the twig is on the rim), and a bird whose rest is near takes the rest (not again this bout).
   */
  const holdReaction = (bird: WildBird, twigRun: boolean) => {
    if (twigRun) {
      bird.reactionCooldown = Math.max(bird.reactionCooldown, 3);
      journalTwigDefer(bird, JS_REACTION); // journal:B
    } else {
      bird.reactionCooldown = Math.max(bird.reactionCooldown, bird.loafTimer + 0.5);
      jReactHeld[jSp[bird.slot]]++; // journal:S
    }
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

  // Group plans and calls: each bird answers after its own delay (seeded per bird and plan), and
  // keeps at it for its own while, so nothing flips a whole species in one frame.
  let lastPlanKey = "";
  let lastPlanAt = -Infinity;
  let planSerial = 0;
  /** Bumped per applied directive (re-seeds the adoption order); a reply to the hero adopts fast. */
  let directiveSerial = 0;
  let directiveFast = false;
  const queueOverride = (bird: WildBird, behavior: BirdBehavior, seconds: number, delay: number, fromHero = false) => {
    bird.planBehavior = behavior;
    bird.planSeconds = seconds;
    bird.planDelay = Math.max(0.01, delay);
    bird.planFromHero = fromHero;
    // journal:S
    jc.planJoinN++;
    jc.planDelaySum += bird.planDelay;
    if (bird.planDelay > jc.planDelayMax) jc.planDelayMax = bird.planDelay;
  };

  const assignHero = (bird: WildBird, mode: number, seconds: number, slot = -1) => {
    endReaction(bird, 10);
    bird.planBehavior = null;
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
      // Already sitting: it holds its place. Flying to some other roof: it re-picks near the hero.
      if (bird.landPhase !== LAND_LANDED) releaseSlot(bird, JC_HERO_CALL);
      else bird.sitePurpose = PURPOSE_ROOST;
    } else {
      takeOff(bird, 6, Number.NaN, Number.NaN, JC_HERO_CALL);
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
    bubble.directed = false;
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

  /** Puts `text` up as a bark-style bubble over `bird` and spends the global and per-bird pacing. */
  const showBarkBubble = (
    bubble: SpeechBubble,
    bird: WildBird,
    text: string,
    locale: Locale,
    duration: number,
    directed: boolean,
  ) => {
    bubble.bird = bird;
    bubble.active = true;
    bubble.age = 0;
    bubble.duration = duration;
    bubble.hold = 0;
    bubble.reply = false;
    bubble.thinking = false;
    bubble.directed = directed;
    paintBubble(bubble, birdName(bird, locale), text, locale);
    globalBarkCooldown = BARK_GAP_SECONDS;
    bird.barkCooldown = BARK_BIRD_COOLDOWN;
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
    // A model drives the flock: canned lines (and their feed entries) are skipped, and "done"
    // is reported so nothing defers or retries a bark that can never show.
    if (!scriptedBarksAllowed()) return true;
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
    showBarkBubble(bubble, bird, text, locale, 3.2, false);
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

  // ---- Director: scene events and directed lines -----------------------------------------
  // What the hero and the flock just did, for the director to react to: a small fixed ring
  // (no per-frame allocation) on the flock's own flight clock, so pauses don't age events.
  let flockTime = 0;
  let flyingNow = false;
  let lastResting: boolean | null = null;
  let thermalShared = false;
  const sceneEvents: Array<{ kind: NpcSceneEventKind; at: number; slot: number }> = Array.from(
    { length: MAX_SCENE_EVENTS },
    () => ({ kind: "hero_perched" as NpcSceneEventKind, at: -Infinity, slot: -1 }),
  );
  const isFoundEvent = (kind: NpcSceneEventKind) => (
    kind === "found_food" || kind === "found_twigs" || kind === "found_shinies"
  );
  /**
   * A repeat of a kind within `window` seconds refreshes that entry instead of crowding the ring.
   * Background finds are only noted once per window, and are the first to make room.
   */
  const recordSceneEvent = (kind: NpcSceneEventKind, bird: WildBird | null, window = 6) => {
    const found = isFoundEvent(kind);
    let victim = sceneEvents[0];
    let victimAge = -Infinity;
    for (const entry of sceneEvents) {
      if (entry.kind === kind && flockTime - entry.at < window) {
        if (found) return;
        entry.at = flockTime;
        entry.slot = bird ? bird.slot : -1;
        return;
      }
      const age = flockTime - entry.at + (isFoundEvent(entry.kind) ? 60 : 0);
      if (age > victimAge) {
        victimAge = age;
        victim = entry;
      }
    }
    victim.kind = kind;
    victim.at = flockTime;
    victim.slot = bird ? bird.slot : -1;
  };
  /** Close and on screen: a find the hero could actually have watched. */
  const heroSees = (bird: WildBird, distToPlayer: number) => (
    distToPlayer < BARK_RANGE && inCameraView(bird.position.x, bird.position.y, bird.position.z, 1)
  );
  const HERO_CALL_EVENTS: Record<BirdCallType, NpcSceneEventKind> = {
    gather: "hero_called_gather",
    soar: "hero_called_soar",
    share: "hero_called_share",
    play: "hero_called_play",
    roost: "hero_called_roost",
  };

  // Lines the director wrote for named nearby birds: a fixed queue, played one by one as
  // bark-style bubbles, spread across the ~28 s until the next directive.
  type DirectedLine = {
    slot: number;
    text: string;
    behavior: BirdBehavior | null;
    /** Seconds until this line is due. */
    startIn: number;
    /** Once due: seconds left for its bird to come on screen before the line is dropped. */
    waitLeft: number;
    pending: boolean;
  };
  const DIRECTED_LINE_WAIT = 20;
  const DIRECTED_MIN_GAP = 4;
  const DIRECTED_BEHAVIOR_SECONDS = 12;
  const LINE_REF = /^b(\d{1,3})$/;
  const directedLines: DirectedLine[] = Array.from({ length: MAX_BIRD_LINES }, () => ({
    slot: -1, text: "", behavior: null, startIn: 0, waitLeft: 0, pending: false,
  }));
  let directedPending = 0;
  let directedGap = 0;
  let directedLocale: Locale = initialLocale;
  /** Slots sent as refs in the last scene read: a line may only be spoken by one of them. */
  const sceneSlotsSent = new Uint8Array(maxBirds);
  const director = {
    applied: false,
    source: "local" as NonNullable<WildlifeDirective["source"]>,
    sourceReason: null as WildlifeDirective["sourceReason"] | null,
    appliedAt: 0,
    received: 0,
    played: 0,
    dropped: 0,
    totalReceived: 0,
    totalPlayed: 0,
    totalDropped: 0,
    lastLine: null as { name: string; text: string } | null,
  };

  /**
   * Canned barks are the voice of the flock only while no AI model drives it: once the latest
   * directive came from the model, its behaviour carries the scene and scripted bubbles stay off.
   * They are off altogether while NPC_BUBBLES_ENABLED is false.
   */
  function scriptedBarksAllowed(): boolean {
    return NPC_BUBBLES_ENABLED && !(director.applied && director.source === "model");
  }

  const dropDirectedLine = (line: DirectedLine) => {
    if (!line.pending) return;
    line.pending = false;
    directedPending--;
    director.dropped++;
    director.totalDropped++;
  };
  const dropAllDirectedLines = () => {
    if (directedPending === 0) return;
    for (const line of directedLines) dropDirectedLine(line);
  };

  /** While the director's lines are queued or on screen, canned ambient chatter keeps quiet. */
  const directedBusy = (): boolean => {
    if (directedPending > 0) return true;
    for (const bubble of bubbles) if (bubble.active && bubble.directed) return true;
    return false;
  };

  const queueDirectedLines = (directive: WildlifeDirective, locale: Locale) => {
    // Lines still unplayed from the previous directive are superseded.
    dropAllDirectedLines();
    director.applied = true;
    director.source = directive.source === "model" ? "model" : "local";
    director.sourceReason = typeof directive.sourceReason === "string" ? directive.sourceReason : null;
    director.appliedAt = performance.now();
    director.received = 0;
    director.played = 0;
    director.dropped = 0;
    const raw: unknown = directive.lines;
    if (!NPC_CHAT_ENABLED || !Array.isArray(raw) || raw.length === 0) return;
    director.received = raw.length;
    director.totalReceived += raw.length;
    const count = activeBirdCount();
    let queued = 0;
    let at = 1 + Math.random() * 2;
    for (let k = 0; k < raw.length; k++) {
      const item: unknown = raw[k];
      const entry = item !== null && typeof item === "object" ? item as Record<string, unknown> : null;
      const match = entry && typeof entry.ref === "string" ? LINE_REF.exec(entry.ref) : null;
      const slot = match ? Number(match[1]) : -1;
      const text = entry && typeof entry.text === "string" ? entry.text.replace(/\s+/g, " ").trim() : "";
      let duplicate = false;
      for (let q = 0; q < queued; q++) if (directedLines[q].slot === slot) duplicate = true;
      if (
        k >= MAX_BIRD_LINES
        || !enabled
        || !flyingNow
        || slot < 0
        || slot >= count
        || slot >= birds.length
        || sceneSlotsSent[slot] !== 1
        || !text
        || text.length > MAX_BIRD_LINE_LENGTH
        || duplicate
      ) {
        director.dropped++;
        director.totalDropped++;
        continue;
      }
      const behavior = typeof entry?.behavior === "string" && (BIRD_BEHAVIORS as string[]).includes(entry.behavior)
        ? entry.behavior as BirdBehavior
        : null;
      const line = directedLines[queued++];
      line.slot = slot;
      line.text = text;
      line.behavior = behavior;
      line.startIn = at;
      line.waitLeft = DIRECTED_LINE_WAIT;
      line.pending = true;
      directedPending++;
      at += 5 + Math.random() * 3;
    }
    directedLocale = locale;
  };

  /** Shows a due line if its bird is on screen and the bubble budget allows; true when shown. */
  const playDirectedLine = (line: DirectedLine, bird: WildBird): boolean => {
    if (bird.position.distanceTo(lastCameraPos) >= BARK_RANGE) return false;
    if (!inCameraView(bird.position.x, bird.position.y + 2, bird.position.z, 0.85)) return false;
    // The same pacing as canned barks (global gap, two bubbles), but not the per-bird cooldown,
    // and never on top of a bubble the bird is already showing.
    if (globalBarkCooldown > 0 || countBarkBubbles() >= MAX_BARK_BUBBLES) return false;
    for (const bubble of bubbles) if (bubble.active && bubble.bird === bird) return false;
    const bubble = acquireBubble(bird, 0);
    if (!bubble) return false;
    const locale = directedLocale;
    // Long enough to read: ~3.6 s for a few words up to ~7.5 s for a full 90 characters.
    showBarkBubble(bubble, bird, line.text, locale, clamp(2.6 + line.text.length * 0.055, 3.6, 7.5), true);
    directedGap = DIRECTED_MIN_GAP;
    // Words and motion agree: the speaker starts doing what it says (unless it flies for the hero).
    if (line.behavior && bird.heroMode === HERO_NONE && bird.twigRunLeft > 0) {
      // Carrying a twig to a nest: it delivers first, then does what it said (a plan waiting on the run).
      bird.planBehavior = line.behavior;
      bird.planSeconds = DIRECTED_BEHAVIOR_SECONDS;
      bird.planDelay = 0.01;
      bird.planFromHero = false;
    } else if (line.behavior && bird.heroMode === HERO_NONE) {
      endReaction(bird, 10);
      bird.overrideBehavior = line.behavior;
      bird.overrideTimer = DIRECTED_BEHAVIOR_SECONDS;
      // A visit is a commitment: a speaker that is sitting or landing finishes its visit first (the
      // new behaviour is queued behind it; JC_DIRECTOR_LINE no longer lifts anyone off).
    }
    const name = birdName(bird, locale);
    pushEvent("npc_call", "flock", `${name} · ${speciesLabel(bird, locale)}`, line.text);
    director.lastLine = { name, text: line.text };
    line.pending = false;
    directedPending--;
    director.played++;
    director.totalPlayed++;
    return true;
  };

  const updateDirectedLines = (dt: number, count: number) => {
    // A reply or "…" bubble has the floor: the schedule waits until it is gone.
    for (const bubble of bubbles) if (bubble.active && bubble.reply) return;
    directedGap = Math.max(0, directedGap - dt);
    for (const line of directedLines) {
      if (!line.pending) continue;
      if (line.startIn > 0) {
        line.startIn -= dt;
        continue;
      }
      line.waitLeft -= dt;
      const bird = line.slot < count ? birds[line.slot] : null;
      if (!bird || line.waitLeft <= 0 || (race.active && bird.heroMode === HERO_RACE)) {
        dropDirectedLine(line);
        continue;
      }
      if (directedGap <= 0) playDirectedLine(line, bird);
    }
  };

  const sceneActivity = (bird: WildBird): NpcSceneActivity => {
    if (bird.perched) return "perched";
    if (bird.heroMode === HERO_RACE) return "racing";
    if (bird.heroMode !== HERO_NONE || bird.reaction === REACT_TAG) return "with_hero";
    if (bird.startleTimer > 0 && bird.reaction === REACT_NONE) return "scatter_evade";
    return bird.activeBehavior;
  };

  const SCENE_RADIUS = 260;
  const SCENE_EVENT_MAX_AGE = 90;
  /** The real birds near the hero (in view and in bubble range first) and the recent events. */
  const readScene = (playerPos: THREE.Vector3, cameraPos: THREE.Vector3, playerYaw: number): NpcScene => {
    if (!enabled) {
      sceneSlotsSent.fill(0);
      return { birds: [], events: [] };
    }
    // The first request can come before the first flying frame: place the flock and aim the
    // view test here rather than read a sky nobody has set up yet.
    if (!initializedAroundPlayer) reseedAround(playerPos, playerYaw);
    sceneSlotsSent.fill(0);
    lastCameraPos.copy(cameraPos);
    hFwdX = -Math.sin(playerYaw);
    hFwdZ = -Math.cos(playerYaw);
    hRightX = Math.cos(playerYaw);
    hRightZ = -Math.sin(playerYaw);
    const count = activeBirdCount();
    const near: Array<{ bird: WildBird; distance: number; inView: boolean; rank: number }> = [];
    for (let i = 0; i < count && i < birds.length; i++) {
      const bird = birds[i];
      const distance = bird.position.distanceTo(playerPos);
      if (distance > SCENE_RADIUS) continue;
      const inView = inCameraView(bird.position.x, bird.position.y + 2, bird.position.z, 0.85);
      // Birds that could actually show a bubble right now come first, then any in view.
      const speakable = inView && bird.position.distanceTo(lastCameraPos) < BARK_RANGE;
      near.push({ bird, distance, inView, rank: speakable ? 0 : inView ? 1 : 2 });
    }
    near.sort((a, b) => a.rank - b.rank || a.distance - b.distance);
    const sceneBirds: NpcSceneBird[] = [];
    for (const { bird, distance, inView } of near) {
      if (sceneBirds.length >= MAX_SCENE_BIRDS) break;
      sceneSlotsSent[bird.slot] = 1;
      sceneBirds.push({
        ref: `b${bird.slot}`,
        // The English name exactly as the bubble title shows it: a BIRD_NICKNAMES nickname, with
        // the flock's overflow numeral past the end of the list ("Kalu 2"), which the route accepts.
        name: birdName(bird, "en"),
        birdId: bird.birdId,
        personality: bird.personality,
        activity: sceneActivity(bird),
        distance: Math.round(distance),
        inView,
      });
    }
    const events: NpcSceneEvent[] = [];
    for (const entry of sceneEvents) {
      const ago = flockTime - entry.at;
      if (!(ago <= SCENE_EVENT_MAX_AGE)) continue;
      const event: NpcSceneEvent = { kind: entry.kind, secondsAgo: Math.max(0, Math.round(ago)) };
      if (entry.slot >= 0 && sceneSlotsSent[entry.slot] === 1) event.ref = `b${entry.slot}`;
      events.push(event);
    }
    events.sort((a, b) => a.secondsAgo - b.secondsAgo);
    return { birds: sceneBirds, events: events.slice(0, MAX_SCENE_EVENTS) };
  };

  const getDirectorDebug = (): NpcDirectorDebugState => ({
    source: director.applied ? director.source : null,
    sourceReason: director.applied ? director.sourceReason ?? null : null,
    ageSeconds: director.applied ? Math.round((performance.now() - director.appliedAt) / 100) / 10 : null,
    lines: {
      received: director.received,
      played: director.played,
      dropped: director.dropped,
      queued: directedPending,
    },
    totals: {
      received: director.totalReceived,
      played: director.totalPlayed,
      dropped: director.totalDropped,
    },
    lastLine: director.lastLine,
    scriptedBarks: scriptedBarksAllowed(),
  });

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
    bubble.directed = false;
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
      bubble.directed = false;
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
      recordSceneEvent("race_hero_won", lead);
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
      recordSceneEvent("race_bird_won", winner);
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
        if (nest.anchored) layoutNest(nest);
        else nest.body.scale.setScalar(nestScale(nest));
        drawNestPill(nest, currentLocale);
        recordSceneEvent("nest_upgraded", null);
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
    // Disable or a reseed: queued lines and the last scene's refs no longer describe this sky.
    dropAllDirectedLines();
    sceneSlotsSent.fill(0);
  };

  const reseedAround = (pos: THREE.Vector3, yaw: number) => {
    initializedAroundPlayer = true;
    resetHeroState();
    jc.reseeds++; // journal:D
    for (const bird of birds) placeBirdAhead(bird, pos, yaw, true);
    // Some of them start out sitting, once the world is in (see seatAtStart).
    armStartSeating();
    lastReseedAt = flockTime;
    // Nests round the new spot are looked at first, at once (see scheduleNestAnchors).
    rearmNestAnchors();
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
    journalDirective(directive); // journal:D/G (reads the outgoing directive, so before the swap)
    activeDirective = directive;
    // Birds adopt a changed species behaviour each after its own delay (see the bird loop).
    directiveSerial++;
    directiveFast = heroReply;
    // Lines are queued (or, with the flock off, dropped) before anything else can return early.
    queueDirectedLines(directive, locale);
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

    // The local brain sends the same plan (kites calling crows and parakeets up a thermal) with
    // nearly every directive; re-applying it re-rolled whole species every 14–28 s. A plan equal to
    // the last one applied changes nothing for a while; a reply to the hero always applies.
    const plan0 = directive.groupPlan;
    const planKey = plan0 ? `${plan0.initiator}|${plan0.activity}|${plan0.callType}|${plan0.participants.join(",")}` : "";
    const planRepeat = plan0 !== null && plan0 !== undefined && !heroReply
      && planKey === lastPlanKey && flockTime - lastPlanAt < PLAN_REPEAT_WINDOW;
    if (planRepeat) jc.planRepeats++; // journal:S
    if (directive.groupPlan && !planRepeat) {
      const plan = directive.groupPlan;
      lastPlanKey = planKey;
      lastPlanAt = flockTime;
      planSerial++;
      jc.planApplied++; // journal:S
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
      // storm) roost to all but the wakeful one or two.
      const roostPlan = plan.activity === "roost_perch";
      let echoed = 0;
      for (let i = 0; i < count && i < birds.length; i++) {
        const b = birds[i];
        if (!plan.participants.includes(b.birdId)) continue;
        // Hero calls outrank the director.
        if (b.heroMode !== HERO_NONE) continue;
        if (roostPlan && !heroReply && !b.roostEligible) continue;
        // A visit is a commitment: sitters (and birds on their way down) are left to it. A roost
        // plan still reaches them: a sit simply becomes the roost.
        if (!roostPlan && b.site !== null && b.landPhase !== LAND_NONE && b.landPhase !== LAND_TAKEOFF) {
          // (Foragers already at it stay for a forage plan, as before; a message never wakes a sleeper.)
          if (!heroReply || b.sleeping || (plan.activity === "forage_food" && b.sitePurpose === PURPOSE_FORAGE)) {
            jc.planSkipBusy++; // journal:S
            continue;
          }
          // The hero asked by message: that does recruit sitters, each lifting off in its own moment.
          if (b.landPhase === LAND_LANDED) {
            if (b.takeoffDelay <= 0) {
              b.takeoffDelay = 0.3 + seededUnit(b.seed * 2.9 + flockTime) * 2.2;
              jDepCause[b.slot] = JC_GROUP_PLAN; // journal:D
            }
          } else if (b.landPhase === LAND_FINAL) {
            takeOff(b, 3, Number.NaN, Number.NaN, JC_GROUP_PLAN);
          } else {
            releaseSlot(b, JC_GROUP_PLAN);
          }
        }
        // Each answers after its own moment and keeps at it for its own while (seeded per bird,
        // per plan), so a species never flips, or flips back, in one frame.
        queueOverride(
          b,
          plan.activity,
          18 * (0.8 + 0.4 * seededUnit(b.seed * 5.37 + planSerial * 0.41)),
          heroReply ? 0.1 + seededUnit(b.seed * 3.17 + planSerial * 0.71) * 1.2 : 0.4 + seededUnit(b.seed * 3.17 + planSerial * 0.71) * PLAN_DELAY_SPREAD,
          heroReply,
        );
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
    /** The bird the director hears about (the race's lead racer has no answer bark of its own). */
    let eventBird: WildBird | null = null;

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
      thermalShared = false;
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
        eventBird = list[0];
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
    // The message path's courtesy gather is not something the hero "called".
    if (!quiet) recordSceneEvent(HERO_CALL_EVENTS[callType], answerer ?? eventBird);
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
      if ((!other.perched && other.landPhase !== LAND_FINAL) || other.heroMode === HERO_ROOST) continue;
      // Sleepers further than a few wingspans from the commotion sleep on.
      if (Math.hypot(other.position.x - origin.position.x, other.position.z - origin.position.z) > (other.sleeping ? 20 : 45)) continue;
      // Lift off within a moment of each other, away from the hero.
      if (other.perched && other.takeoffDelay <= 0) jDepCause[j] = JC_FLUSH; // journal:D (a pending departure keeps its cause)
      if (other.perched) other.takeoffDelay = other.takeoffDelay > 0 ? other.takeoffDelay : 0.02 + Math.random() * 0.35;
      else takeOff(other, other.sleeping ? 6 : 14, playerPos.x, playerPos.z, JC_FLUSH);
      // Woken sleepers resettle within seconds rather than flying all night.
      other.perchCooldown = Math.max(other.perchCooldown, other.sleeping ? 6 : 14);
      other.startleTimer = 3 + seededUnit(other.seed * 5.3) * 1.2;
      lifted++;
    }
    // journal:D
    jc.flushes++;
    jc.flushBirds += lifted;
    spawnCallRing(origin.position, "roost", 42);
    onBirdCall(origin.birdId, false, clamp(origin.position.distanceTo(playerPos) / 360, 0.1, 0.8));
    barkSoon(origin, "flushed", true, lifted >= 3, 3);
    recordSceneEvent("hero_flushed_perch", origin);
  };

  // One bounded bit of ambient business between two birds near the hero.
  const startVignette = (playerPos: THREE.Vector3, count: number) => {
    let a: WildBird | null = null;
    let b: WildBird | null = null;
    for (let i = 0; i < count && i < birds.length; i++) {
      const bird = birds[i];
      if (bird.heroMode !== HERO_NONE || bird.reaction !== REACT_NONE || bird.landPhase !== LAND_NONE || bird.startleTimer > 0 || bird.sleeping) continue;
      // A bird whose rest is due (or that has a site) goes to rest rather than play.
      if (bird.loafTimer <= 0 || bird.site !== null) continue;
      const d = bird.position.distanceTo(playerPos);
      if (d < 40 || d > 240 || bird.position.distanceTo(lastCameraPos) > BARK_RANGE - 20) continue;
      // Only scenes the player can actually watch.
      if (!inCameraView(bird.position.x, bird.position.y, bird.position.z, 0.8)) continue;
      // A twig carrier delivers first.
      if (bird.twigRunLeft > 0) {
        journalTwigDefer(bird, JS_REACTION); // journal:B
        continue;
      }
      if (!a) a = bird;
      else if (!b) b = bird;
      else break;
    }
    if (!a) return;
    // The little scene still plays out, but silently while the director's lines have the floor.
    const talk = !directedBusy();
    const roll = Math.random();
    if (!b || a.personality === "showoff" || roll < 0.3) {
      a.reaction = REACT_LOOP;
      a.reactionTimer = 6;
      a.reactionX = a.position.x - Math.sin(a.yaw) * 14;
      a.reactionZ = a.position.z - Math.cos(a.yaw) * 14;
      a.reactionY = a.position.y;
      a.orbitAngle = Math.atan2(a.position.z - a.reactionZ, a.position.x - a.reactionX);
      vignetteLeft = 6;
      if (talk) tryBark(a, "vigLoop", true, true);
    } else if (roll < 0.68) {
      a.reaction = REACT_FLEE;
      a.reactionTimer = 8;
      a.reactionX = 0;
      a.reactionPartner = b;
      b.reaction = REACT_PURSUE;
      b.reactionTimer = 8;
      b.reactionPartner = a;
      vignetteLeft = 8;
      if (talk) {
        tryBark(a, "vigBicker", true, true, b);
        queueBark(b, "vigBickerReply", 2.4, a);
      }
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
      if (talk) tryBark(a, "vigPair", true, true, b);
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
    flyingNow = flying && enabled;
    if (!flying || !enabled) {
      // Hidden or switched off: the director's lines are not saved up for later.
      dropAllDirectedLines();
      return;
    }

    if (!templatesStarted) ensureSpeciesTemplates();
    if (!initializedAroundPlayer) reseedAround(playerPos, playerYaw);
    lastPlayerYaw = playerYaw;
    lastCameraPos.copy(cameraPos);
    // The view test (inCameraView) looks along the hero's heading: aim it before anything uses it.
    hFwdX = -Math.sin(playerYaw);
    hFwdZ = -Math.cos(playerYaw);
    hRightX = Math.cos(playerYaw);
    hRightZ = -Math.sin(playerYaw);
    if (paused || dt <= 0) return;
    flockTime += dt;
    // Hero perching and taking off, for the director (seeded on the first frame: no false edge).
    if (lastResting === null) lastResting = resting;
    else if (resting !== lastResting) {
      lastResting = resting;
      recordSceneEvent(resting ? "hero_perched" : "hero_took_off", null);
    }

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

    // Surfaces: the map's grid (swapped wholesale when the real map reveals), water, perches,
    // the flock-wide search budget, idle sites, and at most one nest surface search per tick.
    if (grid !== lastGrid) {
      if (lastGrid !== null) {
        onGridSwap();
        // The real map arriving soon after a reseed lifts the roof sitters seated at the start:
        // seat the start's share again on the new map (the scene has only just appeared).
        if (flockTime - lastReseedAt < START_SEAT_REARM) armStartSeating();
        // Every nest looks for a surface on the new map at once.
        rearmNestAnchors();
      }
      lastGrid = grid;
    }
    lastOpenWater = openWater;
    lastCanals = (scene.userData.canalRuns as CanalRuns | undefined) ?? null;
    lastPerches = (scene.userData.perches as Perch[] | undefined) ?? EMPTY_PERCHES;
    refreshDeckSet();
    searchTokens = Math.min(2, searchTokens + dt * 4);
    heroSearchUsed = false;
    tickSites(dt);
    nestAnchorTimer -= dt;
    if (nestAnchorTimer <= 0) {
      nestAnchorTimer = NEST_ANCHOR_TICK;
      scheduleNestAnchors(playerPos, cameraPos);
    }

    const pulse = reducedMotion ? 1 : 0.9 + Math.sin(sceneTime * 1.9) * 0.14;
    for (const nest of nests) {
      // An unseated nest is hidden whole (mesh.visible false: ring, cup, glow, beacon and label).
      if (!nest.anchored) continue;
      // Seated in view: it grows in (the materials are shared, so it scales rather than fades).
      if (nest.fade < 1) {
        nest.fade = Math.min(1, nest.fade + dt / NEST_FADE_IN);
        const f = nest.fade * nest.fade * (3 - 2 * nest.fade);
        nest.mesh.scale.setScalar(Math.max(0.001, f));
      }
      const camDist = nest.position.distanceTo(cameraPos);
      nest.glowRing.scale.setScalar(pulse);
      nest.beacon.visible = camDist < 1_750;
      if (!nest.sprite) continue;
      const alpha = camDist < 22
        ? THREE.MathUtils.smoothstep(camDist, 10, 22)
        : 1 - THREE.MathUtils.smoothstep(camDist, 720, 1_550);
      const spriteMat = nest.sprite.material as THREE.SpriteMaterial;
      nest.sprite.visible = alpha * nest.fade > 0.03;
      spriteMat.opacity = alpha * nest.fade * 0.88;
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
    seatAtStart(count);
    drawInToGround(count, dt);
    const fwdX = -Math.sin(playerYaw);
    const fwdZ = -Math.cos(playerYaw);
    const rightX = Math.cos(playerYaw);
    const rightZ = -Math.sin(playerYaw);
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
        // Once per thermal: the hero and at least two called birds climbing the same column.
        if (!thermalShared && Math.hypot(playerPos.x - thermal.x, playerPos.z - thermal.z) < THERMAL_RADIUS) {
          let climbers = 0;
          let firstClimber: WildBird | null = null;
          for (let i = 0; i < count && i < birds.length; i++) {
            const bird = birds[i];
            if (bird.heroMode !== HERO_SOAR) continue;
            if (Math.hypot(bird.position.x - thermal.x, bird.position.z - thermal.z) >= THERMAL_RADIUS + 20) continue;
            climbers++;
            if (!firstClimber) firstClimber = bird;
          }
          if (climbers >= 2) {
            thermalShared = true;
            recordSceneEvent("thermal_shared", firstClimber);
          }
        }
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

    if (directedPending > 0) updateDirectedLines(dt, count);

    // Autonomous bird-to-bird acoustic signaling: birds initiate spontaneous group activities,
    // never touching birds that answer the hero or are busy reacting to it.
    autonomousCallCooldown -= dt;
    if (autonomousCallCooldown <= 0 && count > 0) {
      autonomousCallCooldown = 7 + Math.random() * 5;
      const nearby = birds.slice(0, count).filter((b) => (
        b.landPhase === LAND_NONE
        && b.heroMode === HERO_NONE
        && b.reaction === REACT_NONE
        && !b.sleeping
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
        planSerial++;
        for (const mate of nearby) {
          if (mate === caller || mate.position.distanceTo(caller.position) > 190) continue;
          // Each mate answers the call after its own short moment, for its own while.
          const u = seededUnit(mate.seed * 4.41 + planSerial * 0.37);
          const delay = 0.2 + u * 2.3;
          const hold = 0.85 + seededUnit(mate.seed * 6.03 + planSerial * 0.53) * 0.3;
          if (callType === "soar" && (mate.birdId === "chil" || mate.birdId === "crow")) {
            queueOverride(mate, "soar_thermal", 12 * hold, delay);
            mate.thermalCenterX = caller.position.x;
            mate.thermalCenterZ = caller.position.z;
            joined++;
          } else if (callType === "play" && (mate.birdId === caller.birdId || mate.birdId === "crow")) {
            queueOverride(mate, "aerial_play", 11 * hold, delay);
            joined++;
          } else if (callType === "share") {
            queueOverride(mate, "share_trade", 10 * hold, delay);
            joined++;
          } else if (callType === "gather" && mate.birdId === caller.birdId) {
            queueOverride(mate, "migrate_stream", 12 * hold, delay);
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
      // The director's own lines are the chatter while they last.
      const quiet = directedBusy();
      let speaker: WildBird | null = null;
      let bestScore = 0;
      for (let i = 0; i < count && i < birds.length && !quiet; i++) {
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
        jIntent[i] = 255; // journal:A — out of the journal while inactive
        jQueuedSince[i] = -1; // journal:S
        if (bird.site) releaseSlot(bird, JC_DENSITY);
        bird.landPhase = LAND_NONE;
        bird.perched = false;
        if (bird.heroMode !== HERO_NONE) releaseHero(bird);
        if (bird.reaction !== REACT_NONE) endReaction(bird, 0);
        bird.pendingBark = null;
        bird.group.visible = false;
        continue;
      }

      const ecology = SPECIES_ECOLOGY[bird.birdId];
      const spec = birdById(bird.birdId);
      const dir = activeDirective.directives[bird.birdId];

      // The species' director behaviour reaches each bird after its own seeded delay (a changed
      // directive staggers over ~1.5–11.5 s; an unchanged one changes nothing).
      const dirBehavior = dir?.behavior ?? ecology.defaultBehavior;
      if (dirBehavior !== bird.followBehavior) {
        if (bird.followDelay < 0) {
          const u = seededUnit(bird.seed * 7.31 + directiveSerial * 0.618);
          bird.followDelay = directiveFast ? 0.2 + u * 1.5 : FOLLOW_DELAY_MIN + u * FOLLOW_DELAY_SPREAD;
          // journal:S
          jc.adoptN++;
          jc.adoptSum += bird.followDelay;
          if (bird.followDelay > jc.adoptMax) jc.adoptMax = bird.followDelay;
        } else {
          bird.followDelay -= dt;
          if (bird.followDelay <= 0) {
            bird.followBehavior = dirBehavior;
            bird.followDelay = -1;
          }
        }
      } else {
        bird.followDelay = -1;
      }
      // Dusk and dawn: every bird turns in (and wakes) in its own time, on the same day/night
      // signal as the night ground-forage gate. Nothing it carries goes to bed with it.
      const wantSleep = ambienceNight;
      if (wantSleep !== bird.sleeping) {
        if (bird.sleepDelay < 0) {
          bird.sleepDelay = SLEEP_DELAY_MIN + seededUnit(bird.seed * 9.17 + (wantSleep ? 0.5 : 1.5)) * SLEEP_DELAY_SPREAD;
        } else {
          bird.sleepDelay -= dt;
          if (bird.sleepDelay <= 0) {
            bird.sleeping = wantSleep;
            bird.sleepDelay = -1;
            // (A twig already on its way to a nest rim is delivered first.)
            if (wantSleep && bird.sitePurpose !== PURPOSE_NEST) {
              if (bird.twigRunLeft > 0) {
                bird.twigRunLeft = 0;
                jc.twigRunDusk++; // journal:B — the twig goes to bed undelivered
                jRunEnd[i] = JF_DUSK; // journal:B
              }
              bird.carrying = null;
            }
            jc.sleepTurns++; // journal:S
          }
        }
      } else {
        bird.sleepDelay = -1;
      }
      // A twig run, pick-up to rim: it ends with the twig (on a rim, or by the remote path once it may),
      // a hero call, a startle, or after TWIG_RUN_SECONDS of flight.
      if (bird.twigRunLeft > 0) {
        const ended = bird.carrying !== "twigs" ? 1 : bird.heroMode !== HERO_NONE ? 2 : bird.startleTimer > 0 ? 3 : 0;
        // Only flying to the nest (or queueing) counts: not a sit, nor the approach to a claimed slot.
        if (ended === 0 && bird.site === null) bird.twigRunLeft -= dt;
        if (ended !== 0 || bird.twigRunLeft <= 0) {
          bird.twigRunLeft = 0;
          // journal:B
          jRunEnd[i] = ended === 1 ? 0 : ended === 2 ? JF_HERO : ended === 3 ? JF_STARTLED : JF_TIMED_OUT;
          if (ended === 1) jc.twigRunDelivered++;
          else if (ended === 2) jc.twigRunHero++;
          else if (ended === 3) jc.twigRunStartled++;
          else {
            jc.twigRunTimedOut++;
            if (bird.nestWait >= 0) jc.rimWaitGaveUp++;
          }
        }
      }
      const twigRun = bird.twigRunLeft > 0;
      // Queueing at a full rim ends with a slot, or with the run.
      if (bird.nestWait >= 0) {
        if (!twigRun || bird.site !== null) {
          // journal:B
          jc.rimWaitEnds++;
          jc.rimWaitSum += bird.nestWait;
          if (bird.nestWait > jc.rimWaitMax) jc.rimWaitMax = bird.nestWait;
          bird.nestWait = -1;
        } else {
          bird.nestWait += dt;
        }
      }
      // A group plan or call this bird has heard takes hold after its own moment — after a twig on its
      // way to a nest is delivered (a reply to the hero's own ask does not wait).
      if (bird.planBehavior !== null) {
        bird.planDelay -= dt;
        if (bird.planDelay <= 0 && twigRun && !bird.planFromHero) {
          journalTwigDefer(bird, JS_OVERRIDE); // journal:B
        } else if (bird.planDelay <= 0) {
          if (bird.heroMode === HERO_NONE) {
            bird.overrideBehavior = bird.planBehavior;
            bird.overrideTimer = bird.planSeconds;
          }
          bird.planBehavior = null;
        }
      }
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
          // A tag-along whose own rest falls due peels off to take it.
          || (bird.reaction === REACT_TAG && bird.loafTimer <= 0)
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

      let baseBehavior: BirdBehavior = bird.overrideBehavior ?? bird.followBehavior;
      // A director's mass roost reaches everyone but the wakeful one or two.
      if (baseBehavior === "roost_perch" && bird.overrideBehavior === null && !bird.roostEligible) {
        baseBehavior = ecology.defaultBehavior;
      }
      // Night: everyone roosts (the director itself only turns the small birds in); a director or
      // override behaviour waits for dawn (an override that runs out first is simply dropped).
      if (bird.sleeping) baseBehavior = "roost_perch";
      // Low energy gently nudges free-will birds to eat or soar/roost naturally (never a hero call).
      const wantedBehavior: BirdBehavior = !heroLocked && bird.energy < 24 ? "roost_perch" : baseBehavior;
      bird.intent = wantedBehavior;
      // A visit is a commitment: while approaching or standing, the intention it was made with is
      // held; a different live intention waits (is queued) until the visit ends. Hero calls and
      // reactions are not held (they lift the bird off when they start).
      const visiting = bird.site !== null
        && (bird.landPhase === LAND_APPROACH || bird.landPhase === LAND_FINAL || bird.landPhase === LAND_LANDED);
      // Bedtime ends a visit to the ground on the way in (nobody lands to feed at night); a ground
      // visit already under way ends in the landed branch below.
      const nightGround = bird.sleeping && bird.site !== null && bird.site.kind === SITE_GROUND;
      const held = visiting && !heroLocked && bird.reaction === REACT_NONE
        && !(nightGround && bird.landPhase === LAND_APPROACH);
      // A twig run holds gather_twigs as a visit holds its intention: a new director behaviour, an override
      // starting or running out, low energy or bedtime waits until the twig is on a rim (only a hero call,
      // a startle or the run's time limit ends it; see above).
      const twigHeld = !held && twigRun && bird.reaction === REACT_NONE;
      if (twigHeld && wantedBehavior !== "gather_twigs") {
        journalTwigDefer(bird, bird.energy < 24 ? JS_LOW_ENERGY : bird.sleeping ? JS_NIGHT
          : bird.overrideBehavior !== null ? JS_OVERRIDE : JS_DIRECTOR); // journal:B
      }
      const intention: BirdBehavior = held ? bird.visitBehavior : twigHeld ? "gather_twigs" : wantedBehavior;
      // journal:S — the queue: since when the live intention has differed from the held one.
      if (held && wantedBehavior !== bird.visitBehavior) {
        if (jQueuedSince[i] < 0) {
          jQueuedSince[i] = flockTime;
          jc.qN++;
        }
      } else if (jQueuedSince[i] >= 0) {
        const wait = flockTime - jQueuedSince[i];
        if (held) jc.qLapsed++;
        else jc.qApplied++;
        jc.qWaitSum += wait;
        if (wait > jc.qWaitMax) jc.qWaitMax = wait;
        jQueuedSince[i] = -1;
      }
      // With no roost in reach (water, parks), ride a thermal to recharge before searching again.
      if (bird.thermalRest > 0) bird.thermalRest = Math.max(0, bird.thermalRest - dt);
      // The bird's own behaviour, before a hero call or a reaction relabels it.
      const ownBehavior: BirdBehavior = intention === "roost_perch" && bird.thermalRest > 0
        ? "soar_thermal"
        : intention;
      let behavior: BirdBehavior = ownBehavior;
      if (heroLocked) {
        behavior = heroMode === HERO_ROOST && bird.thermalRest > 0 ? "soar_thermal" : HERO_MODE_BEHAVIOR[heroMode];
      } else if (bird.reaction !== REACT_NONE) {
        behavior = REACTION_BEHAVIOR[bird.reaction];
      }
      bird.activeBehavior = behavior;
      // journal:A — the intention before the thermal-rest swap, and who set it.
      journalIntent(
        bird,
        heroLocked ? HERO_MODE_BEHAVIOR[heroMode] : bird.reaction !== REACT_NONE ? REACTION_BEHAVIOR[bird.reaction] : intention,
        heroLocked,
        baseBehavior,
        dir ? bird.followBehavior : undefined,
        held || twigHeld,
      );

      const dxPlayer = bird.position.x - playerPos.x;
      const dzPlayer = bird.position.z - playerPos.z;
      const flatDistToPlayer = Math.hypot(dxPlayer, dzPlayer);
      const distToPlayer = bird.position.distanceTo(playerPos);
      const aheadDot = dxPlayer * fwdX + dzPlayer * fwdZ;

      // A twig carrier flying in to its nest (no rim slot yet: it claims one within NEST_CLAIM_RANGE).
      const flyNest = twigFlyInNest(bird, behavior);
      // journal:B — a fly-in starts, then ends at claim range or short of it (and why).
      if (flyNest !== null) {
        if ((jFlyIn[i] & 1) === 0) {
          jFlyIn[i] = 1;
          jFlyInT0[i] = flockTime;
          jc.flyIns++;
          jc.flyInStartDistSum += Math.hypot(flyNest.position.x - bird.position.x, flyNest.position.z - bird.position.z);
        }
        jc.flyInSec += dt;
      } else if (jFlyIn[i] & 1) {
        jFlyIn[i] = 0;
        if (bird.site !== null && bird.sitePurpose === PURPOSE_NEST) {
          const took = flockTime - jFlyInT0[i];
          jc.flyInReached++;
          jc.flyInReachSum += took;
          if (took > jc.flyInReachMax) jc.flyInReachMax = took;
        } else {
          jFlyInLost[
            bird.twigRunLeft <= 0 ? jRunEnd[i]
              : bird.reaction !== REACT_NONE ? JF_REACTION
              : bird.site !== null ? JF_ELSEWHERE
              : bird.carrying === "twigs" && !nestForBird(bird) ? JF_OUT_OF_REACH
              : 0
          ]++;
        }
      }

      // Birds answering the hero or reacting to it are never teleported, unless absurdly far;
      // racers never are (the race timeout bounds them).
      const anchored = heroLocked || bird.reaction !== REACT_NONE;
      const tooFar = anchored
        ? heroMode !== HERO_RACE && flatDistToPlayer > 1500
        : flatDistToPlayer > 820 || (aheadDot < -360 && flatDistToPlayer > 460);
      if (tooFar) {
        // A bird on a surface, landing or lifting off finishes its visit where it is: it is only
        // retired once beyond sight and out of frame. A flying bird is never removed (nor, in
        // placeBirdAhead, placed) inside the camera's view closer than POP_GUARD_DIST.
        const lp = bird.landPhase;
        // A twig fly-in is held like a landing approach (it used to be one: the slot was claimed from
        // 650 m out); recycled ahead, it would lose its nest and deliver by the remote path instead.
        const committedVisit = lp === LAND_TAKEOFF || flyNest !== null
          || (bird.site !== null && (lp === LAND_APPROACH || lp === LAND_FINAL || lp === LAND_LANDED));
        const camD = bird.position.distanceTo(cameraPos);
        const inView = inCameraView(bird.position.x, bird.position.y, bird.position.z, 1.05);
        let recycle = false;
        if (committedVisit) {
          if (lp !== LAND_TAKEOFF && camD > SETTLED_RETIRE_DIST && !inView) {
            recycle = true;
            // journal:D/B
            if (flyNest === null) jc.retiredSettled++;
            else {
              jFlyIn[i] = 0;
              jFlyInLost[JF_RETIRED]++;
            }
          } else if (flyNest !== null) {
            // journal:B — once per fly-in (not refusedCommitted, which counts landing visits).
            if ((jFlyIn[i] & 2) === 0) {
              jFlyIn[i] |= 2;
              jc.flyInKept++;
            }
          } else if (jRecycleHold[i] !== 1) {
            jRecycleHold[i] = 1;
            jc.recycleRefused++; // journal:D
          }
        } else if (inView && camD < POP_GUARD_DIST) {
          if (jRecycleHold[i] !== 2) {
            jRecycleHold[i] = 2;
            jc.recycleDeferred++; // journal:D
          }
        } else {
          recycle = true;
        }
        if (recycle) {
          jRecycleHold[i] = 0;
          if (heroLocked) releaseHero(bird);
          endReaction(bird, 0);
          placeBirdAhead(bird, playerPos, playerYaw, false);
          trySeedSettled(bird, playerPos, playerYaw);
        }
      } else {
        jRecycleHold[i] = 0;
      }

      if (bird.perchCooldown > 0) bird.perchCooldown = Math.max(0, bird.perchCooldown - dt);
      if (bird.startleTimer > 0) bird.startleTimer = Math.max(0, bird.startleTimer - dt);
      if (bird.landCooldown > 0) bird.landCooldown -= dt;
      if (bird.searchCooldown > 0) bird.searchCooldown -= dt;
      // The flying bout runs down (slower under flight-heavy behaviours: the bird's own, not a hero
      // call's or a reaction's label); when it runs out the bird decides what kind of rest it wants.
      // A twig fly-in is part of the nest visit, like a landing approach: the bout waits for it.
      if (bird.loafTimer > 0 && bird.landPhase === LAND_NONE && flyNest === null) {
        const stretch = ownBehavior === ecology.defaultBehavior
          ? 1
          : Math.min(FLIGHT_FACTOR[ownBehavior] ?? 1, FLIGHT_FACTOR_CAP[bird.birdId]?.[ownBehavior] ?? Infinity);
        bird.loafTimer -= dt / stretch;
        if (bird.loafTimer <= 0) {
          bird.restKind = rollRestKind(bird, ownBehavior);
          if (bird.fullBout) jRestDue[jSp[i] * 2 + (bird.restKind === PURPOSE_FORAGE ? 0 : 1)]++; // journal:S
        }
      }

      // Economic ticks: foraging, gathering twigs, building nests, collecting shinies, trading.
      // Where there is ground to land on, finds happen down there (a forager on its way down waits
      // for the landing, and twigs are delivered at the nest rim); elsewhere, in the air as before.
      const groundFind = bird.sitePurpose === PURPOSE_FORAGE && bird.landPhase === LAND_LANDED;
      const findWaits = bird.site !== null && !groundFind
        && (bird.sitePurpose === PURPOSE_FORAGE || bird.sitePurpose === PURPOSE_NEST);
      // A feeding visit feeds whatever the bird had in mind when it came down.
      const findBehavior: BirdBehavior = groundFind
        && behavior !== "forage_food" && behavior !== "skim_water" && behavior !== "gather_twigs" && behavior !== "collect_shinies"
        ? "forage_food"
        : behavior;
      // A visit's minimum stands even after the find it came for.
      const stayFor = groundFind ? Math.max(0, bird.dwellMin - bird.landedFor) : 0;
      bird.actionTimer -= dt;
      // No finds (and nothing carried) at night.
      if (bird.actionTimer <= 0 && (!bird.perched || groundFind) && !findWaits && !ambienceNight) {
        bird.actionTimer = groundFind
          ? 4 + seededUnit(bird.seed + sceneTime) * 4
          : 7 + seededUnit(bird.seed + sceneTime) * 6;
        if (groundFind) bird.peckT = 0;
        if (groundFind && findBehavior === "gather_twigs" && bird.carrying === "twigs") {
          // Holding its twig until the visit ends (then it flies it to a nest).
        } else if (findBehavior === "forage_food" || findBehavior === "skim_water") {
          flockBag.food = Math.min(99, flockBag.food + 1);
          bird.energy = Math.min(100, bird.energy + 18);
          bird.carrying = "food";
          if (heroSees(bird, distToPlayer)) recordSceneEvent("found_food", bird, 30);
          if (Math.random() < 0.25 && !directedBusy()) tryBark(bird, "found_food");
        } else if (findBehavior === "gather_twigs") {
          if (bird.carrying === "twigs") {
            // A twig is delivered on a rim: while its run lasts and an anchored nest is in reach, the bird
            // is flying there or queueing at it. Only with none in reach, or once the run has timed out,
            // the old remote delivery.
            const reachNest = nestForBird(bird);
            if (bird.twigRunLeft <= 0 || !reachNest) {
              const remoteNest = nearestNest(bird.position.x, bird.position.z);
              // journal:B
              jc.twigRemote++;
              if (!reachNest) jc.twigRemoteNoNest++;
              if (bird.twigRunLeft <= 0) {
                jc.twigRemoteRunOver++;
                if (reachNest) jc.twigRemoteRunOverInReach++;
              }
              journalNest(remoteNest, JN_REMOTE);
              deliverTwig(remoteNest, bird);
            }
          } else {
            bird.carrying = "twigs";
            // The run to a nest starts here (its intention is held until the twig is on a rim).
            bird.twigRunLeft = TWIG_RUN_SECONDS;
            jTwigMask[i] = 0; // journal:B
            jc.twigRuns++; // journal:B
            // Picked up: it feeds on a while (FIND_STAY_SHARE of what was left of its visit), then flies
            // it to the nest. (Leaving at once put every finder at its minimum: the lawn emptied together.)
            if (groundFind) bird.landTimer = Math.max(stayFor, bird.landTimer * FIND_STAY_SHARE);
            if (heroSees(bird, distToPlayer)) recordSceneEvent("found_twigs", bird, 30);
            if (Math.random() < 0.25 && !directedBusy()) tryBark(bird, "found_twigs");
          }
        } else if (findBehavior === "collect_shinies") {
          flockBag.shinies = Math.min(99, flockBag.shinies + 1);
          // A shiny is not taken anywhere (only traded on), so unlike a twig it does not cut the visit short:
          // crows feed on through their whole visit.
          bird.carrying = "shinies";
          if (heroSees(bird, distToPlayer)) recordSceneEvent("found_shinies", bird, 30);
          if (Math.random() < 0.25 && !directedBusy()) tryBark(bird, "found_shinies");
        } else if (findBehavior === "share_trade" && bird.carrying) {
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

      // Moment-to-moment reactions to the hero, for free birds only (not one whose rest is due, or
      // that is on its way to a site: that rest comes first). A twig carrier delivers first; a bird whose
      // rest is near (less of its bout left than the longest reaction) lets the moment go, so no
      // reaction keeps a due rest waiting.
      if (
        !heroLocked && bird.landPhase === LAND_NONE && bird.site === null && bird.loafTimer > 0
        && bird.reaction === REACT_NONE && bird.reactionCooldown <= 0 && bird.startleTimer <= 0 && !bird.sleeping
      ) {
        const curiousCrow = bird.birdId === "crow" || bird.birdId === "tiya";
        const bold = bird.personality === "cheeky" || bird.personality === "showoff";
        // Where a reaction would start: held instead for a twig run or a near rest (holdReaction).
        const hold = twigRun || bird.loafTimer < REACTION_REST_MARGIN;
        if (playerSpecies === "chil" && bird.birdId === "crow" && flatDistToPlayer < 200 && !resting && mobBudget > 0) {
          // Hero is a kite: crows mob it playfully instead of fleeing.
          if (hold) {
            holdReaction(bird, twigRun);
          } else {
            bird.reaction = REACT_MOB;
            bird.reactionTimer = 8 + Math.random() * 4;
            bird.reactionX = Math.atan2(dzPlayer, dxPlayer);
            mobBudget--;
            barkSoon(bird, "kiteHero", false, !mobFed && mobCount === 0, 6);
            mobFed = true;
          }
        } else if (playerFastPass && curiousCrow && distToPlayer < 110 && (distToPlayer > 30 || bold)) {
          // Dive-along / race-along: parakeets and crows chase alongside a boosting, diving hero.
          const chance = bold ? 0.8 : bird.personality === "shy" ? 0.1 : 0.45;
          if (Math.random() < chance) {
            if (hold) {
              holdReaction(bird, twigRun);
            } else {
              bird.reaction = REACT_CHASE;
              bird.reactionTimer = 5 + Math.random() * 2.5;
              if (Math.random() < 0.4) barkSoon(bird, "chase", false, false, 4);
            }
          } else {
            bird.reactionCooldown = 8;
          }
        } else if (heroSteady && CURIOUS_SPECIES.has(bird.birdId) && flatDistToPlayer < 120 && Math.abs(bird.position.y - playerPos.y) < 60) {
          // Tag-along: a curious bird joins as a loose wingman after a couple of steady seconds nearby.
          bird.nearHeroTime += dt;
          if (bird.nearHeroTime > 2 && tagBudget > 0) {
            bird.nearHeroTime = 0;
            if (seededUnit(bird.seed * 13.7 + Math.floor(sceneTime)) < PERSONALITY_TAG_CHANCE[bird.personality]) {
              if (hold) {
                holdReaction(bird, twigRun);
              } else {
                bird.reaction = REACT_TAG;
                bird.reactionTimer = 10 + Math.random() * 10;
                tagBudget--;
                barkSoon(bird, "tagAlong", false, true, 8);
              }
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
      // A sleeping bird is only flushed by a much closer, lower pass.
      const flushDist = bird.sleeping ? SLEEP_FLUSH_DIST : 70;
      const flushAbove = bird.sleeping ? SLEEP_FLUSH_ABOVE : 40;
      const startleDist = bird.sleeping && bird.perched ? SLEEP_STARTLE_DIST : 48;
      if (bird.perched && !heroLocked && playerFastPass && flushCooldown <= 0
        && flatDistToPlayer < flushDist && playerPos.y < bird.position.y + flushAbove) {
        flushGroup(bird, count, playerPos);
      } else if (!startleImmune && distToPlayer < startleDist && playerFastPass && bird.startleTimer <= 0 && bird.birdId !== "chil") {
        bird.startleTimer = 4.2;
        recordSceneEvent("hero_buzzed_birds", bird);
        if (bird.reaction !== REACT_NONE) endReaction(bird);
        if (bird.landPhase === LAND_LANDED) {
          if (bird.takeoffDelay <= 0) jDepCause[i] = JC_STARTLE; // journal:D
          if (bird.takeoffDelay <= 0) bird.takeoffDelay = 0.02 + Math.random() * 0.25;
          // A woken sleeper resettles soon (nearby, see seekSite) rather than flying all night.
          bird.perchCooldown = Math.max(bird.perchCooldown, bird.sleeping ? 6 : 14);
        } else if (bird.landPhase === LAND_FINAL) {
          takeOff(bird, 14, playerPos.x, playerPos.z, JC_STARTLE);
        } else if (bird.landPhase === LAND_APPROACH) {
          // A held approach is only broken by a disturbance like this one.
          releaseSlot(bird, JC_STARTLE);
          bird.perchCooldown = Math.max(bird.perchCooldown, 8);
        } else if (distToPlayer < 30 && (bird.personality === "grumpy" || Math.random() < 0.35)) {
          tryBark(bird, "buzzed", false, bird.personality === "grumpy");
        }
      }

      // ---- Surfaces: land, stand, lift off -------------------------------------------------
      // A held visit keeps the purpose it was made for (its live purpose is only the queue).
      const purpose = held && bird.site !== null ? bird.sitePurpose : landingPurpose(bird, behavior);
      jPurpose[i] = purpose; // journal:B
      if (bird.site && bird.landPhase !== LAND_LANDED && purpose !== bird.sitePurpose) {
        // Only an unheld landing (a hero-locked bird) can change plans on the way down.
        journalPlans(bird.sitePurpose, purpose); // journal:B
        // Plans changed on the way down: abort (a flap-up if already in the final metres).
        if (bird.landPhase === LAND_FINAL) takeOff(bird, 3, Number.NaN, Number.NaN, JC_PLANS);
        else releaseSlot(bird, JC_PLANS);
      }
      if (bird.landPhase === LAND_LANDED) {
        const site = bird.site;
        if (!site) {
          takeOff(bird, 4, Number.NaN, Number.NaN, JC_NO_SITE);
        } else if (bird.takeoffDelay > 0) {
          bird.takeoffDelay -= dt;
          if (bird.takeoffDelay <= 0) {
            // takeOff() starts the next flying bout (a full one after a rest that ran its course).
            const awayFromHero = bird.startleTimer > 0 || flatDistToPlayer < 90;
            takeOff(bird, bird.startleTimer > 0 && !bird.sleeping ? 14 : 6, awayFromHero ? playerPos.x : Number.NaN, playerPos.z, jDepCause[i]);
          }
        } else if (heroMode !== HERO_ROOST) {
          const onGround = site.kind === SITE_GROUND;
          if (!resting && onGround && flatDistToPlayer < 32 && playerPos.y < bird.position.y + 20) {
            // A big bird coming in low over the lawn: the whole party goes up together.
            if (flushCooldown <= 0) flushGroup(bird, count, playerPos);
            else departSite(site, 0, 0.45, JC_HERO_LAWN);
          } else if (!resting && !onGround && distToPlayer < (bird.sleeping ? SLEEP_CLOSE_DIST : 20)) {
            // Too close for comfort (a perched hero never shoos its neighbours).
            bird.takeoffDelay = 0.05 + Math.random() * 0.3;
            jDepCause[i] = JC_HERO_CLOSE; // journal:D
          } else if (bird.sleeping && onGround) {
            // Dusk: a feeding party breaks up, each in its own moment, and goes to roost.
            bird.takeoffDelay = 0.3 + seededUnit(bird.seed * 4.1 + flockTime) * 5;
            jDepCause[i] = JC_VISIT_DONE; // journal:D
          } else if (bird.sitePurpose === PURPOSE_ROOST) {
            // A roost lasts until the bird no longer wants to roost (dawn, the director moved on,
            // energy back), and at least its minimum; each leaves in its own moment.
            if (wantedBehavior !== "roost_perch" && bird.landedFor >= bird.dwellMin) {
              bird.takeoffDelay = 0.3 + seededUnit(bird.seed * 3.3 + flockTime) * 4;
              jDepCause[i] = JC_VISIT_DONE; // journal:D
            }
          } else if (
            wantedBehavior === "roost_perch" && bird.sitePurpose === PURPOSE_LOAF && !onGround && site.kind !== SITE_NEST
          ) {
            // A daytime sit becomes the night's roost: the queued change applied in place.
            bird.sitePurpose = PURPOSE_ROOST;
            bird.visitBehavior = "roost_perch";
            bird.landTimer = 0;
            bird.dwellMin = Math.max(bird.dwellMin, bird.landedFor + ROOST_MIN_DWELL * 0.5);
            jc.roostUpgrades++; // journal:S
          } else if (bird.landTimer > 0) {
            bird.landTimer -= dt;
            if (bird.landTimer <= 0) {
              if (bird.sitePurpose === PURPOSE_NEST && site.nest) {
                // journal:B
                jc.twigRim++;
                journalNest(site.nest, JN_RIM);
                deliverTwig(site.nest, bird);
              }
              // Foraging done: the party moves on together — those that have sat their own minimum.
              if (bird.sitePurpose === PURPOSE_FORAGE && onGround) departSite(site, 0, 1.2, JC_PARTY, true);
              if (bird.takeoffDelay <= 0) bird.takeoffDelay = 0.05;
              jDepCause[i] = JC_VISIT_DONE; // journal:D — its own visit ended; the rest of the party is party_moves_on
            }
          }
        }
        if (bird.landPhase === LAND_LANDED) {
          poseStanding(bird, dt, sceneTime, reducedMotion, cameraPos);
          continue;
        }
      }
      if (bird.landPhase === LAND_FINAL) {
        flyFinal(bird, spec, dt, cameraPos);
        // flyFinal may have touched down, aborted to a take-off, or lost its site.
        if ((bird.landPhase as number) !== LAND_NONE) continue;
      }
      if (bird.landPhase === LAND_TAKEOFF) {
        flyTakeoff(bird, spec, dt, cameraPos);
        continue;
      }
      // The kind of rest was rolled when the bout ran out (rollRestKind), so no per-search roll here.
      if (purpose !== PURPOSE_NONE && !bird.site && bird.landPhase === LAND_NONE && bird.searchCooldown <= 0) {
        seekSite(bird, purpose, playerPos, resting, count);
      }

      const layered = heroLocked || bird.reaction !== REACT_NONE;
      // Still flying in to its nest (no slot claimed this frame, nothing new steering it): straight there,
      // not drawn toward the hero or after its kin.
      const flyingIn = flyNest !== null && bird.site === null && !layered && bird.startleTimer <= 0;

      // Natural Boids separation, alignment, cohesion.
      sep.set(0, 0, 0);
      align.set(0, 0, 0);
      coh.set(0, 0, 0);
      let sameCount = 0;
      let sepCount = 0;
      const party = PARTY[bird.birdId];
      // The nearest flying mate within KIN_RANGE (for a party species with none within 95 m).
      let kin: WildBird | null = null;
      let kinD2 = party.kin > 0 ? KIN_RANGE * KIN_RANGE : 0;

      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const other = birds[j];
        if (other.landPhase === LAND_LANDED || other.landPhase === LAND_FINAL) continue;
        // Formation slots are only ~5 m apart: let the slots, not separation, space the V.
        if (heroMode === HERO_GATHER && other.heroMode === HERO_GATHER) continue;
        const dx = bird.position.x - other.position.x;
        const dy = bird.position.y - other.position.y;
        const dz = bird.position.z - other.position.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        const same = other.birdId === bird.birdId;
        if (same && d2 < kinD2 && d2 > 0.001) {
          kinD2 = d2;
          kin = other;
        }
        if (d2 > 14_400 || d2 < 0.001) continue;
        const d = Math.sqrt(d2);
        // A party keeps closer to its own kind than to other birds.
        const sepR = same ? party.sep : 16;
        if (d < sepR) {
          const push = (sepR - d) / sepR;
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
        steer.addScaledVector(coh, 0.14 * (dir?.cohesion ?? 0.9) * party.cohesion);
      } else if (kin && !layered && bird.site === null && bird.startleTimer <= 0 && !flyingIn) {
        // No mate within 95 m: a party bird heads for the nearest flying one of its kind.
        const kd = Math.sqrt(kinD2);
        steer.x += ((kin.position.x - bird.position.x) / kd) * KIN_PULL * party.kin;
        steer.z += ((kin.position.z - bird.position.z) / kd) * KIN_PULL * party.kin;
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
      /** Approaching a slot: keep only a couple of metres over roofs (the destination's included). */
      let approachFloor = false;
      /** The approach floor, set in the approach branch (see there). */
      let approachFloorY = 0;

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
      } else if (bird.site && bird.landPhase === LAND_APPROACH) {
        // Flying to a slot on a roof, a lawn, a tree or a nest rim; the last metres are flown in.
        // Height is lost on the way in along a shallow glide path; a bird still well above it near
        // the slot circles down round it first (kites from a soar, anyone joining a site below).
        const site = bird.site;
        const k = bird.siteSlot;
        const toX = site.slotX[k] - bird.position.x;
        const toZ = site.slotZ[k] - bird.position.z;
        const hd = Math.hypot(toX, toZ);
        const slotTop = site.slotY[k] + bird.footOffset;
        const glideAlt = slotTop + Math.max(GLIDE_MIN, hd * GLIDE_SLOPE);
        const excess = bird.position.y - glideAlt;
        // The approach floor: what is under it, 28 m ahead along its heading, and along the line to
        // the slot (up to APPROACH_LINE_SLOT_GAP short of it), each top + APPROACH_ROOF_CLEARANCE.
        approachFloorY = Math.max(
          approachClearance(grid, bird.position.x, bird.position.z),
          approachClearance(grid, bird.position.x - Math.sin(bird.yaw) * 28, bird.position.z - Math.cos(bird.yaw) * 28),
        );
        if (hd > 1e-4) {
          for (const d of APPROACH_LINE_SAMPLES) {
            if (d > hd - APPROACH_LINE_SLOT_GAP) break;
            approachFloorY = Math.max(approachFloorY, approachClearance(grid, bird.position.x + (toX / hd) * d, bird.position.z + (toZ / hd) * d));
          }
        }
        // Held up by that floor (a building between it and the slot, a landmark whose perch sits
        // below its top) and already down near it: circling would not bring it lower, so it hands
        // over and the final metres fly it over, then down. (Well above the floor, it still circles
        // down first.) The same value gates the spiral below, so the two never disagree.
        const floorHeld = approachFloorY > glideAlt + FINAL_EXCESS - 1 && bird.position.y < approachFloorY + 3;
        bird.phaseTime += dt;
        approachFloor = true;
        if (hd > 900 || bird.phaseTime > APPROACH_LIMIT) {
          releaseSlot(bird, hd > 900 ? JC_APPROACH_FAR : JC_APPROACH_TIMEOUT);
          bird.searchCooldown = 3;
        } else if (hd < FINAL_RANGE && (excess < FINAL_EXCESS || floorHeld)) {
          bird.landPhase = LAND_FINAL;
          bird.phaseTime = 0;
          // The final metres get time in proportion to what is left to fly (was a flat 12 s).
          bird.finalBudget = Math.max(12, 6 + hd * 0.3 + Math.abs(bird.position.y - slotTop) * 0.5);
          bird.finalClimb = 0;
          journalFinalStart(bird); // journal:B
        }
        if (excess > SPIRAL_EXCESS && hd < SPIRAL_RADIUS * 2.4 && !floorHeld) {
          // Circle the slot at SPIRAL_RADIUS, aiming a little ahead round the ring, sinking to the
          // height the glide path has there.
          const side = bird.wingSide;
          const a = Math.atan2(-toZ, -toX) + side * 0.65;
          const gx = site.slotX[k] + Math.cos(a) * SPIRAL_RADIUS;
          const gz = site.slotZ[k] + Math.sin(a) * SPIRAL_RADIUS;
          steer.x += (gx - bird.position.x) * 0.7;
          steer.z += (gz - bird.position.z) * 0.7;
          targetAlt = slotTop + SPIRAL_RADIUS * GLIDE_SLOPE;
          targetSpeed = Math.max(14, speedMin);
          maxTurnRate = 1.8;
          jc.spiralSec += dt; // journal:S
        } else {
          steer.x += toX * 0.45;
          steer.z += toZ * 0.45;
          targetAlt = glideAlt;
          targetSpeed = clamp(hd * 0.6, 14, Math.max(speedMin, heroMode === HERO_ROOST ? 30 : speedMax));
        }
        if (heroMode === HERO_ROOST) closePush = false;
      } else if (effectiveBehavior === "roost_perch") {
        // Waiting on a roost search: drift in slow circles.
        bird.orbitAngle += dt * 0.3;
        steer.x += Math.cos(bird.orbitAngle) * 12;
        steer.z += Math.sin(bird.orbitAngle) * 12;
        targetSpeed = speedMin;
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
        // A twig goes to the anchored nest the bird will land on (the one seekSite claims on, once
        // within NEST_CLAIM_RANGE); with none in reach, toward the nest nearest the hero as before.
        const landNest = bird.carrying === "twigs" ? nestForBird(bird) : null;
        const nest = landNest ?? nearestNest(playerPos.x, playerPos.z);
        const distNest = Math.hypot(nest.position.x - bird.position.x, nest.position.z - bird.position.z);
        if (landNest && bird.nestWait >= 0 && distNest < NEST_CLAIM_RANGE + 60) {
          // Queueing at a full rim: circle the nest a little above it until a slot comes free.
          const r = NEST_HOLD_RADIUS[0] + seededUnit(bird.seed * 2.71) * (NEST_HOLD_RADIUS[1] - NEST_HOLD_RADIUS[0]);
          bird.orbitAngle += dt * bird.wingSide * (Math.max(bird.speed, speedMin) / r);
          const gx = nest.position.x + Math.cos(bird.orbitAngle) * r;
          const gz = nest.position.z + Math.sin(bird.orbitAngle) * r;
          steer.x += (gx - bird.position.x) * 0.35;
          steer.z += (gz - bird.position.z) * 0.35;
          targetAlt = clamp(nest.position.y + 12, 26, 160);
          targetSpeed = speedMin * 1.05;
        } else if (bird.carrying === "twigs" && distNest < 650) {
          steer.x += (nest.position.x - bird.position.x) * 0.32;
          steer.z += (nest.position.z - bird.position.z) * 0.32;
          targetAlt = clamp(nest.position.y + 12, 26, 160);
          // Flying in at full speed, as a landing approach from this far out does.
          if (flyingIn) targetSpeed = speedMax;
        } else {
          bird.orbitAngle += dt * 0.38;
          // A party (mynas) circles one anchor together.
          const ang = partyPhase(bird, sceneTime, 0.38, 0);
          const gx = playerPos.x + fwdX * 95 + Math.cos(ang) * 160;
          const gz = playerPos.z + fwdZ * 95 + Math.sin(ang) * 160;
          steer.x += (gx - bird.position.x) * 0.25;
          steer.z += (gz - bird.position.z) * 0.25;
          targetAlt = clamp(46 + Math.sin(ang * 2) * 14, 24, 120);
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
        // A kingfisher holding a canal is over its water near the canal's line (only a kingfisher holds one).
        // (The altitude floor below still reads openWater: over a canal it is the rooftop floor, as
        // buildings stand a few metres from the ribbon.)
        const onCanal = bird.canalRun >= 0;
        const overLake = onCanal ? overHeldCanal(bird) : openWater(bird.position.x, bird.position.z);
        bird.orbitAngle += dt * 0.38;
        // A kingfisher finds the nearest open water (else canal) in reach and keeps to it (see seekWater).
        if (bird.birdId === "machhranga") seekWater(bird, overLake, playerPos, fwdX, fwdZ, dt);
        // journal:B
        jWaterState[i] = overLake ? (onCanal ? J_WS_OVER_CANAL : J_WS_OVER)
          : bird.birdId !== "machhranga" ? J_WS_NONE
          : bird.waterSet ? J_WS_TO_WATER
          : bird.waterNone ? J_WS_NONE_IN_RANGE
          : J_WS_SEARCHING;
        if (overLake) {
          targetAlt = clamp(12 + Math.sin(sceneTime * 1.4 + bird.seed * 4) * 5, 8, 24);
          targetSpeed = speedMax * 1.08;
          if (bird.waterSet) {
            // Patrolling: along the water to the next point picked on it.
            const wx = bird.waterX - bird.position.x;
            const wz = bird.waterZ - bird.position.z;
            const wd = Math.max(1, Math.hypot(wx, wz));
            steer.x += (wx / wd) * 26;
            steer.z += (wz / wd) * 26;
          } else {
            steer.x += Math.cos(bird.orbitAngle) * 14;
            steer.z += Math.sin(bird.orbitAngle) * 14;
          }
        } else if (bird.waterSet) {
          // Flying out to its water: straight there, letting down toward skimming height as it nears
          // (the rooftop floor still holds it over what is under and ahead of it).
          const wx = bird.waterX - bird.position.x;
          const wz = bird.waterZ - bird.position.z;
          const wd = Math.max(1, Math.hypot(wx, wz));
          steer.x += (wx / wd) * 30;
          steer.z += (wz / wd) * 30;
          targetAlt = clamp(14 + wd * 0.06, 14, 45);
          targetSpeed = speedMax;
        } else if (
          bird.birdId === "machhranga" && bird.homeSet
          && Math.hypot(bird.homeX - bird.position.x, bird.homeZ - bird.position.z) < 600
        ) {
          // A kingfisher's sortie loops out from its perch by the water and back.
          const goalX = bird.homeX + Math.cos(bird.orbitAngle) * 70;
          const goalZ = bird.homeZ + Math.sin(bird.orbitAngle) * 70;
          steer.x += (goalX - bird.position.x) * 0.3;
          steer.z += (goalZ - bird.position.z) * 0.3;
          targetAlt = clamp(baseAlt * 0.6, 18, 60);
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
        // A party (parakeets, mynas, crows loosely) weaves round one anchor together.
        const ang = partyPhase(bird, sceneTime, 0.32, 0.22);
        const anchorX = playerPos.x + fwdX * 105 + Math.cos(ang + bird.flockId) * 175;
        const anchorZ = playerPos.z + fwdZ * 105 + Math.sin(ang * 1.3 + bird.flockId) * 175;
        steer.x += (anchorX - bird.position.x) * 0.24;
        steer.z += (anchorZ - bird.position.z) * 0.24;
        targetAlt = clamp(THREE.MathUtils.lerp(baseAlt, playerPos.y, 0.3), 28, 300);
      }

      // Undirected cruising keeps to the species' own band (low for robins and mynas, mid for
      // parakeets and crows, high for kites); the rooftop floor below still lifts it over roofs.
      // Not for hero calls, reactions, following or trading with the hero, play the hero called for
      // (a plan or call override), soaring a thermal, skimming (its own heights), a twig run, a
      // startle or a landing. A robin's own aerial play (its default) cruises in the band too.
      if (
        !layered && !approachFloor
        && effectiveBehavior !== "flock_player" && effectiveBehavior !== "share_trade"
        && effectiveBehavior !== "soar_thermal" && effectiveBehavior !== "skim_water"
        && effectiveBehavior !== "scatter_evade"
        && !(effectiveBehavior === "gather_twigs" && bird.carrying === "twigs")
        && !(effectiveBehavior === "aerial_play" && bird.overrideBehavior === "aerial_play")
      ) {
        targetAlt = clamp(targetAlt, ecology.preferredAlt[0], ecology.preferredAlt[1]);
        jCruise[i] = 1; // journal:C
      }

      // Steering only sets the heading, so mates on one heading at one speed never close a gap
      // along it: a party bird flies a little faster when its mates are ahead, slower when they are
      // behind, never past what its own behaviour asked or the species' speed range (±5%).
      if (
        party.kin > 0 && !layered && !approachFloor && !flyingIn
        && effectiveBehavior !== "flock_player" && effectiveBehavior !== "share_trade" && effectiveBehavior !== "scatter_evade"
      ) {
        const hx = -Math.sin(bird.yaw);
        const hz = -Math.cos(bird.yaw);
        const along = sameCount > 0 ? coh.x * hx + coh.z * hz
          : kin ? (kin.position.x - bird.position.x) * hx + (kin.position.z - bird.position.z) * hz
          : 0;
        if (along !== 0) {
          targetSpeed = clamp(
            targetSpeed + clamp(along * KIN_SPEED_GAIN, -KIN_SPEED_MAX, KIN_SPEED_MAX),
            Math.min(targetSpeed, ecology.speedRange[0] * 0.95),
            Math.max(targetSpeed, ecology.speedRange[1] * 1.05),
          );
        }
      }

      // Light separation for layered birds (formation mates already skipped in the boids pass).
      if (layered && sepCount > 0) steer.addScaledVector(sep, 6 / sepCount);

      const affinity = dir?.playerAffinity ?? 0;
      if (
        !layered
        && !approachFloor
        && effectiveBehavior !== "flock_player"
        && effectiveBehavior !== "share_trade"
        && effectiveBehavior !== "scatter_evade"
        && effectiveBehavior !== "roost_perch"
        // A kingfisher with water to go to keeps to it (its water is inside the hero leash anyway).
        && !(effectiveBehavior === "skim_water" && bird.birdId === "machhranga" && bird.waterSet)
        // Nor does a twig carrier flying in to its nest.
        && !flyingIn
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
      let desiredYaw = desiredVel.lengthSq() > 0.25
        ? Math.atan2(-desiredVel.x, -desiredVel.z)
        : bird.yaw;
      // Buildings ahead: climb what it can clear in time, fly round the rest (see avoidObstacles).
      // An approach leaves its slot's own roof and walls to the final metres.
      const avoidSlot = approachFloor && bird.site ? bird.siteSlot : -1;
      avoidObstacles(
        bird, desiredYaw, layered, vertMax, approachFloor ? APPROACH_ROOF_CLEARANCE : 10,
        ecology.speedRange[0] * AVOID_MIN_SPEED_SHARE, dt,
        avoidSlot >= 0 && bird.site ? bird.site.slotX[avoidSlot] : Number.NaN,
        avoidSlot >= 0 && bird.site ? bird.site.slotZ[avoidSlot] : Number.NaN,
      );
      desiredYaw = avoid.yaw;
      if (avoid.urgency > 0) {
        maxTurnRate = Math.max(maxTurnRate, THREE.MathUtils.lerp(maxTurnRate, AVOID_TURN_RATE, avoid.urgency));
        yawGain = Math.max(yawGain, 4);
        speedResponse = Math.max(speedResponse, 2.6 + 3 * avoid.urgency);
      }
      const yawErr = wrapAngle(desiredYaw - bird.yaw);
      const yawDelta = clamp(yawErr * yawGain, -maxTurnRate, maxTurnRate) * dt;
      bird.yaw = wrapAngle(bird.yaw + yawDelta);

      // journal:C/E — per-frame flight readings for the journal pass (writes only).
      jSteered[i] = 1;
      jSpeedClamp[i] = custom && (targetSpeed < minSpeed || targetSpeed > maxSpeed) ? 1 : 0;
      jTurnSat[i] = Math.abs(yawErr * yawGain) > maxTurnRate ? 1 : 0;
      if (custom) targetSpeed = clamp(targetSpeed, minSpeed, maxSpeed);
      // A hit close ahead: slow enough for the turn away to fit (never below AVOID_MIN_SPEED_SHARE of cruise).
      targetSpeed = Math.min(targetSpeed, avoid.speedCap);
      bird.speed = THREE.MathUtils.lerp(bird.speed, targetSpeed, 1 - Math.exp(-speedResponse * dt));

      const lookX = bird.position.x - Math.sin(bird.yaw) * 28;
      const lookZ = bird.position.z - Math.cos(bird.yaw) * 28;
      // An approach glides in low: only what is actually under it, just ahead or on the way to the
      // slot keeps it up, by APPROACH_ROOF_CLEARANCE, so it arrives a few metres over the roof plane, not 10–14 m.
      // (avoid.floor stays out of approachFloorY, which also decides the hand-over to the final metres.)
      // Free flight keeps top + 10 over roofs under it and 28 m ahead, but walls above it beside or
      // ahead are the avoidance's: climbed early when it can clear them in time (avoid.floor), else flown round.
      const minRoofY = approachFloor
        ? Math.max(approachFloorY, avoid.floor)
        : Math.max(
          flightClearance(grid, bird.position.x, bird.position.y, bird.position.z, true),
          flightClearance(grid, lookX, bird.position.y, lookZ, false),
          avoid.floor,
        );
      // Layered flight follows the hero low over roofs: clearance top+6 instead of top+10.
      const roofFloor = relaxRoof ? minRoofY - 4 : minRoofY;
      const safeAlt = effectiveBehavior === "skim_water" && openWater(bird.position.x, bird.position.z)
        ? Math.max(targetAlt, 8, avoid.floor)
        : Math.max(targetAlt, roofFloor);
      // journal:C — how far the rooftop floor lifted the altitude target (the skim-over-water 8 m floor is not counted).
      jRoofFloor[i] = roofFloor;
      jFloorPush[i] = safeAlt > targetAlt && safeAlt === roofFloor ? safeAlt - targetAlt : 0;
      const feed = safeAlt === targetAlt ? vertFeed : Math.max(0, vertFeed);
      // A kite is lifted to its thermal ring by the rising air, gently and on set wings, however
      // far below it starts (it circles up from a perch). It powers up only when a roof pushes it.
      const thermalLift = bird.birdId === "chil" && effectiveBehavior === "soar_thermal" && heroMode !== HERO_SOAR
        && safeAlt === targetAlt;
      const desiredVertical = clamp((safeAlt - bird.position.y) * vertGain + feed, vertMin, thermalLift ? Math.min(vertMax, SOAR_LIFT_CLIMB) : vertMax);
      bird.verticalSpeed = THREE.MathUtils.lerp(bird.verticalSpeed, desiredVertical, 1 - Math.exp(-vertResponse * dt));

      const vx = -Math.sin(bird.yaw) * bird.speed;
      const vz = -Math.cos(bird.yaw) * bird.speed;
      bird.velocity.set(vx, bird.verticalSpeed, vz);
      const nextY = bird.position.y + bird.verticalSpeed * dt;
      jYClamp[i] = nextY < 7 ? 1 : nextY > 1_140 ? 2 : 0; // journal:C
      clipTo.x = bird.position.x + vx * dt;
      clipTo.y = clamp(nextY, 7, 1_140);
      clipTo.z = bird.position.z + vz * dt;
      clipStep(grid, bird, bird.position.x, bird.position.y, bird.position.z);
      bird.position.set(clipTo.x, clipTo.y, clipTo.z);

      const targetPitch = clamp((bird.verticalSpeed / Math.max(bird.speed, 10)) * 0.72, -0.4, 0.38);
      const targetRoll = clamp((yawDelta / Math.max(dt, 0.001)) * 0.44, -0.68, 0.68);
      bird.pitch = THREE.MathUtils.lerp(bird.pitch, targetPitch, 1 - Math.exp(-6.5 * dt));
      bird.roll = THREE.MathUtils.lerp(bird.roll, targetRoll, 1 - Math.exp(-6.5 * dt));

      euler.set(bird.pitch, bird.yaw, bird.roll);
      bird.group.quaternion.setFromEuler(euler);

      const camDist = bird.position.distanceTo(cameraPos);
      const visibleInRange = camDist < 1_200;
      bird.group.visible = visibleInRange;

      const climbDrive = clamp(bird.verticalSpeed / 7.5, 0, 1);
      // A kite riding a thermal holds set wings: the rising air does the climbing, so neither the
      // climb nor the wingbeat cadence flaps it. It strokes in a rare seeded pulse, or when climbing
      // out of a turn (speed bled below its range) or over a roof.
      const setWings = bird.birdId === "chil" && effectiveBehavior === "soar_thermal";
      const climbingOut = setWings && (bird.speed < speedMin * 0.92 || (safeAlt > targetAlt && bird.position.y < safeAlt - 12));
      const climbShare = setWings && !climbingOut ? 0.1 : 1;
      const burst = effectiveBehavior === "scatter_evade" || (custom && bird.speed > 45)
        ? 0.55
        : effectiveBehavior === "soar_thermal" ? -0.1 : 0;
      const cadence = reducedMotion
        ? 0
        : setWings
          ? (Math.max(0, Math.sin(sceneTime * SOAR_STROKE_RATE + bird.seed * 4.7) - SOAR_STROKE_GATE) / (1 - SOAR_STROKE_GATE)) * 1.1
          : Math.max(0, Math.sin(sceneTime * (1.35 + spec.flapRate * 0.85) + bird.seed * 4.7) - 0.32) * 1.15;
      const desiredFlap = clamp(spec.cruiseFlap + climbDrive * 0.78 * climbShare + cadence * 0.48 + burst, 0.03, 0.98);
      // journal:E — the flap asked for, drawn or not (flapWeight only follows it while the bird is drawn).
      jFlap[i] = desiredFlap;
      jSoar[i] = effectiveBehavior === "soar_thermal" && bird.landPhase === LAND_NONE ? 1 : 0;
      if (visibleInRange && bird.mixer && bird.flapAction && bird.glideAction && bird.restAction) {
        bird.flapWeight = THREE.MathUtils.lerp(bird.flapWeight, desiredFlap, 1 - Math.exp(-5.5 * dt));
        bird.restWeight = THREE.MathUtils.lerp(bird.restWeight, 0, 1 - Math.exp(-7 * dt));
        bird.flapAction.setEffectiveWeight(bird.flapWeight);
        bird.glideAction.setEffectiveWeight(1 - bird.flapWeight);
        bird.restAction.setEffectiveWeight(bird.restWeight);
        bird.flapAction.timeScale = spec.flapRate * (0.92 + climbDrive * 0.4 * climbShare);
        bird.mixer.update(dt);
      }
    }
    tagAlongCount = tagsThisFrame;
    mobCount = mobsThisFrame;
    journalTick(dt, playerPos, count, resting); // journal:A–G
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

  /**
   * The highest surface at or just under `y` at this x/z, found without asking any slot: collider
   * tops (AABB), landmark perches, tree crowns, anchored nest rims, else the ground plane.
   */
  const surfaceBelow = (x: number, y: number, z: number, countNests: boolean) => {
    const reach = y + 0.35;
    let s = groundYAt(x, z);
    if (lastGrid) {
      for (const c of collisionCandidates(lastGrid, x, z)) {
        // A tin-sheeted roof stands at the sheet's top, while its tile is drawn at full detail (the sheet
        // is not drawn at lower detail).
        const sheet = roofSheetTop.get(c);
        const top = sheet !== undefined && tileReadyAt(c.x, c.z) ? sheet : c.top;
        if (top > s && top <= reach && Math.abs(x - c.x) <= c.halfWidth && Math.abs(z - c.z) <= c.halfDepth) s = top;
      }
    }
    for (const perch of lastPerches) {
      const py = perch.position.y;
      if (py > s && py <= reach && Math.hypot(perch.position.x - x, perch.position.z - z) < 1.6) s = py;
    }
    const trees = treePerchGrid();
    if (trees) {
      for (const p of trees.get(treeCell(x, z)) ?? EMPTY_PERCHES) {
        const py = p.position.y;
        if (py > s && py <= reach && Math.hypot(p.position.x - x, p.position.z - z) < 2.5) s = py;
      }
    }
    if (countNests) {
      for (const nest of nests) {
        if (!nest.anchored) continue;
        const sc = nestScale(nest);
        const rimTop = nest.position.y + NEST_RIM_TOP * sc;
        if (rimTop > s && rimTop <= reach && Math.hypot(nest.position.x - x, nest.position.z - z) < (NEST_RIM_RADIUS + 1) * sc) s = rimTop;
      }
    }
    return s;
  };

  const getSurfaceDebug = (): NpcSurfaceDebug => {
    const count = activeBirdCount();
    const round2 = (value: number) => Math.round(value * 100) / 100;
    const latLon = (x: number, z: number) => {
      const c = worldToCoordinates(x, z);
      return { lat: Math.round(c.lat * 1e6) / 1e6, lon: Math.round(c.lon * 1e6) / 1e6 };
    };
    let perched = 0;
    let onGround = 0;
    let onRoof = 0;
    let onLandmark = 0;
    let onTree = 0;
    let onNest = 0;
    let landing = 0;
    let maxGap = 0;
    let gapSum = 0;
    const floating: NpcSurfaceDebug["floating"] = [];
    for (let i = 0; i < count && i < birds.length; i++) {
      const bird = birds[i];
      if (bird.landPhase === LAND_FINAL) landing++;
      if (bird.landPhase !== LAND_LANDED || !bird.site) continue;
      perched++;
      const kind = bird.site.kind;
      if (kind === SITE_GROUND) onGround++;
      else if (kind === SITE_ROOF) onRoof++;
      else if (kind === SITE_LANDMARK) onLandmark++;
      else if (kind === SITE_TREE) onTree++;
      else if (kind === SITE_NEST) onNest++;
      const feet = bird.position.y - bird.footOffset;
      const gap = feet - surfaceBelow(bird.position.x, feet, bird.position.z, true);
      maxGap = Math.max(maxGap, Math.abs(gap));
      gapSum += Math.abs(gap);
      if (gap > 0.6 && floating.length < 5) {
        floating.push({
          ref: `b${bird.slot}`,
          species: bird.birdId,
          x: round2(bird.position.x),
          y: round2(feet),
          z: round2(bird.position.z),
          gap: round2(gap),
        });
      }
    }
    let biggest: NpcSurfaceDebug["biggestRoofGroup"] = null;
    const groundGroups: NpcSurfaceDebug["groundGroups"] = [];
    for (const site of sites) {
      if (!site.active) continue;
      let landed = 0;
      for (let k = 0; k < site.capacity; k++) if (site.owners[k]?.landPhase === LAND_LANDED) landed++;
      if (landed === 0) continue;
      if (site.kind === SITE_GROUND) {
        groundGroups.push({
          count: landed,
          x: round2(site.x),
          z: round2(site.z),
          inPark: site.place === PLACE_PARK,
          inOpenGround: site.place === PLACE_OPEN_GROUND,
          place: GROUND_PLACE_NAMES[site.place],
          ...latLon(site.x, site.z),
        });
      } else if (!biggest || landed > biggest.count) {
        biggest = {
          count: landed,
          kind: site.kind === SITE_ROOF ? "roof" : site.kind === SITE_LANDMARK ? "landmark" : "tree",
          x: round2(site.x),
          z: round2(site.z),
          top: round2(site.y),
          parapet: site.parapet,
          ...latLon(site.x, site.z),
        };
      }
    }
    groundGroups.sort((a, b) => b.count - a.count);
    const nestRows = nests.map((nest) => {
      const sc = nestScale(nest);
      const base = nest.position.y - NEST_BASE_DROP * sc;
      let builders = 0;
      for (let i = 0; i < count && i < birds.length; i++) {
        const b = birds[i];
        if (b.activeBehavior === "gather_twigs" && nearestNest(b.position.x, b.position.z) === nest) builders++;
      }
      let landedBuilders = 0;
      for (let k = 0; k < nest.site.capacity; k++) if (nest.site.owners[k]?.landPhase === LAND_LANDED) landedBuilders++;
      return {
        id: nest.nestId,
        anchored: nest.anchored,
        kind: (nest.anchored ? (nest.anchorKind === SITE_TREE ? "tree" : "roof") : "none") as "roof" | "tree" | "none",
        level: nest.level,
        diameter: round2(NEST_OUTER_RADIUS * 2 * sc),
        x: round2(nest.position.x),
        y: round2(nest.position.y),
        z: round2(nest.position.z),
        surfaceY: round2(nest.surfaceY),
        gap: nest.anchored ? round2(base - surfaceBelow(nest.position.x, base, nest.position.z, false)) : 0,
        builders,
        landedBuilders,
        ...latLon(nest.position.x, nest.position.z),
      };
    });
    return {
      perched,
      onGround,
      onRoof,
      onLandmark,
      onTree,
      onNest,
      landing,
      activeSites: sites.filter((site) => site.active).length,
      maxGap: round2(maxGap),
      meanGap: perched > 0 ? round2(gapSum / perched) : 0,
      floating,
      biggestRoofGroup: biggest,
      groundGroups: groundGroups.slice(0, 4),
      nests: nestRows,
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
      nest.spriteTexture?.dispose();
      (nest.sprite?.material as THREE.SpriteMaterial | undefined)?.dispose();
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
    getSurfaceDebug,
    readScene,
    getDirectorDebug,
    getJournal,
    resetJournal,
    drainEvents,
    dispose,
  };
}
