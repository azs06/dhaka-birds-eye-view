import { automatic, seasonIds, seasons, skies, weatherIds, type Conditions } from "../atmosphere/seasons";
import type { Lens } from "../flight/photography";
import { PhotoStudio } from "./PhotoStudio";
import { type ReactNode, useEffect, useEffectEvent, useState } from "react";
import { clockSky, dhakaMinute, resolveSky, SKY_PRESETS, type SkyPreset } from "../atmosphere/sky";
import type { WeatherSnapshot } from "../atmosphere/weather-types";
import { type Strings, type Locale, fill, localDigits, weatherLabel } from "../i18n";
import { type HudIconName, HudIcon, weatherIconName } from "./HudIcon";
import type { HudOpen, HudPanel } from "./panel-types";

type PlacePanelProps = {
  locale: Locale;
  t: Strings;
  hudOpen: HudOpen;
  paused: boolean;
  weather: WeatherSnapshot;
  skyPresetId: string;
  shareState: "idle" | "copied" | "failed";
  sharedLink: string;
  chooseSkyPreset: (preset: SkyPreset) => void;
  shareView: () => Promise<void>;
  setLens: (next: Lens | null) => void;
  conditions: Conditions;
  chooseConditions: (next: Conditions) => void;
  savePhoto: (caption?: string) => Promise<void>;
  photoState: "idle" | "saving" | "failed";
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
  locale, t, hudOpen, paused, weather, skyPresetId, shareState, sharedLink, chooseSkyPreset, shareView, savePhoto, photoState, toggleHud,
  conditions, chooseConditions, setLens, skyName, areaName, weatherIconKey, temperature, radioActive, panelHead, radioControls,
}: PlacePanelProps) {
  const [studio, setStudio] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(5);
  const [liveMinute, setLiveMinute] = useState(dhakaMinute);
  const hour = resolveSky(skyPresetId).hour;
  const minute = hour === null ? (hudOpen === "place" ? dhakaMinute() : liveMinute) : Math.round(hour * 60);
  const time = localDigits(locale, clockSky(minute).label);

  useEffect(() => {
    if (hour !== null || hudOpen !== "place") return;
    const timer = window.setInterval(() => setLiveMinute(dhakaMinute()), 1000);
    return () => window.clearInterval(timer);
  }, [hour, hudOpen]);

  const readMinute = useEffectEvent(() => minute);
  useEffect(() => {
    if (!playing || paused) return;
    let last = performance.now();
    let cursor = readMinute();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(250, now - last);
      last = now;
      if (document.hidden) return;
      cursor = (cursor + elapsed * rate / 1000) % 1440;
      if (Math.floor(cursor) !== readMinute()) chooseSkyPreset(clockSky(Math.floor(cursor)));
    }, 50);
    return () => window.clearInterval(timer);
  }, [playing, paused, rate, chooseSkyPreset]);

  if (studio && hudOpen !== "place") setStudio(false);

  const select = (preset: SkyPreset) => {
    setPlaying(false);
    if (preset.hour === null) setLiveMinute(dhakaMinute());
    chooseSkyPreset(preset);
  };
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
        {panelHead(studio ? t.studio : fill(t.placeOver, { place: areaName }))}
        {studio && hudOpen === "place" ? <PhotoStudio locale={locale} t={t} setLens={setLens} save={savePhoto}
          busy={photoState === "saving"} failed={photoState === "failed"} area={areaName}
          close={() => toggleHud("place")} /> : <>
        <div className="wx-line">
          <span><HudIcon name={weatherIconKey} /><b>{weatherLabel(locale, weather.label)}</b> <b className="num">{temperature}</b></span>
          <span>{fill(t.placeFeels, { temperature: localDigits(locale, Math.round(weather.apparentTemperature)) })}</span>
          <span>{fill(t.placeWind, { wind: localDigits(locale, Math.round(weather.windSpeed)) })}</span>
        </div>
        <div className="sky-clock">
          <button type="button" aria-label={playing ? t.stopSky : t.playSky} title={playing ? t.stopSky : t.playSky}
            onClick={() => {
              if (hour === null) chooseSkyPreset(clockSky(dhakaMinute()));
              setPlaying(!playing);
            }}>
            <HudIcon name={playing ? "pause" : "play"} />
          </button>
          <span className="num">{time}</span>
          <input type="range" min="0" max="1439" value={minute} aria-label={t.dhakaTime} aria-valuetext={time}
            onChange={(event) => select(clockSky(event.currentTarget.valueAsNumber))} />
          <button type="button" title={t.skyRate} aria-label={t.skyRate + " " + localDigits(locale, rate)}
            onClick={() => setRate(rate === 1 ? 5 : rate === 5 ? 20 : 1)}>{localDigits(locale, rate)}×</button>
        </div>
        <div className="hud-seg three sky-tiles" role="group" aria-label={t.skyPresets}>
          {SKY_PRESETS.map((preset) => (
            <button key={preset.id} type="button" className={preset.id === skyPresetId ? "selected" : ""} aria-pressed={preset.id === skyPresetId} onClick={() => select(preset)}>
              <i aria-hidden="true" data-sky={preset.id} />{skyName(preset.id)}
            </button>
          ))}
        </div>
        <p className="hud-note">{playing ? t.skyRate + " · " + localDigits(locale, rate) : skyPresetId === "live" ? t.skyLiveHint : t.skyHeldHint}</p>
        <details className="climate">
          <summary>{t.climate} · {conditions.season !== "auto" ? seasons[conditions.season][locale]
            : conditions.weather !== "auto" ? weatherLabel(locale, weather.label) : t.automatic}</summary>
          <div className="hud-label">{t.seasonLabel}</div>
          <div className="hud-seg three" role="group" aria-label={t.seasonLabel}>
            {seasonIds.map(id => <button type="button" key={id} aria-pressed={conditions.season === id}
              className={conditions.season === id ? "selected" : ""}
              onClick={() => chooseConditions({ season: id, weather: "auto" })}>{seasons[id][locale]}</button>)}
          </div>
          <div className="hud-label">{t.weatherChoice}</div>
          <div className="hud-seg three" role="group" aria-label={t.weatherChoice}>
            {weatherIds.map(id => <button type="button" key={id} aria-pressed={conditions.weather === id}
              className={conditions.weather === id ? "selected" : ""}
              onClick={() => chooseConditions({ ...conditions, weather: id })}>
              <HudIcon name={weatherIconName(id, true)} />{weatherLabel(locale, skies[id][0])}
            </button>)}
          </div>
          <button type="button" className="hud-btn" onClick={() => chooseConditions(automatic)}>{t.automatic}</button>
        </details>
        <button type="button" className="hud-btn" onClick={event => { event.currentTarget.closest(".hud-panel")?.scrollTo(0, 0); setPlaying(false); setStudio(true); }}>
          <HudIcon name="camera" />{t.studio}
        </button>
        {radioControls}
        <div className="hud-rule" />
        <div className="photo-actions">
          <button type="button" className={`hud-btn share-view ${shareState}`} onClick={shareView}>
            <HudIcon name="share" />
            {shareState === "copied" ? t.shareCopied : shareState === "failed" ? t.shareFailed : t.share}
          </button>
          <button type="button" className="hud-btn" onClick={() => savePhoto()} disabled={photoState === "saving"}>
            <HudIcon name="camera" />
            {photoState === "failed" ? t.retryPhoto : t.savePhoto}
          </button>
        </div>
        {shareState === "failed" && (
          <label className="share-fallback">
            <span>{t.shareFallback}</span>
            <input readOnly value={sharedLink} onFocus={(event) => event.target.select()} aria-label={t.shareLink} />
          </label>
        )}
        </>}
      </div>
    </div>
  );
}
