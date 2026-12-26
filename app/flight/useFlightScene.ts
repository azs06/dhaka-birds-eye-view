import { clearDivePath, diveFloorAltitude, splashEnergy, stepWaterHydrodynamics, WaterDive, WATER_LEVEL, waterNearPlane } from "./water-dive";
import { createShadowRefresh } from "./shadow-refresh";
import { createMainThreadYielder } from "../lib/scheduling";
import { createFrameSamples } from "./frame-samples";
import { createViewFrustum } from "../world/view-culling";
import { soundscapeAt } from "../audio/soundscape";
import { drawPostcard, photoCamera, type Lens } from "./photography";
import { previewWeather, readConditions } from "../atmosphere/seasons";
import { createShoreField, type ShoreBanks } from "../world/shore-field";
import { createDiveSpray, WATER_WAKE_SLOTS, waterSky } from "../world/water";
import { createCinema } from "../atmosphere/cinema";
import { journeys, journeyIds, type Journey } from "./journeys";
import { type Dispatch, type RefObject, type SetStateAction, useEffect } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createAirflowVfx } from "../atmosphere/airflow-vfx";
import { CLOUD_SHADOW, cloudShadowDriftSpeed } from "../atmosphere/cloud-shadows";
import { resolveSky } from "../atmosphere/sky";
import { DEFAULT_WEATHER, type WeatherSnapshot, type WeatherStatus } from "../atmosphere/weather-types";
import { createWeatherVfx } from "../atmosphere/weather-vfx";
import { type FlightAudio, createFlightAudio } from "../audio/flight-audio";
import { type Locale, STRINGS, fill, localDigits, placeName } from "../i18n";
import { readJsonWithProgress } from "../lib/fetch-progress";
import { clamp } from "../lib/math";
import { readSavedMute, readSavedNpcSettings, readSavedWindVolume, readSavedSoundVolume, readSkyPresetFromUrl } from "../ui/browser-preferences";
import { focusedControlClaim, focusedControlClaimsKey } from "../ui/focus-claims";
import { FLIGHT_MODE_KEYS } from "../ui/label-keys";
import { addCity } from "../world/city";
import { addCityLife } from "../world/city-life";
import { addImmediateCityMass } from "../world/city-mass";
import { type BuildingCollider, COLLISION_CELL_SIZE, LANDMARK_CLEARING_TOP, type Perch, buildColliderGrid, buildColliderGridAsync, collisionCandidates, insertColliderIntoGrid } from "../world/colliders";
import { FOLIAGE_FOCUS, FOLIAGE_TIME, FOLIAGE_WIND, FOLIAGE_WIND_TARGET, setFoliageLite } from "../world/foliage";
import { FLIGHT_EXTENT, coordinatesToWorld, worldToCoordinates } from "../world/geo";
import { inDhakaPark } from "../world/green-space";
import { WATER_LANDMARKS, AREA_LANDMARKS, DHAKA_LANDMARKS, type DhakaLandmark, LANDMARK_MODULE_BY_KIND, type LandmarkModuleStats } from "../world/landmark-data";
import { HORIZON_MASS_ANCHOR, HORIZON_MASS_INNER_RADIUS, NIGHT_WINDOW_FOCUS } from "../world/night-windows";
import { addOpenStreetMapWorld } from "../world/osm-world";
import { type ProceduralDistrictTile, addProceduralDistrictTiles } from "../world/procedural-districts";
import { addRoadNetworkMeshes, proceduralFallbackRoads } from "../world/roads";
import type { TrafficSimulation } from "../world/traffic";
import type { MapPoint, MapStatus, OsmMapData, WaterRibbon, WorldLabelEntry } from "../world/types";
import { type BirdRigJoints, buildBirdRig, captureRigPose, disposeBirdModel, emptyRigJoints, restoreRigPose } from "./bird-rig";
import { type Bird, type BirdId, birdById, readBird } from "./birds";
import { CAMERA_MODES, type CameraMode } from "./camera-mode";
import { ACTIVE_FRAME_MS, BOOST_SPEED, BRAKE_SPEED, CEILING_EASE_DEPTH, CLOUD_EDGE_FADE, CLOUD_FIELD_RADIUS, CLOUD_NEAR_FADE_END, CLOUD_NEAR_FADE_START, CRUISE_SPEED, DEFAULT_FLIGHT_ALTITUDE, FLOOR_EASE_DEPTH, HAZE_REFERENCE_ALTITUDE, ISO_CAMERA_DISTANCE, ISO_CEILING_SPAN, ISO_HAZE_REFERENCE_REACH, ISO_HIGH_FRAMING_START, ISO_PITCH_COS, ISO_PITCH_SIN, LANDING_APPROACH_COS, LANDING_APPROACH_RADIUS, LANDING_APPROACH_SPEED, LANDING_CAPTURE_DISTANCE, LANDING_COMMIT_SPEED, LANDING_FLARE_RADIUS, LANDING_FLARE_SPEED, LANDMARK_LANDING_RADIUS, MAX_FLIGHT_ALTITUDE, MIN_CEILING_CLIMB_SPEED, MIN_FLIGHT_ALTITUDE, MIN_THINNED_HAZE_DENSITY, PAUSED_FRAME_MS, SHADOW_REFRESH_FRAMES, TITLE_FRAME_MS, TREE_LANDING_RADIUS, TREE_PERCH_CELL_SIZE, UNFOCUSED_FRAME_MS, WIND_DRIFT_SCALE } from "./constants";
import { collectFallbackMaterials, createFallbackWorldDisposal, type WorldRevealTransition } from "./fallback-world";
import { resolveBuildingCollision } from "./flight-collision.mjs";
import { createNpcFlock } from "./npc-flock";
import { addFlightLights, createFlightRenderer, createHazedSky, createIsoAltitudePin, createToonRamp, releaseSceneResources } from "./scene-setup";
import type { BirdFlightWindow, FlightActions } from "./types";

export type FlightSceneBindings = {
  mountRef: RefObject<HTMLDivElement | null>;
  speedRef: RefObject<HTMLSpanElement | null>;
  altitudeRef: RefObject<HTMLSpanElement | null>;
  verticalSpeedRef: RefObject<HTMLSpanElement | null>;
  compassRef: RefObject<HTMLSpanElement | null>;
  flightModeRef: RefObject<HTMLSpanElement | null>;
  flightEffectRef: RefObject<HTMLDivElement | null>;
  mapBirdRef: RefObject<HTMLDivElement | null>;
  perchPromptRef: RefObject<HTMLDivElement | null>;
  perchLabelRef: RefObject<HTMLSpanElement | null>;
  perchRangeRef: RefObject<HTMLElement | null>;
  landmarkRangeRef: RefObject<HTMLSpanElement | null>;
  sheetHoldRef: RefObject<boolean>;
  flyingRef: RefObject<boolean>;
  pausedRef: RefObject<boolean>;
  restingRef: RefObject<boolean>;
  journeyRef: RefObject<Journey>;
  driftRef: RefObject<boolean>;
  driftPickWaypointRef: RefObject<boolean>;
  hudHiddenRef: RefObject<boolean>;
  cameraModeRef: RefObject<CameraMode>;
  audioRef: RefObject<FlightAudio | null>;
  focusLandmarkRef: RefObject<(kind: DhakaLandmark["kind"] | null) => boolean>;
  flightActionsRef: RefObject<FlightActions | null>;
  setSkyHourRef: RefObject<(hour: number | null) => void>;
  dismissOverlayRef: RefObject<() => boolean>;
  localeRef: RefObject<Locale>;
  relabelRef: RefObject<(locale: Locale) => void>;
  birdRef: RefObject<BirdId>;
  requestedBirdIdRef: RefObject<BirdId | null>;
  mountedBirdIdRef: RefObject<BirdId | null>;
  birdReadyWaitersRef: RefObject<(() => void)[]>;
  loadBirdRef: RefObject<(bird: Bird, preview: boolean) => void>;
  requestShadowUpdateRef: RefObject<() => void>;
  wakeRenderLoopRef: RefObject<() => void>;
  titleLeavingRef: RefObject<boolean>;
  titleLeavingTimerRef: RefObject<number | null>;
  setPaused: Dispatch<SetStateAction<boolean>>;
  setResting: Dispatch<SetStateAction<boolean>>;
  setDriftOn: Dispatch<SetStateAction<boolean>>;
  setChosenCameraMode: Dispatch<SetStateAction<CameraMode | null>>;
  setInspecting: Dispatch<SetStateAction<boolean>>;
  setAreaLabel: Dispatch<SetStateAction<string>>;
  setNearestLandmark: Dispatch<SetStateAction<string>>;
  setMapStatus: Dispatch<SetStateAction<MapStatus>>;
  setSceneReady: Dispatch<SetStateAction<boolean>>;
  setBirdModelReady: Dispatch<SetStateAction<boolean>>;
  setMapDownloadProgress: Dispatch<SetStateAction<number>>;
  setMapBuildStage: Dispatch<SetStateAction<"downloading" | "osm" | "tiles" | "done">>;
  setWeatherStatus: Dispatch<SetStateAction<WeatherStatus>>;
  setWeather: Dispatch<SetStateAction<WeatherSnapshot>>;
};

// React needs a synchronous teardown even when unmount interrupts a build slice.
function mountScene(setup: (onCleanup: (release: () => void) => void) => Promise<void>) {
  const releases: (() => void)[] = [];
  const dispose = () => {
    while (releases.length) releases.pop()!();
  };
  void setup((release) => releases.push(release)).catch((error) => {
    if (!releases.length && error instanceof DOMException && error.name === "AbortError") return;
    dispose();
    reportError(error);
  });
  return dispose;
}

// The whole 3D world lives in one effect that never re-runs. Every binding is a
// ref or a state setter, so the dependency list below is identity-stable and
// the effect still fires exactly once per mount.
export function useFlightScene({
  mountRef, speedRef, altitudeRef, verticalSpeedRef, compassRef, flightModeRef, flightEffectRef, mapBirdRef,
  perchPromptRef, perchLabelRef, perchRangeRef, landmarkRangeRef, sheetHoldRef, flyingRef, pausedRef,
  restingRef, journeyRef, driftRef, driftPickWaypointRef, hudHiddenRef, cameraModeRef, audioRef, focusLandmarkRef,
  flightActionsRef, setSkyHourRef, dismissOverlayRef, localeRef, relabelRef, birdRef, requestedBirdIdRef,
  mountedBirdIdRef, birdReadyWaitersRef, loadBirdRef, requestShadowUpdateRef, wakeRenderLoopRef,
  titleLeavingRef, titleLeavingTimerRef, setPaused, setResting, setDriftOn, setChosenCameraMode,
  setInspecting, setAreaLabel, setNearestLandmark, setMapStatus, setSceneReady, setBirdModelReady, setMapDownloadProgress,
  setMapBuildStage, setWeatherStatus, setWeather,
}: FlightSceneBindings) {
  useEffect(() => mountScene(async (onCleanup) => {
    const mount = mountRef.current;
    if (!mount) return;
    const birdReadyWaiters = birdReadyWaitersRef.current;
    let stationPoints: MapPoint[] = [];
    const flightAudio = createFlightAudio(readSavedMute());
    audioRef.current = flightAudio;
    flightAudio.setVolume(readSavedSoundVolume());
    flightAudio.setWindVolume(readSavedWindVolume());
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    // Read live: a player can flip the OS setting without reloading the flight.
    let reducedMotion = reducedMotionQuery.matches;
    const onReducedMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
    };
    reducedMotionQuery.addEventListener("change", onReducedMotionChange);
    const lowPowerDevice = window.matchMedia("(pointer: coarse)").matches
      && Math.min(window.innerWidth, window.innerHeight) < 820;
    setFoliageLite(lowPowerDevice);

    const scene = new THREE.Scene();
    // The root is always identity. Re-composing it marks every static child
    // dirty and defeats matrixAutoUpdate=false on the baked city geometry.
    scene.matrixAutoUpdate = false;
    HORIZON_MASS_INNER_RADIUS.value = 0;
    scene.background = new THREE.Color(0xc3ced6);
    scene.fog = new THREE.FogExp2(0xc5ccd2, 0.0005);
    // A 2 m near plane quadruples 24-bit depth-buffer precision across the city
    // compared to 0.5 m while staying well clear of every camera mode.
    const camera = new THREE.PerspectiveCamera(58, mount.clientWidth / mount.clientHeight, 2, 8000);
    // Parallel-projected isometric diorama lens, held beside the flight camera so
    // CHASE and BIRD'S EYE stay untouched while ISOMETRIC swaps in cleanly.
    const initialAspect = (mount.clientWidth || 1) / (mount.clientHeight || 1);
    const orthoCamera = new THREE.OrthographicCamera(
      -190 * initialAspect,
      190 * initialAspect,
      190,
      -190,
      20,
      5_200,
    );
    let disposed = false;
    const controller = new AbortController();
    onCleanup(() => {
      disposed = true;
      controller.abort();
      flightAudio.dispose();
      audioRef.current = null;
      reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
    });
    const mapRequestStartedAt = performance.now();
    // The bundled snapshot first: it is a static file, so the real city appears
    // as soon as it is built instead of waiting on Overpass, which the worker
    // can stall on for tens of seconds. The live route is only the fallback
    // if the snapshot is missing, before the sparse procedural grid.
    const fetchMapData = async (): Promise<OsmMapData> => {
      try {
        const snapshot = await fetch("/dhaka-map.json", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]) });
        if (!snapshot.ok) throw new Error(`Map snapshot failed with ${snapshot.status}`);
        return await readJsonWithProgress<OsmMapData>(snapshot, (fraction) => {
          if (!disposed) setMapDownloadProgress((prev) => Math.max(prev, fraction));
        });
      } catch (snapshotError) {
        if (disposed) throw snapshotError;
        const response = await fetch("/api/osm", { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(35_000)]) });
        if (!response.ok) throw snapshotError;
        return await readJsonWithProgress<OsmMapData>(response, (fraction) => {
          if (!disposed) setMapDownloadProgress((prev) => Math.max(prev, fraction));
        });
      }
    };
    // Handle rejection immediately even if the fallback scene is still building.
    const mapData = fetchMapData().then(
      data => ({ data }),
      (error: unknown) => ({ error }),
    );
    const yieldIfNeeded = createMainThreadYielder(7);
    const isCancelled = () => disposed;
    const checkpoint = () => {
      controller.signal.throwIfAborted();
      return yieldIfNeeded(isCancelled);
    };

    const renderer = createFlightRenderer(mount, lowPowerDevice);
    onCleanup(() => {
      releaseSceneResources(scene);
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    });
    await checkpoint();
    const cinema = createCinema(scene, lowPowerDevice);

    const sky = createHazedSky();
    scene.add(sky);

    const { hemisphere, sun, skyFill } = addFlightLights(scene, lowPowerDevice);

    const requestShadowUpdate = () => { renderer.shadowMap.needsUpdate = true; };
    const buildingColliders = await addCity(scene, checkpoint);
    let openWater = scene.userData.openWater as (x: number, z: number) => boolean;
    const shoreField = createShoreField(renderer, lowPowerDevice);
    onCleanup(() => shoreField.dispose());
    shoreField.setBanks(scene.userData.shoreBanks as ShoreBanks);
    const dive = new WaterDive();
    const spray = createDiveSpray(scene);
    const splashes = waterSky.uWaterSplash.value;
    for (const ring of splashes) ring.z = 10;
    const wakes = waterSky.uWaterWake.value;
    for (const wake of wakes) wake.z = 10;
    let wakeCursor = 0;
    let wakeTimer = 0;
    let mistTimer = 0;
    let cityLife: ReturnType<typeof addCityLife> | undefined;
    relabelRef.current = (nextLocale) => (scene.userData.relabel as ((locale: Locale) => void) | undefined)?.(nextLocale);
    relabelRef.current(localeRef.current);
    // Elevated-road decks are struck like buildings but kept out of the
    // building lists, which the map passes scan linearly for clearings.
    const elevatedRoadColliders = (scene.userData.elevatedRoadColliders as BuildingCollider[] | undefined) ?? [];
    let buildingColliderGrid = buildColliderGrid([...buildingColliders, ...elevatedRoadColliders]);
    const fallbackRoads = proceduralFallbackRoads();
    const cullHorizon = await addImmediateCityMass(scene, fallbackRoads, checkpoint);
    await checkpoint();
    const viewFrustum = createViewFrustum();
    const immediateRoadFallback = new THREE.Group();
    immediateRoadFallback.name = "Immediate Greater Dhaka road network";
    scene.add(immediateRoadFallback);
    scene.userData.proceduralRoadFallback = immediateRoadFallback;
    const immediateRoadPromise = addRoadNetworkMeshes(immediateRoadFallback, fallbackRoads, "Immediate fallback", isCancelled, scene, true)
      .catch((error) => {
        if (!disposed) console.error("Fallback road build failed", error);
      });
    let pendingOsmWorld: Awaited<ReturnType<typeof addOpenStreetMapWorld>> = null;
    let pendingProceduralTiles: Awaited<ReturnType<typeof addProceduralDistrictTiles>> | null = null;
    let activeProceduralTiles: Awaited<ReturnType<typeof addProceduralDistrictTiles>> | null = null;
    let worldReveal: WorldRevealTransition | null = null;
    const { trimImmediateCanopy, disposeFallbackGroups } = createFallbackWorldDisposal(scene);
    let streamedShadowsDirty = false;
    const registerStreamedOuterTile = (tile: ProceduralDistrictTile) => {
      for (const collider of tile.colliders) {
        buildingColliders.push(collider);
        insertColliderIntoGrid(buildingColliderGrid, collider);
      }
      const anchor = inspectionTarget ?? crow.position;
      if (activeProceduralTiles?.refreshTile(tile, anchor) && tile.detail === 2) streamedShadowsDirty = true;
    };
    void mapData
      .then(async (result) => {
        if (disposed) return;
        if ("error" in result) throw result.error;
        const { data } = result;
        setMapDownloadProgress(1);
        setMapBuildStage("osm");
        const mapBuildStartedAt = performance.now();
        const osmWorld = await addOpenStreetMapWorld(scene, data, () => disposed);
        if (!osmWorld) throw new Error("OpenStreetMap response contained no usable buildings");
        pendingOsmWorld = osmWorld;
        if (!disposed) setMapBuildStage("tiles");
        const landmarkColliders = scene.userData.landmarkColliders as BuildingCollider[] | undefined ?? [];
        const proceduralTiles = await addProceduralDistrictTiles(
          scene,
          data,
          [...osmWorld.colliders, ...landmarkColliders],
          crow.position,
          () => disposed,
        );
        pendingProceduralTiles = proceduralTiles;
        const nextColliders: BuildingCollider[] = [];
        for (const group of [osmWorld.colliders, proceduralTiles.colliders, landmarkColliders]) {
          for (const collider of group) nextColliders.push(collider);
        }
        const nextColliderGrid = await buildColliderGridAsync([...nextColliders, ...elevatedRoadColliders], () => disposed);
        await immediateRoadPromise;
        if (disposed) {
          proceduralTiles.dispose();
          osmWorld.dispose();
          pendingProceduralTiles = null;
          pendingOsmWorld = null;
          return;
        }
        // Core tiles within sight (~3.7 km) are ready right away; reveal Dhaka at
        // true 1:1 scale while outer districts stream quietly in the background,
        // keeping immediateCityMass beyond 2.86 km so the far horizon stays full.
        buildingColliders.length = 0;
        for (const collider of nextColliders) buildingColliders.push(collider);
        buildingColliderGrid = nextColliderGrid;
        activeProceduralTiles = proceduralTiles;
        const smoothReveal = flyingRef.current && !reducedMotion;
        const fallbackGroups = [
          scene.userData.fallbackWorld as THREE.Group | undefined,
          osmWorld.hasRoads ? (scene.userData.proceduralRoadFallback as THREE.Group | undefined) : undefined,
        ].filter((g): g is THREE.Group => Boolean(g));
        osmWorld.mapRoofs(nextColliders);
        osmWorld.reveal(smoothReveal);
        openWater = osmWorld.openWater;
        shoreField.setBanks(osmWorld.shoreBanks);
        // Drawn canals, for the kingfishers only (openWater, and so the player's dive, stays polygons).
        // The fallback world before this has none.
        scene.userData.canalRuns = osmWorld.canalRuns;
        cityLife = addCityLife(scene, osmWorld.roofs, data.water, lowPowerDevice);
        proceduralTiles.reveal(crow.position);
        if (smoothReveal) {
          HORIZON_MASS_INNER_RADIUS.value = 3_080;
          HORIZON_MASS_ANCHOR.value.set(crow.position.x, crow.position.z);
          trimImmediateCanopy();
          for (const g of fallbackGroups) {
            g.traverse((obj) => {
              if (obj instanceof THREE.Mesh) obj.castShadow = false;
            });
          }
          scene.userData.fallbackFade = 1;
          worldReveal = {
            progress: 0,
            fallbackGroups,
            fallbackMaterials: collectFallbackMaterials(fallbackGroups),
          };
        } else {
          HORIZON_MASS_ANCHOR.value.set(crow.position.x, crow.position.z);
          disposeFallbackGroups(fallbackGroups);
        }
        pendingOsmWorld = null;
        pendingProceduralTiles = null;
        const rebuildMetro = scene.userData.rebuildMetro as
          | ((lines: MapPoint[][], stations: NonNullable<OsmMapData["metroStations"]>) => void)
          | undefined;
        stationPoints = data.metroStations?.map(station => station.point) ?? [];
        if (rebuildMetro && data.metroLines?.length) rebuildMetro(data.metroLines, data.metroStations ?? []);
        (scene.userData.placeElevatedRoadPiers as ((water: OsmMapData["water"], roads: OsmMapData["roads"]) => void) | undefined)?.(data.water, data.roads);
        renderer.domElement.dataset.mapRequestMs = (performance.now() - mapRequestStartedAt).toFixed(1);
        renderer.domElement.dataset.mapBuildMs = (performance.now() - mapBuildStartedAt).toFixed(1);
        requestShadowUpdate();
        setMapBuildStage("done");
        setMapStatus("live");
      })
      .catch(async (error: unknown) => {
        pendingProceduralTiles?.dispose();
        pendingProceduralTiles = null;
        pendingOsmWorld?.dispose();
        pendingOsmWorld = null;
        if (disposed) return;
        console.error("Live map build failed; using procedural fallback", error);
        if (!(scene.userData.proceduralDistrictTiles as ProceduralDistrictTile[] | undefined)?.length) {
          const emptyMap: OsmMapData = {
            source: "OpenStreetMap",
            fetchedAt: new Date().toISOString(),
            buildings: [],
            roads: [],
            water: [],
          };
          const proceduralTiles = await addProceduralDistrictTiles(
            scene,
            emptyMap,
            buildingColliders,
            crow.position,
            () => disposed,
          );
          pendingProceduralTiles = proceduralTiles;
          const nextColliders = [...buildingColliders];
          for (const collider of proceduralTiles.colliders) nextColliders.push(collider);
          const nextColliderGrid = await buildColliderGridAsync([...nextColliders, ...elevatedRoadColliders], () => disposed);
          if (disposed) {
            proceduralTiles.dispose();
            pendingProceduralTiles = null;
            return;
          }
          buildingColliders.length = 0;
          for (const collider of nextColliders) buildingColliders.push(collider);
          buildingColliderGrid = nextColliderGrid;
          activeProceduralTiles = proceduralTiles;
          proceduralTiles.reveal(crow.position);
          HORIZON_MASS_INNER_RADIUS.value = 3_080;
          HORIZON_MASS_ANCHOR.value.set(crow.position.x, crow.position.z);
          trimImmediateCanopy();
          pendingProceduralTiles = null;
        }
        requestShadowUpdate();
        setMapBuildStage("done");
        setMapStatus("fallback");
      })
      .catch(() => {
        pendingProceduralTiles?.dispose();
        pendingProceduralTiles = null;
        pendingOsmWorld?.dispose();
        pendingOsmWorld = null;
        if (!disposed) {
          setMapBuildStage("done");
          setMapStatus("fallback");
        }
      });

    const crow = new THREE.Group();
    crow.name = "PlayerCrow";
    const spawnParams = new URLSearchParams(window.location.search);
    const spawnLat = Number(spawnParams.get("lat")) || 23.7595;
    const spawnLon = Number(spawnParams.get("lon")) || 90.4105;
    // Clamped so a shared link can't start the bird above the ceiling.
    // A missing or unreadable value takes the default; an explicit 0 is a number
    // and clamps to the floor.
    const spawnAltParam = spawnParams.get("alt")?.trim();
    const spawnAltValue = spawnAltParam ? Number(spawnAltParam) : NaN;
    const spawnAlt = Number.isFinite(spawnAltValue)
      ? clamp(spawnAltValue, MIN_FLIGHT_ALTITUDE, MAX_FLIGHT_ALTITUDE)
      : DEFAULT_FLIGHT_ALTITUDE;
    const spawnWorld = coordinatesToWorld(spawnLat, spawnLon);
    crow.position.set(spawnWorld.x, spawnAlt, spawnWorld.y);
    NIGHT_WINDOW_FOCUS.value.set(spawnWorld.x, spawnWorld.y);
    scene.add(crow);
    const { isoPinGroup, isoShadowDisc, isoShadowRing, isoStemPositions, isoStemGeometry } = createIsoAltitudePin(scene);
    const airflowVfx = createAirflowVfx(scene, crow);
    const weatherVfx = createWeatherVfx(
      scene,
      renderer,
      sky,
      hemisphere,
      sun,
      skyFill,
      reducedMotion,
      (strength, delay) => flightAudio.thunder(strength, delay),
    );
    let observed = DEFAULT_WEATHER;
    let conditions = readConditions(window.location.search);
    const applyConditions = () => {
      const snapshot = previewWeather(observed, conditions);
      weatherVfx.setSeason(conditions.season);
      weatherVfx.apply(snapshot);
      flightAudio.setWeather(snapshot.mode, snapshot.precipitation);
      setWeather(snapshot);
    };
    applyConditions();
    setSkyHourRef.current = (hour) => weatherVfx.setSkyHour(hour);
    // A shared link can pin the sky, so "look at Dhaka at golden hour" survives
    // being sent to someone in another timezone.
    weatherVfx.setSkyHour(resolveSky(readSkyPresetFromUrl()).hour);
    const weatherController = new AbortController();
    const loadWeather = () => {
      void fetch("/api/weather", { signal: weatherController.signal })
        .then(async (response) => {
          if (!response.ok) throw new Error(`Weather request failed with ${response.status}`);
          return await response.json() as WeatherSnapshot;
        })
        .then((snapshot) => {
          if (disposed || !["clear", "cloudy", "fog", "drizzle", "rain", "storm"].includes(snapshot.mode)) return;
          observed = snapshot;
          applyConditions();
          setWeatherStatus("live");
        })
        .catch((error: unknown) => {
          if (disposed || (error instanceof DOMException && error.name === "AbortError")) return;
          setWeatherStatus("fallback");
        });
    };
    loadWeather();
    const weatherRefresh = window.setInterval(loadWeather, 10 * 60 * 1_000);
    let mixer: THREE.AnimationMixer | null = null;
    let flapAction: THREE.AnimationAction | null = null;
    let glideAction: THREE.AnimationAction | null = null;
    let restAction: THREE.AnimationAction | null = null;
    const crowToonRamp = createToonRamp();
    const savedNpc = readSavedNpcSettings();
    let npcsEnabled = savedNpc.npcsVisible;
    const npcFlock = createNpcFlock(
      scene,
      crowToonRamp,
      lowPowerDevice,
      (species, isOwn, distance01) => flightAudio.birdCall(species, isOwn, distance01),
      localeRef.current,
      npcsEnabled,
      savedNpc.density,
    );
    relabelRef.current = (nextLocale) => {
      (scene.userData.relabel as ((locale: Locale) => void) | undefined)?.(nextLocale);
      npcFlock.relabel(nextLocale);
    };
    relabelRef.current(localeRef.current);
    // The player's bird. Every species shares one skeleton and the same three
    // clips, so swapping is just replacing the model under the `crow` group. The
    // crow, at /models/dhaka-house-crow.glb, is the default.
    let birdModel: THREE.Object3D | null = null;
    let rigJoints: BirdRigJoints = emptyRigJoints();
    const bootBirdId = readBird();
    birdRef.current = bootBirdId;
    let birdTraits: Bird = birdById(bootBirdId);
    let birdLoadToken = 0;
    let birdPreviewUntil = 0;
    let birdPreview = 0;
    const loadBird = (bird: Bird, preview: boolean) => {
      const token = ++birdLoadToken;
      requestedBirdIdRef.current = bird.id;
      new GLTFLoader().load(bird.model, (gltf) => {
        const model = gltf.scene;
        // A newer pick, or teardown, arrived while this one was loading.
        if (disposed || token !== birdLoadToken) {
          disposeBirdModel(model);
          return;
        }
        const previousModel = birdModel;
        if (previousModel) {
          mixer?.stopAllAction();
          mixer?.uncacheRoot(previousModel);
          crow.remove(previousModel);
          rigJoints = emptyRigJoints();
          airflowVfx.setWingtips(null, null);
        }
        model.scale.setScalar(bird.wingspan / bird.modelSpan);
        if (restingRef.current) crow.position.y += bird.perchHeight - birdTraits.perchHeight;
        model.traverse((object) => {
          if (object instanceof THREE.Mesh) {
            object.castShadow = true;
            // The citywide shadow map has ~3.5 m texels and refreshes every 12
            // frames; receiving it on a 2 m moving bird causes 5 Hz self-shadow flicker.
            object.receiveShadow = false;
            const sourceMaterials = Array.isArray(object.material) ? object.material : [object.material];
            const toonMaterials = sourceMaterials.map((material) => {
              const toon = new THREE.MeshToonMaterial({
                color: material.color?.clone() ?? new THREE.Color(0x1b2b2a),
                map: material.map ?? null,
                // Feathers are thin blades seen from above and below.
                side: material.side,
                gradientMap: crowToonRamp,
              });
              material.dispose();
              return toon;
            });
            object.material = Array.isArray(object.material) ? toonMaterials : toonMaterials[0];
          }
        });
        crow.add(model);
        birdModel = model;
        mountedBirdIdRef.current = bird.id;
        // Dispose the outgoing bird after the new MeshToonMaterials exist so
        // Three.js keeps the compiled toon program warm instead of recompiling.
        if (previousModel) disposeBirdModel(previousModel);
        rigJoints = buildBirdRig(model);
        airflowVfx.setWingtips(rigJoints.wingL?.tipAnchor ?? null, rigJoints.wingR?.tipAnchor ?? null);
        birdTraits = bird;
        flightAudio.setBird(bird.id);
        mixer = new THREE.AnimationMixer(model);
        flapAction = mixer.clipAction(gltf.animations.find((clip) => clip.name === "Flap") ?? gltf.animations[0]);
        glideAction = mixer.clipAction(gltf.animations.find((clip) => clip.name === "Glide") ?? gltf.animations[1]);
        restAction = mixer.clipAction(gltf.animations.find((clip) => clip.name === "Rest") ?? gltf.animations[2]);
        flapAction.play();
        glideAction.play();
        restAction.play();
        const perched = restingRef.current;
        flapAction.setEffectiveWeight(perched ? 0 : 0.08);
        glideAction.setEffectiveWeight(perched ? 0.04 : 0.92);
        restAction.setEffectiveWeight(perched ? 0.96 : 0);
        // On the welcome screen, bring the camera in only if explicitly previewing in 3D.
        if (preview) birdPreviewUntil = elapsedTime + 5;
        if (flyingRef.current || titleLeavingRef.current) requestShadowUpdate();
        const waiters = birdReadyWaitersRef.current.splice(0);
        for (const notify of waiters) notify();
        if (!disposed) setBirdModelReady(true);
        if (import.meta.env.DEV) {
          // Dev-only: lets a pose be held and inspected outside the flight loop.
          (window as BirdFlightWindow & { __crowRig?: unknown }).__crowRig = { model, mixer, flap: flapAction, glide: glideAction, rest: restAction };
        }
      // A bird that fails to load leaves any current model flying and clears
      // requestedBirdIdRef so takeoff can retry if nothing was mounted yet.
      }, undefined, () => {
        if (token === birdLoadToken) {
          requestedBirdIdRef.current = mountedBirdIdRef.current;
          const waiters = birdReadyWaitersRef.current.splice(0);
          for (const notify of waiters) notify();
          if (!disposed) setBirdModelReady(true);
        }
      });
    };
    loadBirdRef.current = loadBird;
    requestShadowUpdateRef.current = requestShadowUpdate;
    loadBird(birdTraits, false);

    const samples = createFrameSamples();
    const shadows = createShadowRefresh(SHADOW_REFRESH_FRAMES);
    let maxFrameMs = 0;
    let longFrames = 0;
    if (import.meta.env.DEV) {
      // Dev-only handles for inspecting models from an arbitrary camera.
      const devWindow = window as BirdFlightWindow & { __scene?: THREE.Scene; __renderer?: typeof renderer; __THREE?: typeof THREE };
      devWindow.__scene = scene;
      devWindow.__renderer = renderer;
      devWindow.__THREE = THREE;
      (window as BirdFlightWindow & { __audioProbe?: unknown }).__audioProbe = () => flightAudio.probe();
    }
    (window as BirdFlightWindow).__birdFlightDiagnostics = () => {
      const trafficSimulation = scene.userData.trafficSimulation as TrafficSimulation | null | undefined;
      return {
        frames: samples.read(),
        renderer: "webgl",
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        shadowPasses: shadows.passes,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        objects: scene.children.reduce((count, child) => count + 1 + child.children.length, 0),
        proceduralTiles: (scene.userData.proceduralDistrictTiles as ProceduralDistrictTile[] | undefined)?.length ?? 0,
        visibleTiles: (scene.userData.proceduralDistrictTiles as ProceduralDistrictTile[] | undefined)?.filter((tile) => tile.detail === 2).length ?? 0,
        farTiles: (scene.userData.proceduralDistrictTiles as ProceduralDistrictTile[] | undefined)?.filter((tile) => tile.detail === 1).length ?? 0,
        maxFrameMs,
        longFrames,
        mapBuildMs: Number.parseFloat(renderer.domElement.dataset.mapBuildMs ?? "") || null,
        landmarkModules: (scene.userData.landmarkModuleStats as Record<string, LandmarkModuleStats> | undefined) ?? {},
        trafficVehicles: trafficSimulation?.vehicleCount ?? 0,
        trafficTickHz: trafficSimulation?.tickHz ?? 0,
        landing: {
          speed,
          perch: (landingCommit ?? approachPerch ?? nearestPerch)?.label ?? null,
          distance: Math.round(approachDistance),
          committed: landingCommit !== null,
          position: { x: crow.position.x, y: crow.position.y, z: crow.position.z },
        },
        npcs: (() => {
          const snaps = npcFlock.getSnapshots(crow.position);
          const behaviors: Record<string, (typeof snaps)[number]["behavior"]> = {};
          for (const snap of snaps) behaviors[snap.birdId] = snap.behavior;
          return {
            enabled: npcsEnabled,
            count: snaps.length,
            nearbyCount: snaps.filter((snap) => snap.distance <= 350).length,
            behaviors,
            director: npcFlock.getDirectorDebug(),
            surfaces: npcFlock.getSurfaceDebug(),
            ...npcFlock.getDebugState(crow.position),
          };
        })(),
      };
    };

    // The wild flock's journal is too heavy for every diagnostics call, so it has its own handle.
    (window as BirdFlightWindow).__birdNpcJournal = {
      read: () => npcFlock.getJournal(),
      reset: () => npcFlock.resetJournal(),
    };

    const keys = new Set<string>();
    const flightControlCodes = new Set([
      "KeyA", "KeyD", "KeyQ", "KeyS", "KeyW",
      "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp",
      "ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight",
    ]);
    let yaw = Number(new URLSearchParams(window.location.search).get("yaw")) || 0.15;
    let yawRate = 0;
    let pitch = 0;
    let roll = 0;
    let smoothedTurn = 0;
    let smoothedClimb = 0;
    let highStage1 = THREE.MathUtils.smoothstep(crow.position.y, 35, 600);
    let smoothedHighAmount = highStage1;
    let slopeStage1 = 0;
    let smoothedCameraSlope = 0;
    let isoTargetAzimuth = Math.PI / 4;
    let smoothedIsoAzimuth = Math.PI / 4;
    let smoothedOrthoSpan = 380;
    let wasFlying = false;
    let takeoffBlend = 1;
    let restLookOffset = 0;
    let driftWaypointIndex = 0;
    let driftManualHold = 0;
    let silentApproachPerch: Perch | null = null;
    const visitedUpdraftCells = new Set<number>();
    const updraftSamplesX = new Float64Array(5);
    const updraftSamplesZ = new Float64Array(5);
    let sceneTime = 0;
    // Foliage sway eases toward the live weather. A change of wind bearing
    // fades the sway out, turns it, and fades it back, because re-aiming the
    // travelling gust fronts in place would whip every crown at once.
    let foliageSwayFade = 0;
    let foliageSteady = 0;
    let foliageGust = 0;
    let speed = CRUISE_SPEED;
    let verticalSpeed = 0;
    let previousVerticalSpeed = 0;
    let swoopMomentum = 0;
    let divePose = 0;
    let climbPose = 0;
    let flarePose = 0;
    let bankPose = 0;
    let smoothedFlapRate = 0.78;
    let strokeLiftSignal = 0;
    let flapKick = 0;
    let cameraKick = 0;
    let lastFrame = performance.now();
    let nextFrameAt = 0;
    let elapsedTime = 0;
    const setText = (node: HTMLElement | null, value: string) => {
      if (node && node.textContent !== value) node.textContent = value;
    };
    let diagnosticFrame = 0;
    let tileFrame = 0;
    // The place chip names the district under the bird and the map names the
    // closest landmark. Both change slowly, so they are looked up a few times a
    // second and only handed to React when the answer changes.
    const waterPoints = WATER_LANDMARKS.map(site => coordinatesToWorld(site.lat, site.lon));
    let waterNearby = 0;
    let wooded = false;
    const areaPoints = AREA_LANDMARKS.map((area) => ({ label: area.label, world: coordinatesToWorld(area.lat, area.lon) }));
    const landmarkPoints = DHAKA_LANDMARKS.map((landmark) => ({ label: landmark.label, world: coordinatesToWorld(landmark.lat, landmark.lon) }));
    const loops = new Map(journeyIds.map(id => [id, journeys[id].map(([lat, lon, alt]) => ({
      world: coordinatesToWorld(lat, lon), alt,
    }))]));
    let cameraBlend = 0;
    let hudFrame = 0;
    let shownArea = "";
    let shownLandmark = "";
    // Touch steering is continuous, unlike the keyboard's on/off axes, so it is
    // kept separate and only used when the keys are idle.
    let pointerTurn = 0;
    let pointerClimb = 0;
    const desiredCamera = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const forward = new THREE.Vector3();
    const cameraForward = new THREE.Vector3();
    const velocityVec = new THREE.Vector3();
    const horizontalForward = new THREE.Vector3();
    const previousPosition = new THREE.Vector3();
    const cameraOffset = new THREE.Vector3();
    const windDrift = new THREE.Vector3();
    const targetQuat = new THREE.Quaternion();
    const euler = new THREE.Euler(0, 0, 0, "YXZ");
    const postureQuat = new THREE.Quaternion();
    const postureEuler = new THREE.Euler(0, 0, 0, "YXZ");
    const cameraTarget = new THREE.Vector3();
    let inspectionTarget: THREE.Vector3 | null = null;
    let inspectionCameraOffset = 120;
    let inspectionIndex = -1;
    const focusLandmark = (kind: DhakaLandmark["kind"] | null) => {
      if (!kind) {
        inspectionTarget = null;
        return true;
      }
      const landmark = DHAKA_LANDMARKS.find((entry) => entry.kind === kind);
      if (!landmark) return false;
      const world = coordinatesToWorld(landmark.lat, landmark.lon);
      inspectionTarget = new THREE.Vector3(world.x, Math.max(6, landmark.altitude * 0.42), world.y);
      const landmarkModule = LANDMARK_MODULE_BY_KIND.get(kind);
      inspectionCameraOffset = landmarkModule
        ? landmarkModule.inspectDistance ?? Math.max(105, landmark.altitude * 1.45, Math.max(...landmarkModule.extents) * 2.4)
        : kind === "airport"
        ? 900 // the runway and both terminals span 1.3 × 3.2 km
        : kind === "tejgaon-airport" ? 700
        : kind === "sayedabad-bus-terminal" || kind === "gabtoli-bus-terminal" ? 230
        : ["parliament", "lalbagh-fort", "ahsan-manzil", "zia-udyan", "dhaka-medical", "kamalapur-station", "military-museum", "bcfcc", "supreme-court", "sadarghat-terminal", "rayer-bazar-memorial", "shishu-park", "baldha-garden", "science-museum", "air-force-museum", "sonargaon-hotel", "pm-office"].includes(kind) ? 190
          : kind === "jamuna-future-park" || kind === "national-zoo" || kind === "army-stadium" || kind === "national-stadium" || kind === "botanical-garden" ? 260
          : kind === "kuril-flyover" ? 560
          : kind === "hatirjheel-bridge" || kind === "gulshan-central-mosque" ? 170
          : kind === "sher-e-bangla-stadium" ? 300 : Math.max(105, landmark.altitude * 1.45);
      return true;
    };
    focusLandmarkRef.current = focusLandmark;
    let nearestPerch: Perch | null = null;
    // The perch the bird is currently lined up on. Distinct from nearestPerch:
    // this one is picked from a wide forward cone and drives the automatic
    // flare, while nearestPerch is strictly "close enough to sit down on".
    let approachPerch: Perch | null = null;
    let approachDistance = 0;
    // Set once the player commits to a landing; the bird then flies itself in.
    let landingCommit: Perch | null = null;
    const perchDelta = new THREE.Vector3();
    const perchFlat = new THREE.Vector3();

    // Every discrete flight action lives here so the keyboard handler and the
    // on-screen touch controls drive exactly the same code path.
    const flapWings = () => {
      if (!flyingRef.current || pausedRef.current || restingRef.current) return;
      flapKick = 1;
      cameraKick = 0.18;
      const flapLiftScale = THREE.MathUtils.smoothstep(
        MAX_FLIGHT_ALTITUDE - crow.position.y,
        0,
        CEILING_EASE_DEPTH,
      );
      verticalSpeed = Math.min(22, verticalSpeed + 8.5 * flapLiftScale);
      speed = Math.max(BRAKE_SPEED, speed - 1.2);
      flightAudio.flap();
    };
    const settleOnPerch = (perch: Perch) => {
      restingRef.current = true;
      setResting(true);
      landingCommit = null;
      restLookOffset = 0;
      if (driftRef.current) {
        driftRef.current = false;
        setDriftOn(false);
      }
      driftPickWaypointRef.current = true;
      driftManualHold = 0;
      keys.clear();
      crow.position.copy(perch.position);
      crow.position.y += birdTraits.perchHeight;
      flightAudio.land();
      // Treetops have no meaningful facing; settle in the direction flown.
      yaw = perch.kind === "tree" ? yaw : perch.heading;
      yawRate = 0;
      pitch = 0;
      roll = 0;
      smoothedTurn = 0;
      smoothedClimb = 0;
      speed = 0;
      verticalSpeed = 0;
      previousVerticalSpeed = 0;
      swoopMomentum = 0;
      divePose = 0;
      climbPose = 0;
      flarePose = 0;
    };
    const togglePerch = () => {
      if (!flyingRef.current || (pausedRef.current && !(restingRef.current && sheetHoldRef.current))) return;
      if (restingRef.current) {
        restingRef.current = false;
        setResting(false);
        landingCommit = null;
        // Clear the 5.5 m rooftop collision margin before moving forward.
        crow.position.y += 6;
        speed = CRUISE_SPEED * 0.9;
        verticalSpeed = 7.5;
        pitch = 0.16;
        flapKick = 0.85;
        cameraKick = 0.2;
        flightAudio.flap();
      } else if (landingCommit) {
        // Second press waves off the approach and hands control straight back.
        landingCommit = null;
      } else if (nearestPerch) {
        settleOnPerch(nearestPerch);
      } else if (approachPerch ?? silentApproachPerch) {
        // Too far to sit down but lined up on the perch: commit, and the bird
        // flies the rest of the approach itself. This is the difference between
        // threading a 34 m sphere at speed and simply choosing to land.
        landingCommit = approachPerch ?? silentApproachPerch;
      }
    };
    const selectCameraMode = (next: CameraMode) => {
      focusLandmark(null);
      setInspecting(false);
      slopeStage1 = 0;
      smoothedCameraSlope = 0;
      cameraModeRef.current = next;
      setChosenCameraMode(next);
      requestShadowUpdate();
    };
    const toggleCameraMode = () => {
      const currentIndex = CAMERA_MODES.indexOf(cameraModeRef.current);
      const next = CAMERA_MODES[(currentIndex + 1) % CAMERA_MODES.length];
      selectCameraMode(next);
    };
    const rotateIsometric = (quarterTurns: number) => {
      if (pausedRef.current && !sheetHoldRef.current) return;
      isoTargetAzimuth += quarterTurns * (Math.PI / 2);
      requestShadowUpdate();
    };
    const cycleInspection = () => {
      inspectionIndex = (inspectionIndex + 1) % DHAKA_LANDMARKS.length;
      focusLandmark(DHAKA_LANDMARKS[inspectionIndex].kind);
      setInspecting(true);
    };
    // Landmark inspection parks the camera away from the bird, so it needs an
    // explicit way out or the player is stranded watching a building.
    const releaseInspection = () => {
      if (!inspectionTarget) return false;
      focusLandmark(null);
      inspectionIndex = -1;
      setInspecting(false);
      return true;
    };
    const setFlightPaused = (nextPaused: boolean) => {
      if (!flyingRef.current || pausedRef.current === nextPaused) return;
      pausedRef.current = nextPaused;
      setPaused(nextPaused);
      if (nextPaused) flightAudio.pause();
      else flightAudio.resume();
    };
    const studio = photoCamera();
    let lens: Lens | null = null;
    let caption = "";
    let pendingPhoto: ((photo: Blob | null) => void) | null = null;
    flightActionsRef.current = {
      setConditions(next) {
        conditions = next;
        applyConditions();
      },
      setLens(next) {
        if (!lens && next) {
          if (flyingRef.current && cameraModeRef.current === "ISOMETRIC") {
            studio.startIsometric(camera, orthoCamera, cameraTarget, smoothedOrthoSpan);
          } else {
            studio.start(camera);
          }
        }
        lens = next;
      },
      capturePhoto: (postcard) => new Promise(resolve => {
        caption = postcard ?? "";
        pendingPhoto?.(null);
        pendingPhoto = resolve;
      }),
      flap: flapWings,
      togglePerch,
      toggleCamera: toggleCameraMode,
      selectCamera: selectCameraMode,
      rotateIsometric,
      cycleInspection,
      releaseInspection,
      setHold: (code, held) => {
        if (held) keys.add(code);
        else keys.delete(code);
      },
      setAxes: (turn, climb) => {
        pointerTurn = turn;
        pointerClimb = climb;
      },
      spawnAt: (lat, lon, alt) => {
        const world = coordinatesToWorld(lat, lon);
        crow.position.set(world.x, alt, world.y);
        dive.reset();
        spray.reset();
        for (const ring of splashes) ring.z = 10;
        for (const wake of wakes) wake.z = 10;
        // Face the middle of the city so the attract orbit opens on the skyline
        // rather than on the empty edge of the map.
        yaw = Math.atan2(world.x, world.y);
        yawRate = 0;
        speed = CRUISE_SPEED;
        verticalSpeed = 0;
        previousVerticalSpeed = 0;
        swoopMomentum = 0;
        divePose = 0;
        climbPose = 0;
        flarePose = 0;
        landingCommit = null;
        highStage1 = THREE.MathUtils.smoothstep(alt, 35, 600);
        smoothedHighAmount = highStage1;
        slopeStage1 = 0;
        smoothedCameraSlope = 0;
        driftPickWaypointRef.current = true;
        HORIZON_MASS_ANCHOR.value.set(crow.position.x, crow.position.z);
        npcFlock.reseedAround(crow.position, yaw);
        if (activeProceduralTiles?.refresh(crow.position)) requestShadowUpdate();
        camera.position.copy(crow.position).add(new THREE.Vector3(10, 26, 26));
        cameraTarget.copy(crow.position);
      },
      readView: () => ({
        ...worldToCoordinates(crow.position.x, crow.position.z),
        alt: crow.position.y,
        yaw,
      }),
      readFlightSnapshot: () => ({
        x: crow.position.x,
        z: crow.position.z,
        altitude: crow.position.y,
        speed,
        verticalSpeed,
        resting: restingRef.current,
        waterNearby,
        wooded,
      }),
      readNpcSnapshots: () => npcFlock.getSnapshots(crow.position),
      readNpcScene: () => npcFlock.readScene(crow.position, camera.position, yaw),
      readNpcEconomy: () => npcFlock.getEconomy(crow.position),
      drainNpcEvents: () => npcFlock.drainEvents(),
      applyNpcDirective: (directive, heroReply) => npcFlock.applyDirective(directive, crow.position, localeRef.current, heroReply),
      npcThinking: (target) => npcFlock.showThinking(target, crow.position),
      setNpcAmbience: (night, wet) => npcFlock.setAmbience(night, wet),
      emitHeroCall: (callType, quiet) => npcFlock.emitHeroCall(callType, crow.position, birdRef.current, localeRef.current, quiet),
      setNpcsEnabled: (nextEnabled) => {
        npcsEnabled = nextEnabled;
        npcFlock.setEnabled(nextEnabled);
      },
      setNpcDensity: (nextDensity) => npcFlock.setDensity(nextDensity),
    };

    const onKeyDown = (event: KeyboardEvent) => {
      // Hand a focused control the keys it owns — typing, slider arrows, Space to
      // activate a button — but keep everything else, including Escape, for flight.
      if (focusedControlClaimsKey(focusedControlClaim(event.target), event.code)) return;
      if (lens && event.code !== "Escape") return;
      if (flightControlCodes.has(event.code) && flyingRef.current && !pausedRef.current) {
        keys.add(event.code);
      }
      // Only cancel scroll/activation defaults for keys this flight actually uses.
      if (flyingRef.current && ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
        event.preventDefault();
      }
      if (event.code === "KeyC" && !event.repeat && flyingRef.current) toggleCameraMode();
      if (
        (event.code === "Comma" || event.code === "Period")
        && !event.repeat
        && !event.metaKey
        && !event.ctrlKey
        && !event.altKey
        && flyingRef.current
        && !pausedRef.current
        && cameraModeRef.current === "ISOMETRIC"
      ) {
        event.preventDefault();
        rotateIsometric(event.code === "Period" ? 1 : -1);
      }
      if (event.code === "KeyL" && !event.repeat && flyingRef.current) cycleInspection();
      if (event.code === "Escape" && !event.repeat) {
        // Escape means "dismiss the thing in front of me". Panels first, then the
        // inspection camera, and only then does it double as the pause key.
        if (dismissOverlayRef.current()) {
          event.preventDefault();
          return;
        }
        if (releaseInspection()) {
          event.preventDefault();
          return;
        }
      }
      if ((event.code === "KeyP" || event.code === "Escape") && !event.repeat && flyingRef.current) {
        event.preventDefault();
        setFlightPaused(!pausedRef.current);
      }
      if (event.code === "Space" && !event.repeat) flapWings();
      if (event.code === "KeyE" && !event.repeat) togglePerch();
    };
    const onKeyUp = (event: KeyboardEvent) => keys.delete(event.code);
    const clearFlightControls = () => keys.clear();
    // A hidden tab still runs timers, so ambience and bird calls would keep
    // playing from a tab the player has walked away from. Silence it, and only
    // resume if the flight was not deliberately paused.
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        clearFlightControls();
        flightAudio.pause();
      } else if (!pausedRef.current) {
        flightAudio.resume();
      }
    };
    window.addEventListener("keydown", onKeyDown, { passive: false });
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearFlightControls);
    document.addEventListener("visibilitychange", onVisibilityChange);

    // A ResizeObserver tracks the canvas box itself, so it also catches phone
    // orientation flips and the browser chrome sliding in and out — and it
    // coalesces to one callback per frame instead of firing on every resize event.
    let viewportWidth = mount.clientWidth;
    let viewportHeight = mount.clientHeight;
    const applyViewportSize = () => {
      const width = mount.clientWidth;
      const height = mount.clientHeight;
      if (width === 0 || height === 0 || (width === viewportWidth && height === viewportHeight)) return;
      viewportWidth = width;
      viewportHeight = height;
      const aspect = width / height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      const halfOrtho = smoothedOrthoSpan * 0.5;
      orthoCamera.left = -halfOrtho * aspect;
      orthoCamera.right = halfOrtho * aspect;
      orthoCamera.top = halfOrtho;
      orthoCamera.bottom = -halfOrtho;
      orthoCamera.updateProjectionMatrix();
      renderer.setSize(width, height);
      requestShadowUpdate();
    };
    const resizeObserver = new ResizeObserver(applyViewportSize);
    resizeObserver.observe(mount);
    window.addEventListener("orientationchange", applyViewportSize);

    camera.position.copy(crow.position).add(new THREE.Vector3(10, 13, 26));
    cameraTarget.copy(crow.position);
    wakeRenderLoopRef.current = () => {
      samples.record(0, false);
      nextFrameAt = 0;
    };
    // Let the driver link shaders while the map is being built. Only defer
    // hidden frames, and poll live programs since the fallback is disposable.
    const gl = renderer.getContext();
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    let warming = !!parallel;
    if (parallel) renderer.compile(scene, camera);
    let firstRender = true;
    let animation = 0;
    // Use the display timestamp. Callback start time can jitter by several
    // milliseconds when compositor or input work runs before this callback.
    const animate = (now = performance.now()) => {
      animation = requestAnimationFrame(animate);
      // Pace the loop instead of drawing as fast as the display allows. A 120 Hz
      // panel would otherwise render two million triangles twice as often for no
      // visible gain, and a paused, backgrounded, or opaque-title-covered game
      // would keep the GPU at full load. The 1.5 ms slack stops a 60 Hz display
      // from skipping frames.
      const titleCovered = !flyingRef.current && !titleLeavingRef.current;
      if (warming && parallel) {
        if (titleCovered && renderer.info.programs?.some(({ program }) =>
          !gl.getProgramParameter(program as WebGLProgram, parallel.COMPLETION_STATUS_KHR))) return;
        warming = false;
      }
      const frameBudgetMs = titleCovered
        ? TITLE_FRAME_MS
        : pausedRef.current
          ? PAUSED_FRAME_MS
          : document.hasFocus() ? ACTIVE_FRAME_MS : UNFOCUSED_FRAME_MS;
      const proceduralTiles = activeProceduralTiles;
      if (now + 1.5 < nextFrameAt) {
        // Launch-site jumps need the new core even at the title's 8 Hz.
        // Spend spare callbacks on visible tiles only, without drawing.
        if (proceduralTiles && (titleCovered || pausedRef.current)) {
          proceduralTiles.buildOuterTiles(crow.position, horizontalForward, inspectionTarget, now, true, registerStreamedOuterTile);
        }
        return;
      }
      // Advance by the budget, not from `now`, so displays that are not a
      // multiple of 60 Hz still average the target rate.
      nextFrameAt = Math.max(nextFrameAt + frameBudgetMs, now);
      const frameMs = Math.max(0, now - lastFrame);
      const dt = lens ? 0 : Math.min(frameMs / 1000, 0.035);
      lastFrame = now;
      samples.record(now, flyingRef.current && frameBudgetMs === ACTIVE_FRAME_MS && !lens);
      if (flyingRef.current) {
        maxFrameMs = Math.max(maxFrameMs, frameMs);
        if (frameMs > 50) longFrames++;
      }
      elapsedTime += dt;
      if (!pausedRef.current) sceneTime += dt;
      {
        const wind = FOLIAGE_WIND.value;
        const turning = wind.x * FOLIAGE_WIND_TARGET.x + wind.y * FOLIAGE_WIND_TARGET.y < 0.995;
        if (turning && foliageSwayFade < 0.02) wind.setX(FOLIAGE_WIND_TARGET.x).setY(FOLIAGE_WIND_TARGET.y);
        const fadeGoal = reducedMotion || turning ? 0 : 1;
        foliageSwayFade += clamp(fadeGoal - foliageSwayFade, -dt / 1.6, dt / 1.6);
        const ease = 1 - Math.exp(-dt / 2.5);
        foliageSteady += (FOLIAGE_WIND_TARGET.z - foliageSteady) * ease;
        foliageGust += (FOLIAGE_WIND_TARGET.w - foliageGust) * ease;
        wind.z = foliageSteady * foliageSwayFade;
        wind.w = foliageGust * foliageSwayFade;
        FOLIAGE_TIME.value = sceneTime;
        // The same anchor as tile detail and leaf cards, so an inspected
        // landmark far from the bird still sways.
        const foliageAnchor = inspectionTarget ?? crow.position;
        FOLIAGE_FOCUS.value.set(foliageAnchor.x, foliageAnchor.z);
        // Cloud shadows ride downwind, slightly faster than the trees bend.
        if (!pausedRef.current && !reducedMotion) {
          CLOUD_SHADOW.x -= FOLIAGE_WIND_TARGET.x * cloudShadowDriftSpeed * dt;
          CLOUD_SHADOW.y -= FOLIAGE_WIND_TARGET.y * cloudShadowDriftSpeed * dt;
        }
      }
      const active = !lens && flyingRef.current && !pausedRef.current && !restingRef.current;
      if (lens || !flyingRef.current || pausedRef.current) clearFlightControls();
      const keyTurn = (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) - (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0);
      const keyClimb = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
      // Keys win when held; otherwise the touch stick supplies a continuous axis.
      let turn = active ? (keyTurn || pointerTurn) : 0;
      let climb = active ? (keyClimb || pointerClimb) : 0;
      const manualTurn = turn;
      const manualClimb = climb;
      if (restingRef.current && !pausedRef.current) {
        restLookOffset += (keyTurn || pointerTurn) * 0.72 * dt;
      }
      const boost = active && (keys.has("ShiftLeft") || keys.has("ShiftRight"));
      const braking = active && (keys.has("ControlLeft") || keys.has("ControlRight") || keys.has("KeyQ"));

      // Scenic drift: when turned on, weave lazily from river to park to landmark
      // across Dhaka at a comfortable sightseeing height, yielding smoothly for a
      // few seconds whenever the player nudges the controls.
      const driftingNow = active && driftRef.current && !landingCommit;
      if (manualTurn !== 0 || manualClimb !== 0 || boost || braking) {
        driftManualHold = 3.2;
        driftPickWaypointRef.current = true;
      } else if (!pausedRef.current) {
        driftManualHold = Math.max(0, driftManualHold - dt);
      }
      const driftWaypoints = loops.get(journeyRef.current)!;
      if (driftingNow && driftPickWaypointRef.current) {
        driftPickWaypointRef.current = false;
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        let bestScore = Infinity;
        for (let i = 0; i < driftWaypoints.length; i++) {
          const dx = driftWaypoints[i].world.x - crow.position.x;
          const dz = driftWaypoints[i].world.y - crow.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= 160) continue;
          const alignment = (dx * fwdX + dz * fwdZ) / dist;
          const penalty = alignment < -0.2 ? 900 : (1 - alignment) * 260;
          const score = dist + penalty;
          if (score < bestScore) {
            bestScore = score;
            driftWaypointIndex = i;
          }
        }
      }
      const driftPassive = driftingNow && driftManualHold <= 0;
      if (!pausedRef.current) {
        const framing = driftPassive && !reducedMotion && !inspectionTarget ? 1 : 0;
        cameraBlend += (framing - cameraBlend) * (1 - Math.exp(-dt * (framing ? .48 : 1.65)));
      }
      if (driftPassive) {
        const wp = driftWaypoints[driftWaypointIndex];
        const dx = wp.world.x - crow.position.x;
        const dz = wp.world.y - crow.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist < (journeyRef.current === "city" ? 280 : 105)) {
          driftWaypointIndex = (driftWaypointIndex + 1) % driftWaypoints.length;
        }
        const desiredYaw = Math.atan2(-dx, -dz);
        const yawError = Math.atan2(Math.sin(desiredYaw - yaw), Math.cos(desiredYaw - yaw));
        const lazyMeander = reducedMotion ? 0 : Math.sin(sceneTime * 0.14) * 0.16;
        turn = clamp(yawError * 0.58 + lazyMeander, -0.36, 0.36);
        const targetAlt = wp.alt + (reducedMotion ? 0 : Math.sin(sceneTime * 0.11) * 16);
        climb = clamp((targetAlt - crow.position.y) / 55, -0.26, 0.3);
      }

      // A committed landing flies itself: the bird banks onto the perch and trims
      // its sink so it arrives level with the rooftop instead of through it.
      let guidedSink: number | null = null;
      if (landingCommit && active) {
        perchDelta.copy(landingCommit.position).sub(crow.position);
        const flatDistance = Math.hypot(perchDelta.x, perchDelta.z);
        // horizontalForward is (-sin yaw, 0, -cos yaw), so the heading that points
        // at the perch inverts both components before the atan2.
        const desiredYaw = Math.atan2(-perchDelta.x, -perchDelta.z);
        const yawError = Math.atan2(Math.sin(desiredYaw - yaw), Math.cos(desiredYaw - yaw));
        turn = clamp(yawError * 1.85, -1, 1);
        climb = 0;
        // Spread the remaining height gap over however long the ground distance
        // will take at the current speed, so the descent is always on profile.
        const timeToPerch = Math.max(0.5, flatDistance / Math.max(speed, 6));
        guidedSink = clamp((perchDelta.y + birdTraits.perchHeight) / timeToPerch, -16, 11);
      }

      const inputBlend = 1 - Math.exp(-4.6 * dt);
      // Bypass turn/climb smoothing during a committed landing so final turn-in
      // stays crisp enough to hit the 4.5 m capture sphere without orbiting.
      smoothedTurn = !active ? 0 : landingCommit ? turn : THREE.MathUtils.lerp(smoothedTurn, turn, inputBlend);
      smoothedClimb = !active ? 0 : landingCommit ? 0 : THREE.MathUtils.lerp(smoothedClimb, climb, inputBlend);

      const waterTurnDamp = dive.submerged ? 0.45 : 1;
      const targetYawRate = smoothedTurn * (landingCommit ? 0.58 + speed / 180 : 0.44 + speed / 210) * waterTurnDamp;
      yawRate = THREE.MathUtils.lerp(yawRate, targetYawRate, 1 - Math.pow(landingCommit ? 0.82 : 0.88, dt * 60));
      yaw += yawRate * dt;
      flapKick = Math.max(0, flapKick - dt * 1.45);
      cameraKick = Math.max(0, cameraKick - dt * 1.9);

      const speedAmountBeforeThrottle = clamp((speed - BRAKE_SPEED) / (BOOST_SPEED - BRAKE_SPEED), 0, 1);
      const ceilingClimbScale = THREE.MathUtils.smoothstep(
        MAX_FLIGHT_ALTITUDE - crow.position.y,
        0,
        CEILING_EASE_DEPTH,
      );
      const altitudeHeadroom = MAX_FLIGHT_ALTITUDE - crow.position.y;
      const lowOverWater = !landingCommit && !restingRef.current &&
        crow.position.y < MIN_FLIGHT_ALTITUDE + FLOOR_EASE_DEPTH + 2 && openWater(crow.position.x, crow.position.z);
      const diveHeld = manualClimb < -0.1;
      const canDive = lowOverWater && diveHeld && !dive.recovering &&
        clearDivePath(openWater, crow.position.x, crow.position.z, yaw, speed);
      const pullOut = !landingCommit && !restingRef.current && !canDive && crow.position.y < MIN_FLIGHT_ALTITUDE;
      const floorSinkScale = canDive ? 1 : THREE.MathUtils.smoothstep(
        crow.position.y - MIN_FLIGHT_ALTITUDE,
        0,
        FLOOR_EASE_DEPTH,
      );
      const effectiveClimb = smoothedClimb > 0 ? smoothedClimb * ceilingClimbScale : smoothedClimb;
      const climbAmount = Math.abs(smoothedClimb);
      // Diving stores kinetic energy that lingers after pull-out so swooping low
      // over a river or converting a dive into a zoom-climb feels buoyant and real.
      if (!active || braking) {
        swoopMomentum = Math.max(0, swoopMomentum - 10 * dt);
      } else if (dive.submerged) {
        swoopMomentum = Math.max(0, swoopMomentum - 28 * dt);
      } else if (verticalSpeed < -2) {
        const diveFeed = clamp((-verticalSpeed - 2) / 18, 0, 1);
        swoopMomentum = Math.min(12, swoopMomentum + diveFeed * 11 * dt);
      } else if (verticalSpeed > 1) {
        swoopMomentum = Math.max(0, swoopMomentum - (3.4 + verticalSpeed * 0.24) * dt);
      } else {
        swoopMomentum = Math.max(0, swoopMomentum - 2.8 * dt);
      }
      // Gentle rooftop thermal cushion: when cruising hands-off (or on Scenic Drift)
      // without diving or lining up on a perch, sample the flight path out to 2.6 s
      // ahead and lift cleanly over tall roofs before reaching them.
      let rooftopUpdraft = 0;
      if (active && manualTurn === 0 && manualClimb >= -0.05 && !landingCommit && !approachPerch && !nearestPerch) {
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        let highestRoof = 0;
        visitedUpdraftCells.clear();
        for (let step = 0; step <= 4; step++) {
          const leadSeconds = step * 0.65;
          updraftSamplesX[step] = crow.position.x + fwdX * speed * leadSeconds;
          updraftSamplesZ[step] = crow.position.z + fwdZ * speed * leadSeconds;
        }
        for (let step = 0; step <= 4; step++) {
          const baseCellX = Math.floor(updraftSamplesX[step] / COLLISION_CELL_SIZE);
          const baseCellZ = Math.floor(updraftSamplesZ[step] / COLLISION_CELL_SIZE);
          for (let ox = -1; ox <= 1; ox++) {
            const cellX = baseCellX + ox;
            for (let oz = -1; oz <= 1; oz++) {
              const cellZ = baseCellZ + oz;
              const packedKey = ((cellX + 32_768) << 16) | ((cellZ + 32_768) & 0xffff);
              if (visitedUpdraftCells.has(packedKey)) continue;
              visitedUpdraftCells.add(packedKey);
              const cellColliders = buildingColliderGrid.get(`${cellX}:${cellZ}`);
              if (!cellColliders) continue;
              for (const b of cellColliders) {
                if (b.top <= highestRoof) continue;
                for (let s = 0; s <= 4; s++) {
                  if (
                    Math.abs(updraftSamplesX[s] - b.x) < b.halfWidth + 14
                    && Math.abs(updraftSamplesZ[s] - b.z) < b.halfDepth + 14
                  ) {
                    highestRoof = b.top;
                    break;
                  }
                }
              }
            }
          }
        }
        if (highestRoof > 0 && crow.position.y < highestRoof + 18) {
          rooftopUpdraft = clamp((highestRoof + 18 - crow.position.y) * 0.62, 0, 13.5);
        }
      }
      const zoomClimbBonus = swoopMomentum * 0.2;
      const climbBeatPulse = smoothedClimb > 0.04 ? strokeLiftSignal * 0.9 * climbAmount * ceilingClimbScale : 0;
      const gentleThermalFloat = reducedMotion ? 0 : Math.sin(sceneTime * 0.42) * 0.26 * floorSinkScale;
      const targetVerticalSpeed = !active
        ? (restingRef.current ? 0 : verticalSpeed)
        : guidedSink !== null
          ? guidedSink
          : rooftopUpdraft > 0 && manualClimb <= 0
            ? rooftopUpdraft
            : smoothedClimb > 0.02
              ? altitudeHeadroom <= 1
                ? 0
                : Math.max(
                    MIN_CEILING_CLIMB_SPEED,
                    (11.5 + speedAmountBeforeThrottle * 5.5 + zoomClimbBonus) * ceilingClimbScale * climbAmount + climbBeatPulse,
                    rooftopUpdraft,
                  )
              : smoothedClimb < -0.02
                ? -14.8 * climbAmount * floorSinkScale
                : gentleThermalFloat;
      const pullingOutOfDive = smoothedClimb > 0.05 && verticalSpeed < -1;
      const verticalResponse = guidedSink !== null
        ? 2.6
        : pullingOutOfDive
          ? 2.8
          : smoothedClimb < -0.02 && floorSinkScale < 1
            ? THREE.MathUtils.lerp(3.8, 1.75, floorSinkScale)
            : Math.abs(smoothedClimb) <= 0.02
              ? 1.65
              : smoothedClimb > 0.02 && ceilingClimbScale < 1
                ? THREE.MathUtils.lerp(3.8, 1.95, ceilingClimbScale)
                : smoothedClimb < -0.02
                  ? 1.65
                  : 1.95;
      let waterSkim = 0;
      if (active && lowOverWater && dive.submerged) {
        const hydro = stepWaterHydrodynamics(crow.position.y, speed, verticalSpeed, true, dt);
        verticalSpeed = hydro.verticalSpeed;
        speed = hydro.speed;
        waterSkim = hydro.skim;
      } else if (active && pullOut) {
        const lift = Math.min(14, (MIN_FLIGHT_ALTITUDE + 1 - crow.position.y) * 2);
        verticalSpeed = THREE.MathUtils.lerp(verticalSpeed, Math.max(lift, targetVerticalSpeed), 1 - Math.exp(-4 * dt));
      } else {
        // Hero-called thermal (npc-flock Soar): one bounded additive lift, at most ~5.5 m/s at the
        // core, only in normal free flight. `active` already excludes lens, pause and resting; it is
        // off during a committed landing and eased out toward the ceiling like a held climb.
        const thermalLift = active && !landingCommit
          ? Math.min(6, npcFlock.getHeroLift(crow.position)) * ceilingClimbScale
          : 0;
        verticalSpeed = THREE.MathUtils.lerp(verticalSpeed, targetVerticalSpeed + thermalLift, 1 - Math.exp(-verticalResponse * dt));
      }
      if (active && lowOverWater && !dive.submerged) {
        const hydro = stepWaterHydrodynamics(crow.position.y, speed, verticalSpeed, true, dt);
        verticalSpeed = hydro.verticalSpeed;
        waterSkim = hydro.skim;
      }
      const verticalAccel = dt > 1e-4 ? (verticalSpeed - previousVerticalSpeed) / dt : 0;
      previousVerticalSpeed = verticalSpeed;

      const trajectoryPitch = Math.atan2(verticalSpeed, Math.max(speed, 1));
      // Angle-of-attack leads trajectory gently so climbs and glides look fluid.
      const pitchLead = effectiveClimb >= 0 ? effectiveClimb * 0.16 : effectiveClimb * 0.2;
      const brakeFlarePitch = braking ? 0.13 : 0;
      const targetPitch = restingRef.current
        ? 0
        : clamp(
            trajectoryPitch * 0.86 + pitchLead + flapKick * 0.1 + brakeFlarePitch + strokeLiftSignal * 0.018,
            -0.48,
            0.44,
          );
      pitch = THREE.MathUtils.lerp(pitch, targetPitch, 1 - Math.pow(0.88, dt * 60));
      const targetRoll = smoothedTurn * (dive.submerged ? 0.14 : 0.36);
      roll = THREE.MathUtils.lerp(roll, targetRoll, 1 - Math.pow(0.87, dt * 60));
      const diveEnergy = Math.max(clamp(-verticalSpeed * 0.58, 0, 11), swoopMomentum);
      const climbCost = clamp(verticalSpeed * 0.28, 0, 6);
      const cruiseTarget = (boost ? BOOST_SPEED : CRUISE_SPEED) + diveEnergy - climbCost;
      // How deep into the approach envelope the bird is: 0 at the outer radius,
      // 1 once inside the flare. Holding BOOST opts out completely, so anyone who
      // wants to blow past a landmark at full speed still can.
      const approachBlend = active && approachPerch && !boost
        ? 1 - THREE.MathUtils.smoothstep(approachDistance, LANDING_FLARE_RADIUS, LANDING_APPROACH_RADIUS)
        : 0;
      const closeness = 1 - THREE.MathUtils.smoothstep(approachDistance, LANDMARK_LANDING_RADIUS, LANDING_FLARE_RADIUS);
      const flareTarget = THREE.MathUtils.lerp(
        landingCommit ? LANDING_COMMIT_SPEED : LANDING_APPROACH_SPEED,
        LANDING_FLARE_SPEED,
        closeness,
      );
      const assistedTarget = THREE.MathUtils.lerp(cruiseTarget, flareTarget, approachBlend);
      const targetSpeed = !active
        ? (restingRef.current ? 0 : speed)
        : braking
          ? Math.min(BRAKE_SPEED, assistedTarget)
          : assistedTarget;
      const throttleResponse = braking ? 3.4 : boost ? 1.7 : THREE.MathUtils.lerp(1.2, 2.8, approachBlend);
      if (!(active && lowOverWater && dive.submerged)) {
        speed = THREE.MathUtils.lerp(speed, targetSpeed, 1 - Math.exp(-throttleResponse * dt));
      }

      horizontalForward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      forward.set(horizontalForward.x, clamp(verticalSpeed / Math.max(speed, 1), -0.52, 0.48), horizontalForward.z).normalize();
      previousPosition.copy(crow.position);
      if (active) {
        crow.position.addScaledVector(horizontalForward, speed * dt);
        crow.position.y += verticalSpeed * dt;
        // The live wind gently carries the bird along the same air mass as the clouds.
        weatherVfx.readWind(windDrift);
        const gust = 1 + Math.sin(elapsedTime * 0.24) * 0.16 + Math.sin(elapsedTime * 0.71 + 2.1) * 0.07;
        const exposure = 0.28 + THREE.MathUtils.smoothstep(crow.position.y, 50, 440) * 0.52;
        crow.position.addScaledVector(windDrift, WIND_DRIFT_SCALE * gust * exposure * dt);
      }
      // Deliberately no title-screen drift or yaw wander. The camera orbit below
      // supplies all the motion, and moving the bird here would quietly walk a
      // shared ?lat/?lon/?yaw link off its spot while the map finished loading.
      const buildingAt = (x: number, y: number, z: number) => {
        for (const building of collisionCandidates(buildingColliderGrid, x, z)) {
          if (
            building.top > LANDMARK_CLEARING_TOP &&
            Math.abs(x - building.x) < building.halfWidth &&
            Math.abs(z - building.z) < building.halfDepth &&
            y < building.top + 5.5
          ) {
            return building;
          }
        }
        return null;
      };
      const struckBuilding = restingRef.current
        ? null
        : buildingAt(crow.position.x, crow.position.y, crow.position.z);
      // A committed landing has to be able to cross the parapet of the very roof
      // it is aiming at — otherwise the bird bounces off the building it is
      // trying to sit on. Waive only the collider that actually holds the target
      // perch; every other building in the city still stops it dead.
      const landingThrough = struckBuilding !== null && landingCommit !== null
        && Math.abs(landingCommit.position.x - struckBuilding.x) < struckBuilding.halfWidth + 2
        && Math.abs(landingCommit.position.z - struckBuilding.z) < struckBuilding.halfDepth + 2;
      if (struckBuilding && !landingThrough) {
        // Preserve any upward movement while rejecting the horizontal impact.
        // This lets takeoff clear a perch collider instead of restoring the
        // same below-roof position every frame and soft-locking the crow.
        // Passing the collider lets a glancing hit slide along the facade.
        resolveBuildingCollision(crow.position, previousPosition, struckBuilding);
        // Sliding preserves one axis, which at a concave corner can carry the
        // crow straight into the neighbouring footprint. Only keep the slide if
        // it actually landed in clear air; otherwise stop dead at the facade.
        if (buildingAt(crow.position.x, crow.position.y, crow.position.z)) {
          resolveBuildingCollision(crow.position, previousPosition);
        }
        pitch = Math.max(pitch, 0.12);
        verticalSpeed = Math.max(5.5, verticalSpeed);
        cameraKick = 0.12;
        // Clipping a facade used to *accelerate* the bird to 28 m/s, which fought
        // every landing or slow glide. Keep the floor at brake speed.
        speed = Math.max(approachPerch ? LANDING_FLARE_SPEED : BRAKE_SPEED, speed * 0.82);
      }
      // Recheck after movement and collision sliding. Never lower the land
      // floor on the far bank, on a road or during a guided landing.
      const overWater = lowOverWater && openWater(crow.position.x, crow.position.z);
      const floorAltitude = restingRef.current ? crow.position.y : landingCommit
        ? Math.min(MIN_FLIGHT_ALTITUDE, Math.max(2.5, landingCommit.position.y - 0.5))
        : diveFloorAltitude(previousPosition.y, overWater, MIN_FLIGHT_ALTITUDE, dt);
      crow.position.y = Math.max(crow.position.y, floorAltitude);
      if (crow.position.y >= MAX_FLIGHT_ALTITUDE || (climb > 0 && crow.position.y >= MAX_FLIGHT_ALTITUDE - 1)) {
        crow.position.y = MAX_FLIGHT_ALTITUDE;
        verticalSpeed = Math.min(verticalSpeed, 0);
      }
      if (crow.position.y <= floorAltitude) {
        // Hold the floor without a bounce. The old +7 m/s kick here fought a
        // held dive every few frames, and the chase camera shook with it.
        crow.position.y = floorAltitude;
        verticalSpeed = Math.max(verticalSpeed, 0);
      }
      if (!pausedRef.current && !lens) {
        for (const ring of splashes) ring.z += dt;
        for (const wake of wakes) wake.z += dt;
      }
      if (active) {
        dive.decayWetness(dt);
        const crossing = dive.update(crow.position.y, diveHeld, overWater);
        if (crossing) {
          const isEntry = crossing === "entry";
          const strength = splashEnergy(speed, verticalSpeed, crossing);
          if (isEntry) {
            dive.entryEnergy = strength;
            // Water impact impulse bleeds entry velocity and jolts the lens slightly.
            speed = Math.max(7.5, speed * (1 - 0.14 * Math.min(1, strength)));
            if (!reducedMotion) cameraKick = Math.max(cameraKick, 0.04 + strength * 0.06);
          } else {
            // Vigorous emergence wingbeats break surface tension on climb-out.
            flapKick = Math.max(flapKick, 0.55 + dive.wetness * 0.35);
          }
          const ring = splashes[isEntry ? 0 : 1];
          ring.set(crow.position.x, crow.position.z, 0, reducedMotion ? 0 : strength);
          if (!reducedMotion) {
            spray.emitSplash(
              crow.position.x,
              crow.position.z,
              horizontalForward.x * speed,
              horizontalForward.z * speed,
              strength,
              isEntry,
            );
          }
          flightAudio.splash(strength, isEntry);
        }
        if (!pausedRef.current && !lens && !reducedMotion) {
          // Stamp expanding wake rings along the bird's path while submerged or skimming.
          if (overWater && (dive.submerged || waterSkim > 0.12)) {
            wakeTimer += dt;
            const wakeStep = dive.submerged ? 0.085 : 0.12;
            if (wakeTimer >= wakeStep) {
              wakeTimer = 0;
              const downwash = Math.max(0, strokeLiftSignal) * 0.45;
              const wakeStrength = dive.submerged
                ? 0.95
                : waterSkim * (0.42 + downwash) * clamp(speed / 24, 0.35, 1.15);
              wakes[wakeCursor].set(crow.position.x, crow.position.z, 0, wakeStrength);
              wakeCursor = (wakeCursor + 1) % WATER_WAKE_SLOTS;
            }
          }
          // Emit surface-skimming mist and wet droplets shedding off the wings after breach.
          const skimmingSurface = overWater && !dive.submerged && crow.position.y < WATER_LEVEL + 1.45 && speed > 10;
          const sheddingWater = !dive.submerged && dive.wetness > 0.08;
          if (skimmingSurface || sheddingWater) {
            mistTimer += dt;
            if (mistTimer >= 0.045) {
              mistTimer = 0;
              const sideX = -horizontalForward.z;
              const sideZ = horizontalForward.x;
              if (skimmingSurface) {
                spray.emitTrail(
                  crow.position.x, crow.position.y, crow.position.z,
                  horizontalForward.x * speed, verticalSpeed, horizontalForward.z * speed,
                  sideX, sideZ, birdTraits.wingspan, 3, true,
                );
              }
              if (sheddingWater) {
                const drops = Math.max(1, Math.round(dive.wetness * 4));
                spray.emitTrail(
                  crow.position.x, crow.position.y, crow.position.z,
                  horizontalForward.x * speed, verticalSpeed, horizontalForward.z * speed,
                  sideX, sideZ, birdTraits.wingspan, drops, false,
                );
              }
            }
          }
        }
      }
      if (!pausedRef.current && !lens) spray.update(dt);
      if (Math.abs(crow.position.x) > FLIGHT_EXTENT.x || Math.abs(crow.position.z) > FLIGHT_EXTENT.z) {
        const homeYaw = Math.atan2(crow.position.x, crow.position.z);
        const angleDifference = Math.atan2(Math.sin(homeYaw - yaw), Math.cos(homeYaw - yaw));
        yaw += angleDifference * dt * 0.75;
      }
      // Contact. A guided approach ends by settling rather than by the player
      // catching a window, so the landing lands.
      if (landingCommit && active && crow.position.distanceTo(landingCommit.position) < LANDING_CAPTURE_DISTANCE) {
        settleOnPerch(landingCommit);
        flightAudio.flap();
      }

      // Bird models face -Z with +Y up, so a positive X rotation pitches the beak
      // skyward (+Y) on climbs and a negative X rotation points it into dives.
      euler.set(pitch, yaw, roll);
      targetQuat.setFromEuler(euler);
      crow.quaternion.slerp(targetQuat, 1 - Math.pow(0.86, dt * 60));
      if (!lens && !pausedRef.current && mixer && flapAction && glideAction && restAction) {
        const desiredRestWeight = restingRef.current ? 0.96 : 0;
        const restWeight = THREE.MathUtils.lerp(restAction.getEffectiveWeight(), desiredRestWeight, 1 - Math.pow(0.82, dt * 60));
        restAction.setEffectiveWeight(restWeight);
        restAction.timeScale = 0.45;

        // Climbing takes sustained wingbeats; diving shuts flapping off and tucks
        // the wings into a streamlined glide unless the player flaps out.
        const climbIntent = active ? Math.max(0, effectiveClimb) : 0;
        const climbVelFactor = active ? clamp((verticalSpeed - 1.2) / 14, 0, 1) : 0;
        const diveIntent = active ? Math.max(0, -smoothedClimb) : 0;
        const diveVelFactor = active ? clamp((-verticalSpeed - 1.5) / 16, 0, 1) : 0;
        const climbFlap = clamp(climbIntent * 0.82 + climbVelFactor * 0.3, 0, 0.92);
        const diveSuppression = clamp(diveIntent * 0.92 + diveVelFactor * 0.88, 0, 1);
        const brakeFlap = active && braking && speed > BRAKE_SPEED + 3 ? 0.36 : 0;
        const cruiseFlap = birdTraits.cruiseFlap * (1 - diveSuppression) + (boost && diveSuppression < 0.4 ? 0.24 * (1 - diveSuppression) : 0);
        const wetFlap = !dive.submerged ? dive.wetness * 0.45 : 0;
        const desiredFlapWeight = active && !dive.submerged
          ? (flapKick > 0 ? 0.96 : clamp(Math.max(climbFlap, cruiseFlap, brakeFlap, wetFlap), 0, 0.94))
          : 0;
        const flapWeight = THREE.MathUtils.lerp(flapAction.getEffectiveWeight(), desiredFlapWeight, 1 - Math.pow(0.84, dt * 60));
        flapAction.setEffectiveWeight(flapWeight);
        const targetFlapRate = (0.72 + climbFlap * 0.85 + flapKick * 0.65 + (boost ? 0.22 : 0)) * birdTraits.flapRate;
        smoothedFlapRate = THREE.MathUtils.lerp(smoothedFlapRate, targetFlapRate, 1 - Math.exp(-6.5 * dt));
        flapAction.timeScale = smoothedFlapRate;

        glideAction.setEffectiveWeight(Math.max(0, 1 - flapWeight - restWeight));
        glideAction.timeScale = 0.62;
        // Sound each wingbeat softly when actively flapping or climbing; steady
        // cruise gliding stays peaceful instead of clicking on every cycle.
        const flapPhaseBefore = flapAction.time;
        // Restore mixer-evaluated joint transforms before stepping so constant
        // tracks (such as forearm quaternions in Glide) cannot compound posture.
        restoreRigPose(rigJoints);
        mixer.update(dt);
        captureRigPose(rigJoints);
        const flapPhase = flapAction.time;
        const crossedDownstroke = flapPhaseBefore <= flapPhase
          ? flapPhaseBefore < 0.42 && flapPhase >= 0.42
          : flapPhaseBefore < 0.42 || flapPhase >= 0.42;
        if (crossedDownstroke && flapWeight > 0.22 && restWeight < 0.5) flightAudio.wingbeat(0.12 + flapWeight * 0.32);

        // Layer flight biomechanics over the freshly evaluated clip pose: swept
        // M-wing stoop and furled tail in dives, cupped wings and fanned tail on
        // flares/pull-outs, and visible downstroke body heave while climbing.
        const pullOut = active && verticalSpeed < -1 && verticalAccel > 3
          ? clamp((-verticalSpeed / 14) * ((verticalAccel - 3) / 18), 0, 1)
          : 0;
        const targetDivePose = active && !braking
          ? clamp((diveIntent * 0.55 + diveVelFactor * 0.78) * (1 - flapKick * 0.85), 0, 1)
          : 0;
        const targetClimbPose = active ? clamp(climbIntent * 0.65 + climbVelFactor * 0.65 + flapKick * 0.45, 0, 1) : 0;
        const targetFlarePose = active ? clamp((braking ? 0.9 : 0) + approachBlend * 0.62 + pullOut * 0.88, 0, 1) : 0;
        const targetBankPose = active ? clamp(turn, -1, 1) : 0;

        divePose = THREE.MathUtils.lerp(divePose, targetDivePose, 1 - Math.exp(-6.5 * dt));
        climbPose = THREE.MathUtils.lerp(climbPose, targetClimbPose, 1 - Math.exp(-6 * dt));
        flarePose = THREE.MathUtils.lerp(flarePose, targetFlarePose, 1 - Math.exp(-7.5 * dt));
        bankPose = THREE.MathUtils.lerp(bankPose, targetBankPose, 1 - Math.exp(-6.5 * dt));

        const inFlight = clamp(1 - restWeight * 1.2, 0, 1);
        const strokeWave = Math.sin((flapPhase - 0.3) * Math.PI * 2);
        strokeLiftSignal = strokeWave * flapWeight * inFlight;

        if (rigJoints.body) {
          const heave = (0.09 + climbPose * 0.16 + flapKick * 0.1) * flapWeight * inFlight;
          rigJoints.body.position.y += strokeWave * heave;
          postureEuler.set(strokeWave * 0.038 * flapWeight * (0.4 + climbPose * 0.6) * inFlight, 0, 0, "YXZ");
          rigJoints.body.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
        }

        const d = divePose * inFlight;
        const f = flarePose * (1 - divePose * 0.5) * inFlight;
        const c = climbPose * inFlight;
        for (const [wing, side] of [[rigJoints.wingL, -1], [rigJoints.wingR, 1]] as const) {
          if (!wing) continue;
          const bankTrim = bankPose * side * inFlight;
          postureEuler.set(
            -0.1 * d + 0.16 * f + 0.06 * c,
            -side * (0.28 * d - 0.08 * f - 0.04 * c),
            side * (-0.18 * d + 0.14 * f + 0.05 * c),
            "YXZ",
          );
          wing.shoulder.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
          wing.shoulder.scale.x *= 1 - 0.16 * d + 0.04 * f;
          wing.shoulder.scale.z *= 1 + 0.06 * d;

          postureEuler.set(0.06 * f, -side * (-0.14 * d), side * (-0.06 * d + 0.06 * f), "YXZ");
          wing.forearm.quaternion.multiply(postureQuat.setFromEuler(postureEuler));

          postureEuler.set(
            -0.08 * d + 0.12 * f,
            -side * (0.52 * d - 0.1 * f - bankTrim * 0.06),
            side * (-0.12 * d + 0.08 * f),
            "YXZ",
          );
          wing.hand.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
        }

        if (rigJoints.tail) {
          rigJoints.tail.scale.set(clamp(1 - 0.28 * d + 0.3 * f + 0.16 * c, 0.68, 1.36), 1, 1);
          postureEuler.set(
            0.24 * f + 0.1 * c - 0.06 * d - strokeWave * 0.05 * flapWeight * inFlight,
            -bankPose * 0.08 * inFlight,
            -bankPose * 0.2 * inFlight,
            "YXZ",
          );
          rigJoints.tail.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
        }
        if (rigJoints.neck) {
          postureEuler.set(0.05 * c - 0.06 * d + 0.04 * f, 0, 0, "YXZ");
          rigJoints.neck.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
        }
        if (rigJoints.head) {
          postureEuler.set(
            0.1 * c - 0.1 * d + 0.1 * f,
            bankPose * 0.18 * inFlight,
            -bankPose * 0.12 * inFlight,
            "YXZ",
          );
          rigJoints.head.quaternion.multiply(postureQuat.setFromEuler(postureEuler));
        }
      } else {
        strokeLiftSignal = 0;
      }

      nearestPerch = null;
      let nearestDistance = Number.POSITIVE_INFINITY;
      // Approach targeting is deliberately limited to the named landmark perches.
      // Treetops are everywhere, and letting them grab the throttle would mean
      // the bird braking at random all the way across the city.
      approachPerch = null;
      silentApproachPerch = null;
      approachDistance = 0;
      let approachScore = Number.POSITIVE_INFINITY;
      let silentApproachScore = Number.POSITIVE_INFINITY;
      if (!lens && !restingRef.current && !pausedRef.current) {
        for (const perch of scene.userData.perches as Perch[]) {
          const distance = crow.position.distanceTo(perch.position);
          if (distance < LANDMARK_LANDING_RADIUS && distance < nearestDistance) {
            nearestPerch = perch;
            nearestDistance = distance;
          }
          if (distance >= LANDING_APPROACH_RADIUS) continue;
          perchFlat.copy(perch.position).sub(crow.position);
          perchFlat.y = 0;
          if (perchFlat.lengthSq() >= 1e-4 && perchFlat.normalize().dot(horizontalForward) < LANDING_APPROACH_COS) continue;
          if (distance < silentApproachScore) {
            silentApproachPerch = perch;
            silentApproachScore = distance;
          }
          // Hands-off Scenic Drift glides past landmarks without auto-flaring or
          // flashing landing prompts unless the player steers in or presses E to commit.
          if (driftPassive) continue;
          if (distance < approachScore) {
            approachPerch = perch;
            approachScore = distance;
          }
        }
        // A committed landing owns the target until it lands or is waved off,
        // even if the bird swings wide enough to leave the cone mid-approach.
        if (landingCommit) {
          approachPerch = landingCommit;
          approachScore = crow.position.distanceTo(landingCommit.position);
        }
        approachDistance = approachPerch ? approachScore : 0;
        const treePerchGrid = scene.userData.treePerchGrid as Map<string, Perch[]> | undefined;
        if (treePerchGrid) {
          const cellX = Math.floor(crow.position.x / TREE_PERCH_CELL_SIZE);
          const cellZ = Math.floor(crow.position.z / TREE_PERCH_CELL_SIZE);
          for (let offsetX = -1; offsetX <= 1; offsetX++) {
            for (let offsetZ = -1; offsetZ <= 1; offsetZ++) {
              for (const perch of treePerchGrid.get(`${cellX + offsetX}:${cellZ + offsetZ}`) ?? []) {
                const distance = crow.position.distanceTo(perch.position);
                if (distance < TREE_LANDING_RADIUS && distance < nearestDistance) {
                  nearestPerch = perch;
                  nearestDistance = distance;
                }
              }
            }
          }
        }
      }
      // The scene is built once, so HUD text written from the loop reads the
      // current language through a ref instead of a render.
      const locale = localeRef.current;
      const strings = STRINGS[locale];
      const perchName = (label: string) => placeName(locale, label);
      if (perchPromptRef.current && perchLabelRef.current) {
        const prompt = perchPromptRef.current;
        const range = perchRangeRef.current;
        if (restingRef.current) {
          prompt.dataset.visible = "true";
          prompt.dataset.state = "rest";
          setText(perchLabelRef.current, strings.perchTakeOff);
          setText(range, strings.resting);
        } else if (landingCommit) {
          prompt.dataset.visible = "true";
          prompt.dataset.state = "commit";
          setText(perchLabelRef.current, fill(strings.perchLanding, { name: perchName(landingCommit.label) }));
          setText(range, fill(strings.perchRangeCancel, { distance: localDigits(locale, Math.round(approachDistance)) }));
        } else if (nearestPerch) {
          prompt.dataset.visible = "true";
          prompt.dataset.state = "ready";
          setText(perchLabelRef.current, fill(strings.perchLandAt, { name: perchName(nearestPerch.label) }));
          setText(range, "");
        } else if (approachPerch) {
          // Showing the closing range turns the approach into something the
          // player can fly deliberately instead of a prompt that blinks past.
          prompt.dataset.visible = "true";
          prompt.dataset.state = "approach";
          setText(perchLabelRef.current, fill(strings.perchLandAt, { name: perchName(approachPerch.label) }));
          setText(range, fill(strings.perchRange, { distance: localDigits(locale, Math.round(approachDistance)) }));
        } else {
          if (prompt.dataset.visible !== "false") prompt.dataset.visible = "false";
        }
      }

      if (!pausedRef.current) {
        const updateMetroRail = scene.userData.metroRailUpdate as ((time: number) => void) | undefined;
        updateMetroRail?.(elapsedTime);
        const trafficSimulation = scene.userData.trafficSimulation as TrafficSimulation | null | undefined;
        trafficSimulation?.follow(crow.position);
        trafficSimulation?.update(dt, frameMs);
        for (const cloud of scene.userData.clouds as THREE.Group[]) {
          cloud.position.x += (cloud.userData.weatherSpeed ?? cloud.userData.speed) * dt;
        }
        const markerTime = elapsedTime;
        const fallbackFade = (scene.userData.fallbackFade as number | undefined) ?? 1;
        if (fallbackFade > 0.001) {
          for (const ribbon of scene.userData.waterRibbons as WaterRibbon[]) {
            const wave = Math.sin(markerTime * 0.42 + ribbon.userData.phase);
            ribbon.material.opacity = (0.105 + (wave + 1) * 0.055) * fallbackFade;
            ribbon.scale.y = 0.72 + (wave + 1) * 0.18;
          }
        }
        // Perch halos stay hidden until you fly near a landmark, so the distant
        // skyline remains calm and clean instead of speckled with rings.
        const targetMarker = (landingCommit ?? approachPerch ?? nearestPerch)?.marker ?? null;
        for (const marker of scene.userData.perchMarkers as THREE.Group[]) {
          if (lens || pendingPhoto || restingRef.current || (hudHiddenRef.current && !landingCommit)) {
            marker.visible = false;
            continue;
          }
          const dist = crow.position.distanceTo(marker.position);
          const focused = marker === targetMarker;
          const revealRadius = focused ? 310 : 230;
          if (dist > revealRadius) {
            marker.visible = false;
            continue;
          }
          marker.visible = true;
          const rawProximity = 1 - THREE.MathUtils.smoothstep(dist, 75, revealRadius);
          const proximity = focused ? Math.max(0.45, rawProximity) : rawProximity;
          const pulse = Math.sin(markerTime * (focused ? 1.7 : 0.95) + marker.userData.phase);
          marker.position.y = marker.userData.baseY + pulse * (focused ? 0.28 : 0.16);
          const markerScale = (focused ? 1.24 : 0.96) + pulse * (focused ? 0.08 : 0.04);
          marker.scale.setScalar(markerScale);
          marker.rotation.y += dt * (focused ? 0.42 : 0.12);
          for (const child of marker.children) {
            if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshBasicMaterial) {
              const base = child.geometry.type === "CylinderGeometry"
                ? 0.08 + (pulse + 1) * 0.022
                : 0.36 + (pulse + 1) * 0.055;
              child.material.opacity = (focused ? Math.min(0.86, base * 1.45) : base) * proximity;
            }
          }
        }
      }

      const isIsometric = !lens && flyingRef.current && cameraModeRef.current === "ISOMETRIC";

      // Fade floating world labels smoothly by proximity so only the places
      // right beneath your wings whisper their names, keeping the horizon clear.
      if (pendingPhoto || hudFrame % 3 === 0) {
        const labelAnchor = inspectionTarget ?? crow.position;
        const labels = (scene.userData.worldLabels as WorldLabelEntry[] | undefined) ?? [];
        const isoLabelScale = smoothedOrthoSpan / 420;
        const reachScale = isIsometric ? 1.35 : 1;
        for (const entry of labels) {
          if (typeof entry.sprite.userData.baseScaleX !== "number") {
            entry.sprite.userData.baseScaleX = entry.sprite.scale.x;
            entry.sprite.userData.baseScaleY = entry.sprite.scale.y;
          }
          const baseScaleX = entry.sprite.userData.baseScaleX as number;
          const baseScaleY = entry.sprite.userData.baseScaleY as number;
          entry.sprite.scale.set(
            baseScaleX * (isIsometric ? isoLabelScale : 1),
            baseScaleY * (isIsometric ? isoLabelScale : 1),
            1,
          );
          if (lens || pendingPhoto || hudHiddenRef.current) {
            entry.sprite.visible = false;
            continue;
          }
          const dx = entry.sprite.position.x - labelAnchor.x;
          const dz = entry.sprite.position.z - labelAnchor.z;
          const dist = Math.hypot(dx, dz);
          const fadeFar = entry.fadeFar * reachScale;
          if (dist >= fadeFar) {
            entry.sprite.visible = false;
            continue;
          }
          const farFade = 1 - THREE.MathUtils.smoothstep(dist, entry.fadeNear * reachScale, fadeFar);
          const dist3d = Math.hypot(dx, entry.sprite.position.y - labelAnchor.y, dz);
          const closeFade = inspectionTarget || isIsometric ? 1 : THREE.MathUtils.smoothstep(dist3d, 18, 48);
          const opacity = entry.maxOpacity * farFade * closeFade;
          entry.sprite.visible = opacity > 0.02;
          if (entry.sprite.visible) entry.sprite.material.opacity = opacity;
        }
      }

      // Reuse one scratch vector: this block runs 60 times a second, and fresh
      // Vector3s here were the only per-frame garbage left in the hot loop.
      const rawHighAmount = THREE.MathUtils.smoothstep(crow.position.y, 35, 600);
      if (!pausedRef.current) {
        const highAlpha = 1 - Math.exp(-0.75 * dt);
        highStage1 = THREE.MathUtils.lerp(highStage1, rawHighAmount, highAlpha);
        smoothedHighAmount = THREE.MathUtils.lerp(smoothedHighAmount, highStage1, highAlpha);
      }
      if (flyingRef.current && !wasFlying) {
        takeoffBlend = reducedMotion ? 1 : 0;
        if (!reducedMotion) {
          camera.position.copy(crow.position)
            .addScaledVector(horizontalForward, -15)
            .add(new THREE.Vector3(0, 5.6, 0));
          cameraTarget.copy(crow.position)
            .addScaledVector(horizontalForward, 4)
            .add(new THREE.Vector3(0, 0.22, 0));
        }
      }
      wasFlying = flyingRef.current;
      if (flyingRef.current && !pausedRef.current && takeoffBlend < 1) {
        takeoffBlend = Math.min(1, takeoffBlend + dt / 2.1);
      }
      const takeoffEase = 1 - Math.pow(1 - takeoffBlend, 3);

      const lowDiveView = overWater || (!landingCommit && !restingRef.current && previousPosition.y < MIN_FLIGHT_ALTITUDE);
      if (!flyingRef.current) {
        // Attract mode: a slow, unhurried orbit around the skyline.
        const orbit = sceneTime * 0.055;
        birdPreview = THREE.MathUtils.lerp(birdPreview, elapsedTime < birdPreviewUntil ? 1 : 0, 1 - Math.pow(0.94, dt * 60));
        const orbitRadius = THREE.MathUtils.lerp(82, 4.5, birdPreview);
        desiredCamera.set(
          crow.position.x + Math.cos(orbit) * orbitRadius,
          crow.position.y + THREE.MathUtils.lerp(27 + Math.sin(orbit * 0.7) * 7, 1.45, birdPreview),
          crow.position.z + Math.sin(orbit) * orbitRadius,
        );
        desiredTarget.copy(crow.position);
      } else if (inspectionTarget) {
        cameraOffset.set(inspectionCameraOffset, Math.max(52, inspectionCameraOffset * 0.52), inspectionCameraOffset);
        desiredCamera.copy(inspectionTarget).add(cameraOffset);
        desiredTarget.copy(inspectionTarget);
      } else if (restingRef.current && cameraModeRef.current === "CHASE") {
        // Perched and watching Dhaka: slowly glide the camera in a peaceful
        // scenic arc over the bird's shoulder unless reduced motion is active.
        const autoSway = reducedMotion ? 0 : Math.sin(sceneTime * 0.085) * 0.52;
        const autoBob = reducedMotion ? 0 : Math.sin(sceneTime * 0.13) * 0.55;
        const scenicArc = yaw + restLookOffset + autoSway;
        const restDist = 4.2;
        desiredCamera.set(
          crow.position.x + Math.sin(scenicArc) * restDist,
          crow.position.y + 1.55 + autoBob * 0.3,
          crow.position.z + Math.cos(scenicArc) * restDist,
        );
        desiredTarget.set(
          crow.position.x - Math.sin(scenicArc) * 6,
          crow.position.y + 0.15,
          crow.position.z - Math.cos(scenicArc) * 6,
        );
      } else if (cameraModeRef.current === "CHASE") {
        const speedAmount = clamp((speed - BRAKE_SPEED) / (BOOST_SPEED - BRAKE_SPEED), 0, 1);
        const highAmount = smoothedHighAmount;
        const climbSlope = clamp(verticalSpeed / Math.max(speed, 1), -0.52, 0.48);
        const targetCameraSlope = climbSlope >= 0 ? climbSlope * 0.075 : climbSlope * 0.26;
        const slopeAlpha = 1 - Math.exp(-1.45 * dt);
        slopeStage1 = THREE.MathUtils.lerp(slopeStage1, targetCameraSlope, slopeAlpha);
        smoothedCameraSlope = THREE.MathUtils.lerp(smoothedCameraSlope, slopeStage1, slopeAlpha);
        cameraForward.set(horizontalForward.x, smoothedCameraSlope, horizontalForward.z).normalize();
        // Smooth the camera offset, but follow the bird's translation.
        // Otherwise the old 0.115 s lag adds 3–7 m to a short chase distance.
        if (active) {
          cameraOffset.subVectors(crow.position, previousPosition);
          // Track the surface through a plunge. Following the entire
          // vertical drop here makes the lens bob down and back up.
          if (lowDiveView) cameraOffset.y = Math.max(crow.position.y, WATER_LEVEL + 1)
            - Math.max(previousPosition.y, WATER_LEVEL + 1);
          camera.position.add(cameraOffset);
          cameraTarget.add(cameraOffset);
        }
        const divePullback = Math.max(0, -verticalSpeed) * 0.035;
        const entryExtraDist = (1 - takeoffEase) * 10;
        const entryExtraLift = (1 - takeoffEase) * 4;
        const chaseDistance = Math.max(4.4, birdTraits.wingspan / camera.aspect * 1.25)
          + speedAmount * 1.5 + highAmount * 1.1 + divePullback + entryExtraDist;
        desiredCamera.copy(crow.position).addScaledVector(cameraForward, -chaseDistance);
        const diveFrameLift = Math.max(0, -verticalSpeed) * (0.025 - highAmount * 0.008);
        desiredCamera.y += 1.55 + highAmount * 0.55 + diveFrameLift + entryExtraLift - cameraKick * 0.4;
        const lookAhead = 3.6 + speedAmount * 1.6 - highAmount * 0.45;
        desiredTarget.copy(crow.position).addScaledVector(cameraForward, lookAhead);
        desiredTarget.y += 0.22 - highAmount * 0.18;
        if (lowDiveView) {
          desiredCamera.y += Math.max(0, WATER_LEVEL + 1 - crow.position.y);
          desiredTarget.y += Math.max(0, WATER_LEVEL - crow.position.y);
        }
        // A slow lateral dolly keeps the bird in frame and opens the view
        // toward the near bank. Steering eases straight back to chase.
        if (cameraBlend > .001 && !reducedMotion) {
          const sweep = Math.sin(sceneTime * .086) * cameraBlend;
          const lift = cameraBlend * (1 + 0.6 * Math.sin(sceneTime * .056));
          desiredCamera.addScaledVector(cameraForward, -cameraBlend * 2);
          desiredCamera.x += Math.cos(yaw) * sweep * 2.4;
          desiredCamera.z -= Math.sin(yaw) * sweep * 2.4;
          desiredCamera.y += lift;
          desiredTarget.x -= Math.cos(yaw) * sweep * 0.6;
          desiredTarget.z += Math.sin(yaw) * sweep * 0.6;
          desiredTarget.y -= lift * .55;
        }
      } else if (restingRef.current) {
        // First-person perched view: pan freely around the skyline with A/D or stick.
        const lookYaw = yaw + restLookOffset;
        cameraForward.set(-Math.sin(lookYaw), 0, -Math.cos(lookYaw));
        desiredCamera.copy(crow.position).addScaledVector(cameraForward, 2.6);
        desiredCamera.y += 1.3;
        desiredTarget.copy(crow.position).addScaledVector(cameraForward, 42);
        desiredTarget.y += 1;
      } else {
        // The camera eases toward this point with 0.875 smoothing (~0.115 s lag),
        // so lead the point by that lag to keep the view clear of the bird's head.
        desiredCamera.copy(crow.position).addScaledVector(forward, 3.1 + speed * 0.105);
        desiredCamera.y += 1.2;
        desiredTarget.copy(crow.position).addScaledVector(forward, 42);
        desiredTarget.y += 1;
      }
      const speedAmount = clamp((speed - BRAKE_SPEED) / (BOOST_SPEED - BRAKE_SPEED), 0, 1);
      if (isIsometric) {
        if (inspectionTarget) {
          desiredTarget.copy(inspectionTarget);
        } else if (restingRef.current) {
          desiredTarget.copy(crow.position);
        } else {
          desiredTarget.copy(crow.position).addScaledVector(horizontalForward, 18 + speedAmount * 12);
          desiredTarget.y = THREE.MathUtils.lerp(
            Math.max(crow.position.y * 0.52, crow.position.y - smoothedOrthoSpan * 0.18),
            crow.position.y * 0.5,
            THREE.MathUtils.smoothstep(crow.position.y, ISO_HIGH_FRAMING_START, MAX_FLIGHT_ALTITUDE),
          );
        }
      }
      // Keep the lens above the surface through a plunge, including in
      // first person. The terrain beneath the lake is a single ground plane.
      const camFollowAlpha = 1 - Math.pow(0.875, dt * 60);
      camera.position.lerp(desiredCamera, camFollowAlpha);
      if (lowDiveView) camera.position.y = Math.max(camera.position.y, WATER_LEVEL + 0.65);
      cameraTarget.lerp(desiredTarget, camFollowAlpha);
      camera.lookAt(cameraTarget);
      if (isIsometric) {
        const desiredAzimuth = isoTargetAzimuth + (restingRef.current ? restLookOffset : 0);
        smoothedIsoAzimuth = reducedMotion
          ? desiredAzimuth
          : THREE.MathUtils.lerp(smoothedIsoAzimuth, desiredAzimuth, 1 - Math.exp(-7.5 * dt));
        const unitCos = Math.cos(smoothedIsoAzimuth);
        const unitSin = Math.sin(smoothedIsoAzimuth);
        const altZoom = THREE.MathUtils.smoothstep(crow.position.y, 24, 520);
        const highZoom = THREE.MathUtils.smoothstep(crow.position.y, ISO_HIGH_FRAMING_START, MAX_FLIGHT_ALTITUDE);
        const baseSpan = THREE.MathUtils.lerp(245, 720, Math.pow(altZoom, 0.82)) + highZoom * (ISO_CEILING_SPAN - 720);
        const targetOrthoSpan = inspectionTarget
          ? clamp(inspectionCameraOffset * 1.45, 220, 1_150)
          : restingRef.current
            ? 215
            : clamp(baseSpan - approachBlend * 75 - (braking ? 30 : 0) + (boost ? 45 : 0), 210, THREE.MathUtils.lerp(780, ISO_CEILING_SPAN, highZoom));
        smoothedOrthoSpan = reducedMotion
          ? targetOrthoSpan
          : THREE.MathUtils.lerp(smoothedOrthoSpan, targetOrthoSpan, 1 - Math.exp(-3.2 * dt));
        const aspect = (viewportWidth || 1) / (viewportHeight || 1);
        const halfOrtho = smoothedOrthoSpan * 0.5;
        orthoCamera.left = -halfOrtho * aspect;
        orthoCamera.right = halfOrtho * aspect;
        orthoCamera.top = halfOrtho;
        orthoCamera.bottom = -halfOrtho;
        orthoCamera.updateProjectionMatrix();
        orthoCamera.position.set(
          cameraTarget.x + unitCos * ISO_PITCH_COS * ISO_CAMERA_DISTANCE,
          cameraTarget.y + ISO_PITCH_SIN * ISO_CAMERA_DISTANCE,
          cameraTarget.z + unitSin * ISO_PITCH_COS * ISO_CAMERA_DISTANCE,
        );
        orthoCamera.lookAt(cameraTarget);
      }
      // The altitude pin keeps the bird locatable in the wide isometric
      // view without enlarging the model when cameras change.
      const showIsoPin = !pendingPhoto && isIsometric && !restingRef.current && !inspectionTarget && !hudHiddenRef.current;
      isoPinGroup.visible = showIsoPin;
      if (showIsoPin) {
        let surfaceY = 0.45;
        for (const collider of collisionCandidates(buildingColliderGrid, crow.position.x, crow.position.z)) {
          if (
            collider.top > surfaceY
            && collider.top <= crow.position.y + 2
            && Math.abs(crow.position.x - collider.x) < collider.halfWidth
            && Math.abs(crow.position.z - collider.z) < collider.halfDepth
          ) {
            surfaceY = collider.top;
          }
        }
        for (const perch of scene.userData.perches as Perch[]) {
          if (
            perch.position.y > surfaceY
            && perch.position.y <= crow.position.y + 2
            && Math.hypot(crow.position.x - perch.position.x, crow.position.z - perch.position.z) < 8
          ) {
            surfaceY = perch.position.y;
          }
        }
        isoPinGroup.position.set(crow.position.x, surfaceY + 0.14, crow.position.z);
        const pinScale = clamp(smoothedOrthoSpan / 380, 0.72, 1.85);
        isoShadowDisc.scale.setScalar(pinScale);
        isoShadowRing.scale.setScalar(pinScale);
        isoStemPositions[1] = 0.06;
        isoStemPositions[4] = Math.max(0.1, crow.position.y - surfaceY - 0.75);
        isoStemGeometry.attributes.position.needsUpdate = true;
      }
      const diveFovRush = clamp(-verticalSpeed / 22, 0, 1) * 2.2;
      const climbFovTighten = clamp(verticalSpeed / 20, 0, 1) * 0.8;
      const targetFov = reducedMotion ? 58 : 55 + speedAmount * 4.2 + (boost ? 2.4 : 0) + diveFovRush - climbFovTighten;
      const nextFov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-1.9 * dt));
      const near = waterNearPlane(camera.position.y);
      if (Math.abs(nextFov - camera.fov) > 0.01 || camera.near !== near) {
        camera.near = near;
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
      const activeCamera = lens ? studio.frame(lens, camera.aspect) : isIsometric ? orthoCamera : camera;
      // Keep every cloud within the field around this frame's camera, even while
      // paused or after a jump to a far landmark, and fade it out over the outer
      // edge so wrapping to the far side never pops.
      const cloudFieldSpan = CLOUD_FIELD_RADIUS * 2;
      const cloudAnchor = lens ? activeCamera.position : camera.position;
      for (const cloud of scene.userData.clouds as THREE.Group[]) {
        const shouldShow = (cloud.userData.weatherVisible as boolean | undefined ?? cloud.visible) && !isIsometric;
        cloud.visible = shouldShow;
        if (!shouldShow) continue;
        cloud.position.x = cloudAnchor.x - CLOUD_FIELD_RADIUS
          + THREE.MathUtils.euclideanModulo(cloud.position.x - cloudAnchor.x + CLOUD_FIELD_RADIUS, cloudFieldSpan);
        cloud.position.z = cloudAnchor.z - CLOUD_FIELD_RADIUS
          + THREE.MathUtils.euclideanModulo(cloud.position.z - cloudAnchor.z + CLOUD_FIELD_RADIUS, cloudFieldSpan);
        const edgeDistance = Math.max(Math.abs(cloud.position.x - cloudAnchor.x), Math.abs(cloud.position.z - cloudAnchor.z));
        const edgeFade = 1 - THREE.MathUtils.smoothstep(edgeDistance, CLOUD_FIELD_RADIUS - CLOUD_EDGE_FADE, CLOUD_FIELD_RADIUS);
        // Only a cloud the camera is right beside, inside or skimming needs the
        // per-puff check: how much clear air is left between the camera and
        // the nearest puff's surface.
        let nearFade = 1;
        const cloudDy = cloudAnchor.y - cloud.position.y;
        if (edgeDistance < 300 && Math.abs(cloudDy) < 140) {
          const cloudScale = cloud.scale.x;
          let clearAir = CLOUD_NEAR_FADE_START;
          for (const puff of cloud.children) {
            const dx = cloudAnchor.x - (cloud.position.x + puff.position.x * cloudScale);
            const dy = cloudDy - puff.position.y * cloudScale;
            const dz = cloudAnchor.z - (cloud.position.z + puff.position.z * cloudScale);
            const shell = Math.hypot(
              dx / (puff.scale.x * cloudScale),
              dy / (puff.scale.y * cloudScale),
              dz / (puff.scale.z * cloudScale),
            );
            clearAir = Math.min(clearAir, shell > 1 ? Math.hypot(dx, dy, dz) * (1 - 1 / shell) : 0);
          }
          nearFade = THREE.MathUtils.smoothstep(clearAir, CLOUD_NEAR_FADE_END, CLOUD_NEAR_FADE_START);
        }
        const material = (cloud.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>).material;
        material.opacity = (cloud.userData.weatherOpacity ?? 0.55) * edgeFade * nearFade;
      }
      velocityVec.set(horizontalForward.x * speed, verticalSpeed, horizontalForward.z * speed);
      // Refresh world matrices on the posed bird so wingtip ribbons start flush
      // on the feather tips rather than one frame behind.
      crow.updateMatrixWorld(true);
      airflowVfx.update(dt, velocityVec, activeCamera.position, speedAmount, verticalSpeed, boost, active && !dive.submerged, reducedMotion);
      // While a landmark is inspected the weather follows the view there, so the
      // rain and the star dome sit round the camera, not round the distant bird.
      const weatherAnchor = lens ? activeCamera.position : isIsometric ? cameraTarget : inspectionTarget ? camera.position : crow.position;
      weatherVfx.update(dt, weatherAnchor, pausedRef.current, isIsometric ? smoothedOrthoSpan : 0, inspectionTarget ? inspectionTarget.y : crow.position.y);
      // Set after the weather update, whose periodic refresh writes the plain
      // weather density back, and after the camera has settled for this frame.
      if (scene.fog instanceof THREE.FogExp2 && typeof scene.userData.baseFogDensity === "number") {
        const baseFogDensity = scene.userData.baseFogDensity as number;
        if (isIsometric) {
          // The isometric camera sits 1.65 km out so tall towers never clip its near
          // plane; 0.3× keeps clear days crisp (~4% haze) while preserving fog and storm veils.
          // Its sightline to the ground keeps growing with the target's height.
          const isoReach = ISO_CAMERA_DISTANCE + Math.max(0, cameraTarget.y) / ISO_PITCH_SIN;
          scene.fog.density = baseFogDensity * 0.3 * Math.min(1, ISO_HAZE_REFERENCE_REACH / isoReach);
        } else {
          const highFogDensity = baseFogDensity * (1 - smoothedHighAmount * 0.22);
          // The viewer's height, not the bird's: inspecting a landmark drops the
          // camera to the city while the bird may still be above the clouds.
          const sightlineThinning = Math.min(1, HAZE_REFERENCE_ALTITUDE / Math.max(MIN_FLIGHT_ALTITUDE, camera.position.y));
          scene.fog.density = Math.max(
            highFogDensity * sightlineThinning,
            Math.min(highFogDensity, MIN_THINNED_HAZE_DENSITY),
          );
        }
      }

      setText(speedRef.current, localDigits(locale, Math.round(speed)));
      setText(altitudeRef.current, localDigits(locale, Math.round(crow.position.y)));
      setText(verticalSpeedRef.current, localDigits(locale, `${verticalSpeed >= 0 ? "+" : ""}${verticalSpeed.toFixed(1)}`));
      if (flightModeRef.current) {
        // `data-mode` drives styling and stays in English whatever is displayed.
        const mode = braking ? "braking" : boost ? "surge" : verticalSpeed > 3.5 ? "climb" : verticalSpeed < -3.5 ? "dive" : speed < 23 ? "slow-glide" : "cruise";
        setText(flightModeRef.current, strings[FLIGHT_MODE_KEYS[mode]]);
        if (flightModeRef.current.dataset.mode !== mode) flightModeRef.current.dataset.mode = mode;
      }
      if (flightEffectRef.current) {
        const effectStrength = reducedMotion ? 0 : clamp((speedAmount - 0.72) * 0.65 + (boost ? 0.1 : 0), 0, 0.22);
        const opacity = effectStrength.toFixed(3);
        if (effectStrength > 0 || flightEffectRef.current.style.opacity !== "0") {
          flightEffectRef.current.style.opacity = opacity;
          flightEffectRef.current.style.transform = `scale(${1 + effectStrength * 0.012})`;
        }
      }
      flightAudio.setFlight(restingRef.current ? 0 : speed, crow.position.y, restingRef.current ? 0 : verticalSpeed, restingRef.current, waterNearby, wooded, dive.submerged);
      if (compassRef.current) {
        // Forward is (-sin yaw, 0, -cos yaw), so the true compass bearing
        // (clockwise from north) is -yaw — using +yaw mirrors east and west.
        const headings = strings.compassPoints.split(",");
        const bearing = ((-yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        const headingIndex = Math.round(bearing / (Math.PI / 4)) % 8;
        setText(compassRef.current, headings[headingIndex]);
      }
      if (mapBirdRef.current && !mapBirdRef.current.closest("[hidden]")) {
        mapBirdRef.current.style.left = `${50 + clamp(crow.position.x / FLIGHT_EXTENT.x, -1, 1) * 43}%`;
        mapBirdRef.current.style.top = `${50 + clamp(crow.position.z / FLIGHT_EXTENT.z, -1, 1) * 43}%`;
        mapBirdRef.current.style.transform = `translate(-50%, -50%) rotate(${-yaw}rad)`;
      }
      hudFrame++;
      if (hudFrame % 15 === 0) {
        wooded = inDhakaPark(crow.position.x, crow.position.z, 35);
        waterNearby = 0;
        for (const point of waterPoints) {
          const metres = Math.hypot(point.x - crow.position.x, point.y - crow.position.z);
          waterNearby = Math.max(waterNearby, 1 - metres / 750);
        }
        flightAudio.setSoundscape(soundscapeAt(crow.position.x, crow.position.z, stationPoints, wooded, waterNearby));
        let area = shownArea;
        let areaDistance = Infinity;
        for (const point of areaPoints) {
          const distance = Math.hypot(point.world.x - crow.position.x, point.world.y - crow.position.z);
          if (distance < areaDistance) {
            areaDistance = distance;
            area = point.label;
          }
        }
        if (area !== shownArea) {
          shownArea = area;
          setAreaLabel(area);
        }
        let landmark = shownLandmark;
        let landmarkDistance = Infinity;
        for (const point of landmarkPoints) {
          const distance = Math.hypot(point.world.x - crow.position.x, point.world.y - crow.position.z);
          if (distance < landmarkDistance) {
            landmarkDistance = distance;
            landmark = point.label;
          }
        }
        if (landmark !== shownLandmark) {
          shownLandmark = landmark;
          setNearestLandmark(landmark);
        }
        if (landmarkRangeRef.current) {
          const range = landmarkDistance < 1_000
            ? fill(strings.perchRange, { distance: localDigits(locale, Math.round(landmarkDistance / 10) * 10) })
            : `${localDigits(locale, (landmarkDistance / 1_000).toFixed(1))} ${strings.unitKm}`;
          setText(landmarkRangeRef.current, range);
        }
      }

      // Smoothly cross-dissolve any early fallback geometry out at true 1:1 scale
      // without stretching buildings vertically or scrolling world-space windows.
      if (worldReveal && !pausedRef.current) {
        worldReveal.progress = Math.min(1, worldReveal.progress + dt / 1.8);
        const fadeOut = 1 - THREE.MathUtils.smoothstep(worldReveal.progress, 0.0, 1.0);
        scene.userData.fallbackFade = fadeOut;
        for (const mat of worldReveal.fallbackMaterials) mat.opacity = fadeOut;
        if (worldReveal.progress >= 1) {
          disposeFallbackGroups(worldReveal.fallbackGroups);
          requestShadowUpdate();
          worldReveal = null;
        }
      }

      const visibilityAnchor = inspectionTarget ?? crow.position;
      cityLife?.(visibilityAnchor, buildingColliderGrid, sceneTime, flyingRef.current, reducedMotion);
      npcFlock.update(dt, sceneTime, crow.position, yaw, speed, verticalSpeed, activeCamera.position, buildingColliderGrid, openWater, wooded, flyingRef.current, pausedRef.current, reducedMotion, restingRef.current, birdRef.current);
      NIGHT_WINDOW_FOCUS.value.set(visibilityAnchor.x, visibilityAnchor.z);
      if (lens) sky.position.copy(activeCamera.position);
      else sky.position.copy(camera.position);
      // Keep tile visibility independent of extra passes during large sky
      // changes. Both requests feed a single shadow render for this frame.
      if (++tileFrame % SHADOW_REFRESH_FRAMES === 0) {
        HORIZON_MASS_ANCHOR.value.set(visibilityAnchor.x, visibilityAnchor.z);
        if (activeProceduralTiles?.refresh(visibilityAnchor)) requestShadowUpdate();
      }
      const moving = !titleCovered && dt > 0 && !pausedRef.current;
      // Batch newly visible buildings into the normal moving shadow pass.
      if (shadows.due(sun.position, moving, !!pendingPhoto)
        || (streamedShadowsDirty && (!moving || pendingPhoto))) requestShadowUpdate();
      waterSky.uWaterBird.value.set(crow.position.x, crow.position.y, crow.position.z, strokeLiftSignal);
      waterSky.uWaterSpan.value = birdTraits.wingspan;
      waterSky.uWaterSpread.value = 1 - divePose;
      waterSky.uWaterHeading.value.set(horizontalForward.x, horizontalForward.z);
      shoreField.update(visibilityAnchor.x, visibilityAnchor.z);
      const frustum = viewFrustum(activeCamera);
      cullHorizon(frustum);
      const traffic = scene.userData.trafficSimulation as TrafficSimulation | null;
      traffic?.prepareView(frustum);
      cinema(activeCamera, isIsometric, flyingRef.current);
      const baseExposure = renderer.toneMappingExposure;
      if (lens) renderer.toneMappingExposure *= 2 ** lens.exposure;
      if (renderer.shadowMap.needsUpdate) {
        shadows.rendered(sun.position);
        streamedShadowsDirty = false;
      }
      try {
        renderer.render(scene, activeCamera);
      } finally {
        renderer.toneMappingExposure = baseExposure;
      }
      if (firstRender) {
        firstRender = false;
        setSceneReady(true);
      }
      // Read the WebGL buffer in this frame so normal flight never needs
      // preserveDrawingBuffer. The HUD lives outside the canvas.
      if (pendingPhoto) {
        const finish = pendingPhoto;
        pendingPhoto = null;
        try {
          const canvas = document.createElement("canvas");
          canvas.width = renderer.domElement.width;
          canvas.height = renderer.domElement.height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(renderer.domElement, 0, 0);
            if (caption) drawPostcard(ctx, caption);
            ctx.font = Math.max(11, Math.round(canvas.height / 65)) + "px sans-serif";
            ctx.textAlign = "right";
            ctx.shadowColor = "#000";
            ctx.shadowBlur = 3;
            ctx.fillStyle = "#fff";
            ctx.fillText("© OpenStreetMap contributors", canvas.width - 12, canvas.height - 10);
            canvas.toBlob(finish);
          } else finish(null);
        } catch {
          finish(null);
        }
      }
      if (proceduralTiles) {
        const holdPrefetch = titleCovered || pausedRef.current || !!lens || takeoffBlend < 1
          || frameMs > 22 || !document.hasFocus();
        proceduralTiles.buildOuterTiles(crow.position, horizontalForward, inspectionTarget, now, holdPrefetch, registerStreamedOuterTile);
      }
      diagnosticFrame++;
      if (diagnosticFrame % 30 === 0) {
        renderer.domElement.dataset.calls = renderer.info.render.calls.toString();
        renderer.domElement.dataset.triangles = renderer.info.render.triangles.toString();
        renderer.domElement.dataset.geometries = renderer.info.memory.geometries.toString();
        renderer.domElement.dataset.textures = renderer.info.memory.textures.toString();
        renderer.domElement.dataset.maxFrameMs = maxFrameMs.toFixed(1);
        renderer.domElement.dataset.longFrames = longFrames.toString();
        const trafficSimulation = scene.userData.trafficSimulation as TrafficSimulation | null | undefined;
        renderer.domElement.dataset.trafficVehicles = (trafficSimulation?.vehicleCount ?? 0).toString();
        renderer.domElement.dataset.trafficTickHz = (trafficSimulation?.tickHz ?? 0).toString();
      }
    };
    animate();

    onCleanup(() => {
      HORIZON_MASS_INNER_RADIUS.value = 0;
      activeProceduralTiles?.dispose();
      activeProceduralTiles = null;
      delete (window as BirdFlightWindow).__birdFlightDiagnostics;
      delete (window as BirdFlightWindow).__birdNpcJournal;
      const devWindow = window as BirdFlightWindow & { __scene?: unknown; __renderer?: unknown; __THREE?: unknown };
      delete devWindow.__scene;
      delete devWindow.__renderer;
      delete devWindow.__THREE;
      delete (window as BirdFlightWindow & { __crowRig?: unknown }).__crowRig;
      focusLandmarkRef.current = () => false;
      relabelRef.current = () => {};
      loadBirdRef.current = () => {};
      requestShadowUpdateRef.current = () => {};
      wakeRenderLoopRef.current = () => {};
      requestedBirdIdRef.current = null;
      mountedBirdIdRef.current = null;
      birdReadyWaiters.splice(0).forEach((notify) => notify());
      if (titleLeavingTimerRef.current !== null) {
        window.clearTimeout(titleLeavingTimerRef.current);
        titleLeavingTimerRef.current = null;
      }
      birdLoadToken++;
      pendingPhoto?.(null);
      flightActionsRef.current = null;
      npcFlock.dispose();
      airflowVfx.dispose();
      weatherVfx.dispose();
      weatherController.abort();
      window.clearInterval(weatherRefresh);
      setSkyHourRef.current = () => {};
      cancelAnimationFrame(animation);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearFlightControls);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("orientationchange", applyViewportSize);
      resizeObserver.disconnect();
    });
  }), [
    mountRef, speedRef, altitudeRef, verticalSpeedRef, compassRef, flightModeRef, flightEffectRef,
    mapBirdRef, perchPromptRef, perchLabelRef, perchRangeRef, landmarkRangeRef, sheetHoldRef, flyingRef,
    pausedRef, restingRef, journeyRef, driftRef, driftPickWaypointRef, hudHiddenRef, cameraModeRef, audioRef,
    focusLandmarkRef, flightActionsRef, setSkyHourRef, dismissOverlayRef, localeRef, relabelRef, birdRef,
    requestedBirdIdRef, mountedBirdIdRef, birdReadyWaitersRef, loadBirdRef, requestShadowUpdateRef,
    wakeRenderLoopRef, titleLeavingRef, titleLeavingTimerRef, setPaused, setResting, setDriftOn,
    setChosenCameraMode, setInspecting, setAreaLabel, setNearestLandmark, setMapStatus, setSceneReady, setBirdModelReady,
    setMapDownloadProgress, setMapBuildStage, setWeatherStatus, setWeather,
  ]);
}
