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
    preferredAlt: [42, 145],
    speedRange: [24, 38],
    flockSize: 5,
    favoriteResource: "shinies",
    defaultBehavior: "collect_shinies",
  },
  tiya: {
    birdId: "tiya",
    weight: 0.22,
    preferredAlt: [48, 155],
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
    preferredAlt: [34, 115],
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
    preferredAlt: [28, 98],
    speedRange: [22, 34],
    flockSize: 2,
    favoriteResource: "twigs",
    defaultBehavior: "aerial_play",
  },
};

export type SpeciesDirective = {
  birdId: BirdId;
  behavior: BirdBehavior;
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

export type WildlifeDirective = {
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

export type NpcWorldContext = {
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
