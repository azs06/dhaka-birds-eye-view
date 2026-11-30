import { type Strings, type Locale, localDigits } from "../i18n";

type BootLoaderProps = {
  locale: Locale;
  t: Strings;
  hydrated: boolean;
  bootLeaving: boolean;
  bootProgress: number;
  bootPhaseLabel: string;
};

export function BootLoader({
  locale, t, hydrated, bootLeaving, bootProgress, bootPhaseLabel,
}: BootLoaderProps) {
  return (
    <div className={`boot-loader${bootLeaving ? " leaving" : ""}`} data-hydrated={hydrated || undefined} role="status" aria-live="polite">
      <div
        className="boot-progress-track"
        role="progressbar"
        aria-label={t.bootLoadingLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={bootProgress}
      >
        <div className="boot-progress-fill" style={{ transform: `scaleX(${bootProgress / 100})` }} />
      </div>
      <div className="boot-loader-meta">
        <span>{bootPhaseLabel}</span>
        <span className="num">{localDigits(locale, bootProgress)}%</span>
      </div>
    </div>
  );
}
