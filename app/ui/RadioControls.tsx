import { type Dispatch, type RefObject, type SetStateAction } from "react";
import { type FlightRadio, RADIO_STATIONS, type RadioStatus } from "../audio/flight-radio";
import { type Strings, type Locale, frequencyText } from "../i18n";
import { HudIcon } from "./HudIcon";

type RadioControlsProps = {
  radioRef: RefObject<FlightRadio | null>;
  locale: Locale;
  t: Strings;
  radioStatus: RadioStatus;
  radioVolume: number;
  setRadioVolume: Dispatch<SetStateAction<number>>;
  selectedRadioStation: (typeof RADIO_STATIONS)[number];
  selectedStationText: { name: string; tagline: string; };
  toggleRadio: () => void;
  cycleRadio: (direction: number) => void;
  radioActive: boolean;
  radioStateText: string;
};

export function RadioControls({
  radioRef, locale, t, radioStatus, radioVolume, setRadioVolume, selectedRadioStation, selectedStationText,
  toggleRadio, cycleRadio, radioActive, radioStateText,
}: RadioControlsProps) {
  return (
    <>
      <div className="hud-label">{t.radioTitle}</div>
      <div className={`radio-row ${radioStatus}`}>
        {radioActive ? <span className="eq" aria-hidden="true"><i /><i /><i /></span> : <i className="radio-dot" aria-hidden="true" />}
        <span className="radio-station" aria-live="polite">
          <b>{selectedStationText.name}</b>
          <small><span className="num">{frequencyText(locale, selectedRadioStation.frequency)}</span> · {radioStateText}</small>
        </span>
        <button type="button" className="radio-btn" onClick={() => cycleRadio(-1)} aria-label={t.radioPrevious}><HudIcon name="prev" /></button>
        <button type="button" className="radio-btn main" onClick={toggleRadio} aria-label={radioStatus === "off" || radioStatus === "error" ? t.radioPlayStation : t.radioTurnOff}>
          <HudIcon name={radioStatus === "off" || radioStatus === "error" ? "play" : "pause"} />
        </button>
        <button type="button" className="radio-btn" onClick={() => cycleRadio(1)} aria-label={t.radioNext}><HudIcon name="next" /></button>
      </div>
      <label className="hud-range">
        <HudIcon name="sound" />
        <input
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={radioVolume}
          onChange={(event) => {
            const volume = Number(event.target.value);
            setRadioVolume(volume);
            radioRef.current?.setVolume(volume);
          }}
          aria-label={t.radioVolume}
        />
        {selectedRadioStation.homepage && <a href={selectedRadioStation.homepage} target="_blank" rel="noreferrer">{t.radioWebsite}</a>}
      </label>
    </>
  );
}
