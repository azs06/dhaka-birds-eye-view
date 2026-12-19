import { type Dispatch, type RefObject, type SetStateAction, useEffect, useState } from "react";
import type { FlightAudio } from "../audio/flight-audio";
import { focusedControlClaim, focusedControlClaimsKey } from "./focus-claims";
import type { HudOpen } from "./panel-types";

export function useHudKeys({
  hudHiddenRef, flying, paused, setHudOpen, setHudHidden,
}: {
  hudHiddenRef: RefObject<boolean>;
  flying: boolean;
  paused: boolean;
  setHudOpen: Dispatch<SetStateAction<HudOpen>>;
  setHudHidden: Dispatch<SetStateAction<boolean>>;
}) {
  // I, M, N and ? open the place, map, flock and readout panels; H hides everything.
  useEffect(() => {
    if (!flying || paused) return;
    const onHudKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (focusedControlClaimsKey(focusedControlClaim(event.target), event.code)) return;
      const panel = event.code === "KeyI"
        ? "place"
        : event.code === "KeyM"
          ? "map"
          : event.code === "KeyN"
            ? "npc"
            : event.key === "?"
              ? "readout"
              : null;
      if (panel) {
        event.preventDefault();
        hudHiddenRef.current = false;
        setHudHidden(false);
        setHudOpen((open) => (open === panel ? "" : panel));
        return;
      }
      if (event.code === "KeyH") {
        event.preventDefault();
        setHudOpen("");
        setHudHidden((hidden) => {
          const next = !hidden;
          hudHiddenRef.current = next;
          return next;
        });
      }
    };
    window.addEventListener("keydown", onHudKey);
    return () => window.removeEventListener("keydown", onHudKey);
  }, [flying, hudHiddenRef, paused, setHudHidden, setHudOpen]);
}

export function useHudIdle(flying: boolean) {
  const [hudIdle, setHudIdle] = useState(false);

  // The chrome steps back while you fly: after four seconds without input the
  // closed controls fade, and any movement brings them back.
  useEffect(() => {
    if (!flying) return;
    let timer: number;
    const wake = () => {
      setHudIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setHudIdle(true), 4_000);
    };
    wake();
    const events = ["pointermove", "pointerdown", "keydown", "focusin"] as const;
    for (const name of events) window.addEventListener(name, wake, { passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const name of events) window.removeEventListener(name, wake);
    };
  }, [flying]);

  return hudIdle;
}

export function useSheetHold({
  sheetHoldRef, pausedRef, audioRef, sheetOpen,
}: {
  sheetHoldRef: RefObject<boolean>;
  pausedRef: RefObject<boolean>;
  audioRef: RefObject<FlightAudio | null>;
  sheetOpen: boolean;
}) {
  useEffect(() => {
    if (!sheetOpen || pausedRef.current) return;
    pausedRef.current = true;
    sheetHoldRef.current = true;
    audioRef.current?.pause();
    // The engine is created and cleared by the scene hook, so it is read at
    // cleanup time, exactly as before, through an alias of the same ref.
    const engineRef = audioRef;
    return () => {
      // A real pause taken while the sheet was up keeps the flight stopped.
      if (!sheetHoldRef.current) return;
      sheetHoldRef.current = false;
      pausedRef.current = false;
      engineRef.current?.resume();
    };
  }, [audioRef, pausedRef, sheetHoldRef, sheetOpen]);
}
