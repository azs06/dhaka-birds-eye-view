import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { FlightAudio } from "../audio/flight-audio";
import { type FlightRadio, RADIO_STATIONS, type RadioStatus, createFlightRadio } from "../audio/flight-radio";

// The sky radio: its engine, the station dial and the ducking of the flight
// audio under it.
export function useFlightRadio(audioRef: RefObject<FlightAudio | null>) {
  const radioRef = useRef<FlightRadio | null>(null);
  const [radioStatus, setRadioStatus] = useState<RadioStatus>("off");
  const [radioStationIndex, setRadioStationIndex] = useState(0);
  const [radioVolume, setRadioVolume] = useState(0.58);
  const selectedRadioStation = RADIO_STATIONS[radioStationIndex];

  const tuneRadio = useCallback((stationIndex: number) => {
    const nextIndex = (stationIndex + RADIO_STATIONS.length) % RADIO_STATIONS.length;
    setRadioStationIndex(nextIndex);
    void radioRef.current?.tune(RADIO_STATIONS[nextIndex]);
  }, []);

  const toggleRadio = useCallback(() => {
    if (["playing", "buffering", "paused"].includes(radioStatus)) {
      radioRef.current?.stop();
      return;
    }
    void radioRef.current?.tune(RADIO_STATIONS[radioStationIndex]);
  }, [radioStationIndex, radioStatus]);

  const cycleRadio = useCallback((direction: number) => {
    tuneRadio(radioStationIndex + direction);
  }, [radioStationIndex, tuneRadio]);

  useEffect(() => {
    const radio = createFlightRadio(setRadioStatus);
    radio.setVolume(0.58);
    radioRef.current = radio;
    return () => {
      radio.dispose();
      radioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setRadioDucking(radioStatus === "playing" || radioStatus === "buffering");
  }, [audioRef, radioStatus]);

  return { radioRef, radioStatus, radioVolume, setRadioVolume, selectedRadioStation, toggleRadio, cycleRadio };
}

// Kept apart from useFlightRadio because this effect has to fire later in the
// component's effect order, after the overlay and volume effects.
export function useRadioPauseSync({
  radioRef, flying, paused,
}: {
  radioRef: RefObject<FlightRadio | null>;
  flying: boolean;
  paused: boolean;
}) {
  useEffect(() => {
    if (!flying) return;
    if (paused) radioRef.current?.pause();
    else void radioRef.current?.resume();
  }, [flying, paused, radioRef]);
}
