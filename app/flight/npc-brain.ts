import { BIRDS, type BirdId, birdById } from "./birds";
import {
  BIRD_BEHAVIORS,
  BIRD_CALL_TYPES,
  SPECIES_ECOLOGY,
  type BirdBehavior,
  type BirdCallType,
  type FlockGroupPlan,
  type NpcWorldContext,
  type ResourceBag,
  type ResourceKind,
  type SpeciesDirective,
  type TradeTransfer,
  type WildlifeDirective,
} from "./npc-types";
import { STRINGS, placeName } from "../i18n";
import { clamp } from "../lib/math";
import { DHAKA_LANDMARKS, type DhakaLandmark } from "../world/landmark-data";

const VALID_BEHAVIORS = new Set<BirdBehavior>(BIRD_BEHAVIORS);
const VALID_CALLS = new Set<BirdCallType>(BIRD_CALL_TYPES);
const VALID_RESOURCES = new Set<ResourceKind>(["food", "twigs", "shinies"]);
const VALID_BIRDS = new Set<BirdId>(BIRDS.map((b) => b.id));
const LANDMARK_BY_KIND = new Map<string, DhakaLandmark>(
  DHAKA_LANDMARKS.map((landmark) => [landmark.kind, landmark]),
);

export function landmarkByKind(kind: string | null | undefined): DhakaLandmark | null {
  if (!kind) return null;
  return LANDMARK_BY_KIND.get(kind) ?? null;
}

export function matchLandmarkInText(text: string): DhakaLandmark | null {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return null;

  for (const landmark of DHAKA_LANDMARKS) {
    const enName = landmark.label.toLowerCase();
    const bnName = placeName("bn", landmark.label).toLowerCase();
    if (
      normalized.includes(enName)
      || (bnName && normalized.includes(bnName))
      || normalized.includes(landmark.kind)
      || normalized.includes(landmark.kind.replaceAll("-", " "))
    ) {
      return landmark;
    }
  }

  const aliases: Array<[RegExp, DhakaLandmark["kind"]]> = [
    [/\b(?:lalbagh|fort)\b|লালবাগ|কেল্লা/i, "lalbagh-fort"],
    [/\b(?:parliament|sangsad|shangsad)\b|সংসদ/i, "parliament"],
    [/\b(?:ahsan|manzil|pink palace)\b|আহসান|মঞ্জিল/i, "ahsan-manzil"],
    [/\b(?:shaheed|minar)\b|শহীদ\s*মিনার/i, "shaheed-minar"],
    [/\b(?:curzon)\b|কার্জন/i, "curzon-hall"],
    [/\b(?:ramna)\b|রমনা/i, "ramna-park"],
    [/\b(?:doyel|doel)\s*(?:chattar|square)?|দোয়েল/i, "doyel-chattar"],
    [/\b(?:hatirjheel|amphitheatre|bridge)\b|হাতিরঝিল/i, "hatirjheel-bridge"],
    [/\b(?:sadarghat|buriganga|river)\b|সদরঘাট|বুড়িগঙ্গা/i, "sadarghat-terminal"],
    [/\b(?:rabindra|sarobar|dhanmondi)\b|রবীন্দ্র|ধানমন্ডি/i, "rabindra-sarobar"],
    [/\b(?:baitul|mukarram)\b|বায়তুল/i, "baitul-mukarram"],
    [/\b(?:airport|shahjalal)\b|বিমানবন্দর/i, "airport"],
    [/\b(?:bashundhara)\b|বসুন্ধরা/i, "bashundhara-city"],
    [/\b(?:zoo)\b|চিড়িয়াখানা/i, "national-zoo"],
    [/\b(?:kamalapur)\b|কমলাপুর/i, "kamalapur-station"],
  ];

  for (const [pattern, kind] of aliases) {
    if (pattern.test(normalized)) {
      const hit = LANDMARK_BY_KIND.get(kind);
      if (hit) return hit;
    }
  }
  return null;
}

/** Unknown or missing species fall back so a bad id can never index past the directive table. */
function knownPlayerBird(value: unknown): BirdId {
  return VALID_BIRDS.has(value as BirdId) ? (value as BirdId) : "crow";
}

function knownTargetSpecies(value: unknown): BirdId | "all" {
  return VALID_BIRDS.has(value as BirdId) ? (value as BirdId) : "all";
}

function defaultSpeciesDirective(birdId: BirdId): SpeciesDirective {
  return {
    birdId,
    behavior: SPECIES_ECOLOGY[birdId].defaultBehavior,
    altitudeOffset: 0,
    speedScale: 1,
    cohesion: 0.92,
    playerAffinity: 0.25,
  };
}

/** Deterministic local Dhaka wildlife & economy brain (runs offline or as AI fallback). */
export function generateLocalWildlifeDirective(
  worldContext: NpcWorldContext,
  heroText?: string,
  targetSpeciesInput?: BirdId | "all",
): WildlifeDirective {
  const playerBird = knownPlayerBird(worldContext.playerBird);
  const targetSpecies = knownTargetSpecies(targetSpeciesInput);
  const directives: Record<BirdId, SpeciesDirective> = {
    crow: defaultSpeciesDirective("crow"),
    doel: defaultSpeciesDirective("doel"),
    shalik: defaultSpeciesDirective("shalik"),
    chil: defaultSpeciesDirective("chil"),
    tiya: defaultSpeciesDirective("tiya"),
    machhranga: defaultSpeciesDirective("machhranga"),
  };

  const stormy = worldContext.weatherMode === "storm" || worldContext.weatherMode === "rain";
  const night = !worldContext.isDay;
  const playerIsRaptor = playerBird === "chil";
  const fastDiving = worldContext.verticalSpeed < -6 || worldContext.speed > 62;
  const areaEn = worldContext.area || "Dhaka";
  const areaBn = placeName("bn", areaEn);
  const economy = worldContext.economy;
  const lowEnergy = (economy?.averageEnergy ?? 80) < 42;

  if (playerIsRaptor) {
    directives.crow.behavior = "aerial_play";
    directives.crow.playerAffinity = 0.65;
    directives.tiya.behavior = "scatter_evade";
    directives.tiya.playerAffinity = -0.65;
    directives.doel.behavior = "scatter_evade";
    directives.doel.playerAffinity = -0.55;
    directives.chil.behavior = "soar_thermal";
    directives.chil.playerAffinity = 0.78;
  } else {
    directives.tiya.behavior = "migrate_stream";
    directives.tiya.playerAffinity = 0.45;
    directives.crow.behavior = "collect_shinies";
    directives.crow.playerAffinity = 0.35;
    directives.chil.behavior = "soar_thermal";
    directives.chil.playerAffinity = 0.22;
    directives.shalik.behavior = "gather_twigs";
    directives.shalik.playerAffinity = 0.3;
    const own = directives[playerBird];
    own.behavior = worldContext.resting ? "roost_perch" : "flock_player";
    own.playerAffinity = 0.85;
    own.cohesion = 1.25;
  }

  if (worldContext.waterNearby > 0.25) {
    directives.machhranga.behavior = "skim_water";
    directives.machhranga.altitudeOffset = -14;
    directives.machhranga.speedScale = 1.15;
    directives.machhranga.playerAffinity = 0.42;
  }
  if (worldContext.wooded) {
    directives.doel.behavior = "gather_twigs";
    directives.shalik.behavior = "forage_food";
  }

  if (fastDiving) {
    directives.doel.behavior = "scatter_evade";
    directives.doel.playerAffinity = -0.8;
    directives.shalik.behavior = "scatter_evade";
    directives.shalik.playerAffinity = -0.7;
  }

  // Pick a spontaneous, peaceful collective plan based on economy & atmosphere.
  let groupPlan: FlockGroupPlan | null = null;
  let focusLandmark: DhakaLandmark["kind"] | null = null;
  let observationEn = `Kites share thermals over ${areaEn} while crows scout shinies and mynas haul nesting twigs.`;
  let observationBn = `${areaBn}-এর আকাশে চিল উষ্ণ হাওয়ায় ভাসছে, কাক চকচকে জিনিস খুঁজছে আর শালিক বাসার খড়কুটো জমিয়ে নিচ্ছে।`;

  if (stormy || night) {
    directives.doel.behavior = "roost_perch";
    directives.shalik.behavior = "roost_perch";
    directives.tiya.behavior = "roost_perch";
    if (night) directives.machhranga.behavior = "roost_perch";
    groupPlan = {
      initiator: "doel",
      participants: ["doel", "shalik", "tiya"],
      callType: "roost",
      activity: "roost_perch",
      targetLandmark: null,
      resourceFocus: null,
      summaryEn: `Magpie-robins called nearby flocks to roost together on sheltered roofs over ${areaEn}.`,
      summaryBn: `দোয়েল ডেকে আশেপাশের পাখিদের ${areaBn}-এর নিরাপদ ছাদ ও গাছে একসাথে বিশ্রামে নামাল।`,
    };
    observationEn = groupPlan.summaryEn;
    observationBn = groupPlan.summaryBn;
  } else if (lowEnergy) {
    directives.crow.behavior = "forage_food";
    directives.tiya.behavior = "forage_food";
    directives.shalik.behavior = "share_trade";
    groupPlan = {
      initiator: "tiya",
      participants: ["tiya", "crow", "shalik"],
      callType: "share",
      activity: "forage_food",
      targetLandmark: null,
      resourceFocus: "food",
      summaryEn: `Parakeets located figs near ${areaEn} and signaled crows and mynas to forage together.`,
      summaryBn: `টিয়ারা ${areaBn}-এর কাছে খাবার খুঁজে পেয়ে কাক ও শালিকদের একসাথে খাওয়ার ডাক দিল।`,
    };
    observationEn = groupPlan.summaryEn;
    observationBn = groupPlan.summaryBn;
  } else if ((economy?.flockBag.shinies ?? 0) >= 2 && (economy?.flockBag.twigs ?? 0) < 6) {
    directives.crow.behavior = "share_trade";
    directives.shalik.behavior = "gather_twigs";
    directives.doel.behavior = "gather_twigs";
    groupPlan = {
      initiator: "crow",
      participants: ["crow", "shalik", "doel"],
      callType: "share",
      activity: "gather_twigs",
      targetLandmark: null,
      resourceFocus: "twigs",
      summaryEn: `Crows offered shinies to mynas and robins to rally a joint nest-building run over ${areaEn}.`,
      summaryBn: `কাকেরা শালিক ও দোয়েলকে চকচকে জিনিস দিয়ে ${areaBn}-এ একসাথে বাসা বানানোর ডাক দিল।`,
    };
    observationEn = groupPlan.summaryEn;
    observationBn = groupPlan.summaryBn;
  } else {
    groupPlan = {
      initiator: "chil",
      participants: ["chil", "crow", "tiya"],
      callType: "soar",
      activity: "soar_thermal",
      targetLandmark: null,
      resourceFocus: null,
      summaryEn: `Black kites signaled a warm thermal above ${areaEn}; crows and parakeets joined the updraft.`,
      summaryBn: `ভুবন চিল ${areaBn}-এর ওপর উষ্ণ হাওয়া পেয়ে ডাক দিল; কাক ও টিয়ারাও হাওয়ায় ভেসে উঠল।`,
    };
  }

  // Handle direct Hero text message to the NPCs (works offline even without an API key!).
  let heroReplyEn: string | undefined;
  let heroReplyBn: string | undefined;
  let trade: TradeTransfer | null = null;

  if (heroText && heroText.trim()) {
    const clean = heroText.trim();
    const lower = clean.toLowerCase();
    const chosenList: BirdId[] = targetSpecies !== "all"
      ? [targetSpecies]
      : ["crow", "tiya", "shalik", "doel"];
    const leadBird = chosenList[0];
    const leadNameEn = STRINGS.en[birdById(leadBird).name];
    const leadNameBn = STRINGS.bn[birdById(leadBird).name];
    const heroBag = economy?.heroBag ?? { food: 2, twigs: 2, shinies: 1 };
    const matchedLm = matchLandmarkInText(clean);

    if (/\b(?:trade|swap|barter|exchange|shiny|shinies|gift|share|offer|give)\b|বিনিময়|উপহার|ভাগ|চকচকে/i.test(lower)) {
      const giveShiny = heroBag.shinies > 0 && !/\b(?:food|twig)\s+(?:for|to)\b/i.test(lower);
      if (giveShiny) {
        trade = {
          heroDelta: { shinies: -1, food: 2, twigs: 1 },
          flockDelta: { shinies: 1, food: -1 },
          noteEn: "Swapped 1 shiny for +2 food & +1 twig with the flock",
          noteBn: "১টি চকচকে জিনিসের বদলে ২ খাবার ও ১ খড়কুটো বিনিময় হয়েছে",
        };
      } else if (heroBag.food > 0) {
        trade = {
          heroDelta: { food: -1, shinies: 1, twigs: 1 },
          flockDelta: { food: 1 },
          noteEn: "Shared 1 food — crows gifted +1 shiny & +1 twig",
          noteBn: "১ খাবার ভাগ করায় কাকেরা ১টি চকচকে জিনিস ও ১ খড়কুটো উপহার দিল",
        };
      } else {
        trade = {
          heroDelta: { food: 1 },
          flockDelta: { food: -1 },
          noteEn: "Nearby birds shared +1 food with you",
          noteBn: "কাছের পাখিরা তোমাকে ১টি খাবার ভাগ করে দিল",
        };
      }
      for (const b of chosenList) {
        directives[b].behavior = "share_trade";
        directives[b].playerAffinity = 0.85;
      }
      groupPlan = {
        initiator: leadBird,
        participants: chosenList,
        callType: "share",
        activity: "share_trade",
        targetLandmark: null,
        resourceFocus: "shinies",
        summaryEn: `${leadNameEn}s answered your call and swooped in to trade resources mid-air.`,
        summaryBn: `${leadNameBn} তোমার ডাকে সাড়া দিয়ে আকাশেই জিনিস বিনিময় করতে এগিয়ে এল।`,
      };
      heroReplyEn = `${leadNameEn}s dip their wings eagerly—${trade.noteEn}.`;
      heroReplyBn = `${leadNameBn} আনন্দে ডানা নাড়ল—${trade.noteBn}।`;
    } else if (/\b(?:nest|twig|build|branch|home)\b|বাসা|খড়|ডাল/i.test(lower)) {
      for (const b of chosenList) {
        directives[b].behavior = "gather_twigs";
        directives[b].playerAffinity = 0.6;
      }
      groupPlan = {
        initiator: leadBird,
        participants: chosenList,
        callType: "gather",
        activity: "gather_twigs",
        targetLandmark: matchedLm?.kind ?? null,
        resourceFocus: "twigs",
        summaryEn: `${leadNameEn}s rallied nearby flocks to gather twigs and upgrade Dhaka's nest sites.`,
        summaryBn: `${leadNameBn} কাছের ঝাঁককে ডেকে ঢাকার বাসা বানানোর জন্য খড়কুটো সংগ্রহ শুরু করল।`,
      };
      heroReplyEn = `${leadNameEn}s chirp in agreement and fan out to collect twigs for the nearest nest!`;
      heroReplyBn = `${leadNameBn} সম্মতি জানিয়ে কাছের বাসার জন্য খড়কুটো খুঁজতে ছড়িয়ে পড়ল!`;
    } else if (/\b(?:food|hungry|eat|fish|forage|fruit|grain)\b|খাবার|ক্ষুধা|মাছ|ফল/i.test(lower)) {
      for (const b of chosenList) {
        directives[b].behavior = b === "machhranga" ? "skim_water" : "forage_food";
        directives[b].playerAffinity = 0.55;
      }
      groupPlan = {
        initiator: leadBird,
        participants: chosenList,
        callType: "gather",
        activity: "forage_food",
        targetLandmark: null,
        resourceFocus: "food",
        summaryEn: `${leadNameEn}s signaled a joint foraging sweep across rooftops, parks, and water.`,
        summaryBn: `${leadNameBn} পার্ক, ছাদ ও জলের ধারে একসাথে খাবার খোঁজার ডাক দিল।`,
      };
      heroReplyEn = `${leadNameEn}s call the flock down toward parks and lakebanks to forage together.`;
      heroReplyBn = `${leadNameBn} ঝাঁককে ডেকে পার্ক ও লেকের ধারে খাবার খুঁজতে নামল।`;
    } else if (/\b(?:play|race|chase|tag|loop|fun|dance|swoop)\b|খেলা|দৌড়|পাল্লা|চক্কর/i.test(lower)) {
      for (const b of chosenList) {
        directives[b].behavior = "aerial_play";
        directives[b].playerAffinity = 0.85;
        directives[b].speedScale = 1.18;
      }
      groupPlan = {
        initiator: leadBird,
        participants: chosenList,
        callType: "play",
        activity: "aerial_play",
        targetLandmark: matchedLm?.kind ?? null,
        resourceFocus: null,
        summaryEn: `${leadNameEn}s launched a playful aerial chase around your wings!`,
        summaryBn: `${leadNameBn} তোমার ডানার চারপাশে আনন্দের আকাশ-খেলা শুরু করল!`,
      };
      heroReplyEn = `${leadNameEn}s burst into looping swoops around you—a friendly aerial game is on!`;
      heroReplyBn = `${leadNameBn} তোমার চারপাশে চক্কর কেটে দারুণ আকাশ-খেলা শুরু করেছে!`;
    } else if (/\b(?:roost|rest|sleep|land|perch|tired)\b|বিশ্রাম|নামো|বসো|ঘুম/i.test(lower)) {
      for (const b of chosenList) {
        directives[b].behavior = "roost_perch";
        directives[b].playerAffinity = 0.35;
      }
      groupPlan = {
        initiator: leadBird,
        participants: chosenList,
        callType: "roost",
        activity: "roost_perch",
        targetLandmark: matchedLm?.kind ?? null,
        resourceFocus: null,
        summaryEn: `${leadNameEn}s echoed a soft roost call and glided down to share nearby rooftops.`,
        summaryBn: `${leadNameBn} মৃদু ডাক দিয়ে কাছের ছাদ ও গাছে বিশ্রামের জন্য নেমে এল।`,
      };
      heroReplyEn = `${leadNameEn}s soften their wingbeats and spiral down to perch on nearby roofs.`;
      heroReplyBn = `${leadNameBn} গতি কমিয়ে কাছের ছাদে বসে বিশ্রাম নিতে নামছে।`;
    } else if (/\b(?:thermal|soar|high|cloud|climb|wind)\b|মেঘ|উপরে|হাওয়া|চিল/i.test(lower)) {
      for (const b of ["chil", ...chosenList] as BirdId[]) {
        directives[b].behavior = "soar_thermal";
        directives[b].altitudeOffset = 45;
        directives[b].playerAffinity = 0.6;
      }
      groupPlan = {
        initiator: "chil",
        participants: ["chil", ...chosenList.filter((b) => b !== "chil")],
        callType: "soar",
        activity: "soar_thermal",
        targetLandmark: null,
        resourceFocus: null,
        summaryEn: `Kites and nearby flocks caught a rising thermal column together above ${areaEn}.`,
        summaryBn: `চিল ও কাছের পাখিরা ${areaBn}-এর ওপর উষ্ণ হাওয়ায় একসাথে উঁচুতে উঠছে।`,
      };
      heroReplyEn = `Kites whistle overhead and widen their circles, inviting your wings into the updraft.`;
      heroReplyBn = `উপরে চিলেরা শিস দিয়ে চক্কর বড় করল, তোমাকেও উষ্ণ হাওয়ায় ভাসার ডাক দিচ্ছে।`;
    } else if (matchedLm) {
      focusLandmark = matchedLm.kind;
      for (const b of chosenList) {
        directives[b].behavior = "migrate_stream";
        directives[b].playerAffinity = 0.72;
      }
      const lmNameEn = matchedLm.label;
      const lmNameBn = placeName("bn", matchedLm.label);
      groupPlan = {
        initiator: leadBird,
        participants: chosenList,
        callType: "play",
        activity: "migrate_stream",
        targetLandmark: matchedLm.kind,
        resourceFocus: null,
        summaryEn: `${leadNameEn}s banked together in a streaming flock toward ${lmNameEn}.`,
        summaryBn: `${leadNameBn} ঝাঁক বেঁধে ${lmNameBn}-এর দিকে উড়াল দিল।`,
      };
      heroReplyEn = `${leadNameEn}s bank in unison and stream ahead toward ${lmNameEn}!`;
      heroReplyBn = `${leadNameBn} একসাথে ঘুরে ${lmNameBn}-এর দিকে এগিয়ে চলেছে!`;
    } else if (/\b(?:free|whatever|anything|own thing|decide|choose)\b|ইচ্ছেমতো|নিজের\s*মতো|যা\s*ইচ্ছে|ইচ্ছে|ইচ্ছা/i.test(lower)) {
      heroReplyEn = `The flock takes the hint—${observationEn}`;
      heroReplyBn = `পাখিরা নিজের ইচ্ছেমতো উড়ছে—${observationBn}`;
    } else {
      for (const b of chosenList) {
        directives[b].behavior = "flock_player";
        directives[b].playerAffinity = 0.85;
      }
      groupPlan = {
        initiator: leadBird,
        participants: chosenList,
        callType: "gather",
        activity: "flock_player",
        targetLandmark: null,
        resourceFocus: null,
        summaryEn: `${leadNameEn}s answered your message and formed a loose V-formation off your wings.`,
        summaryBn: `${leadNameBn} তোমার বার্তায় সাড়া দিয়ে তোমার ডানার পাশে ঝাঁক বেঁধে উড়ছে।`,
      };
      heroReplyEn = `${leadNameEn}s answer with an echoing call and swing smoothly onto your wingtips!`;
      heroReplyBn = `${leadNameBn} পাল্টা ডাক দিয়ে তোমার ডানার পাশেই ভেসে চলল!`;
    }

    observationEn = groupPlan.summaryEn;
    observationBn = groupPlan.summaryBn;
  }

  return {
    directives,
    groupPlan,
    windSensitivity: stormy ? 1.3 : 0.9,
    focusLandmark,
    observationEn,
    observationBn,
    heroReplyEn,
    heroReplyBn,
    trade,
  };
}

const AI_LANDMARK_SLUGS = [
  "hatirjheel-bridge", "amphitheatre", "parliament", "lalbagh-fort", "ahsan-manzil",
  "sadarghat-terminal", "ramna-park", "curzon-hall", "shaheed-minar", "doyel-chattar",
  "rabindra-sarobar", "baitul-mukarram", "bangladesh-bank", "bashundhara-city", "airport",
] as const;

export function buildWildlifeDirectorPrompt(
  worldContext: NpcWorldContext,
  heroText?: string,
  targetSpeciesInput?: BirdId | "all",
): string {
  const playerBird = knownPlayerBird(worldContext.playerBird);
  const targetSpecies = knownTargetSpecies(targetSpeciesInput);
  const playerSpecies = STRINGS.en[birdById(playerBird).name];
  const econ = worldContext.economy;
  const econLine = econ
    ? `Economy: heroBag(food=${econ.heroBag.food}, twigs=${econ.heroBag.twigs}, shinies=${econ.heroBag.shinies}), flockBag(food=${econ.flockBag.food}, twigs=${econ.flockBag.twigs}, shinies=${econ.flockBag.shinies}), avgEnergy=${Math.round(econ.averageEnergy)}%, trades=${econ.totalTrades}, gifts=${econ.totalGifts}, nests=[${econ.nests.map((n) => `${n.areaName}:Lv${n.level}(${n.twigs}/${n.nextLevelTwigs})`).join(", ")}].`
    : "Economy: fresh flight.";

  const lines = [
    "You are the free-will AI mind of wild Bangladeshi bird flocks living over Dhaka in a 3D flight simulator.",
    "STRICT RULE: Birds have total creative freedom to cooperate, play, forage, build communal nests, collect shinies, barter/trade resources, share thermals, explore landmarks, or rest—but birds NEVER hurt, fight, kill, or destroy each other.",
    `Live Dhaka sky: heroBird="${playerBird}" (${playerSpecies}), area="${worldContext.area || "Dhaka"}", nearestLandmark="${worldContext.nearestLandmark || "none"}", alt=${Math.round(worldContext.altitude)}m, speed=${Math.round(worldContext.speed)}km/h, vSpeed=${worldContext.verticalSpeed.toFixed(1)}m/s, perched=${worldContext.resting}, waterNearby=${worldContext.waterNearby.toFixed(2)}, overPark=${worldContext.wooded}, weather="${worldContext.weatherLabel}" (${worldContext.weatherMode}, ${Math.round(worldContext.temperature)}°C, wind ${Math.round(worldContext.windSpeed)}km/h), sky="${worldContext.skyPreset}", daylight=${worldContext.isDay ? "day" : "night"}, recentHeroCall=${worldContext.recentHeroCall ?? "none"}.`,
    econLine,
    "Species: crow (clever shiny-collector & social organizer), doel (melodic park nest-builder), shalik (energetic rooftop forager & trader), chil (high thermal glider & scout), tiya (lively murmuration flyer & fruit forager), machhranga (water-skimming fisher).",
    `Valid behaviors: ${BIRD_BEHAVIORS.join(", ")}.`,
    `Valid non-verbal calls birds emit to each other: ${BIRD_CALL_TYPES.join(", ")}.`,
    `Valid landmarks: ${AI_LANDMARK_SLUGS.join(", ")}.`,
    "Let the birds exercise genuine agency! They can invent joint plans (groupPlan) where one species calls others to trade shinies for twigs, upgrade a nest, launch an aerial play race, share food, or ride thermals.",
  ];

  if (heroText && heroText.trim()) {
    lines.push(
      `THE HERO BIRD JUST SENT A TEXT MESSAGE (addressed to "${targetSpecies}"): ${JSON.stringify(heroText.trim())}`,
      "React authentically! The birds are free to enthusiastically join, propose a fun twist, offer or execute a fair resource trade/gift via `trade` (respecting heroBag counts so hero never goes negative; deltas between -3 and +3), or politely do something else if tired/stormy.",
      "Include concise, vivid `heroReplyEn` and `heroReplyBn` (1–2 sentences describing how the birds respond/communicate back to the Hero).",
    );
  } else {
    lines.push(
      "Autonomous free-will tick: invent an emergent, lively, non-destructive flock activity & economic interaction happening naturally right now across Dhaka.",
    );
  }

  lines.push(
    'Respond ONLY with valid JSON: {"directives":{"crow":{"behavior":"...","altitudeOffset":0,"speedScale":1,"cohesion":1,"playerAffinity":0.3,"intentNoteEn":"short 3-5 words","intentNoteBn":"সংক্ষিপ্ত উদ্দেশ্য"},"doel":{...},"shalik":{...},"chil":{...},"tiya":{...},"machhranga":{...}},"groupPlan":{"initiator":"crow","participants":["crow","shalik"],"callType":"share","activity":"gather_twigs","targetLandmark":null,"resourceFocus":"twigs","summaryEn":"1 short sentence","summaryBn":"বাংলায় ১ বাক্য"},"trade":null|{"heroDelta":{"food":0,"twigs":0,"shinies":0},"flockDelta":{"food":0,"twigs":0,"shinies":0},"noteEn":"...","noteBn":"..."},"windSensitivity":1,"focusLandmark":null,"observationEn":"1 concise sentence","observationBn":"বাংলায় ১ বাক্য","heroReplyEn":"optional","heroReplyBn":"optional"}',
  );

  return lines.join("\n");
}

function clampDeltaBag(raw: unknown, currentHeroBag?: ResourceBag): Partial<ResourceBag> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const out: Partial<ResourceBag> = {};
  for (const key of ["food", "twigs", "shinies"] as ResourceKind[]) {
    const val = obj[key];
    if (typeof val !== "number" || !Number.isFinite(val)) continue;
    let delta = clamp(Math.round(val), -3, 3);
    if (currentHeroBag && delta < 0) {
      delta = -Math.min(currentHeroBag[key], Math.abs(delta));
    }
    if (delta !== 0) out[key] = delta;
  }
  return out;
}

/** Parses and validates AI free-will directives, group plans, trades, and Hero replies safely. */
export function parseWildlifeDirectiveResponse(
  rawContent: string,
  worldContext: NpcWorldContext,
  heroText?: string,
  targetSpecies?: BirdId | "all",
): WildlifeDirective {
  const baseline = generateLocalWildlifeDirective(worldContext, heroText, targetSpecies);
  const trimmed = rawContent.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  let parsed: Record<string, unknown> | null = null;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const value = JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
      if (value && typeof value === "object" && !Array.isArray(value)) {
        parsed = value as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }
  }

  if (!parsed) {
    return {
      directives: baseline.directives,
      groupPlan: baseline.groupPlan,
      windSensitivity: baseline.windSensitivity,
      focusLandmark: baseline.focusLandmark,
      observationEn: baseline.observationEn,
      observationBn: baseline.observationBn,
      heroReplyEn: baseline.heroReplyEn,
      heroReplyBn: baseline.heroReplyBn,
      trade: baseline.trade,
    };
  }

  const rawDirectives = parsed.directives && typeof parsed.directives === "object" && !Array.isArray(parsed.directives)
    ? (parsed.directives as Record<string, Record<string, unknown>>)
    : {};

  const directives = { ...baseline.directives };
  for (const bird of BIRDS) {
    const entry = rawDirectives[bird.id];
    if (!entry || typeof entry !== "object") continue;
    const base = baseline.directives[bird.id];
    const behaviorRaw = typeof entry.behavior === "string" ? entry.behavior.trim() : "";
    const behavior: BirdBehavior = VALID_BEHAVIORS.has(behaviorRaw as BirdBehavior)
      ? (behaviorRaw as BirdBehavior)
      : base.behavior;

    directives[bird.id] = {
      birdId: bird.id,
      behavior,
      altitudeOffset: typeof entry.altitudeOffset === "number" && Number.isFinite(entry.altitudeOffset)
        ? clamp(entry.altitudeOffset, -60, 95)
        : base.altitudeOffset,
      speedScale: typeof entry.speedScale === "number" && Number.isFinite(entry.speedScale)
        ? clamp(entry.speedScale, 0.65, 1.45)
        : base.speedScale,
      cohesion: typeof entry.cohesion === "number" && Number.isFinite(entry.cohesion)
        ? clamp(entry.cohesion, 0.2, 1.6)
        : base.cohesion,
      playerAffinity: typeof entry.playerAffinity === "number" && Number.isFinite(entry.playerAffinity)
        ? clamp(entry.playerAffinity, -1, 1)
        : base.playerAffinity,
      intentNoteEn: typeof entry.intentNoteEn === "string" ? entry.intentNoteEn.trim().slice(0, 60) : undefined,
      intentNoteBn: typeof entry.intentNoteBn === "string" ? entry.intentNoteBn.trim().slice(0, 60) : undefined,
    };
  }

  let groupPlan: FlockGroupPlan | null = baseline.groupPlan;
  if (parsed.groupPlan && typeof parsed.groupPlan === "object" && !Array.isArray(parsed.groupPlan)) {
    const gp = parsed.groupPlan as Record<string, unknown>;
    const initiator = typeof gp.initiator === "string" && VALID_BIRDS.has(gp.initiator as BirdId)
      ? (gp.initiator as BirdId)
      : "crow";
    const participants = Array.isArray(gp.participants)
      ? gp.participants.filter((p): p is BirdId => typeof p === "string" && VALID_BIRDS.has(p as BirdId))
      : [initiator];
    const callType = typeof gp.callType === "string" && VALID_CALLS.has(gp.callType as BirdCallType)
      ? (gp.callType as BirdCallType)
      : "gather";
    const activity = typeof gp.activity === "string" && VALID_BEHAVIORS.has(gp.activity as BirdBehavior)
      ? (gp.activity as BirdBehavior)
      : directives[initiator].behavior;
    const targetLandmark = typeof gp.targetLandmark === "string" ? (landmarkByKind(gp.targetLandmark)?.kind ?? null) : null;
    const resourceFocus = typeof gp.resourceFocus === "string" && VALID_RESOURCES.has(gp.resourceFocus as ResourceKind)
      ? (gp.resourceFocus as ResourceKind)
      : null;
    const summaryEn = typeof gp.summaryEn === "string" && gp.summaryEn.trim()
      ? gp.summaryEn.trim().slice(0, 180)
      : baseline.observationEn;
    const summaryBn = typeof gp.summaryBn === "string" && gp.summaryBn.trim()
      ? gp.summaryBn.trim().slice(0, 180)
      : baseline.observationBn;

    groupPlan = {
      initiator,
      participants: participants.length ? participants : [initiator],
      callType,
      activity,
      targetLandmark,
      resourceFocus,
      summaryEn,
      summaryBn,
    };
  }

  // A trade moves the hero's bag, so only accept one in reply to a hero message,
  // never on an autonomous tick.
  const heroSpoke = typeof heroText === "string" && heroText.trim().length > 0;
  let trade: TradeTransfer | null = null;
  if (heroSpoke && parsed.trade && typeof parsed.trade === "object" && !Array.isArray(parsed.trade)) {
    const tr = parsed.trade as Record<string, unknown>;
    const heroDelta = clampDeltaBag(tr.heroDelta, worldContext.economy?.heroBag);
    const flockDelta = clampDeltaBag(tr.flockDelta);
    if (Object.keys(heroDelta).length > 0 || Object.keys(flockDelta).length > 0) {
      trade = {
        heroDelta,
        flockDelta,
        noteEn: typeof tr.noteEn === "string" && tr.noteEn.trim() ? tr.noteEn.trim().slice(0, 120) : "Flock resource exchange",
        noteBn: typeof tr.noteBn === "string" && tr.noteBn.trim() ? tr.noteBn.trim().slice(0, 120) : "ঝাঁকের সাথে বিনিময়",
      };
    }
  }

  const windSensitivity = typeof parsed.windSensitivity === "number" && Number.isFinite(parsed.windSensitivity)
    ? clamp(parsed.windSensitivity, 0.4, 1.6)
    : baseline.windSensitivity;
  const focusRaw = typeof parsed.focusLandmark === "string" ? parsed.focusLandmark.trim() : "";
  const focusLandmark = landmarkByKind(focusRaw)?.kind ?? groupPlan?.targetLandmark ?? null;

  const observationEn = typeof parsed.observationEn === "string" && parsed.observationEn.trim()
    ? parsed.observationEn.trim().slice(0, 180)
    : (groupPlan?.summaryEn ?? baseline.observationEn);
  const observationBn = typeof parsed.observationBn === "string" && parsed.observationBn.trim()
    ? parsed.observationBn.trim().slice(0, 180)
    : (groupPlan?.summaryBn ?? baseline.observationBn);

  const heroReplyEn = typeof parsed.heroReplyEn === "string" && parsed.heroReplyEn.trim()
    ? parsed.heroReplyEn.trim().slice(0, 240)
    : baseline.heroReplyEn;
  const heroReplyBn = typeof parsed.heroReplyBn === "string" && parsed.heroReplyBn.trim()
    ? parsed.heroReplyBn.trim().slice(0, 240)
    : baseline.heroReplyBn;

  return {
    directives,
    groupPlan,
    windSensitivity,
    focusLandmark,
    observationEn,
    observationBn,
    heroReplyEn,
    heroReplyBn,
    trade,
  };
}
