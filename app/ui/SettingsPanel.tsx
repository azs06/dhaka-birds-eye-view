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
  driftOn: boolean;
  cameraMode: CameraMode;
  hudOpen: HudOpen;
  setHudOpen: Dispatch<SetStateAction<HudOpen>>;
  soundOn: boolean;
  touchDevice: boolean;
  soundVolume: number;
  selectedStationText: { name: string; tagline: string; };
  toggleRadio: () => void;
  changeSoundVolume: (next: number) => void;
  toggleDrift: () => void;
  fpsOn: boolean;
  toggleFps: () => void;
  toggleSound: () => Promise<void>;
  togglePause: () => void;
  backToStart: () => void;
  toggleHud: (panel: HudPanel) => void;
  radioActive: boolean;
  panelHead: (title: string) => ReactNode;
  sheetNote: ReactNode;
};

export function SettingsPanel({
  flightActionsRef, locale, t, driftOn, cameraMode, hudOpen, setHudOpen, soundOn, touchDevice, soundVolume,
  selectedStationText, toggleRadio, changeSoundVolume, toggleDrift, fpsOn, toggleFps, toggleSound, togglePause,
  backToStart, toggleHud, radioActive, panelHead, sheetNote,
}: SettingsPanelProps) {
  return (
    <div className={`hud-w hud-more${hudOpen === "more" ? " open" : ""}`}>
      <button
        type="button"
        className={`hud-chip hud-drift-chip${touchDevice ? " icon" : ""}${driftOn ? " active" : ""}`}
        onClick={toggleDrift}
        aria-pressed={driftOn}
        aria-label={t.driftLabel}
        title={t.driftNote}
      >
        <HudIcon name="drift" />
        {!touchDevice && <span className="hud-drift-text">{t.driftLabel}</span>}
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
      <button type="button" className="hud-chip icon" onClick={togglePause} aria-label={t.flightPause}><HudIcon name="pause" /></button>
      <button type="button" className="hud-chip icon" onClick={() => toggleHud("more")} aria-expanded={hudOpen === "more"} aria-controls="hud-more" aria-label={t.moreOpen}><HudIcon name="more" /></button>
      <div className="hud-panel" id="hud-more" role="dialog" aria-label={t.moreTitle}>
        {touchDevice && <div className="sheet-grab" aria-hidden="true" />}
        {panelHead(t.moreTitle)}
        {sheetNote}
        <button type="button" className="hud-row" role="switch" aria-checked={driftOn} onClick={toggleDrift}>
          <span>{t.driftLabel}</span>
          <span className={`hud-toggle${driftOn ? " on" : ""}`} aria-hidden="true" />
        </button>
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
            max="1.5"
            step="0.05"
            value={soundVolume}
            onChange={(event) => changeSoundVolume(Number(event.target.value))}
            aria-label={t.soundVolume}
            aria-valuetext={`${Math.round(soundVolume * 100)}%`}
          />
          <span className="num">{localDigits(locale, Math.round(soundVolume * 100))}%</span>
        </label>
        <div className="hud-rule" />
        <button type="button" className="hud-row" role="switch" aria-checked={fpsOn} onClick={toggleFps}>
          <span>{t.fpsLabel}</span>
          <span className={`hud-toggle${fpsOn ? " on" : ""}`} aria-hidden="true" />
        </button>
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
