import { type RefObject } from "react";
import { type Strings, fill } from "../i18n";

type PauseOverlayProps = {
  resumeButtonRef: RefObject<HTMLButtonElement | null>;
  t: Strings;
  touchDevice: boolean;
  togglePause: () => void;
  openSettings: () => void;
  backToStart: () => void;
  areaName: string;
};

export function PauseOverlay({
  resumeButtonRef, t, touchDevice, togglePause, openSettings, backToStart, areaName,
}: PauseOverlayProps) {
  return (
    <section className="pause-overlay" role="dialog" aria-modal="true" aria-label={t.pauseDialog}>
      <h2>{t.pauseTitle}</h2>
      <p>{fill(t.pauseBody, { place: areaName })}</p>
      <button ref={resumeButtonRef} type="button" className="commit-button" onClick={togglePause}>
        <span>{t.pauseResume}</span>{!touchDevice && <kbd lang="en">Esc</kbd>}
      </button>
      <div className="pause-links">
        <button type="button" onClick={openSettings}>{t.pauseSettings}</button>
        <button type="button" onClick={backToStart}>{t.backToStart}</button>
      </div>
    </section>
  );
}
