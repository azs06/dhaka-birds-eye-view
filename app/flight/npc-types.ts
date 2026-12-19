import type { BirdId } from "./birds";
import type { DhakaLandmark } from "../world/landmark-data";
import type { Locale } from "../i18n";

export type FlockDensity = "calm" | "lively" | "rich";
export type ResourceKind = "food" | "twigs" | "shinies";
export type BirdCallType = "gather" | "soar" | "share" | "play" | "roost";

export const BIRD_CALL_TYPES: BirdCallType[] = ["gather", "soar", "share", "play", "roost"];

export type BirdBehavior =
  | "flock_player"
  | "soar_thermal"
  | "forage_food"
  | "gather_twigs"
  | "collect_shinies"
  | "share_trade"
  | "skim_water"
  | "aerial_play"
  | "roost_perch"
  | "scatter_evade"
  | "migrate_stream";

export const BIRD_BEHAVIORS: BirdBehavior[] = [
  "flock_player",
  "soar_thermal",
  "forage_food",
  "gather_twigs",
  "collect_shinies",
  "share_trade",
  "skim_water",
  "aerial_play",
  "roost_perch",
  "scatter_evade",
  "migrate_stream",
];

export const FLOCK_DENSITY_COUNTS: Record<FlockDensity, number> = {
  calm: 14,
  lively: 26,
  rich: 38,
};

export type ResourceBag = {
  food: number;
  twigs: number;
  shinies: number;
};

export type NestSiteSnapshot = {
  nestId: string;
  areaName: string;
  twigs: number;
  nextLevelTwigs: number;
  level: number;
  builders: number;
  worldX: number;
  worldZ: number;
  distance: number;
  bearing: number;
};

export type FlockEconomySnapshot = {
  heroBag: ResourceBag;
  flockBag: ResourceBag;
  nests: NestSiteSnapshot[];
  totalTrades: number;
  totalGifts: number;
  averageEnergy: number;
};

export type NpcFlockSettings = {
  npcsVisible: boolean;
  density: FlockDensity;
};

export const DEFAULT_NPC_FLOCK_SETTINGS: NpcFlockSettings = {
  npcsVisible: true,
  density: "lively",
};

export type SpeciesEcology = {
  birdId: BirdId;
  weight: number;
  preferredAlt: [number, number];
  speedRange: [number, number];
  flockSize: number;
  favoriteResource: ResourceKind;
  defaultBehavior: BirdBehavior;
};

export const SPECIES_ECOLOGY: Record<BirdId, SpeciesEcology> = {
  crow: {
    birdId: "crow",
    weight: 0.24,
    // Absolute metres (the city plane is ~0); free flight keeps 10 m over roofs regardless. Undirected
    // cruising is held to this band: crows mid, parakeets mid and direct, mynas and robins at rooftop
    // and crown height, kites high (it was 42–145 / 48–155 / 34–115 / 28–98: small birds cruised high).
    preferredAlt: [36, 90],
    speedRange: [24, 38],
    flockSize: 5,
    favoriteResource: "shinies",
    defaultBehavior: "collect_shinies",
  },
  tiya: {
    birdId: "tiya",
    weight: 0.22,
    preferredAlt: [30, 70],
    speedRange: [28, 42],
    flockSize: 6,
    favoriteResource: "food",
    defaultBehavior: "migrate_stream",
  },
  chil: {
    birdId: "chil",
    weight: 0.18,
    preferredAlt: [105, 250],
    speedRange: [22, 34],
    flockSize: 3,
    favoriteResource: "food",
    defaultBehavior: "soar_thermal",
  },
  shalik: {
    birdId: "shalik",
    weight: 0.14,
    preferredAlt: [16, 38],
    speedRange: [24, 36],
    flockSize: 4,
    favoriteResource: "twigs",
    defaultBehavior: "gather_twigs",
  },
  machhranga: {
    birdId: "machhranga",
    weight: 0.12,
    preferredAlt: [18, 72],
    speedRange: [27, 40],
    flockSize: 2,
    favoriteResource: "food",
    defaultBehavior: "skim_water",
  },
  doel: {
    birdId: "doel",
    weight: 0.1,
    preferredAlt: [14, 32],
    speedRange: [22, 34],
    flockSize: 2,
    favoriteResource: "twigs",
    defaultBehavior: "aerial_play",
  },
};

/** How a species feels about the hero right now. The server maps it to `playerAffinity`. */
export type HeroAttitude = "drawn" | "curious" | "indifferent" | "wary";

export const HERO_ATTITUDES: HeroAttitude[] = ["drawn", "curious", "indifferent", "wary"];

export type SpeciesDirective = {
  birdId: BirdId;
  behavior: BirdBehavior;
  /** The director's choice; the numeric dials below are derived from it and the behaviour, never set by the model. */
  attitude?: HeroAttitude;
  altitudeOffset: number;
  speedScale: number;
  cohesion: number;
  playerAffinity: number;
  intentNoteEn?: string;
  intentNoteBn?: string;
};

export type FlockGroupPlan = {
  initiator: BirdId;
  participants: BirdId[];
  callType: BirdCallType;
  activity: BirdBehavior;
  targetLandmark: DhakaLandmark["kind"] | null;
  resourceFocus: ResourceKind | null;
  summaryEn: string;
  summaryBn: string;
};

export type TradeTransfer = {
  heroDelta: Partial<ResourceBag>;
  flockDelta: Partial<ResourceBag>;
  noteEn: string;
  noteBn: string;
};

/** One thing a named nearby bird says, written by the director for the player's locale only. */
export type BirdLine = {
  /** `NpcSceneBird.ref` of the speaker, echoed from the request. */
  ref: string;
  text: string;
  /** Optional: what that one bird does while it says it, so words and motion agree. */
  behavior?: BirdBehavior;
};

/**
 * Bird chat: the player's message box (with its reply, thinking bubble and escort) and the
 * director-written speech lines. Off for now: the director still steers behaviour from the scene
 * and its memory, but is not asked for (or paid for) any speech. Scripted reaction barks are
 * separate (see NPC_BUBBLES_ENABLED). Flip back to true to resume chat.
 */
export const NPC_CHAT_ENABLED: boolean = false;

/**
 * Speech bubbles over wild birds. Off for now: with chat off the only bubbles left were the scripted
 * reaction barks shown while no AI model drives the flock, and those (and their feed lines) are off
 * too, so the birds speak only through what they do. Flip back to true to bring the barks back.
 */
export const NPC_BUBBLES_ENABLED: boolean = false;

export const MAX_BIRD_LINES = 4;
export const MAX_BIRD_LINE_LENGTH = 90;

export type DirectiveSource = "model" | "local";
export type DirectiveSourceReason = "no_key" | "bad_base_url" | "rate_limited" | "upstream_error" | "parse_failed";

export type WildlifeDirective = {
  /** "model" only when the model's answer parsed and was used; every fallback says "local" and why. */
  source?: DirectiveSource;
  sourceReason?: DirectiveSourceReason;
  /** Speech-bubble lines for birds in `worldContext.scene.birds` (at most MAX_BIRD_LINES). */
  lines?: BirdLine[];
  directives: Record<BirdId, SpeciesDirective>;
  groupPlan: FlockGroupPlan | null;
  windSensitivity: number;
  focusLandmark: DhakaLandmark["kind"] | null;
  observationEn: string;
  observationBn: string;
  heroReplyEn?: string;
  heroReplyBn?: string;
  /** Species of the one bird that speaks `heroReplyEn/Bn` to the hero, in the first person. */
  heroReplySpeaker?: BirdId;
  trade?: TradeTransfer | null;
};

/** A named wild bird that just spoke to the hero (returned so the UI can skip a duplicate feed line). */
export type NpcSpeaker = {
  name: string;
  birdId: BirdId;
  text: string;
};

/** On-demand debug view of the wild flock's hero-call, race, thermal and chatter state. */
export type NpcDebugState = {
  heroCall: { type: BirdCallType; responders: number; secondsLeft: number } | null;
  /** inView: gather birds inside the approximate chase-camera frustum. */
  formation: { count: number; meanSlotError: number; maxSlotError: number; inView: number };
  race: { active: boolean; target: string; targetDistance: number; racers: number; winner: string | null } | null;
  thermal: { active: boolean; lift: number; climbers: number } | null;
  perched: number;
  roosting: number;
  tagAlongs: number;
  bubbles: number;
  lastBark: { name: string; species: BirdId; text: string } | null;
  lastReply: { name: string; species: BirdId; text: string; inView: boolean } | null;
  /** While a reply bubble is up: is its speaker (and the whole bubble) on screen? null otherwise. */
  speakerInView: boolean | null;
  replyBubbleInView: boolean | null;
};

export type NpcSceneActivity = BirdBehavior | "perched" | "with_hero" | "racing";

export const NPC_SCENE_ACTIVITIES: NpcSceneActivity[] = [...BIRD_BEHAVIORS, "perched", "with_hero", "racing"];

/** A wild bird near the hero, as the director sees it. `name` must be one of that species' nicknames. */
export type NpcSceneBird = {
  /** Stable for the life of the bird in this session, e.g. "b12". */
  ref: string;
  name: string;
  birdId: BirdId;
  personality: string;
  activity: NpcSceneActivity;
  /** Metres from the hero. */
  distance: number;
  /** Roughly inside the player's view. */
  inView: boolean;
};

export type NpcSceneEventKind =
  | "hero_buzzed_birds"
  | "hero_flushed_perch"
  | "hero_called_gather"
  | "hero_called_soar"
  | "hero_called_share"
  | "hero_called_play"
  | "hero_called_roost"
  | "race_hero_won"
  | "race_bird_won"
  | "thermal_shared"
  | "found_food"
  | "found_twigs"
  | "found_shinies"
  | "nest_upgraded"
  | "hero_perched"
  | "hero_took_off";

export const NPC_SCENE_EVENT_KINDS: NpcSceneEventKind[] = [
  "hero_buzzed_birds", "hero_flushed_perch", "hero_called_gather", "hero_called_soar", "hero_called_share",
  "hero_called_play", "hero_called_roost", "race_hero_won", "race_bird_won", "thermal_shared", "found_food",
  "found_twigs", "found_shinies", "nest_upgraded", "hero_perched", "hero_took_off",
];

export type NpcSceneEvent = {
  kind: NpcSceneEventKind;
  secondsAgo: number;
  /** `NpcSceneBird.ref` of the bird involved, when there is one. */
  ref?: string;
};

export const MAX_SCENE_BIRDS = 8;
export const MAX_SCENE_EVENTS = 6;
/** Nests a director request carries (the nearest first); the server keeps no more than this. */
export const MAX_DIRECTOR_NESTS = 8;

export type NpcScene = {
  birds: NpcSceneBird[];
  events: NpcSceneEvent[];
};

/** What the director decided last time, as enums only (it round-trips through the client). */
export type NpcDirectorMemory = {
  secondsAgo: number;
  source: DirectiveSource;
  behaviors: Partial<Record<BirdId, BirdBehavior>>;
  plan: { initiator: BirdId; callType: BirdCallType; activity: BirdBehavior } | null;
  /** The last lines it wrote, so it does not repeat itself. Sanitised and capped server-side. */
  lastLines: string[];
};

export type NpcWorldContext = {
  /** Hero position in world metres (same frame as `NestSiteSnapshot.worldX/Z`), for "nearby" landmarks. */
  heroX?: number;
  heroZ?: number;
  scene?: NpcScene;
  memory?: NpcDirectorMemory;
  locale: Locale;
  playerBird: BirdId;
  area: string;
  nearestLandmark: string;
  altitude: number;
  speed: number;
  verticalSpeed: number;
  resting: boolean;
  waterNearby: number;
  wooded: boolean;
  weatherMode: string;
  weatherLabel: string;
  temperature: number;
  windSpeed: number;
  skyPreset: string;
  isDay: boolean;
  economy?: FlockEconomySnapshot;
  recentHeroCall?: BirdCallType | null;
};

export type NpcBirdSnapshot = {
  birdId: BirdId;
  behavior: BirdBehavior;
  distance: number;
  altitude: number;
  worldX: number;
  worldZ: number;
  perched: boolean;
  energy: number;
  carrying: ResourceKind | null;
};

export type FlockFeedEvent = {
  eventId: string;
  kind: "flock" | "npc_call" | "hero_text" | "hero_call" | "economy";
  actor: "flock" | "hero" | "economy";
  title: string;
  detail: string;
  callType?: BirdCallType;
  timestamp: number;
};
