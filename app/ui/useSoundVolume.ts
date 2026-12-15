import { type RefObject, useEffect, useState, useSyncExternalStore } from "react";
import { DEFAULT_SOUND_VOLUME, DEFAULT_WIND_VOLUME, type FlightAudio } from "../audio/flight-audio";
import { SOUND_VOLUME_KEY, WIND_VOLUME_KEY, noopSubscribe, readSavedSoundVolume, readSavedWindVolume, saveSoundSetting } from "./browser-preferences";

function useLevel(key: string, read: () => number, fallback: number) {
  const saved = useSyncExternalStore(noopSubscribe, read, () => fallback);
  const [chosen, setChosen] = useState<number | null>(null);
  const change = (value: number) => {
    setChosen(value);
    saveSoundSetting(key, value);
  };
  return [chosen ?? saved, change] as const;
}

export function useSoundVolume(audioRef: RefObject<FlightAudio | null>) {
  const [soundVolume, changeSoundVolume] = useLevel(SOUND_VOLUME_KEY, readSavedSoundVolume, DEFAULT_SOUND_VOLUME);
  const [windVolume, changeWindVolume] = useLevel(WIND_VOLUME_KEY, readSavedWindVolume, DEFAULT_WIND_VOLUME);

  useEffect(() => {
    audioRef.current?.setVolume(soundVolume);
  }, [audioRef, soundVolume]);
  useEffect(() => {
    audioRef.current?.setWindVolume(windVolume);
  }, [audioRef, windVolume]);

  return { soundVolume, changeSoundVolume, windVolume, changeWindVolume };
}
