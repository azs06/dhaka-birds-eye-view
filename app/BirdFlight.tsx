"use client";

import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { readConditions, type Conditions } from "./atmosphere/seasons";
import type { Lens } from "./flight/photography";
import { duskPainting, dhakaInstantAtHour, solarPosition, resolveSky, type SkyPreset } from "./atmosphere/sky";
import { DEFAULT_WEATHER, type WeatherSnapshot, type WeatherStatus } from "./atmosphere/weather-types";
import type { FlightAudio } from "./audio/flight-audio";
import { type Bird, type BirdId, birdById, readBird, subscribeToBird } from "./flight/birds";
import type { CameraMode } from "./flight/camera-mode";
import type { Journey } from "./flight/journeys";
import type { FlightActions } from "./flight/types";
import { useFlightScene } from "./flight/useFlightScene";
import { type Locale, STRINGS, chooseLocale, localDigits, placeName, readLocale, stationText, subscribeToLocale, weatherLabel } from "./i18n";
import { BootLoader } from "./ui/BootLoader";
import { MUTED_KEY, saveSoundSetting, noopSubscribe, readCameraModeFromUrl, readOpeningBird, readOpeningTitleArt, readPortraitPhone, readReducedMotion, readSkyPresetFromUrl, readTouchPreference, readWelcomeLiveIsDay, subscribeToPointerKind, subscribeToPortraitPhone, subscribeToReducedMotion } from "./ui/browser-preferences";
import { FlightTouchControls } from "./ui/FlightTouchControls";
import { HudIcon, weatherIconName } from "./ui/HudIcon";
import { SKY_NOTE_KEYS, SKY_PRESET_KEYS } from "./ui/label-keys";
import { MiniMap } from "./ui/MiniMap";
import { NpcPanel } from "./ui/NpcPanel";
import type { HudOpen } from "./ui/panel-types";
import { PauseOverlay } from "./ui/PauseOverlay";
import { PlacePanel } from "./ui/PlacePanel";
import { RadioControls } from "./ui/RadioControls";
import { ReadoutPanel } from "./ui/ReadoutPanel";
import { SettingsPanel } from "./ui/SettingsPanel";
import { TakeOffMenu } from "./ui/TakeOffMenu";
import { TitleSky } from "./ui/TitleSky";
import { useBootSequence } from "./ui/useBootSequence";
import { useFlightHotkeys } from "./ui/useFlightHotkeys";
import { useFlightRadio, useRadioPauseSync } from "./ui/useFlightRadio";
import { useHudKeys, useHudIdle, useSheetHold } from "./ui/useHudChrome";
import { useNpcFlock } from "./ui/useNpcFlock";
import { useShareView } from "./ui/useShareView";
import { useSoundVolume } from "./ui/useSoundVolume";
import { useTakeOffMenuFocus, useTakeOffMenuKeys } from "./ui/useTakeOffMenu";
import { useTitleSky, useTitleStageDecode } from "./ui/useTitleSky";
import { type DhakaLandmark, LAUNCH_SITES } from "./world/landmark-data";
import type { MapStatus } from "./world/types";

export function BirdFlight() {
  const mountRef = useRef<HTMLDivElement>(null);
  const speedRef = useRef<HTMLSpanElement>(null);
  const altitudeRef = useRef<HTMLSpanElement>(null);
  const verticalSpeedRef = useRef<HTMLSpanElement>(null);
  const compassRef = useRef<HTMLSpanElement>(null);
  const flightModeRef = useRef<HTMLSpanElement>(null);
  const flightEffectRef = useRef<HTMLDivElement>(null);
  const mapBirdRef = useRef<HTMLDivElement>(null);
  const perchPromptRef = useRef<HTMLDivElement>(null);
  const perchLabelRef = useRef<HTMLSpanElement>(null);
  const perchRangeRef = useRef<HTMLElement>(null);
  const landmarkRangeRef = useRef<HTMLSpanElement>(null);
  // On a phone the map and the settings open as sheets that hold the flight
  // still without raising the pause dialog. This records that hold.
  const sheetHoldRef = useRef(false);
  const startingFlightRef = useRef(false);
  const flyingRef = useRef(false);
  const pausedRef = useRef(false);
  const restingRef = useRef(false);
  const [journey, setJourney] = useState<Journey>("city");
  const journeyRef = useRef<Journey>("city");
  const driftRef = useRef(false);
  const driftPickWaypointRef = useRef(true);
  const hudHiddenRef = useRef(false);
  const cameraModeRef = useRef<CameraMode>("CHASE");
  const audioRef = useRef<FlightAudio | null>(null);
  const focusLandmarkRef = useRef<(kind: DhakaLandmark["kind"] | null) => boolean>(() => false);
  const flightActionsRef = useRef<FlightActions | null>(null);
  const setSkyHourRef = useRef<(hour: number | null) => void>(() => {});
  const resumeButtonRef = useRef<HTMLButtonElement>(null);
  // Escape has to know what is currently on screen, but the world effect never
  // re-runs. A ref kept fresh by a tiny effect bridges that gap.
  const dismissOverlayRef = useRef<() => boolean>(() => false);
  // English is what the server renders; the visitor's language swaps in on the client.
  const locale = useSyncExternalStore(subscribeToLocale, readLocale, () => "en" as Locale);
  const t = STRINGS[locale];
  const localeRef = useRef<Locale>("en");
  const relabelRef = useRef<(locale: Locale) => void>(() => {});
  // The crow is what the server renders; the visitor's bird swaps in on the client.
  const birdId = useSyncExternalStore(subscribeToBird, readBird, () => "crow" as BirdId);
  const openingBird = useSyncExternalStore(noopSubscribe, readOpeningBird, () => "crow" as BirdId);
  const openingArt = useSyncExternalStore(noopSubscribe, readOpeningTitleArt, () => "dawn" as const);
  const birdRef = useRef<BirdId>("crow");
  const requestedBirdIdRef = useRef<BirdId | null>(null);
  const mountedBirdIdRef = useRef<BirdId | null>(null);
  const birdReadyWaitersRef = useRef<Array<() => void>>([]);
  const loadBirdRef = useRef<(bird: Bird, preview: boolean) => void>(() => {});
  const requestShadowUpdateRef = useRef<() => void>(() => {});
  const wakeRenderLoopRef = useRef<() => void>(() => {});
  const titleLeavingRef = useRef(false);
  const titleLeavingTimerRef = useRef<number | null>(null);
  const [flying, setFlying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [resting, setResting] = useState(false);
  const [driftOn, setDriftOn] = useState(false);
  const urlCameraMode = useSyncExternalStore(noopSubscribe, readCameraModeFromUrl, () => "CHASE" as CameraMode);
  const [chosenCameraMode, setChosenCameraMode] = useState<CameraMode | null>(null);
  const cameraMode = chosenCameraMode ?? urlCameraMode;
  const [inspecting, setInspecting] = useState(false);
  // The title opens on the sky alone; any key brings up the take-off menu.
  const [titleBeat, setTitleBeat] = useState<"title" | "menu">("title");
  const [menuOpen, setMenuOpen] = useState<"" | "bird" | "site" | "sky">("");
  const [titleLeaving, setTitleLeaving] = useState(false);
  const [titleReturning, setTitleReturning] = useState(false);
  // In flight only five small controls are on screen. Each opens its panel in
  // place, one at a time.
  const [hudOpen, setHudOpen] = useState<HudOpen>("");
  const [hudHidden, setHudHidden] = useState(false);
  const [areaLabel, setAreaLabel] = useState("");
  const [nearestLandmark, setNearestLandmark] = useState("");
  const [soundOn, setSoundOn] = useState(false);
  // A coarse pointer with no hover means there is no mouse, which is exactly when
  // the keyboard-only HUD is useless and the thumb controls have to appear.
  const touchDevice = useSyncExternalStore(subscribeToPointerKind, readTouchPreference, () => false);
  const portraitPhone = useSyncExternalStore(subscribeToPortraitPhone, readPortraitPhone, () => false);
  const prefersReducedMotion = useSyncExternalStore(subscribeToReducedMotion, readReducedMotion, () => false);
  const welcomeLiveIsDay = useSyncExternalStore(noopSubscribe, readWelcomeLiveIsDay, () => true);
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [mapStatus, setMapStatus] = useState<MapStatus>("loading");
  const [sceneReady, setSceneReady] = useState(false);
  const [birdModelReady, setBirdModelReady] = useState(false);
  const [mapDownloadProgress, setMapDownloadProgress] = useState(0);
  const [mapBuildStage, setMapBuildStage] = useState<"downloading" | "osm" | "tiles" | "done">("downloading");
  const [bootLeaving, setBootLeaving] = useState(false);
  const [bootDismissed, setBootDismissed] = useState(false);
  const [launchSiteId, setLaunchSiteId] = useState<string | null>(null);
  const [weatherStatus, setWeatherStatus] = useState<WeatherStatus>("loading");
  const [weather, setWeather] = useState<WeatherSnapshot>(DEFAULT_WEATHER);
  // A shared link can pin the sky; once the player picks an hour their choice wins.
  const search = useSyncExternalStore(noopSubscribe, () => window.location.search, () => "");
  const [chosenConditions, setChosenConditions] = useState<Conditions | null>(null);
  const conditions = chosenConditions ?? readConditions(search);
  const setLens = useCallback((lens: Lens | null) => flightActionsRef.current?.setLens(lens), []);
  const urlSkyPresetId = useSyncExternalStore(noopSubscribe, readSkyPresetFromUrl, () => "live");
  const [chosenSkyPresetId, setChosenSkyPresetId] = useState<string | null>(null);
  const skyPresetId = chosenSkyPresetId ?? urlSkyPresetId;
  // With an hour pinned, the sun/moon glyph has to follow the rendered sky rather
  // than the live observation, or the HUD contradicts the window.
  const selectedSky = resolveSky(skyPresetId);
  const skyPresetHour = selectedSky.hour;
  const liveIsDay = weatherStatus === "live" ? weather.isDay : welcomeLiveIsDay;
  const skyIsDay = skyPresetHour === null ? liveIsDay : solarPosition(new Date(dhakaInstantAtHour(skyPresetHour))).elevation > -0.014;

  // Hand the language to everything outside React's render: the frame loop,
  // the canvas labels in the scene, and the document itself.
  useEffect(() => {
    localeRef.current = locale;
    document.documentElement.lang = locale;
    relabelRef.current(locale);
    // Webfonts load asynchronously; redraw the 3D label canvases once the active
    // face (Archivo in English, Anek Bangla in Bengali) is ready.
    let cancelled = false;
    const styles = getComputedStyle(document.body);
    const family = (locale === "bn"
      ? styles.getPropertyValue("--font-bangla")
      : styles.getPropertyValue("--font-latin-display")).trim();
    const sample = locale === "bn" ? "ঢাকা" : "Dhaka";
    const spec = locale === "bn" ? `600 34px ${family}` : `600 28px ${family}`;
    if (family) {
      void document.fonts.load(spec, sample).then(() => {
        if (!cancelled) relabelRef.current(locale);
      }).catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [locale]);

  // Swap the model in the running scene when the bird changes. While the opaque
  // welcome screen covers the 3D world, defer GLB parsing until after the sky
  // entrance settles so main-thread work never lands mid-wingbeat.
  useEffect(() => {
    birdRef.current = birdId;
    if (mountedBirdIdRef.current === birdId && requestedBirdIdRef.current === birdId) return;
    if (flyingRef.current) {
      loadBirdRef.current(birdById(birdId), false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (mountedBirdIdRef.current !== birdRef.current) {
        loadBirdRef.current(birdById(birdRef.current), false);
      }
    }, 1_850);
    return () => window.clearTimeout(timer);
  }, [birdId]);

  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  const { radioRef, radioStatus, radioVolume, setRadioVolume, selectedRadioStation, toggleRadio, cycleRadio } = useFlightRadio(audioRef);

  const selectedStationText = stationText(locale, selectedRadioStation);

  // The pause overlay is a modal dialog, so keyboard focus has to move into it.
  useEffect(() => {
    if (paused) resumeButtonRef.current?.focus();
  }, [paused]);

  const menuFocus = useTakeOffMenuFocus(setMenuOpen);
  const { focusMenuTile, closeMenuAndFocusTile } = menuFocus;

  // Topmost-first dismissal order, so Escape always removes exactly one layer.
  useEffect(() => {
    dismissOverlayRef.current = () => {
      if (hudOpen) {
        setHudOpen("");
        return true;
      }
      if (menuOpen) {
        const activeMenu = menuOpen;
        closeMenuAndFocusTile(activeMenu);
        return true;
      }
      return false;
    };
  }, [closeMenuAndFocusTile, hudOpen, menuOpen]);

  const { soundVolume, changeSoundVolume, windVolume, changeWindVolume } = useSoundVolume(audioRef);
  useRadioPauseSync({ radioRef, flying, paused });

  const toggleDrift = useCallback(() => {
    if (pausedRef.current && !sheetHoldRef.current) return;
    const next = !driftRef.current;
    driftRef.current = next;
    setDriftOn(next);
    if (next) {
      driftPickWaypointRef.current = true;
      flightActionsRef.current?.releaseInspection();
      if (restingRef.current) flightActionsRef.current?.togglePerch();
    }
  }, []);

  const npcFlock = useNpcFlock({
    flightActionsRef, flying, paused, locale, birdId, areaLabel, nearestLandmark, weather, skyPresetId, skyIsDay,
  });

  useFlightHotkeys({ flyingRef, pausedRef, toggleRadio, cycleRadio, toggleDrift, emitHeroCall: npcFlock.emitHeroCall });

  useFlightScene({
    mountRef, speedRef, altitudeRef, verticalSpeedRef, compassRef, flightModeRef, flightEffectRef,
    mapBirdRef, perchPromptRef, perchLabelRef, perchRangeRef, landmarkRangeRef, sheetHoldRef, flyingRef,
    pausedRef, restingRef, journeyRef, driftRef, driftPickWaypointRef, hudHiddenRef, cameraModeRef, audioRef,
    focusLandmarkRef, flightActionsRef, setSkyHourRef, dismissOverlayRef, localeRef, relabelRef, birdRef,
    requestedBirdIdRef, mountedBirdIdRef, birdReadyWaitersRef, loadBirdRef, requestShadowUpdateRef,
    wakeRenderLoopRef, titleLeavingRef, titleLeavingTimerRef, setPaused, setResting, setDriftOn,
    setChosenCameraMode, setInspecting, setAreaLabel, setNearestLandmark, setMapStatus, setSceneReady, setBirdModelReady,
    setMapDownloadProgress, setMapBuildStage, setWeatherStatus, setWeather,
  });

  // Stable identities: TouchStick holds these in effects and would otherwise
  // re-register (and zero the axes) on every parent render.
  const setFlightAxes = useCallback((turn: number, climb: number) => {
    flightActionsRef.current?.setAxes(turn, climb);
  }, []);
  const holdFlightKey = useCallback((code: string, held: boolean) => {
    flightActionsRef.current?.setHold(code, held);
  }, []);
  const releaseInspectionCamera = useCallback(() => {
    flightActionsRef.current?.releaseInspection();
  }, []);
  const chooseSkyPreset = useCallback((preset: SkyPreset) => {
    setChosenSkyPresetId(preset.id);
    setSkyHourRef.current(preset.hour);
  }, []);

  const { shareState, sharedLink, shareView, savePhoto, photoState } = useShareView({ flightActionsRef, cameraMode, skyPresetId, conditions });

  const beginFlight = useCallback(async () => {
    if (startingFlightRef.current || flyingRef.current) return;
    startingFlightRef.current = true;
    try {
      // Unlock Web Audio inside the gesture, before waiting on the bird model.
      const startingAudio = audioRef.current?.start();
      const wantedBird = birdRef.current;
      if (mountedBirdIdRef.current !== wantedBird) {
        if (requestedBirdIdRef.current !== wantedBird) {
          loadBirdRef.current(birdById(wantedBird), false);
        }
        await new Promise<void>((resolve) => {
          if (mountedBirdIdRef.current === wantedBird) {
            resolve();
            return;
          }
          const cap = window.setTimeout(resolve, 350);
          birdReadyWaitersRef.current.push(() => {
            window.clearTimeout(cap);
            resolve();
          });
        });
      }
      if (titleLeavingTimerRef.current !== null) {
        window.clearTimeout(titleLeavingTimerRef.current);
        titleLeavingTimerRef.current = null;
      }
      flyingRef.current = true;
      pausedRef.current = false;
      restingRef.current = false;
      titleLeavingRef.current = true;
      wakeRenderLoopRef.current();
      requestShadowUpdateRef.current();
      setFlying(true);
      setPaused(false);
      setResting(false);
      setMenuOpen("");
      setHudOpen("");
      setTitleReturning(false);
      // The painted sky fades out over the swoop down into the chase camera.
      setTitleLeaving(true);
      titleLeavingTimerRef.current = window.setTimeout(() => {
        titleLeavingTimerRef.current = null;
        titleLeavingRef.current = false;
        setTitleLeaving(false);
      }, 1_400);
      setSoundOn(await startingAudio ?? false);
    } finally {
      startingFlightRef.current = false;
    }
  }, []);

  const chooseLaunchSite = useCallback((site: (typeof LAUNCH_SITES)[number]) => {
    setLaunchSiteId(site.id);
    flightActionsRef.current?.spawnAt(site.lat, site.lon, site.alt);
  }, []);

  const bootVisible = !bootDismissed && !flying;
  const bootBlocking = bootVisible && !bootLeaving;

  useEffect(() => {
    if (flying || bootBlocking || titleBeat !== "menu") return;
    const prepare = () => audioRef.current?.prepare();
    if (typeof window.requestIdleCallback === "function") {
      const idle = window.requestIdleCallback(prepare);
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(prepare, 350);
    return () => window.clearTimeout(timer);
  }, [bootBlocking, flying, titleBeat]);

  useTakeOffMenuKeys({
    takeOffTileRef: menuFocus.takeOffTileRef, menuListRefs: menuFocus.menuListRefs,
    menuFocusIntentRef: menuFocus.menuFocusIntentRef, flying, titleBeat, setTitleBeat, menuOpen,
    focusMenuTile, beginFlight, bootBlocking,
  });
  useHudKeys({
    hudHiddenRef, flying, paused, setHudOpen, setHudHidden,
  });
  const hudIdle = useHudIdle(flying);

  // A phone's map, flock and settings sheets cover most of the screen, so they hold
  // the flight still while they are open and let it go when they close.
  const sheetOpen = touchDevice && flying && !paused && (hudOpen === "map" || hudOpen === "more" || hudOpen === "npc");
  useSheetHold({
    sheetHoldRef, pausedRef, audioRef, sheetOpen,
  });

  const toggleSound = async () => {
    const enabled = await audioRef.current?.toggle() ?? false;
    if (pausedRef.current && enabled) audioRef.current?.pause();
    saveSoundSetting(MUTED_KEY, enabled ? 0 : 1);
    setSoundOn(enabled);
  };

  const togglePause = () => {
    if (!flyingRef.current) return;
    if (sheetHoldRef.current) {
      // Turn the sheet's hold into a real pause rather than releasing it.
      sheetHoldRef.current = false;
      setHudOpen("");
      setPaused(true);
      return;
    }
    const nextPaused = !pausedRef.current;
    pausedRef.current = nextPaused;
    setPaused(nextPaused);
    if (nextPaused) {
      setHudOpen("");
      audioRef.current?.pause();
    } else audioRef.current?.resume();
  };

  const openSettings = () => {
    togglePause();
    setHudOpen("more");
  };

  const toggleHud = (panel: Exclude<typeof hudOpen, "">) => setHudOpen((open) => (open === panel ? "" : panel));

  // A click on the open sky closes whatever panel is up, as Escape does.
  const closeOnScene = (event: ReactPointerEvent<HTMLElement>) => {
    const target = event.target as Element;
    if (!flying) {
      if (menuOpen && !target.closest(".menu-w")) setMenuOpen("");
      return;
    }
    if (paused || !event.isPrimary || event.button !== 0 || target.closest(".hud, .title-screen")) return;
    if (hudOpen) {
      setHudOpen("");
      return;
    }
    // A tap that wakes a faded toolbar must not immediately hide it again.
    if (hudIdle && !hudHiddenRef.current) return;
    hudHiddenRef.current = !hudHiddenRef.current;
    setHudHidden(hudHiddenRef.current);
  };

  const selectedBird = birdById(birdId);
  const otherLocale: Locale = locale === "bn" ? "en" : "bn";
  const selectedSite = LAUNCH_SITES.find((site) => site.id === launchSiteId) ?? null;
  const skyName = (id: string) => t[SKY_PRESET_KEYS[id]] ?? localDigits(locale, id);
  const skyNote = (id: string) => t[SKY_NOTE_KEYS[id]] ?? t.dhakaTime;
  const areaName = areaLabel ? placeName(locale, areaLabel) : t.launchAnywhere;
  const weatherIconKey = weatherIconName(weather.mode, skyIsDay);
  // Night and dusk skies get the dusk painting; every other hour opens at dawn.
  // Live mode uses the latched Dhaka solar check so `/api/weather` arriving or
  // refreshing never yanks the welcome painting from dawn to dusk mid-visit.
  const titleArt = duskPainting(skyPresetId, welcomeLiveIsDay) ? "dusk" : "dawn";
  const stageReady = useTitleStageDecode({
    openingBird, openingArt, portraitPhone, prefersReducedMotion, hydrated,
  });
  const { bootProgress, bootPhaseLabel } = useBootSequence({
    t, prefersReducedMotion, hydrated, mapStatus, birdModelReady, mapDownloadProgress, mapBuildStage,
    bootLeaving, setBootLeaving, bootDismissed, setBootDismissed, stageReady, sceneReady,
  });
  const titleSky = useTitleSky({
    flyingRef, birdId, openingBird, openingArt, titleLeavingRef, flying, titleLeaving, portraitPhone,
    prefersReducedMotion, hydrated, titleArt,
  });
  const { birdActorSeqRef, setCustomSkyActors, setPickedSkyBird, setLeavingArt, pickTitleBird } = titleSky;

  // Back to the title, with the bird left where it is so the menu can change
  // the bird, the place or the sky before the next take-off.
  const backToStart = () => {
    if (restingRef.current) flightActionsRef.current?.togglePerch();
    flightActionsRef.current?.releaseInspection();
    sheetHoldRef.current = false;
    flyingRef.current = false;
    titleLeavingRef.current = false;
    pausedRef.current = false;
    restingRef.current = false;
    driftRef.current = false;
    audioRef.current?.pause();
    if (titleLeavingTimerRef.current !== null) {
      window.clearTimeout(titleLeavingTimerRef.current);
      titleLeavingTimerRef.current = null;
    }
    const currentBird = birdRef.current;
    const key = ++birdActorSeqRef.current;
    setCustomSkyActors([{ key, bird: currentBird, phase: "settled" }]);
    setPickedSkyBird(currentBird);
    setLeavingArt(null);
    setTitleLeaving(false);
    setTitleReturning(true);
    setFlying(false);
    setPaused(false);
    setResting(false);
    setDriftOn(false);
    setHudOpen("");
    hudHiddenRef.current = false;
    setHudHidden(false);
    setTitleBeat("menu");
  };

  const temperature = `${localDigits(locale, Math.round(weather.temperature))}°`;
  const radioActive = radioStatus === "playing" || radioStatus === "buffering";
  const radioStateText = radioStatus === "playing" ? t.radioStatePlaying : radioStatus === "buffering" ? t.radioStateTuning : radioStatus === "paused" ? t.radioStatePaused : radioStatus === "error" ? t.radioStateLost : t.radioStateOff;
  const panelHead = (title: string) => (
    <div className="hud-head">
      <h2>{title}</h2>
      <button type="button" className="hud-x" onClick={() => setHudOpen("")} aria-label={t.panelClose}><HudIcon name="close" /></button>
    </div>
  );
  const sheetNote = touchDevice ? <p className="sheet-paused"><HudIcon name="pause" />{t.sheetPaused}</p> : null;

  const shellClass = [
    "flight-shell",
    flying ? "in-flight" : "on-title",
    paused ? "is-paused" : "",
    hudOpen ? "has-open" : "",
    hudHidden ? "hud-hidden" : "",
    hudIdle && !hudOpen ? "hud-idle" : "",
    driftOn ? "is-drifting" : "",
    sheetOpen ? "sheet-open" : "",
  ].filter(Boolean).join(" ");

  return (
    <main className={shellClass} lang={locale} onPointerDown={closeOnScene}>
      <div ref={mountRef} className="world" aria-label={t.worldLabel} />
      <div className="atmosphere" data-weather={weather.mode} data-daylight={skyIsDay ? "day" : "night"} />
      <div ref={flightEffectRef} className="flight-dynamics" aria-hidden="true" />

      {(!flying || titleLeaving) && (
        <section
          className={`title-screen beat-${titleBeat}${flying ? " leaving" : titleReturning ? " returning" : ""}`}
          aria-label={t.titleScreen}
          onAnimationEnd={(event) => {
            if (event.target === event.currentTarget && titleReturning) setTitleReturning(false);
          }}
          onClick={(event) => {
            if (!bootBlocking && titleBeat === "title" && !(event.target as Element).closest("button, a")) setTitleBeat("menu");
          }}
        >
          <TitleSky {...titleSky} titleArt={titleArt} hydrated={hydrated} stageReady={stageReady} prefersReducedMotion={prefersReducedMotion} />
          <div className="title-shade" aria-hidden="true" />
          <div className="title-top">
            <span className="title-mark"><HudIcon name="brand" className="brand-icon" /><span>{t.titleNameA} {t.titleNameB}</span></span>
            {!bootVisible && mapStatus !== "loading" && weatherStatus !== "loading" && (
              <span className={`title-live ${mapStatus}`} role="status">
                <i />
                {`${skyPresetId === "live" ? t.liveSky : skyName(skyPresetId)} · ${weatherLabel(locale, weather.label)} · ${temperature}`}
              </span>
            )}
            <button type="button" className="hud-chip" lang={otherLocale} onClick={() => chooseLocale(otherLocale)}>
              <HudIcon name="lang" />{otherLocale === "bn" ? "বাংলা" : "English"}
            </button>
            <button type="button" className="hud-chip icon" onClick={toggleSound} aria-label={soundOn ? t.soundMute : t.soundEnable} aria-pressed={soundOn}>
              <HudIcon name={soundOn ? "sound" : "mute"} />
            </button>
          </div>

          <div className="title-hero" aria-hidden={titleBeat === "menu"} inert={titleBeat === "menu"}>
            <h1 className="title-name"><span>{t.titleNameA}</span> <span>{t.titleNameB}</span></h1>
            <p>{t.titleTagline}</p>
            {/* The loader lives where the prompt will be: the rule under the title
                fills while Dhaka builds, then hands the same spot to "press any key". */}
            <div className="title-slot" data-booting={bootBlocking || undefined}>
              {bootVisible && (
                <BootLoader
                  locale={locale} t={t} hydrated={hydrated} bootLeaving={bootLeaving}
                  bootProgress={bootProgress} bootPhaseLabel={bootPhaseLabel}
                />
              )}
              <button type="button" className="title-any" onClick={() => setTitleBeat("menu")} aria-label={t.titleWake} aria-hidden={bootBlocking || undefined} inert={bootBlocking}>
                {touchDevice ? t.titleTap : t.titlePressKey}
              </button>
            </div>
          </div>

          <TakeOffMenu
            {...menuFocus}
            locale={locale} t={t} birdId={birdId} titleBeat={titleBeat} menuOpen={menuOpen}
            setMenuOpen={setMenuOpen} touchDevice={touchDevice} launchSiteId={launchSiteId}
            skyPresetId={skyPresetId} chooseSkyPreset={chooseSkyPreset} beginFlight={beginFlight} watchDhaka={() => { if (!driftRef.current) toggleDrift(); void beginFlight(); }}
            chooseLaunchSite={chooseLaunchSite} bootBlocking={bootBlocking} selectedBird={selectedBird}
            otherLocale={otherLocale} selectedSite={selectedSite} selectedSky={selectedSky}
            skyName={skyName} skyNote={skyNote} weatherIconKey={weatherIconKey}
            pickTitleBird={pickTitleBird}
          />
        </section>
      )}

      {flying && (
        <>
          <div className="hud" aria-hidden={paused || hudHidden} inert={paused || hudHidden}>
          {/* Top left: where you are, the weather, the sky and the radio. */}
          <PlacePanel
            conditions={conditions} setLens={setLens} chooseConditions={next => {
              setChosenConditions(next);
              flightActionsRef.current?.setConditions(next);
            }}
            locale={locale} t={t} hudOpen={hudOpen} paused={paused || sheetOpen} weather={weather} skyPresetId={skyPresetId}
            shareState={shareState} sharedLink={sharedLink} chooseSkyPreset={chooseSkyPreset}
            shareView={shareView} savePhoto={savePhoto} photoState={photoState} toggleHud={toggleHud} skyName={skyName} areaName={areaName}
            weatherIconKey={weatherIconKey} temperature={temperature} radioActive={radioActive}
            panelHead={panelHead}
            radioControls={(
              <RadioControls
                radioRef={radioRef} locale={locale} t={t} radioStatus={radioStatus}
                radioVolume={radioVolume} setRadioVolume={setRadioVolume}
                selectedRadioStation={selectedRadioStation} selectedStationText={selectedStationText}
                toggleRadio={toggleRadio} cycleRadio={cycleRadio} radioActive={radioActive}
                radioStateText={radioStateText}
              />
            )}
          />

          {/* Top right: scenic drift, sky radio, pause, and everything else. */}
          <SettingsPanel
            flightActionsRef={flightActionsRef} locale={locale} t={t} driftOn={driftOn}
            journey={journey} chooseJourney={(next) => {
              journeyRef.current = next;
              setJourney(next);
              driftPickWaypointRef.current = true;
              if (!driftRef.current) toggleDrift();
              else flightActionsRef.current?.releaseInspection();
            }}
            cameraMode={cameraMode} hudOpen={hudOpen} setHudOpen={setHudOpen} soundOn={soundOn}
            windVolume={windVolume} changeWindVolume={changeWindVolume}
            touchDevice={touchDevice} soundVolume={soundVolume} selectedStationText={selectedStationText}
            toggleRadio={toggleRadio} changeSoundVolume={changeSoundVolume} toggleDrift={toggleDrift}
            toggleSound={toggleSound} togglePause={togglePause} backToStart={backToStart}
            toggleHud={toggleHud} radioActive={radioActive}
            npcActive={false}
            npcNearby={npcFlock.nearbyCount > 0 && npcFlock.settings.npcsVisible}
            panelHead={panelHead} sheetNote={sheetNote}
          />

          <NpcPanel
            locale={locale} t={t} hudOpen={hudOpen} touchDevice={touchDevice}
            panelHead={panelHead} sheetNote={sheetNote}
            settings={npcFlock.settings} updateSettings={npcFlock.updateSettings}
            snapshots={npcFlock.snapshots} economy={npcFlock.economy} feed={npcFlock.feed}
            nearbyCount={npcFlock.nearbyCount} directive={npcFlock.directive}
            directing={npcFlock.directing} sendingText={npcFlock.sendingText}
            emitHeroCall={npcFlock.emitHeroCall} sendHeroText={npcFlock.sendHeroText}
            refreshDirective={npcFlock.refreshDirective}
          />

          {/* Flight data stays beside the place name. */}
          <ReadoutPanel
            speedRef={speedRef} altitudeRef={altitudeRef} verticalSpeedRef={verticalSpeedRef}
            compassRef={compassRef} flightModeRef={flightModeRef} locale={locale} t={t} hudOpen={hudOpen}
            setHudOpen={setHudOpen} touchDevice={touchDevice} toggleHud={toggleHud}
            selectedBird={selectedBird}
          />

          {/* Keep the map mounted so the position marker stays current. */}
          <MiniMap
            mapBirdRef={mapBirdRef} landmarkRangeRef={landmarkRangeRef} focusLandmarkRef={focusLandmarkRef}
            locale={locale} t={t} setInspecting={setInspecting} hudOpen={hudOpen}
            nearestLandmark={nearestLandmark} touchDevice={touchDevice} mapStatus={mapStatus}
            skyIsDay={skyIsDay} npcSnapshots={npcFlock.snapshots} nestSites={npcFlock.economy.nests}
            npcsVisible={npcFlock.settings.npcsVisible}
            panelHead={panelHead} sheetNote={sheetNote}
          />

          {inspecting && (
            <button type="button" className="inspect-exit hud-chip" onClick={releaseInspectionCamera}>
              <span>{t.inspecting}</span><b>{t.inspectReturn}</b>
            </button>
          )}

          {touchDevice && (
            <FlightTouchControls
              flightActionsRef={flightActionsRef} t={t} resting={resting} setFlightAxes={setFlightAxes}
              holdFlightKey={holdFlightKey}
            />
          )}
          </div>
          <div ref={perchPromptRef} className="perch-prompt" data-visible="false" data-state="approach" role="status" aria-hidden={paused}>
            <kbd lang="en">E</kbd><span ref={perchLabelRef}>{t.perchLand}</span><i ref={perchRangeRef} className="perch-range num" />
          </div>
        </>
      )}

      {flying && paused && (
        <PauseOverlay
          resumeButtonRef={resumeButtonRef} t={t} touchDevice={touchDevice} togglePause={togglePause}
          openSettings={openSettings} backToStart={backToStart} areaName={areaName}
        />
      )}

      {/* The flight is entirely visual, so state changes are announced here for
          anyone who cannot see the HUD change. */}
      <p className="visually-hidden" role="status">
        {!flying
          ? t.statusReady
          : paused
            ? t.statusPaused
            : hudHidden
              ? t.hudHidden
              : resting
                ? t.statusResting
                : mapStatus === "live" ? t.statusFlyingLive : mapStatus === "loading" ? t.statusFlyingLoading : t.statusFlyingFallback}
      </p>
    </main>
  );
}
