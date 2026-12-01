import { clamp } from "../lib/math";

export type RadioStatus = "off" | "buffering" | "playing" | "paused" | "error";
type RadioStation = {
  id: string;
  name: string;
  frequency: string;
  tagline: string;
  homepage?: string;
  stream?: string;
};
export type FlightRadio = {
  tune: (station: RadioStation) => Promise<void>;
  stop: () => void;
  pause: () => void;
  resume: () => Promise<void>;
  setVolume: (volume: number) => void;
  dispose: () => void;
};
export const RADIO_STATIONS: RadioStation[] = [
  {
    id: "monsoon",
    name: "Monsoon Drift",
    frequency: "BEV 00.1",
    tagline: "Soft rain · distant chimes · no interruptions",
  },
  {
    id: "foorti",
    name: "Radio Foorti",
    frequency: "88.0 FM",
    tagline: "Live from Bangladesh",
    homepage: "https://radiofoorti.fm/",
    stream: "/api/radio?station=foorti",
  },
  {
    id: "dhaka-fm",
    name: "Dhaka FM",
    frequency: "90.4 FM",
    tagline: "Live from Gulshan, Dhaka",
    homepage: "https://www.dhakafm904.com/",
    stream: "https://play.dhakafm904.com/;",
  },
  {
    id: "jago",
    name: "Jago FM",
    frequency: "94.4 FM",
    tagline: "Live from Dhaka",
    homepage: "https://www.jago.fm/",
    stream: "/api/radio?station=jago",
  },
];

export function createFlightRadio(onStatus: (status: RadioStatus) => void): FlightRadio {
  const liveAudio = new Audio();
  liveAudio.preload = "none";
  let currentStation: RadioStation | null = null;
  let enabled = false;
  let volume = 0.58;
  let context: AudioContext | null = null;
  let synthMaster: GainNode | null = null;
  let melodyTimer = 0;
  let melodyStep = 0;

  const stopGentleMelody = () => {
    if (melodyTimer) window.clearTimeout(melodyTimer);
    melodyTimer = 0;
  };

  const fadeSynth = (target: number) => {
    if (!context || !synthMaster) return;
    const now = context.currentTime;
    synthMaster.gain.cancelScheduledValues(now);
    synthMaster.gain.setTargetAtTime(target, now, target > 0 ? 1.6 : 0.22);
  };

  // Two bare sines an octave apart read as a test tone. A sub, a fifth and an
  // occasional struck chime give the phrase a body and a decay that sound played
  // rather than generated, while still leaving real silence between phrases.
  const GENTLE_VOICES = [
    { ratio: 0.5, peak: 0.013, attack: 2.6, release: 10.4, pan: -0.14 },
    { ratio: 1, peak: 0.019, attack: 2.1, release: 9.6, pan: 0.16 },
    { ratio: 1.5, peak: 0.009, attack: 2.9, release: 9.0, pan: -0.3 },
    { ratio: 2, peak: 0.006, attack: 2.4, release: 8.2, pan: 0.28 },
  ];

  const playGentleNote = () => {
    if (!context || !synthMaster || !enabled || currentStation?.stream) return;
    // A pentatonic-leaning line: every pair of notes is consonant, so the phrases
    // never resolve anywhere uncomfortable no matter which order they arrive in.
    const roots = [196, 220, 261.63, 174.61, 196, 246.94, 220, 146.83];
    const root = roots[melodyStep % roots.length];
    melodyStep++;
    const now = context.currentTime;
    const direction = melodyStep % 2 === 0 ? -1 : 1;

    for (const voice of GENTLE_VOICES) {
      const oscillator = context.createOscillator();
      oscillator.type = "sine";
      oscillator.frequency.value = root * voice.ratio;
      // A few cents of drift keeps the sustained voices from beating perfectly.
      oscillator.detune.value = (melodyStep % 3 - 1) * 3;
      const envelope = context.createGain();
      envelope.gain.setValueAtTime(0.0001, now);
      envelope.gain.exponentialRampToValueAtTime(voice.peak, now + voice.attack);
      envelope.gain.exponentialRampToValueAtTime(0.0001, now + voice.release);
      const panner = context.createStereoPanner();
      panner.pan.value = voice.pan * direction;
      oscillator.connect(envelope).connect(panner).connect(synthMaster);
      oscillator.onended = () => {
        oscillator.disconnect();
        envelope.disconnect();
        panner.disconnect();
      };
      oscillator.start(now);
      oscillator.stop(now + voice.release + 0.1);
    }

    // Warm distant chimes in a mellow mid-register so they never pierce.
    if (melodyStep % 2 === 1) {
      const chime = context.createOscillator();
      chime.type = "sine";
      chime.frequency.value = root * (melodyStep % 4 === 1 ? 3 : 4);
      const chimeEnvelope = context.createGain();
      const strikeAt = now + 1.4;
      chimeEnvelope.gain.setValueAtTime(0.0001, strikeAt);
      chimeEnvelope.gain.exponentialRampToValueAtTime(0.0052, strikeAt + 0.05);
      chimeEnvelope.gain.exponentialRampToValueAtTime(0.0001, strikeAt + 6.2);
      const chimePan = context.createStereoPanner();
      chimePan.pan.value = -0.38 * direction;
      chime.connect(chimeEnvelope).connect(chimePan).connect(synthMaster);
      chime.onended = () => {
        chime.disconnect();
        chimeEnvelope.disconnect();
        chimePan.disconnect();
      };
      chime.start(strikeAt);
      chime.stop(strikeAt + 6.3);
    }
  };

  const scheduleGentleMelody = (delay = 700) => {
    stopGentleMelody();
    melodyTimer = window.setTimeout(() => {
      melodyTimer = 0;
      playGentleNote();
      if (enabled && !currentStation?.stream) scheduleGentleMelody(6_800 + Math.random() * 3_400);
    }, delay);
  };

  const initializeRelaxingStation = () => {
    if (context) return;
    context = new AudioContext();
    synthMaster = context.createGain();
    synthMaster.gain.value = 0;
    synthMaster.connect(context.destination);

    const noiseBuffer = context.createBuffer(2, context.sampleRate * 6, context.sampleRate);
    for (let channel = 0; channel < noiseBuffer.numberOfChannels; channel++) {
      const data = noiseBuffer.getChannelData(channel);
      let previous = 0;
      for (let index = 0; index < data.length; index++) {
        const white = Math.random() * 2 - 1;
        previous = previous * 0.972 + white * 0.028;
        data[index] = previous;
      }
    }
    const rain = context.createBufferSource();
    rain.buffer = noiseBuffer;
    rain.loop = true;
    const rainFilter = context.createBiquadFilter();
    rainFilter.type = "lowpass";
    rainFilter.frequency.value = 760;
    rainFilter.Q.value = 0.18;
    const rainGain = context.createGain();
    rainGain.gain.value = 0.024;
    rain.connect(rainFilter).connect(rainGain).connect(synthMaster);
    rain.start();
  };

  const clearLiveAudio = () => {
    liveAudio.pause();
    liveAudio.removeAttribute("src");
    liveAudio.load();
  };

  liveAudio.addEventListener("playing", () => {
    if (enabled && currentStation?.stream) onStatus("playing");
  });
  liveAudio.addEventListener("waiting", () => {
    if (enabled && currentStation?.stream) onStatus("buffering");
  });
  liveAudio.addEventListener("stalled", () => {
    if (enabled && currentStation?.stream) onStatus("buffering");
  });
  liveAudio.addEventListener("error", () => {
    if (enabled && currentStation?.stream) onStatus("error");
  });

  return {
    async tune(station) {
      enabled = true;
      currentStation = station;
      clearLiveAudio();
      fadeSynth(0);
      stopGentleMelody();
      onStatus("buffering");
      if (!station.stream) {
        initializeRelaxingStation();
        void context?.resume();
        melodyStep = 0;
        scheduleGentleMelody();
        fadeSynth(volume * 0.72);
        onStatus("playing");
        return;
      }
      liveAudio.src = `${station.stream}${station.stream.includes("?") ? "&" : "?"}t=${Date.now()}`;
      liveAudio.volume = volume;
      try {
        await liveAudio.play();
      } catch {
        if (enabled && currentStation?.id === station.id) onStatus("error");
      }
    },
    stop() {
      enabled = false;
      clearLiveAudio();
      fadeSynth(0);
      stopGentleMelody();
      onStatus("off");
    },
    pause() {
      if (!enabled) return;
      liveAudio.pause();
      fadeSynth(0);
      stopGentleMelody();
      onStatus("paused");
    },
    async resume() {
      if (!enabled || !currentStation) return;
      if (!currentStation.stream) {
        void context?.resume();
        scheduleGentleMelody();
        fadeSynth(volume * 0.72);
        onStatus("playing");
        return;
      }
      onStatus("buffering");
      try {
        await liveAudio.play();
      } catch {
        onStatus("error");
      }
    },
    setVolume(nextVolume) {
      volume = clamp(nextVolume, 0, 1);
      liveAudio.volume = volume;
      if (enabled && currentStation && !currentStation.stream) fadeSynth(volume * 0.72);
    },
    dispose() {
      enabled = false;
      clearLiveAudio();
      stopGentleMelody();
      if (context) void context.close();
    },
  };
}
