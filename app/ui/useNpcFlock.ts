import { type RefObject, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { WeatherSnapshot } from "../atmosphere/weather-types";
import type { BirdId } from "../flight/birds";
import { generateLocalWildlifeDirective } from "../flight/npc-brain";
import {
  DEFAULT_NPC_FLOCK_SETTINGS,
  MAX_BIRD_LINES,
  MAX_DIRECTOR_NESTS,
  type BirdBehavior,
  type BirdCallType,
  type FlockEconomySnapshot,
  type FlockFeedEvent,
  type NpcBirdSnapshot,
  type NpcDirectorMemory,
  type NpcFlockSettings,
  type NpcWorldContext,
  type WildlifeDirective,
  NPC_CHAT_ENABLED,
} from "../flight/npc-types";
import type { FlightActions } from "../flight/types";
import type { Locale } from "../i18n";
import { readSavedNpcSettings, saveNpcSettings, subscribeToNpcSettings } from "./browser-preferences";

const DIRECTOR_INTERVAL_MS = 28_000;
const DEFAULT_AREA = "Hatirjheel Lake";

// One key for "has the director's world changed?", shared by the poller and the request itself.
function directorContextKey(playerBird: BirdId, areaLabel: string, weatherMode: string, isDay: boolean) {
  return `${playerBird}|${areaLabel || DEFAULT_AREA}|${weatherMode}|${isDay}`;
}

// What the director decided last time, as enums and its own last lines, so it can follow on
// from itself instead of starting fresh every 28 s.
function directorMemory(directive: WildlifeDirective, appliedAt: number): NpcDirectorMemory {
  const behaviors: Partial<Record<BirdId, BirdBehavior>> = {};
  for (const [id, entry] of Object.entries(directive.directives ?? {})) {
    if (entry?.behavior) behaviors[id as BirdId] = entry.behavior;
  }
  const plan = directive.groupPlan;
  const lastLines: string[] = [];
  for (const line of Array.isArray(directive.lines) ? directive.lines : []) {
    if (lastLines.length >= MAX_BIRD_LINES) break;
    if (typeof line?.text === "string" && line.text.trim()) lastLines.push(line.text.trim());
  }
  return {
    secondsAgo: Math.max(0, Math.round((Date.now() - appliedAt) / 1000)),
    source: directive.source ?? "local",
    behaviors,
    plan: plan ? { initiator: plan.initiator, callType: plan.callType, activity: plan.activity } : null,
    lastLines,
  };
}

const EMPTY_ECONOMY: FlockEconomySnapshot = {
  heroBag: { food: 2, twigs: 2, shinies: 1 },
  flockBag: { food: 6, twigs: 4, shinies: 3 },
  nests: [],
  totalTrades: 0,
  totalGifts: 0,
  averageEnergy: 80,
};

export function useNpcFlock({
  flightActionsRef,
  flying,
  paused,
  locale,
  birdId,
  areaLabel,
  nearestLandmark,
  weather,
  skyPresetId,
  skyIsDay,
}: {
  flightActionsRef: RefObject<FlightActions | null>;
  flying: boolean;
  paused: boolean;
  locale: Locale;
  birdId: BirdId;
  areaLabel: string;
  nearestLandmark: string;
  weather: WeatherSnapshot;
  skyPresetId: string;
  skyIsDay: boolean;
}) {
  const settings = useSyncExternalStore(
    subscribeToNpcSettings,
    readSavedNpcSettings,
    () => DEFAULT_NPC_FLOCK_SETTINGS,
  );
  const [snapshots, setSnapshots] = useState<NpcBirdSnapshot[]>([]);
  const [economy, setEconomy] = useState<FlockEconomySnapshot>(EMPTY_ECONOMY);
  const [feed, setFeed] = useState<FlockFeedEvent[]>([]);
  const [directive, setDirective] = useState<WildlifeDirective>(() => generateLocalWildlifeDirective({
    locale: "en",
    playerBird: "crow",
    area: DEFAULT_AREA,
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
  }));
  const [directing, setDirecting] = useState(false);
  const [sendingText, setSendingText] = useState(false);

  const settingsRef = useRef(settings);
  const directingRef = useRef(false);
  const sendingTextRef = useRef(false);
  // Every /api/npc request takes the next number; only the latest one may apply its directive.
  const requestSeqRef = useRef(0);
  const lastDirectorAtRef = useRef(0);
  const lastContextKeyRef = useRef("");
  const recentHeroCallRef = useRef<BirdCallType | null>(null);
  // The directive last handed to the flock (any path), for the next request's memory.
  const lastAppliedRef = useRef<{ directive: WildlifeDirective; at: number } | null>(null);
  const feedSeqRef = useRef(0);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const appendFeed = useCallback((entry: Omit<FlockFeedEvent, "eventId" | "timestamp">) => {
    const item: FlockFeedEvent = {
      ...entry,
      eventId: `ui-${++feedSeqRef.current}`,
      timestamp: Date.now(),
    };
    setFeed((prev) => [item, ...prev].slice(0, 18));
  }, []);

  // Pull the flock's own events (race starts, named replies, "no answer") in right away
  // instead of waiting for the 800 ms tick.
  const pullFlockEvents = useCallback(() => {
    const newEvents = flightActionsRef.current?.drainNpcEvents() ?? [];
    if (newEvents.length > 0) setFeed((prev) => [...newEvents.reverse(), ...prev].slice(0, 18));
  }, [flightActionsRef]);

  useEffect(() => {
    flightActionsRef.current?.setNpcsEnabled(settings.npcsVisible);
    flightActionsRef.current?.setNpcDensity(settings.density);
  }, [settings.density, settings.npcsVisible, flightActionsRef]);

  const updateSettings = useCallback((patch: Partial<NpcFlockSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    saveNpcSettings(next);
    if (patch.npcsVisible !== undefined) {
      flightActionsRef.current?.setNpcsEnabled(patch.npcsVisible);
    }
    if (patch.density !== undefined) {
      flightActionsRef.current?.setNpcDensity(patch.density);
    }
  }, [flightActionsRef]);

  const buildWorldContext = useCallback((): NpcWorldContext => {
    const live = flightActionsRef.current?.readFlightSnapshot() ?? null;
    const flight = live ?? {
      altitude: 130,
      speed: 44,
      verticalSpeed: 0,
      resting: false,
      waterNearby: 0.4,
      wooded: false,
    };
    const econ = flightActionsRef.current?.readNpcEconomy();
    // The real birds around the hero right now, and what the director said last time
    // (undefined fields are simply left out of the JSON body).
    const scene = flightActionsRef.current?.readNpcScene();
    const last = lastAppliedRef.current;
    return {
      heroX: live ? Math.round(live.x) : undefined,
      heroZ: live ? Math.round(live.z) : undefined,
      scene,
      memory: last ? directorMemory(last.directive, last.at) : undefined,
      locale,
      playerBird: birdId,
      area: areaLabel || DEFAULT_AREA,
      nearestLandmark,
      altitude: flight.altitude,
      speed: flight.speed,
      verticalSpeed: flight.verticalSpeed,
      resting: flight.resting,
      waterNearby: flight.waterNearby,
      wooded: flight.wooded,
      weatherMode: weather.mode,
      weatherLabel: weather.label,
      temperature: weather.temperature,
      windSpeed: weather.windSpeed,
      skyPreset: skyPresetId,
      isDay: skyIsDay,
      // Only the nearest nests, nearest first: the server keeps the first MAX_DIRECTOR_NESTS it gets.
      economy: econ
        ? { ...econ, nests: [...econ.nests].sort((a, b) => a.distance - b.distance).slice(0, MAX_DIRECTOR_NESTS) }
        : undefined,
      recentHeroCall: recentHeroCallRef.current,
    };
  }, [areaLabel, birdId, flightActionsRef, locale, nearestLandmark, skyIsDay, skyPresetId, weather]);

  const refreshDirective = useCallback(async (recordFeed = false) => {
    // A hero message in flight must not be superseded by a background refresh.
    if (directingRef.current || sendingTextRef.current || !settingsRef.current.npcsVisible) return;
    const worldContext = buildWorldContext();
    lastDirectorAtRef.current = Date.now();
    lastContextKeyRef.current = directorContextKey(
      worldContext.playerBird,
      worldContext.area,
      worldContext.weatherMode,
      worldContext.isDay,
    );

    const seq = ++requestSeqRef.current;
    directingRef.current = true;
    setDirecting(true);
    try {
      const response = await fetch("/api/npc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "direct",
          worldContext,
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const next = await response.json() as WildlifeDirective;
      // A newer request (e.g. a hero message) has taken over; drop this stale reply.
      if (seq !== requestSeqRef.current) return;
      lastAppliedRef.current = { directive: next, at: Date.now() };
      flightActionsRef.current?.applyNpcDirective(next);
      setDirective(next);
      if (recordFeed) {
        const summary = locale === "bn"
          ? (next.groupPlan?.summaryBn ?? next.observationBn)
          : (next.groupPlan?.summaryEn ?? next.observationEn);
        appendFeed({
          kind: "flock",
          actor: "flock",
          title: locale === "bn" ? "ঝাঁক" : "Flock",
          detail: summary,
          callType: next.groupPlan?.callType,
        });
      }
    } catch {
      if (seq !== requestSeqRef.current) return;
      const fallback = generateLocalWildlifeDirective(worldContext);
      lastAppliedRef.current = { directive: fallback, at: Date.now() };
      flightActionsRef.current?.applyNpcDirective(fallback);
      setDirective(fallback);
    } finally {
      directingRef.current = false;
      setDirecting(false);
    }
  }, [appendFeed, buildWorldContext, flightActionsRef, locale]);

  const emitHeroCall = useCallback((callType: BirdCallType) => {
    if (!settingsRef.current.npcsVisible) return;
    recentHeroCallRef.current = callType;
    const responders = flightActionsRef.current?.emitHeroCall(callType) ?? 0;
    const nextEcon = flightActionsRef.current?.readNpcEconomy();
    if (nextEcon) setEconomy(nextEcon);
    // With nobody in earshot the flock itself posts "No birds close enough to hear you".
    if (responders > 0) {
      appendFeed({
        kind: "hero_call",
        actor: "hero",
        title: locale === "bn" ? "তোমার ডাক" : "Hero call",
        detail: locale === "bn"
          ? `${responders}টি পাখি সাড়া দিয়েছে`
          : `${responders} nearby bird${responders === 1 ? "" : "s"} answered`,
        callType,
      });
    }
    pullFlockEvents();
  }, [appendFeed, flightActionsRef, locale, pullFlockEvents]);

  const sendHeroText = useCallback(async (rawText: string, targetSpecies: BirdId | "all" = "all") => {
    const text = rawText.trim();
    if (!NPC_CHAT_ENABLED || !text || sendingTextRef.current || !settingsRef.current.npcsVisible) return;
    sendingTextRef.current = true;
    setSendingText(true);

    // A quiet courtesy gather: no "no answer" line and no answer bark on this path.
    flightActionsRef.current?.emitHeroCall("gather", true);
    flightActionsRef.current?.npcThinking(targetSpecies);
    appendFeed({
      kind: "hero_text",
      actor: "hero",
      title: locale === "bn" ? "তুমি" : "You",
      detail: text,
    });

    const worldContext = buildWorldContext();
    // Taking a new sequence number makes any in-flight background refresh stale, and pushing
    // lastDirectorAt forward keeps the poller from starting a new one straight away.
    const seq = ++requestSeqRef.current;
    lastDirectorAtRef.current = Date.now();
    lastContextKeyRef.current = directorContextKey(
      worldContext.playerBird,
      worldContext.area,
      worldContext.weatherMode,
      worldContext.isDay,
    );
    try {
      const response = await fetch("/api/npc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "message",
          message: text,
          targetSpecies,
          worldContext,
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const next = await response.json() as WildlifeDirective;
      if (seq !== requestSeqRef.current) return;
      lastDirectorAtRef.current = Date.now();
      // A named bird speaks the reply (bubble + feed line); only fall back to a "Flock" line
      // when no bird could (flock hidden, no scene yet).
      lastAppliedRef.current = { directive: next, at: Date.now() };
      const speaker = flightActionsRef.current?.applyNpcDirective(next, true) ?? null;
      setDirective(next);
      const nextEcon = flightActionsRef.current?.readNpcEconomy();
      if (nextEcon) setEconomy(nextEcon);

      if (!speaker) {
        const reply = locale === "bn"
          ? (next.heroReplyBn || next.observationBn)
          : (next.heroReplyEn || next.observationEn);
        appendFeed({
          kind: "flock",
          actor: "flock",
          title: locale === "bn" ? "ঝাঁক" : "Flock",
          detail: reply,
          callType: next.groupPlan?.callType,
        });
      }
      pullFlockEvents();
    } catch {
      if (seq !== requestSeqRef.current) return;
      lastDirectorAtRef.current = Date.now();
      const fallback = generateLocalWildlifeDirective(worldContext, text, targetSpecies);
      lastAppliedRef.current = { directive: fallback, at: Date.now() };
      const speaker = flightActionsRef.current?.applyNpcDirective(fallback, true) ?? null;
      setDirective(fallback);
      if (!speaker) {
        appendFeed({
          kind: "flock",
          actor: "flock",
          title: locale === "bn" ? "ঝাঁক" : "Flock",
          detail: locale === "bn" ? (fallback.heroReplyBn || fallback.observationBn) : (fallback.heroReplyEn || fallback.observationEn),
        });
      }
      pullFlockEvents();
    } finally {
      sendingTextRef.current = false;
      setSendingText(false);
    }
  }, [appendFeed, buildWorldContext, flightActionsRef, locale, pullFlockEvents]);

  useEffect(() => {
    if (!flying) return;
    const tick = () => {
      // Night and rain colour what the wild birds grumble about.
      flightActionsRef.current?.setNpcAmbience(!skyIsDay, weather.mode === "rain" || weather.mode === "storm");
      const nextSnaps = flightActionsRef.current?.readNpcSnapshots() ?? [];
      setSnapshots(nextSnaps);
      const nextEcon = flightActionsRef.current?.readNpcEconomy();
      if (nextEcon) setEconomy(nextEcon);

      const newEvents = flightActionsRef.current?.drainNpcEvents() ?? [];
      if (newEvents.length > 0) {
        setFeed((prev) => [...newEvents.reverse(), ...prev].slice(0, 18));
      }

      if (paused || !settingsRef.current.npcsVisible || directingRef.current || sendingTextRef.current) return;

      const now = Date.now();
      const contextKey = directorContextKey(birdId, areaLabel, weather.mode, skyIsDay);
      const contextChanged = contextKey !== lastContextKeyRef.current;
      const elapsed = now - lastDirectorAtRef.current;

      if (lastDirectorAtRef.current === 0 || elapsed >= DIRECTOR_INTERVAL_MS || (contextChanged && elapsed >= 14_000)) {
        void refreshDirective(lastDirectorAtRef.current > 0);
      }
    };

    tick();
    const timer = window.setInterval(tick, 800);
    return () => window.clearInterval(timer);
  }, [areaLabel, birdId, flightActionsRef, flying, paused, refreshDirective, skyIsDay, weather.mode]);

  const nearbyCount = snapshots.filter((s) => s.distance <= 350).length;

  return {
    settings,
    updateSettings,
    snapshots,
    economy,
    feed,
    nearbyCount,
    directive,
    directing,
    sendingText,
    emitHeroCall,
    sendHeroText,
    refreshDirective,
  };
}
