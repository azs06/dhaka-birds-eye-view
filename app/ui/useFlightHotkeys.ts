import { type RefObject, useEffect } from "react";
import { focusedControlClaim, focusedControlClaimsKey } from "./focus-claims";

// R, G, F and the bracket keys: radio on/off, scenic drift, the frame-rate
// readout, previous/next station.
export function useFlightHotkeys({
  flyingRef, pausedRef, toggleRadio, cycleRadio, toggleDrift, toggleFps,
}: {
  flyingRef: RefObject<boolean>;
  pausedRef: RefObject<boolean>;
  toggleRadio: () => void;
  cycleRadio: (direction: number) => void;
  toggleDrift: () => void;
  toggleFps: () => void;
}) {
  useEffect(() => {
    const onRadioKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      // `event.target` is only an Element when a DOM node has focus; it is the
      // window itself for synthetic events, so feature-test before matching.
      if (focusedControlClaimsKey(focusedControlClaim(event.target), event.code)) return;
      if (event.code === "KeyR" && !event.repeat) {
        event.preventDefault();
        toggleRadio();
      }
      if (event.code === "KeyG" && !event.repeat && flyingRef.current && !pausedRef.current) {
        event.preventDefault();
        toggleDrift();
      }
      // The readout only exists in flight, and a paused flight hides the HUD.
      if (event.code === "KeyF" && !event.repeat && flyingRef.current && !pausedRef.current) {
        event.preventDefault();
        toggleFps();
      }
      if (event.code === "BracketLeft" && !event.repeat) {
        event.preventDefault();
        cycleRadio(-1);
      }
      if (event.code === "BracketRight" && !event.repeat) {
        event.preventDefault();
        cycleRadio(1);
      }
    };
    window.addEventListener("keydown", onRadioKey);
    return () => window.removeEventListener("keydown", onRadioKey);
  }, [cycleRadio, flyingRef, pausedRef, toggleDrift, toggleFps, toggleRadio]);
}
