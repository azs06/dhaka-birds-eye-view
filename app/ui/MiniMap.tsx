import { type Dispatch, type ReactNode, type RefObject, type SetStateAction } from "react";
import { birdById } from "../flight/birds";
import type { NestSiteSnapshot, NpcBirdSnapshot } from "../flight/npc-types";
import { type Strings, type Locale, fill, placeName } from "../i18n";
import { clamp } from "../lib/math";
import { FLIGHT_EXTENT, coordinatesToWorld } from "../world/geo";
import { AREA_LANDMARKS, DHAKA_LANDMARKS, type DhakaLandmark, WATER_LANDMARKS } from "../world/landmark-data";
import type { MapStatus } from "../world/types";
import { HudIcon } from "./HudIcon";
import type { HudOpen } from "./panel-types";

const mapPosition = (lat: number, lon: number) => {
  const world = coordinatesToWorld(lat, lon);
  return {
    left: `${50 + clamp(world.x / FLIGHT_EXTENT.x, -1, 1) * 43}%`,
    top: `${50 + clamp(world.y / FLIGHT_EXTENT.z, -1, 1) * 43}%`,
  };
};

type MiniMapProps = {
  mapBirdRef: RefObject<HTMLDivElement | null>;
  landmarkRangeRef: RefObject<HTMLSpanElement | null>;
  focusLandmarkRef: RefObject<(kind: DhakaLandmark["kind"] | null) => boolean>;
  locale: Locale;
  t: Strings;
  setInspecting: Dispatch<SetStateAction<boolean>>;
  hudOpen: HudOpen;
  nearestLandmark: string;
  touchDevice: boolean;
  mapStatus: MapStatus;
  skyIsDay: boolean;
  npcSnapshots: NpcBirdSnapshot[];
  nestSites: NestSiteSnapshot[];
  npcsVisible: boolean;
  panelHead: (title: string) => ReactNode;
  sheetNote: ReactNode;
};

export function MiniMap({
  mapBirdRef, landmarkRangeRef, focusLandmarkRef, locale, t, setInspecting, hudOpen, nearestLandmark,
  touchDevice, mapStatus, skyIsDay, npcSnapshots, nestSites, npcsVisible, panelHead, sheetNote,
}: MiniMapProps) {
  return (
    <div className={`hud-w hud-map${hudOpen === "map" ? " open" : ""}`} data-daylight={skyIsDay ? "day" : "night"}>
      <div id="flight-map" hidden={hudOpen !== "map"} className="map-card" role={hudOpen === "map" ? "dialog" : undefined} aria-label={t.mapTitle}>
        {hudOpen === "map" && (
          <>
            {touchDevice && <div className="sheet-grab" aria-hidden="true" />}
            {panelHead(t.mapTitle)}
            {sheetNote}
          </>
        )}
        <div className="minimap" aria-label={t.minimap}>
          <div className="map-canvas">
            <span className="north">{t.minimapNorth}</span>
            <div className="map-water one" /><div className="map-water two" />
            <div className="map-road" />
            {AREA_LANDMARKS.filter((landmark) => landmark.minimap).map((landmark) => (
              <span key={landmark.label} className="map-area" lang="en" title={placeName(locale, landmark.label)} style={mapPosition(landmark.lat, landmark.lon)}>{landmark.shortLabel}</span>
            ))}
            {DHAKA_LANDMARKS.filter((landmark) => landmark.minimap).map((landmark) => (
              <button
                type="button"
                key={landmark.label}
                className="map-landmark"
                lang="en"
                title={placeName(locale, landmark.label)}
                aria-label={fill(t.inspectLandmark, { name: placeName(locale, landmark.label) })}
                tabIndex={hudOpen === "map" ? 0 : -1}
                onClick={() => {
                  if (focusLandmarkRef.current(landmark.kind)) setInspecting(true);
                }}
                style={mapPosition(landmark.lat, landmark.lon)}
              >{landmark.shortLabel}</button>
            ))}
            {WATER_LANDMARKS.filter((landmark) => landmark.minimap).map((landmark) => (
              <span key={landmark.label} className="map-river" lang="en" title={placeName(locale, landmark.label)} style={mapPosition(landmark.lat, landmark.lon)}>{landmark.shortLabel}</span>
            ))}
            {npcsVisible && nestSites.map((nest) => (
              <span
                key={nest.nestId}
                className="map-nest"
                title={fill(t.npcNestSummary, {
                  place: placeName(locale, nest.areaName),
                  level: String(nest.level),
                  twigs: String(nest.twigs),
                  need: String(nest.nextLevelTwigs),
                })}
                style={{
                  left: `${50 + clamp(nest.worldX / FLIGHT_EXTENT.x, -1, 1) * 43}%`,
                  top: `${50 + clamp(nest.worldZ / FLIGHT_EXTENT.z, -1, 1) * 43}%`,
                }}
              />
            ))}
            {npcsVisible && npcSnapshots.map((npc, index) => {
              const species = birdById(npc.birdId);
              const flocking = npc.behavior === "flock_player";
              return (
                <span
                  key={`${npc.birdId}-${index}`}
                  className={`map-npc${flocking ? " active" : ""}`}
                  title={t[species.name]}
                  style={{
                    left: `${50 + clamp(npc.worldX / FLIGHT_EXTENT.x, -1, 1) * 43}%`,
                    top: `${50 + clamp(npc.worldZ / FLIGHT_EXTENT.z, -1, 1) * 43}%`,
                  }}
                />
              );
            })}
            <div ref={mapBirdRef} className="map-bird" />
          </div>
        </div>
        {hudOpen === "map" && (
          <>
            <p className="map-near">
              <HudIcon name="pin" />{t.mapNearest}: <b>{nearestLandmark ? placeName(locale, nearestLandmark) : "…"}</b> <span ref={landmarkRangeRef} className="num" />
            </p>
            <p className="hud-note">{touchDevice ? t.mapHintTouch : t.mapHint}</p>
            <p className={`map-source ${mapStatus}`}>
              {mapStatus === "live" ? t.mapSourceLive : mapStatus === "loading" ? t.mapSourceLoading : t.mapSourceFallback}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">{t.mapAttribution}</a>
            </p>
          </>
        )}
      </div>
      {hudOpen !== "map" && <a className="hud-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>}
    </div>
  );
}
