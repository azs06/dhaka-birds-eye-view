import { type RefObject, useEffect } from "react";
import type { BirdCallType } from "../flight/npc-types";
import { focusedControlClaim, focusedControlClaimsKey } from "./focus-claims";

const CALL_KEYS: Record<string, BirdCallType> = {
  Digit1: "gather",
  Digit2: "soar",
  Digit3: "share",
  Digit4: "play",
  Digit5: "roost",
};

// R, G, 1-5 and the bracket keys: radio, scenic drift, Hero bird calls, previous/next station.
export function useFlightHotkeys({
  flyingRef, pausedRef, toggleRadio, cycleRadio, toggleDrift, emitHeroCall,
}: {
  flyingRef: RefObject<boolean>;
  pausedRef: RefObject<boolean>;
  toggleRadio: () => void;
  cycleRadio: (direction: number) => void;
  toggleDrift: () => void;
  emitHeroCall: (callType: BirdCallType) => void;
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
      if (event.code === "BracketLeft" && !event.repeat) {
        event.preventDefault();
        cycleRadio(-1);
      }
      if (event.code === "BracketRight" && !event.repeat) {
        event.preventDefault();
        cycleRadio(1);
      }
      const callType = CALL_KEYS[event.code];
      if (callType && !event.repeat && flyingRef.current && !pausedRef.current) {
        event.preventDefault();
        emitHeroCall(callType);
      }
    };
    window.addEventListener("keydown", onRadioKey);
    return () => window.removeEventListener("keydown", onRadioKey);
  }, [cycleRadio, emitHeroCall, flyingRef, pausedRef, toggleDrift, toggleRadio]);
}
