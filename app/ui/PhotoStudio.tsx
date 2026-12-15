import { useEffect, useState } from "react";
import { initialLens, type Lens } from "../flight/photography";
import { type Locale, type Strings, localDigits } from "../i18n";

const ranges = {
  pan: [-180, 180, 1], tilt: [-70, 70, 1], lift: [-80, 120, 1],
  slide: [-80, 80, 1], travel: [-80, 80, 1], zoom: [.6, 4, .05], exposure: [-2, 2, .1],
};

export function PhotoStudio({ locale, t, setLens, save, busy, failed, area, close }: {
  locale: Locale;
  t: Strings;
  setLens: (settings: Lens | null) => void;
  save: (caption?: string) => Promise<void>;
  busy: boolean;
  failed: boolean;
  area: string;
  close: () => void;
}) {
  const [settings, setSettings] = useState(initialLens);
  useEffect(() => {
    setLens(initialLens);
    return () => setLens(null);
  }, [setLens]);
  const change = (next: Lens) => {
    setSettings(next);
    setLens(next);
  };
  return <div className="photo-studio">
    {(Object.keys(ranges) as (keyof Lens)[]).map(key => {
      const [min, max, step] = ranges[key];
      return <label key={key}>
        <span>{t[key]}</span>
        <input type="range" min={min} max={max} step={step} value={settings[key]}
          onChange={event => change({ ...settings, [key]: event.currentTarget.valueAsNumber })} />
        <output>{localDigits(locale, settings[key])}{key === "zoom" ? "×" : key === "pan" || key === "tilt" ? "°" : ""}</output>
      </label>;
    })}
    <div className="photo-actions">
      <button type="button" className="hud-btn" onClick={() => change(initialLens)}>{t.resetLens}</button>
      <button type="button" className="hud-btn" onClick={close}>{t.backFlight}</button>
    </div>
    <div className="hud-seg">
      <button type="button" disabled={busy} onClick={() => save()}>{t.savePhoto}</button>
      <button type="button" disabled={busy} onClick={() => save(area)}>{t.postcard}</button>
    </div>
    {failed && <p role="alert">{t.retryPhoto}</p>}
  </div>;
}
