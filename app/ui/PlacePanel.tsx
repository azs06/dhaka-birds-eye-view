import { type ReactNode } from "react";
import { SKY_PRESETS, type SkyPreset } from "../atmosphere/sky";
import type { WeatherSnapshot } from "../atmosphere/weather-types";
import { type Strings, type Locale, fill, localDigits, weatherLabel } from "../i18n";
import { type HudIconName, HudIcon } from "./HudIcon";
import type { HudOpen, HudPanel } from "./panel-types";

type PlacePanelProps = {
  locale: Locale;
  t: Strings;
  hudOpen: HudOpen;
  weather: WeatherSnapshot;
  skyPresetId: string;
  shareState: "idle" | "copied" | "failed";
  sharedLink: string;
  chooseSkyPreset: (preset: SkyPreset) => void;
  shareView: () => Promise<void>;
  toggleHud: (panel: HudPanel) => void;
  skyName: (id: string) => string;
  areaName: string;
  weatherIconKey: HudIconName;
  temperature: string;
  radioActive: boolean;
  panelHead: (title: string) => ReactNode;
  radioControls: ReactNode;
};

export function PlacePanel({
  locale, t, hudOpen, weather, skyPresetId, shareState, sharedLink, chooseSkyPreset, shareView, toggleHud,
  skyName, areaName, weatherIconKey, temperature, radioActive, panelHead, radioControls,
}: PlacePanelProps) {
  return (
    <div className={`hud-w hud-place${hudOpen === "place" ? " open" : ""}`}>
      <button type="button" className="hud-chip" onClick={() => toggleHud("place")} aria-expanded={hudOpen === "place"} aria-controls="hud-place" aria-label={t.placeOpen}>
        <HudIcon name="pin" />
        <span className="place-name">{areaName}</span>
        <i className="chip-sep" />
        <HudIcon name={weatherIconKey} />
        <span className="num">{temperature}</span>
        {radioActive && <span className="eq place-eq" aria-hidden="true"><i /><i /><i /></span>}
        <HudIcon name="chev" className="hud-chev" />
      </button>
      <div className="hud-panel" id="hud-place" role="dialog" aria-label={fill(t.placeOver, { place: areaName })}>
        {panelHead(fill(t.placeOver, { place: areaName }))}
        <div className="wx-line">
          <span><HudIcon name={weatherIconKey} /><b>{weatherLabel(locale, weather.label)}</b> <b className="num">{temperature}</b></span>
          <span>{fill(t.placeFeels, { temperature: localDigits(locale, Math.round(weather.apparentTemperature)) })}</span>
          <span>{fill(t.placeWind, { wind: localDigits(locale, Math.round(weather.windSpeed)) })}</span>
        </div>
        <div className="hud-label">{t.menuSky}</div>
        <div className="hud-seg three" role="group" aria-label={t.skyPresets}>
          {SKY_PRESETS.map((preset) => (
            <button key={preset.id} type="button" className={preset.id === skyPresetId ? "selected" : ""} aria-pressed={preset.id === skyPresetId} onClick={() => chooseSkyPreset(preset)}>
              {skyName(preset.id)}
            </button>
          ))}
        </div>
        <p className="hud-note">{skyPresetId === "live" ? t.skyLiveHint : t.skyHeldHint}</p>
    {radioControls}
        <div className="hud-rule" />
        <button type="button" className={`hud-btn share-view ${shareState}`} onClick={shareView}>
          <HudIcon name="share" />
          {shareState === "copied" ? t.shareCopied : shareState === "failed" ? t.shareFailed : t.share}
        </button>
        {shareState === "failed" && (
          <label className="share-fallback">
            <span>{t.shareFallback}</span>
            <input readOnly value={sharedLink} onFocus={(event) => event.target.select()} aria-label={t.shareLink} />
          </label>
        )}
      </div>
    </div>
  );
}
