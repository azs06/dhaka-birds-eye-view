import { journeyIds, type Journey } from "../flight/journeys";
import { type Dispatch, type ReactNode, type RefObject, type SetStateAction } from "react";
import { CAMERA_MODES, type CameraMode } from "../flight/camera-mode";
import type { FlightActions } from "../flight/types";
import { type Strings, type Locale, chooseLocale, localDigits } from "../i18n";
import { HudIcon } from "./HudIcon";
import type { HudOpen, HudPanel } from "./panel-types";

type SettingsPanelProps = {
  flightActionsRef: RefObject<FlightActions | null>;
  locale: Locale;
  t: Strings;
  journey: Journey;
  chooseJourney: (id: Journey) => void;
  driftOn: boolean;
  cameraMode: CameraMode;
  hudOpen: HudOpen;
  setHudOpen: Dispatch<SetStateAction<HudOpen>>;
  soundOn: boolean;
  touchDevice: boolean;
  soundVolume: number;
  windVolume: number;
  changeWindVolume: (next: number) => void;
  selectedStationText: { name: string; tagline: string; };
  toggleRadio: () => void;
  changeSoundVolume: (next: number) => void;
  toggleDrift: () => void;
  toggleSound: () => Promise<void>;
  togglePause: () => void;
  backToStart: () => void;
  toggleHud: (panel: HudPanel) => void;
  radioActive: boolean;
  npcActive: boolean;
  npcNearby: boolean;
  panelHead: (title: string) => ReactNode;
  sheetNote: ReactNode;
};

export function SettingsPanel({
  flightActionsRef, locale, t, driftOn, journey, chooseJourney, cameraMode, hudOpen, setHudOpen, soundOn, touchDevice, soundVolume,
  windVolume, changeWindVolume, selectedStationText, toggleRadio, changeSoundVolume, toggleDrift, toggleSound, togglePause, backToStart,
  toggleHud, radioActive, npcActive, npcNearby, panelHead, sheetNote,
}: SettingsPanelProps) {
  return (
    <div className={`hud-w hud-more${hudOpen === "more" ? " open" : ""}`}>
      <div className="flight-tools">
        <button
          type="button"
          className={`hud-chip icon hud-drift-chip${driftOn ? " active" : ""}`}
          onClick={toggleDrift}
          aria-pressed={driftOn}
          aria-label={t.driftLabel}
          title={t.driftLabel}
        >
          <HudIcon name="drift" />
        </button>
        <button
          type="button"
          className={`hud-chip icon hud-radio-quick${radioActive ? " active" : ""}`}
          onClick={toggleRadio}
          aria-pressed={radioActive}
          aria-label={t.radioTitle}
          title={selectedStationText.name}
        >
          {radioActive ? <span className="eq" aria-hidden="true"><i /><i /><i /></span> : <HudIcon name="radio" />}
        </button>
        <button
          type="button"
          className={`hud-chip icon hud-npc-quick${npcActive ? " active" : ""}${npcNearby ? " nearby" : ""}`}
          onClick={() => toggleHud("npc")}
          aria-expanded={hudOpen === "npc"}
          aria-controls="hud-npc"
          aria-label={t.npcOpen}
          title={t.npcOpen}
        >
          <HudIcon name="flock" />
        </button>
        <button type="button" className="hud-chip icon" onClick={() => toggleHud("map")} aria-expanded={hudOpen === "map"} aria-controls="flight-map" aria-label={t.mapOpen} title={t.mapOpen}>
          <HudIcon name="map" />
        </button>
        <button type="button" className="hud-chip icon quick-sound" onClick={toggleSound} aria-pressed={soundOn} aria-label={soundOn ? t.soundMute : t.soundEnable} title={soundOn ? t.soundMute : t.soundEnable}>
          <HudIcon name={soundOn ? "sound" : "mute"} />
        </button>
        <button type="button" className="hud-chip icon" onClick={togglePause} aria-label={t.flightPause} title={t.flightPause}><HudIcon name="pause" /></button>
        <button type="button" className="hud-chip icon" onClick={() => toggleHud("more")} aria-expanded={hudOpen === "more"} aria-controls="hud-more" aria-label={t.moreOpen} title={t.moreOpen}><HudIcon name="more" /></button>
      </div>
      <div className="hud-panel" id="hud-more" role="dialog" aria-label={t.moreTitle}>
        {touchDevice && <div className="sheet-grab" aria-hidden="true" />}
        {panelHead(t.moreTitle)}
        {sheetNote}
        <button type="button" className="hud-row" role="switch" aria-checked={driftOn} onClick={toggleDrift}>
          <span>{t.driftLabel}</span>
          <span className={`hud-toggle${driftOn ? " on" : ""}`} aria-hidden="true" />
        </button>
        <div className="hud-seg three journey-seg" role="group" aria-label={t.driftLabel}>
          {journeyIds.map(id => (
            <button key={id} type="button" aria-pressed={driftOn && journey === id}
              className={driftOn && journey === id ? "selected" : ""} onClick={() => chooseJourney(id)}>
              {t[id]}
            </button>
          ))}
        </div>
        <p className="hud-note">{t.driftNote}</p>
        <div className="hud-rule" />
        <div className="hud-label">{t.language}</div>
        <div className="hud-seg" role="group" aria-label={t.language}>
          {(["en", "bn"] as const).map((code) => (
            <button key={code} type="button" lang={code} className={code === locale ? "selected" : ""} aria-pressed={code === locale} onClick={() => chooseLocale(code)}>
              {code === "bn" ? "বাংলা" : "English"}
            </button>
          ))}
        </div>
        <div className="hud-label">{t.camera}</div>
        <div className="hud-seg three camera-seg" role="group" aria-label={t.camera}>
          {CAMERA_MODES.map((mode) => (
            <button key={mode} type="button" className={mode === cameraMode ? "selected" : ""} aria-pressed={mode === cameraMode} onClick={() => {
              if (mode !== cameraMode) flightActionsRef.current?.selectCamera(mode);
            }}>
              {mode === "CHASE" ? t.cameraChase : mode === "BIRD'S EYE" ? t.cameraBirdsEye : t.cameraIsometric}
            </button>
          ))}
        </div>
        {cameraMode === "ISOMETRIC" && (
          <button type="button" className="hud-btn iso-turn-btn" onClick={() => flightActionsRef.current?.rotateIsometric(1)}>
            <HudIcon name="turn" />{t.cameraRotate}
            {!touchDevice && <span><kbd lang="en">,</kbd><kbd lang="en">.</kbd></span>}
          </button>
        )}
        <div className="hud-rule" />
        <button type="button" className="hud-row" role="switch" aria-checked={soundOn} onClick={toggleSound}>
          <span>{t.soundPanel}</span>
          <span className={`hud-toggle${soundOn ? " on" : ""}`} aria-hidden="true" />
        </button>
        <label className="hud-range">
          <HudIcon name={soundOn ? "sound" : "mute"} />
          <input
            type="range"
            min="0"
            max="1"
            step="0.01"
            value={soundVolume}
            onChange={(event) => changeSoundVolume(Number(event.target.value))}
            aria-label={t.soundVolume}
            aria-valuetext={`${Math.round(soundVolume * 100)}%`}
          />
          <span className="num">{localDigits(locale, Math.round(soundVolume * 100))}%</span>
        </label>
        <label className="hud-range">
          <span>{t.windVolume}</span>
          <input type="range" min="0" max="1" step="0.01" value={windVolume}
            onChange={(event) => changeWindVolume(event.target.valueAsNumber)}
            aria-label={t.windVolume} aria-valuetext={`${Math.round(windVolume * 100)}%`} />
          <span className="num">{localDigits(locale, Math.round(windVolume * 100))}%</span>
        </label>
        <div className="hud-rule" />
        {!touchDevice && (
          <button type="button" className="hud-btn" onClick={() => setHudOpen("readout")}>
            <HudIcon name="help" />{t.controlsTitle}<kbd lang="en">?</kbd>
          </button>
        )}
        <button type="button" className="hud-btn" onClick={backToStart}><HudIcon name="home" />{t.backToStart}</button>
      </div>
    </div>
  );
}
