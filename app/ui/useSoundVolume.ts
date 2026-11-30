import { type RefObject, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { FlightAudio } from "../audio/flight-audio";
import { SOUND_VOLUME_KEY, noopSubscribe, readSavedSoundVolume } from "./browser-preferences";

export function useSoundVolume(audioRef: RefObject<FlightAudio | null>) {
  // The server renders the designed level; a saved setting swaps in on the client.
  const savedSoundVolume = useSyncExternalStore(noopSubscribe, readSavedSoundVolume, () => 1);
  const [chosenSoundVolume, setChosenSoundVolume] = useState<number | null>(null);
  const soundVolume = chosenSoundVolume ?? savedSoundVolume;

  // Keep the engine at the chosen volume, including one restored from a past visit.
  useEffect(() => {
    audioRef.current?.setVolume(soundVolume);
  }, [audioRef, soundVolume]);
  const changeSoundVolume = useCallback((next: number) => {
    setChosenSoundVolume(next);
    try {
      window.localStorage.setItem(SOUND_VOLUME_KEY, String(next));
    } catch {
      // The setting still holds for this visit.
    }
  }, []);

  return { soundVolume, changeSoundVolume };
}
