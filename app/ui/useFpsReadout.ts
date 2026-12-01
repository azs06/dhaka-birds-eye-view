import { useCallback, useState, useSyncExternalStore } from "react";
import { FPS_READOUT_KEY, noopSubscribe, readFpsReadoutPreference } from "./browser-preferences";

// The frame-rate readout is off unless the player turns it on, from the
// settings panel, the F key or a `?fps=1` link. Only the on/off choice lives in
// React: the number itself is written straight into the chip by the frame loop.
export function useFpsReadout() {
  // The server renders it off; a saved choice or the link swaps in on the client.
  const savedFpsOn = useSyncExternalStore(noopSubscribe, readFpsReadoutPreference, () => false);
  const [chosenFpsOn, setChosenFpsOn] = useState<boolean | null>(null);
  const fpsOn = chosenFpsOn ?? savedFpsOn;

  const toggleFps = useCallback(() => {
    const next = !fpsOn;
    setChosenFpsOn(next);
    try {
      window.localStorage.setItem(FPS_READOUT_KEY, next ? "1" : "0");
    } catch {
      // The setting still holds for this visit.
    }
  }, [fpsOn]);

  return { fpsOn, toggleFps };
}
