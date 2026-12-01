import { type Dispatch, type RefObject, type SetStateAction } from "react";
import type { Bird } from "../flight/birds";
import { CRUISE_SPEED, DEFAULT_FLIGHT_ALTITUDE } from "../flight/constants";
import { type Strings, type Locale, fill, localDigits } from "../i18n";
import { HudIcon } from "./HudIcon";
import type { HudOpen, HudPanel } from "./panel-types";

type ReadoutPanelProps = {
  speedRef: RefObject<HTMLSpanElement | null>;
  altitudeRef: RefObject<HTMLSpanElement | null>;
  verticalSpeedRef: RefObject<HTMLSpanElement | null>;
  compassRef: RefObject<HTMLSpanElement | null>;
  flightModeRef: RefObject<HTMLSpanElement | null>;
  fpsRef: RefObject<HTMLSpanElement | null>;
  fpsOn: boolean;
  locale: Locale;
  t: Strings;
  hudOpen: HudOpen;
  setHudOpen: Dispatch<SetStateAction<HudOpen>>;
  touchDevice: boolean;
  toggleHud: (panel: HudPanel) => void;
  selectedBird: Bird;
};

export function ReadoutPanel({
  speedRef, altitudeRef, verticalSpeedRef, compassRef, flightModeRef, fpsRef, fpsOn, locale, t, hudOpen,
  setHudOpen, touchDevice, toggleHud, selectedBird,
}: ReadoutPanelProps) {
  const flightKeys: Array<[string[], string]> = [[["W", "S"], t.hintClimbDive], [["A", "D"], t.hintBank], [["Space"], t.hintFlap], [["Ctrl", "Q"], t.hintBrakeKey], [["Shift"], t.hintBoostKey], [["E"], t.hintLand]];
  const hudKeys: Array<[string[], string]> = [[["G"], t.keyDrift], [["I"], t.keyPlace], [["M"], t.keyMap], [["C"], t.keyCamera], [["L"], t.keyLandmarks], [["R", "[", "]"], t.keyRadio], [["H"], t.keyHide], [["F"], t.keyFps], [["Esc"], t.keyEsc]];
  const keyRow = (list: Array<[string[], string]>) => (
    <div className="hud-keys">
      {list.map(([caps, label]) => (
        <span key={caps.join("")}>{caps.map((cap) => <kbd key={cap} lang="en">{cap}</kbd>)}{label}</span>
      ))}
    </div>
  );

  return (
    <div className={`hud-w hud-readout${hudOpen === "readout" ? " open" : ""}${touchDevice ? " touch" : ""}`}>
      {/* Sits just above the readout chip. The frame loop writes the numbers;
          until its first half-second window closes it shows dashes. */}
      {fpsOn && <span ref={fpsRef} className="fps-chip num" aria-hidden="true">{fill(t.fpsValue, { fps: "–", ms: "–" })}</span>}
      <div className="readout-card" role={hudOpen === "readout" ? "dialog" : undefined} aria-label={t.telemetry}>
        {hudOpen === "readout" && (
          <div className="hud-head">
            <h2>
              <i className="tile-swatch" style={{ background: selectedBird.swatch[0] }} />
              {t[selectedBird.name]}
              <span className="flight-mode"><i /><span ref={flightModeRef} data-mode="cruise">{t.modeCruise}</span></span>
            </h2>
            <button type="button" className="hud-x" onClick={() => setHudOpen("")} aria-label={t.panelClose}><HudIcon name="close" /></button>
          </div>
        )}
        <button type="button" className="readout-chip" onClick={() => toggleHud("readout")} aria-expanded={hudOpen === "readout"} aria-label={t.readoutOpen}>
          <span className="tele"><b ref={speedRef} className="num">{localDigits(locale, CRUISE_SPEED)}</b><small>{t.unitSpeed}</small></span>
          <i className="chip-sep" />
          <span className="tele"><b ref={altitudeRef} className="num">{localDigits(locale, DEFAULT_FLIGHT_ALTITUDE)}</b><small>{t.unitAltitude}</small></span>
          {hudOpen === "readout" && (
            <>
              <span className="tele small"><b ref={verticalSpeedRef} className="num">{localDigits(locale, "+0.0")}</b><small>{t.unitVertical}</small></span>
              <span className="tele compass" title={t.unitHeading}><b ref={compassRef}>{t.minimapNorth}</b></span>
            </>
          )}
          <HudIcon name="chev" className="hud-chev" />
        </button>
        {hudOpen === "readout" && (
          <div className="readout-more">
            {touchDevice
              ? <p className="hud-note">{t.touchNote}</p>
              : <>{keyRow(flightKeys)}<div className="hud-rule" />{keyRow(hudKeys)}</>}
            <a className="sound-credits" href="/audio/CREDITS.txt" target="_blank" rel="noreferrer">{t.soundCredits}</a>
          </div>
        )}
      </div>
    </div>
  );
}
