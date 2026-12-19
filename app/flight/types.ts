import type { createFrameSamples } from "./frame-samples";
import type { Conditions } from "../atmosphere/seasons";
import type { Lens } from "./photography";
import type { CameraMode } from "./camera-mode";
import type { BirdId } from "./birds";
import type {
  BirdBehavior,
  BirdCallType,
  DirectiveSource,
  DirectiveSourceReason,
  FlockDensity,
  FlockEconomySnapshot,
  FlockFeedEvent,
  NpcBirdSnapshot,
  NpcDebugState,
  NpcScene,
  NpcSpeaker,
  WildlifeDirective,
} from "./npc-types";
import type { LandmarkModuleStats } from "../world/landmark-data";

// Discrete flight verbs, shared by the keyboard handler and the touch HUD so both
// input methods drive one implementation instead of two that can drift apart.
export type FlightActions = {
  flap: () => void;
  togglePerch: () => void;
  toggleCamera: () => void;
  selectCamera: (mode: CameraMode) => void;
  rotateIsometric: (quarterTurns: number) => void;
  cycleInspection: () => void;
  releaseInspection: () => boolean;
  setHold: (code: string, held: boolean) => void;
  setAxes: (turn: number, climb: number) => void;
  /** Move the bird to a launch site while the title screen is still up. */
  spawnAt: (lat: number, lon: number, alt: number) => void;
  /** Current spot in the sky, for building a shareable link back to it. */
  setConditions: (next: Conditions) => void;
  setLens: (next: Lens | null) => void;
  capturePhoto: (postcard?: string) => Promise<Blob | null>;
  readView: () => { lat: number; lon: number; alt: number; yaw: number };
  /** `x`/`z`: hero world position in metres (the frame of `NestSiteSnapshot.worldX/Z`). */
  readFlightSnapshot: () => { x: number; z: number; altitude: number; speed: number; verticalSpeed: number; resting: boolean; waterNearby: number; wooded: boolean };
  readNpcSnapshots: () => NpcBirdSnapshot[];
  /** The named wild birds near the hero and what just happened, for the director's request. */
  readNpcScene: () => NpcScene;
  readNpcEconomy: () => FlockEconomySnapshot;
  drainNpcEvents: () => FlockFeedEvent[];
  /** `heroReply` marks a directive answering the hero's message: one named bird then speaks it. */
  applyNpcDirective: (directive: WildlifeDirective, heroReply?: boolean) => NpcSpeaker | null;
  /** Shows a "…" bubble over the bird most likely to answer while a message is in flight. */
  npcThinking: (target: BirdId | "all") => void;
  /** Night and rain colour what the wild birds grumble about. */
  setNpcAmbience: (night: boolean, wet: boolean) => void;
  emitHeroCall: (callType: BirdCallType, quiet?: boolean) => number;
  setNpcsEnabled: (enabled: boolean) => void;
  setNpcDensity: (density: FlockDensity) => void;
};
/** Where the wild-bird director's last answer came from and how its lines played out. */
export type NpcDirectorDebugState = {
  /** null until the first directive has been applied. */
  source: DirectiveSource | null;
  sourceReason: DirectiveSourceReason | null;
  ageSeconds: number | null;
  /** For the latest directive: received = played + dropped + queued. */
  lines: { received: number; played: number; dropped: number; queued: number };
  /** Since the flock was created. */
  totals: { received: number; played: number; dropped: number };
  lastLine: { name: string; text: string } | null;
  /** False while the latest directive came from the AI model: canned bark bubbles are then off. */
  scriptedBarks: boolean;
};

/**
 * Where the wild birds are standing, measured independently of the slots they think they hold:
 * `gap` is feet (or nest base) above the highest surface found under that x/z in the collider
 * grid, tree crowns, landmark perches, nest rims or the ground. Computed on demand only.
 */
export type NpcSurfaceDebug = {
  perched: number;
  onGround: number;
  onRoof: number;
  onLandmark: number;
  onTree: number;
  onNest: number;
  /** Flying the last metres onto a slot. */
  landing: number;
  activeSites: number;
  maxGap: number;
  meanGap: number;
  /** Standing birds whose feet are more than 0.6 m above anything (max 5). */
  floating: Array<{ ref: string; species: BirdId; x: number; y: number; z: number; gap: number }>;
  biggestRoofGroup: { count: number; kind: "roof" | "landmark" | "tree"; x: number; z: number; top: number; parapet: boolean; lat: number; lon: number } | null;
  /** `place`: park, open_ground, bank, airfield_grass, city_ground or low_roof (see the journal's groundPlaces). */
  groundGroups: Array<{ count: number; x: number; z: number; inPark: boolean; inOpenGround: boolean; place: string; lat: number; lon: number }>;
  nests: Array<{
    id: string;
    anchored: boolean;
    kind: "roof" | "tree" | "none";
    level: number;
    /** Outer diameter of the ring, metres. */
    diameter: number;
    x: number;
    y: number;
    z: number;
    /** Height the nest was seated on, and its base's gap above the surface measured under it. */
    surfaceY: number;
    gap: number;
    builders: number;
    landedBuilders: number;
    lat: number;
    lon: number;
  }>;
};

/** One sampled moment from the wild-bird journal's event ring (at most 3 kept per kind, 40 overall). */
export type NpcJournalEvent = {
  /** Simulated flock seconds since the flock was created. */
  t: number;
  /** `b<slot>` for a bird, the nest id for a nest event. */
  ref: string;
  species: BirdId | null;
  kind: string;
  x: number;
  y: number;
  z: number;
  /** A short code (a behaviour, a cause, a reason). */
  detail: string;
  /** A number whose meaning depends on `kind` (see the journal's glossary). */
  value: number;
  /** Inside-collider kinds only: flying / approaching / final_metres / taking_off. */
  phase?: string;
  /** Inside-collider kinds only: top of the (deepest) box the bird is in, metres. */
  colliderTop?: number;
  /** Inside-collider kinds only: metres in from that box's nearest side wall. */
  depthInside?: number;
  /** Inside-collider kinds in a landing phase: the kind of site the slot is on (the last one claimed, for a take-off). */
  siteKind?: string;
};

type JournalBySpecies<T> = Record<BirdId, T>;
type JournalCounts = Record<string, number>;

/**
 * The wild flock's journal: what each bird tried to do and what the world did not let it do,
 * accumulated since the last reset. Seconds are simulated flock seconds (paused time excluded).
 * Built on demand by `window.__birdNpcJournal.read()`; every non-obvious key is in `glossary`.
 */
export type NpcJournal = {
  version: 1;
  glossary: Record<string, string>;
  thresholds: Record<string, number>;
  /** G: for normalising everything else. */
  context: {
    simulatedSeconds: number;
    activeBirdsMean: number;
    birdSeconds: JournalBySpecies<number>;
    heroDistanceMetres: number;
    heroTeleports: number;
    heroSeconds: { overPark: number; overOpenGround: number; overWater: number; overDenseBuildings: number; resting: number };
    skySeconds: { day: number; night: number };
    directives: { model: number; local: number; localReasons: JournalCounts };
  };
  /** A: species → intended behaviour → actual state → seconds (zero cells left out). */
  timeBudget: JournalBySpecies<Record<string, JournalCounts>>;
  /** A: species → who set the intention → seconds. */
  intentSources: JournalBySpecies<JournalCounts>;
  /** A: species → seconds the intention was roost but the bird soared a thermal instead. */
  thermalRestSeconds: JournalBySpecies<number>;
  /** A: species → seconds scattering from a fast hero pass (startle) with no hero call or reaction. */
  startledSeconds: JournalBySpecies<number>;
  /** B */
  blocked: {
    /** species → purpose → seconds the intention implied that purpose. */
    wantSeconds: JournalBySpecies<JournalCounts>;
    /** species → purpose → reason → seconds wanting it while not on (or flying to) a surface. */
    secondsByReason: JournalBySpecies<Record<string, JournalCounts>>;
    /** species → purpose → reason → failed searches. */
    failures: JournalBySpecies<Record<string, JournalCounts>>;
    /** Per kind of candidate, species → tally (the species of the bird whose search it was). */
    candidateRejections: {
      groundSpot: JournalBySpecies<JournalCounts>;
      groundSlot: JournalBySpecies<JournalCounts>;
      roof: JournalBySpecies<JournalCounts>;
      landmark: JournalBySpecies<JournalCounts>;
      tree: JournalBySpecies<JournalCounts>;
    };
    sitesCreated: Record<string, { count: number; capacity: JournalCounts }>;
    /** Ground sites by place (park, open_ground, bank, airfield_grass, city_ground, low_roof): made, and bird-seconds standing. */
    groundPlaces: Record<string, { sitesCreated: number; standingBirdSeconds: number }>;
    roofSiteLayout: { parapetRows: number; fallbackDisc: number };
    sitePoolFull: number;
    /** Existing sites in reach that would have served but had no free slot (once per site per search). */
    sitesFullWhenJoining: number;
    skimWater: JournalBySpecies<{
      wantSeconds: number;
      secondsByNearestWater: JournalCounts;
      /** Wanting skim_water in free flight: over open water, flying to a water point, none in reach, no search made yet. */
      overWaterSeconds: number;
      /** The part of overWaterSeconds a kingfisher spent over the drawn canal it holds (within ~11 m of its line). */
      overCanalSeconds: number;
      flyingToWaterSeconds: number;
      noWaterInRangeSeconds: number;
      notSearchedYetSeconds: number;
      /** foundCanal: searches that found a drawn canal (no open water in reach), included in found. */
      waterSearches: { found: number; foundCanal: number; noneInRange: number };
      /** Standing with a skim_water intention: open water within ~50 m of the perch, or not. */
      perchedBesideWaterSeconds: number;
      perchedAwayFromWaterSeconds: number;
    }>;
    carryingSeconds: JournalBySpecies<JournalCounts>;
    twigs: JournalCounts;
    nests: Array<{ id: string; anchoredNow: boolean; kindNow: "roof" | "tree" | "none"; counts: JournalCounts }>;
    approaches: {
      startedBySpecies: JournalBySpecies<JournalCounts>;
      completedBySpecies: JournalBySpecies<JournalCounts>;
      abortedByCause: JournalCounts;
      abortedBySpecies: JournalBySpecies<number>;
      durationSeconds: { completed: number; mean: number; max: number };
      finalHandover: { count: number; meanHeightAboveSlot: number; maxHeightAboveSlot: number; fromBelow: number };
      /** "from→to" purpose pairs when a plan changed under a landing or a sit. */
      plansChangedPairs: JournalCounts;
    };
    /** Twig runs (pick-up to rim): how they ended, changes held back until delivery and changes that cut a carry, by source. */
    twigRuns: {
      started: number;
      ended: { delivered: number; heroCall: number; startled: number; timedOut: number; droppedAtDusk: number };
      deferredBySource: JournalCounts;
      carryCutBySource: JournalCounts;
    };
    /** Twig fly-ins (a carrier on a live run flying to its anchored nest, no rim slot yet): how many reached claim range, and why the rest did not. */
    twigFlyIns: {
      started: number;
      reachedClaimRange: number;
      lostBeforeClaimRange: JournalCounts;
      stillFlyingIn: number;
      keptFromRecycling: number;
      seconds: number;
      meanStartMetres: number;
      meanSecondsToClaimRange: number;
      maxSecondsToClaimRange: number;
    };
  };
  /** C */
  geometry: {
    /** species → class (flying, approaching, final_metres, taking_off) → kind → seconds / incidents. */
    insideSeconds: JournalBySpecies<Record<string, JournalCounts>>;
    /** Free-flight seconds inside a building collider, by intention; and the birds' mean speed there (per sample). */
    insideBuildingFlyingSecondsByIntention: JournalCounts;
    insideBuildingFlyingMeanSpeed: number | null;
    insideIncidents: JournalBySpecies<Record<string, JournalCounts>>;
    rooftopFloor: JournalBySpecies<{ pushedSeconds: number; meanPushMetres: number; maxPushMetres: number; floorAboveBandTopSeconds: number }>;
    altitudeBand: JournalBySpecies<{ flyingSeconds: number; aboveSeconds: number; belowSeconds: number }>;
    altitudeClampSeconds: JournalBySpecies<{ floor7m: number; ceiling1140m: number }>;
    belowGroundOrWater: { seconds: number; incidents: number };
    perchGap: JournalBySpecies<{ seconds: number; incidents: number }>;
    perchOrphaned: JournalBySpecies<{ seconds: number; incidents: number }>;
    perchOrphanedBySiteKind: JournalCounts;
    /** Free flight: height over the surface under the bird (ground, roof, landmark perch, crown); cruising = the undirected cruise band held it. */
    heightAboveSurface: JournalBySpecies<{
      cruisingSeconds: number;
      cruisingMeanMetres: number | null;
      cruisingSecondsByBand: JournalCounts;
      freeFlightSeconds: number;
      freeFlightMeanMetres: number | null;
    }>;
    /** Largest standing gap (feet over the highest surface under them) by place, sampled. */
    standingGapMaxByPlace: JournalCounts;
  };
  /** D */
  churn: {
    heroFlushes: number;
    heroFlushBirds: number;
    departuresByCause: JournalCounts;
    meanSitSecondsByCause: JournalCounts;
    shortSitsByCause: JournalCounts;
    sitsBySpecies: JournalBySpecies<{ count: number; meanSeconds: number; shorterThan5s: number }>;
    recycles: {
      total: number;
      perMinute: number;
      bySpecies: JournalBySpecies<number>;
      popInWithin200mInView: number;
      vanishedWithin200mInView: number;
      droppedWhilePerched: number;
      droppedWhileLanding: number;
      reseeds: number;
      /** Settled/landing birds retired only once beyond SETTLED_RETIRE_DIST of the camera and out of frame. */
      retiredWhileSettledOutOfView: number;
      /** Re-placed birds seated straight onto a real site ahead (asleep on a roost at night). */
      seededSettledAhead: number;
      /** Episodes of a recycle refused because the bird was on a surface, landing or lifting off. */
      refusedCommitted: number;
      /** Episodes of a recycle deferred because the bird was in frame within POP_GUARD_DIST. */
      deferredInView: number;
    };
    /** "source → what it interrupted" when a bird's intention changed. */
    intentionChanges: Record<string, JournalCounts>;
    directiveSynchrony: {
      meanFractionChangedWithin1s: JournalBySpecies<number | null>;
      recent: Array<{ t: number; source: string; fraction: JournalBySpecies<number | null>; directorBehaviourChanged: JournalBySpecies<boolean> }>;
    };
  };
  /** E */
  wellbeing: JournalBySpecies<{
    energyMean: number | null;
    energyMin: number | null;
    lowEnergySeconds: number;
    nightFlyingSeconds: number;
    nightPerchedSeconds: number;
    slowSeconds: number;
    fastSeconds: number;
    speedClampSeconds: number;
    turnSaturatedSeconds: number;
    stuckOnGoalSeconds: number;
    stuckOnGoalIncidents: number;
  }>;
  stuckOnGoalSecondsByGoal: JournalCounts;
  /** F */
  social: {
    nearestNeighbourMeanMetres: JournalBySpecies<number | null>;
    overlappingFlightSeconds: JournalBySpecies<number>;
    aloneSeconds: JournalBySpecies<number | null>;
    perchedOverlapPairSeconds: number;
    /** Pairs of standing birds closer than 1 m (tighter than a folded bird is long). */
    perchedTightPairSeconds: number;
    largestGroundGroup: { count: number; x: number; z: number; t: number } | null;
    largestSurfaceGroup: { count: number; kind: string; x: number; z: number; t: number } | null;
    /** Sampled seconds in the air (the aloneSeconds denominator: free flight, approaches and take-offs), every species. */
    airSeconds: JournalBySpecies<number>;
    /** In the air with no same-species FLIER within the alone radius (a perched mate does not count), every species. */
    aloneFromFliersSeconds: JournalBySpecies<number>;
    /** In the air, by party size: itself plus same-species fliers within 40 m. */
    flyingSecondsByPartySize: JournalBySpecies<JournalCounts>;
    meanKinWithin40m: JournalBySpecies<number | null>;
  };
  /** S: settling — dwell by surface kind, the visit commitment, rest rhythm and staggered changes. */
  settling: {
    /** Site kind (ground, roof, landmark, tree, nest_rim) → completed sits. */
    dwellBySiteKind: Record<string, { count: number; meanSeconds: number; shorterThan5s: number; reachedMinimumDwell: number }>;
    /** Sits ended before the visit's minimum dwell, by cause (only disturbances should appear). */
    endedBeforeMinimumDwellByCause: JournalCounts;
    /** Fraction of day / night bird-seconds standing on a surface. */
    surfaceShare: JournalBySpecies<{ day: number | null; night: number | null }>;
    /** Whole flying bouts that ran out in flight, by the kind rolled (re-armed short bouts and seated placements not counted). */
    restsDue: JournalBySpecies<JournalCounts>;
    /** Birds seated straight onto a site (after a reseed, or a re-placement ahead), by forage / loaf / roost. */
    seatedPlacements: JournalBySpecies<JournalCounts>;
    /** Of those, seated while the world came in after a reseed (first population, teleport). */
    seatedAtStart: number;
    forageFellBackToLoaf: number;
    /** Arrivals on ground sites by how the bird came: ownRest, recruitedAtLanding, drawnInFromFlight, drawnInFromPerch, seated. */
    groundArrivals: JournalCounts;
    restSearchesGivenUp: number;
    loafTurnedRoost: number;
    sleepTurns: number;
    /** Sleeping birds that lifted off a surface (a very close pass, a hero call, a map swap). */
    sleepersWoken: number;
    queuedIntentions: { count: number; applied: number; lapsed: number; meanWaitSeconds: number; maxWaitSeconds: number };
    staggered: {
      directorAdoptions: number;
      adoptionDelayMeanSeconds: number;
      adoptionDelayMaxSeconds: number;
      planJoins: number;
      planJoinDelayMeanSeconds: number;
      planJoinDelayMaxSeconds: number;
      plansApplied: number;
      repeatedPlansIgnored: number;
      planParticipantsSkippedBusyVisiting: number;
    };
    spiralDescentSeconds: number;
    /** Birds already standing when the window opened (seated by the start, before the reset). */
    standingAtReset: JournalBySpecies<number>;
    /** Day seconds standing by how the sit began (own_rest, recruited, drawn_from_flight/perch, seated, standing_at_reset, nest_rim). */
    surfaceSecondsByArrival: JournalBySpecies<JournalCounts>;
    /** Seconds a rest was due while a reaction, hero call or startle kept the bird in the air. */
    restDueWhileBusySeconds: JournalBySpecies<number>;
    /** Casual reactions (tag-along, chase, mob) not started because the bird's rest was near. */
    reactionsHeldForRest: JournalBySpecies<number>;
  };
  events: NpcJournalEvent[];
  /** Soaring a thermal in free flight, by the flap weight the animation asked for. */
  soaringFlap: JournalBySpecies<{
    soaringSeconds: number;
    glidingSeconds: number;
    lightFlapSeconds: number;
    flappingSeconds: number;
    meanFlapWeight: number | null;
  }>;
};

export type BirdFlightWindow = Window & {
  /** The wild flock's journal (see NpcJournal); `reset` starts a fresh measurement window. */
  __birdNpcJournal?: { read: () => NpcJournal; reset: () => void };
  __birdFlightDiagnostics?: () => {
    frames: ReturnType<ReturnType<typeof createFrameSamples>["read"]>;
    renderer: "webgl";
    calls: number;
    triangles: number;
    shadowPasses: number;
    geometries: number;
    textures: number;
    objects: number;
    proceduralTiles: number;
    visibleTiles: number;
    farTiles: number;
    maxFrameMs: number;
    longFrames: number;
    mapBuildMs: number | null;
    /** Per landmark module (app/landmarks): triangles and draw calls after baking. */
    landmarkModules: Record<string, LandmarkModuleStats>;
    trafficVehicles: number;
    trafficTickHz: number;
    /** Live landing-approach state, for tuning the flare without a debugger. */
    landing: {
      speed: number;
      perch: string | null;
      distance: number;
      committed: boolean;
      position: { x: number; y: number; z: number };
    };
    npcs: {
      enabled: boolean;
      count: number;
      nearbyCount: number;
      behaviors: Record<string, BirdBehavior>;
      director: NpcDirectorDebugState;
      surfaces: NpcSurfaceDebug;
    } & NpcDebugState;
  };
};
