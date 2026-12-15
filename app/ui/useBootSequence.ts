import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import type { Strings } from "../i18n";
import type { MapStatus } from "../world/types";

// The welcome loader: a fail-open timer, the progress line and the fade-out.
// The leaving/dismissed flags stay with the caller, which needs them earlier.
export function useBootSequence({
  t, prefersReducedMotion, hydrated, mapStatus, birdModelReady, mapDownloadProgress, mapBuildStage,
  bootLeaving, setBootLeaving, bootDismissed, setBootDismissed, stageReady, sceneReady,
}: {
  t: Strings;
  prefersReducedMotion: boolean;
  hydrated: boolean;
  mapStatus: MapStatus;
  birdModelReady: boolean;
  mapDownloadProgress: number;
  mapBuildStage: "downloading" | "osm" | "tiles" | "done";
  bootLeaving: boolean;
  setBootLeaving: Dispatch<SetStateAction<boolean>>;
  bootDismissed: boolean;
  setBootDismissed: Dispatch<SetStateAction<boolean>>;
  stageReady: boolean;
  sceneReady: boolean;
}) {
  const [bootTimedOut, setBootTimedOut] = useState(false);

  // Fail-open boot timer so slow or offline map fetches never hold up the welcome screen.
  useEffect(() => {
    if (!hydrated || bootDismissed || bootTimedOut) return;
    const timer = window.setTimeout(() => setBootTimedOut(true), 3_600);
    return () => window.clearTimeout(timer);
  }, [hydrated, bootDismissed, bootTimedOut]);

  const bootReady = hydrated && stageReady && ((birdModelReady && mapStatus !== "loading" && sceneReady) || bootTimedOut);
  const bootProgress = bootReady || bootLeaving || bootDismissed
    ? 100
    : !hydrated
      ? 12
      : Math.min(
          98,
          Math.round(
            18
            + (stageReady ? 14 : 0)
            + (sceneReady ? 6 : 0)
            + (birdModelReady ? 14 : 0)
            + mapDownloadProgress * 24
            + (mapBuildStage === "osm" ? 6 : mapBuildStage === "tiles" ? 16 : mapBuildStage === "done" ? 24 : 0),
          ),
        );
  const bootPhaseLabel = bootProgress >= 100
    ? t.bootPhaseReady
    : !stageReady || !sceneReady
      ? t.bootPhaseSky
      : !birdModelReady
        ? t.bootPhaseBird
        : mapBuildStage === "downloading"
          ? t.bootPhaseMap
          : t.bootPhaseCity;

  // Hold briefly at 100% so the player sees completion, then fade out the boot veil.
  useEffect(() => {
    if (!bootReady || bootDismissed) return;
    const holdMs = prefersReducedMotion ? 0 : 240;
    const fadeMs = prefersReducedMotion ? 0 : 480;
    let dismissTimer: number | null = null;
    const leaveTimer = window.setTimeout(() => {
      setBootLeaving(true);
      dismissTimer = window.setTimeout(() => setBootDismissed(true), fadeMs);
    }, holdMs);
    return () => {
      window.clearTimeout(leaveTimer);
      if (dismissTimer !== null) window.clearTimeout(dismissTimer);
    };
  }, [bootReady, bootDismissed, prefersReducedMotion, setBootDismissed, setBootLeaving]);

  return { bootProgress, bootPhaseLabel };
}
