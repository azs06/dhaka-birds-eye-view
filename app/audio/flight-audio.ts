import type { Soundscape } from "./soundscape";
import soundClips from "./sound-clips.json";
import type { WeatherMode } from "../atmosphere/weather-types";
import { BOOST_SPEED, rainBelowClouds } from "../flight/constants";
import { clamp } from "../lib/math";

export type FlightAudio = {
  prepare: () => void;
  start: () => Promise<boolean>;
  toggle: () => Promise<boolean>;
  pause: () => void;
  resume: () => void;
  flap: () => void;
  wingbeat: (strength: number) => void;
  land: () => void;
  splash: (strength: number, isEntry?: boolean) => void;
  thunder: (strength: number, delay: number) => void;
  setSoundscape: (place: Soundscape) => void;
  setFlight: (speed: number, altitude: number, verticalSpeed: number, resting?: boolean, waterNearby?: number, wooded?: boolean, submerged?: boolean) => void;
  setWeather: (mode: WeatherMode, precipitation: number) => void;
  setRadioDucking: (active: boolean) => void;
  /** The player's volume for the world's sound: 1 is the designed level. */
  setVolume: (volume: number) => void;
  setWindVolume: (volume: number) => void;
  /** Which species the player is, so its own call is heard close by. */
  setBird: (id: string) => void;
  /** Play a species call immediately for Hero/NPC sky communication. */
  birdCall: (species: string, isOwn?: boolean, distance01?: number) => void;
  /** Output level right now, for checking the mix without ears. */
  probe: () => { state: string; rms: number; peak: number; above250: number; clips: number; lastCall: string };
  dispose: () => void;
};
const FLIGHT_AMBIENCE_GAIN = 0.28;
// Ducking has to be heard, not just computed: 0.28 -> 0.24 is about 1.3 dB, which
// is below the threshold most listeners notice. 0.12 is a clear ~7 dB step down,
// so the radio actually comes forward when a station is playing.
const RADIO_DUCKED_AMBIENCE_GAIN = 0.12;

// The world's own sound: wind, wings, the city below, birds, weather. It plays
// whenever sound is on, the way a game's ambience does, and the radio is an
// optional layer over it that ducks it rather than replacing it.
//
export const DEFAULT_SOUND_VOLUME = 0.8;
export const DEFAULT_WIND_VOLUME = 0.6;
// Leave room for birds, wingbeats and street sounds even at full wind.
const WIND_GAIN = 0.5;

export function createFlightAudio(initiallyMuted = false): FlightAudio {
  let pendingContext: AudioContext | null = null;
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let mix: GainNode | null = null;
  let submergeFilter: BiquadFilterNode | null = null;
  let analyser: AnalyserNode | null = null;
  let breeze: GainNode | null = null;
  let windVolume = DEFAULT_WIND_VOLUME;
  let windLowGain: GainNode | null = null;
  let windAirGain: GainNode | null = null;
  let windAirFilter: BiquadFilterNode | null = null;
  let rainGain: GainNode | null = null;
  let waterGain: GainNode | null = null;
  let cityGain: GainNode | null = null;
  let washGain: GainNode | null = null;
  let cityFilter: BiquadFilterNode | null = null;
  let washFilter: BiquadFilterNode | null = null;
  let natureGain: GainNode | null = null;
  let streetGain: GainNode | null = null;
  let harmonyGain: GainNode | null = null;
  let flapBuffer: AudioBuffer | null = null;
  let thunderRumbleBuffer: AudioBuffer | null = null;
  let thunderCrackBuffer: AudioBuffer | null = null;
  let birdCallTimer = 0;
  let streetTimer = 0;
  let harmonyTimer = 0;
  let harmonyStep = 0;
  let weatherRainStrength = 0;
  // 1 under the clouds, 0 above them: rain is only heard where it falls.
  let rainAltitudeFade = 1;
  let nearness = 0;
  let streetPresence = 0;
  let place: Soundscape = "city";
  let skyCalm = 0.65;
  let lastWingAt = 0;
  // `enabled` is whether sound is playing; `wanted` is the player's own choice,
  // which a later take-off must not override.
  let enabled = false;
  let wanted = !initiallyMuted;
  let paused = false;
  let radioDucking = false;
  // Recorded calls, by species, as they finish downloading and decoding.
  const recordedCalls = new Map<string, AudioBuffer[]>();
  let clipsRequested = false;
  let playerSpecies = "crow";
  let lastCall = "none";

  // The player's own volume setting, as a multiple of the designed mix.
  let volume = DEFAULT_SOUND_VOLUME;
  // Trim after compression so returning players also get a softer mix,
  // without overwriting their saved slider or changing radio ducking.
  const outputTrim = 0.72;
  const activeGain = () => (radioDucking ? RADIO_DUCKED_AMBIENCE_GAIN : FLIGHT_AMBIENCE_GAIN) * volume * outputTrim;

  // Fetch the field recordings in the background once sound is on. Nothing
  // waits for them: until a species has a decoded clip, its calls are the
  // synthesised ones, and a failed download just leaves it that way.
  const loadRecordedCalls = () => {
    if (clipsRequested || !context) return;
    clipsRequested = true;
    const audioContext = context;
    for (const [species, urls] of Object.entries(soundClips as Record<string, string[]>)) {
      for (const url of urls) {
        void fetch(url)
          .then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status)))))
          .then((data) => audioContext.decodeAudioData(data))
          .then((buffer) => {
            const clips = recordedCalls.get(species) ?? [];
            clips.push(buffer);
            recordedCalls.set(species, clips);
          })
          .catch(() => {});
      }
    }
  };
  // Favour Dhaka's melodic songbirds (doel and koel) over harsh repetitive caws
  // so the open sky stays peaceful.
  const CALL_WEIGHTS: Record<string, number> = { doel: 3.6, koel: 3.2, shalik: 1.8, tiya: 1.4, chil: 1.2, crow: 0.8 };
  const playRecordedCall = () => {
    if (!context || !natureGain || recordedCalls.size === 0) return false;
    const own = recordedCalls.get(playerSpecies);
    const ownChance = playerSpecies === "crow" ? 0.12 : 0.24;
    const isOwn = Boolean(own?.length) && Math.random() < ownChance;
    let species = playerSpecies;
    if (!isOwn) {
      const available = [...recordedCalls.keys()];
      let pick = Math.random() * available.reduce((sum, key) => sum + (CALL_WEIGHTS[key] ?? 1), 0);
      species = available[available.length - 1];
      for (const key of available) {
        pick -= CALL_WEIGHTS[key] ?? 1;
        if (pick <= 0) {
          species = key;
          break;
        }
      }
    }
    const clips = recordedCalls.get(species);
    if (!clips?.length) return false;
    const buffer = clips[Math.floor(Math.random() * clips.length)];
    const distance = isOwn ? 0.12 : 0.35 + Math.random() * 0.65;
    const source = context.createBufferSource();
    source.buffer = buffer;
    // A little pitch variation keeps a repeated clip from sounding identical.
    source.playbackRate.value = 0.95 + Math.random() * 0.07;
    const air = filter(context, "lowpass", 7_200 - distance * 4_200, 0.35);
    const peakGain = (species === "crow" ? 0.68 : 1) * (isOwn ? 0.48 : 0.46 - distance * 0.23);
    const now = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.02, peakGain), now + 0.03);
    const panner = context.createStereoPanner();
    panner.pan.value = isOwn ? Math.random() * 0.24 - 0.12 : Math.random() * 1.4 - 0.7;
    source.connect(air).connect(gain).connect(panner).connect(natureGain);
    source.onended = () => {
      gain.disconnect();
      panner.disconnect();
    };
    source.start();
    lastCall = `${species}${isOwn ? " (own)" : ""}`;
    return true;
  };

  // Prepare one layer per task while the title loads. AudioBuffer needs no
  // live context; playback resamples to the output device's native rate.
  const layers = {
    wind: [5.2, 0.72],
    rain: [6.8, 0.68],
    water: [5.6, 0.84],
    city: [8.6, 0.94],
    traffic: [7.1, 0.78],
    leaf: [7.4, 0.72],
    flap: [0.36, 0.68],
    rumble: [6.8, 0.986],
    crack: [0.85, 0.78],
  } as const;
  type Layer = keyof typeof layers;
  const prepared = new Map<Layer, AudioBuffer>();
  const noise = (layer: Layer) => {
    const ready = prepared.get(layer);
    if (ready) return ready;
    const [duration, softness] = layers[layer];
    const sampleRate = context?.sampleRate ?? 48_000;
    const buffer = new AudioBuffer({ length: Math.round(sampleRate * duration), sampleRate });
    const data = buffer.getChannelData(0);
    let previous = 0;
    let loudest = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      previous = previous * softness + white * (1 - softness);
      data[i] = previous;
      loudest = Math.max(loudest, Math.abs(previous));
    }
    const gain = loudest > 0 ? 0.9 / loudest : 1;
    for (let i = 0; i < data.length; i++) data[i] *= gain;
    return buffer;
  };

  const pending = Object.keys(layers) as Layer[];
  let preparation: number | undefined;
  const prepareNext = () => {
    const layer = pending.shift();
    if (context || !layer) return;
    prepared.set(layer, noise(layer));
    if (pending.length) preparation = window.setTimeout(prepareNext, 0);
  };
  if (wanted) preparation = window.setTimeout(prepareNext, 0);

  const loop = (audioContext: AudioContext, layer: Layer) => {
    const source = audioContext.createBufferSource();
    source.buffer = noise(layer);
    source.loop = true;
    source.start();
    return source;
  };
  const filter = (audioContext: AudioContext, type: BiquadFilterType, frequency: number, q: number) => {
    const node = audioContext.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  };
  const level = (audioContext: AudioContext, value: number) => {
    const node = audioContext.createGain();
    node.gain.value = value;
    return node;
  };
  // A slow wobble on a gain, so no bed is a perfectly steady hiss.
  const sway = (audioContext: AudioContext, target: AudioParam, rate: number, depth: number) => {
    const oscillator = audioContext.createOscillator();
    oscillator.frequency.value = rate;
    const amount = level(audioContext, depth);
    oscillator.connect(amount).connect(target);
    oscillator.start();
  };

  // One pitched note with its own envelope, panned and routed, cleaned up when done.
  const note = (
    destination: AudioNode,
    options: { type: OscillatorType; from: number; to: number; start: number; length: number; gain: number; shape?: BiquadFilterNode },
  ) => {
    if (!context) return;
    const oscillator = context.createOscillator();
    oscillator.type = options.type;
    oscillator.frequency.setValueAtTime(options.from, options.start);
    oscillator.frequency.exponentialRampToValueAtTime(options.to, options.start + options.length);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, options.start);
    envelope.gain.exponentialRampToValueAtTime(options.gain, options.start + Math.min(0.03, options.length * 0.25));
    envelope.gain.exponentialRampToValueAtTime(0.0001, options.start + options.length);
    if (options.shape) oscillator.connect(options.shape).connect(envelope);
    else oscillator.connect(envelope);
    envelope.connect(destination);
    oscillator.onended = () => {
      envelope.disconnect();
      options.shape?.disconnect();
    };
    oscillator.start(options.start);
    oscillator.stop(options.start + options.length + 0.03);
  };
  const panned = (destination: AudioNode, lifetime: number) => {
    const panner = context!.createStereoPanner();
    panner.pan.value = Math.random() * 1.6 - 0.8;
    panner.connect(destination);
    window.setTimeout(() => panner.disconnect(), lifetime * 1000 + 400);
    return panner;
  };

  // The city's other birds, heard softly from the air: a small songbird or the
  // koel's gentle rising two-note whistle.
  const playBirdCall = () => {
    if (!enabled || !context || !natureGain) return;
    if (playRecordedCall()) return;
    lastCall = "synthesised";
    const now = context.currentTime + 0.02;
    const out = panned(natureGain, 1.8);
    const kind = Math.random();
    if (kind < 0.62) {
      const basePitch = 1_350 + Math.random() * 520;
      const notes = Math.random() > 0.5 ? 3 : 2;
      for (let index = 0; index < notes; index++) {
        const start = now + index * (0.14 + Math.random() * 0.04);
        note(out, { type: "sine", from: basePitch * (1 + index * 0.05), to: basePitch * (1.2 + index * 0.03), start, length: 0.24, gain: 0.09 });
      }
    } else {
      const calls = 2;
      for (let index = 0; index < calls; index++) {
        const start = now + index * 0.58;
        note(out, { type: "sine", from: 720 + index * 45, to: 1_080 + index * 60, start, length: 0.42, gain: 0.085 });
      }
    }
  };

  const scheduleBirdCall = (delay = 1_500 + Math.random() * 2_500) => {
    if (birdCallTimer) window.clearTimeout(birdCallTimer);
    birdCallTimer = window.setTimeout(() => {
      birdCallTimer = 0;
      playBirdCall();
      if (enabled) scheduleBirdCall(4_500 + Math.random() * 6_000);
    }, delay);
  };

  // Let bells and horns carry up to cruising height. The street bus
  // fades them with distance and softens them over parks and water.
  const playStreetSound = () => {
    if (paused || radioDucking || !enabled || !context || !streetGain || !natureGain) return;
    // One distant event in the existing street slot. The same master, mute
    // and pause envelope covers the river, station and park sounds.
    if (place !== "city" && place !== "old") {
      if (nearness < 0.2) return;
      const out = panned(natureGain, 3);
      const start = context.currentTime + .03;
      const tone = (from: number, to: number, delay: number, length: number, gain: number) =>
        note(out, { type: "sine", from, to, start: start + delay, length, gain: gain * nearness });
      if (place === "river") {
        for (const pitch of [147, 220]) tone(pitch, pitch * .974, 0, 2.6, .035);
      } else if (place === "metro") {
        tone(660, 660, 0, .6, .016);
        tone(494, 494, .24, .84, .017);
        tone(197, 108, .3, 2.4, .024);
      } else if (place === "park") {
        playBirdCall();
      } else {
        for (let i = 0; i < 4; i++) tone(430 + i * 45, 170, i * .29, .25, .014);
      }
      return;
    }
    if (!streetPresence) return;
    const now = context.currentTime + 0.02;
    const out = panned(streetGain, 1.4);
    if (place === "old" || Math.random() < 0.72) {
      const rings = 2;
      for (let ring = 0; ring < rings; ring++) {
        const start = now + ring * 0.2;
        note(out, { type: "sine", from: 1_860, to: 1_845, start, length: 0.34, gain: 0.075, shape: filter(context, "lowpass", 2_200, 0.5) });
      }
    } else {
      const pitch = 290 + Math.random() * 70;
      note(out, { type: "triangle", from: pitch, to: pitch * 0.98, start: now, length: 0.28, gain: 0.065, shape: filter(context, "lowpass", 580, 0.6) });
    }
  };
  const scheduleStreetSound = (delay = 3_000 + Math.random() * 5_000) => {
    if (streetTimer) window.clearTimeout(streetTimer);
    streetTimer = window.setTimeout(() => {
      streetTimer = 0;
      playStreetSound();
      if (enabled) scheduleStreetSound(place === "city" || place === "old"
        ? 6_000 + Math.random() * 8_000
        : 14_000 + Math.random() * 18_000);
    }, delay);
  };

  // A whisper-soft generative harmonic breath in the open sky so flying feels
  // peaceful and meditative from the moment you take wing. Fades completely out
  // whenever Sky Radio is playing so it never clashes with a tuned station.
  const SKY_HARMONY_ROOTS = [146.83, 220.0, 196.0, 293.66, 164.81, 220.0];
  const SKY_HARMONY_VOICES = [
    { ratio: 1, peak: 0.02, attack: 2.8, release: 7.6, pan: -0.18 },
    { ratio: 1.5, peak: 0.012, attack: 3.3, release: 7.2, pan: 0.22 },
    { ratio: 2, peak: 0.007, attack: 3.0, release: 6.8, pan: -0.28 },
  ];
  const playSkyHarmony = () => {
    if (!enabled || !context || !harmonyGain || radioDucking) return;
    const root = SKY_HARMONY_ROOTS[harmonyStep % SKY_HARMONY_ROOTS.length];
    harmonyStep++;
    const now = context.currentTime + 0.05;
    const flip = harmonyStep % 2 === 0 ? -1 : 1;
    for (const voice of SKY_HARMONY_VOICES) {
      const osc = context.createOscillator();
      osc.type = "sine";
      osc.frequency.value = root * voice.ratio;
      osc.detune.value = ((harmonyStep % 3) - 1) * 3;
      const env = context.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.exponentialRampToValueAtTime(voice.peak, now + voice.attack);
      env.gain.exponentialRampToValueAtTime(0.0001, now + voice.release);
      const panner = context.createStereoPanner();
      panner.pan.value = voice.pan * flip;
      osc.connect(env).connect(panner).connect(harmonyGain);
      osc.onended = () => {
        osc.disconnect();
        env.disconnect();
        panner.disconnect();
      };
      osc.start(now);
      osc.stop(now + voice.release + 0.15);
    }
    if (harmonyStep % 3 === 2) {
      const bell = context.createOscillator();
      bell.type = "sine";
      bell.frequency.value = root * 3;
      const bellEnv = context.createGain();
      const strikeAt = now + 1.6;
      bellEnv.gain.setValueAtTime(0.0001, strikeAt);
      bellEnv.gain.exponentialRampToValueAtTime(0.005, strikeAt + 0.08);
      bellEnv.gain.exponentialRampToValueAtTime(0.0001, strikeAt + 5.6);
      const bellPan = context.createStereoPanner();
      bellPan.pan.value = 0.34 * flip;
      bell.connect(bellEnv).connect(bellPan).connect(harmonyGain);
      bell.onended = () => {
        bell.disconnect();
        bellEnv.disconnect();
        bellPan.disconnect();
      };
      bell.start(strikeAt);
      bell.stop(strikeAt + 5.8);
    }
  };
  const scheduleSkyHarmony = (delay = 1_400) => {
    if (harmonyTimer) window.clearTimeout(harmonyTimer);
    harmonyTimer = window.setTimeout(() => {
      harmonyTimer = 0;
      playSkyHarmony();
      if (enabled) scheduleSkyHarmony(9_600 + Math.random() * 4_800);
    }, delay);
  };
  const stopSchedules = () => {
    if (birdCallTimer) window.clearTimeout(birdCallTimer);
    if (streetTimer) window.clearTimeout(streetTimer);
    if (harmonyTimer) window.clearTimeout(harmonyTimer);
    birdCallTimer = 0;
    streetTimer = 0;
    harmonyTimer = 0;
  };
  const startSchedules = () => {
    if (!birdCallTimer) scheduleBirdCall();
    if (!streetTimer) scheduleStreetSound();
    if (!harmonyTimer) scheduleSkyHarmony();
  };

  const initialize = () => {
    if (context) return;
    context = pendingContext ?? new AudioContext();
    pendingContext = null;
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    analyser = context.createAnalyser();
    analyser.fftSize = 4096;
    master.connect(analyser);
    // Every layer sums here, and one compressor keeps any swell from clipping.
    mix = context.createGain();
    mix.gain.value = 1.65;
    submergeFilter = filter(context, "lowpass", 18_000, 0.45);
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 14;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.35;
    mix.connect(submergeFilter).connect(compressor).connect(master);

    // Wind is two velvety bands of one soft noise source: a warm low breeze
    // and an airy rush that opens up through cruise and into a dive.
    // Both the breeze and its slow modulation follow the wind slider.
    breeze = level(context, WIND_GAIN * windVolume);
    breeze.connect(mix);
    const windSource = loop(context, "wind");
    windLowGain = level(context, 0.16);
    windSource.connect(filter(context, "lowpass", 340, 0.45)).connect(windLowGain).connect(breeze);
    windAirFilter = filter(context, "bandpass", 720, 0.5);
    windAirGain = level(context, 0.075);
    windSource.connect(windAirFilter).connect(windAirGain).connect(breeze);
    sway(context, windLowGain.gain, 0.06, 0.014);
    sway(context, windAirGain.gain, 0.09, 0.006);

    const rainSource = loop(context, "rain");
    rainGain = level(context, weatherRainStrength * 0.36 * rainAltitudeFade);
    rainSource.connect(filter(context, "highpass", 420, 0.2)).connect(filter(context, "lowpass", 2_600, 0.25)).connect(rainGain).connect(mix);

    const waterSource = loop(context, "water");
    waterGain = level(context, 0.025);
    waterSource.connect(filter(context, "bandpass", 680, 0.6)).connect(waterGain).connect(mix);

    // A low city rumble under a brighter, slowly shifting layer of tyre noise.
    const cityBed = loop(context, "city");
    cityGain = level(context, 0.045);
    cityFilter = filter(context, "lowpass", 210, 0.25);
    cityBed.connect(cityFilter).connect(cityGain).connect(mix);
    const trafficWash = loop(context, "traffic");
    washGain = level(context, 0.035);
    washFilter = filter(context, "bandpass", 420, 0.4);
    trafficWash.connect(washFilter).connect(washGain).connect(mix);
    sway(context, washGain.gain, 0.09, 0.004);

    natureGain = level(context, 0.68);
    natureGain.connect(mix);
    streetGain = level(context, 0);
    streetGain.connect(mix);
    harmonyGain = level(context, radioDucking ? 0 : skyCalm);
    harmonyGain.connect(mix);

    const leafRustle = loop(context, "leaf");
    const rustleGain = level(context, 0.035);
    leafRustle.connect(filter(context, "bandpass", 1_450, 0.3)).connect(rustleGain).connect(natureGain);
    sway(context, rustleGain.gain, 0.08, 0.007);

    flapBuffer = noise("flap");
    thunderRumbleBuffer = noise("rumble");
    thunderCrackBuffer = noise("crack");
    prepared.clear();
  };

  // One wingbeat: a soft, feathered breath of air rather than a sharp slap.
  const wingSound = (strength: number) => {
    if (!enabled || !context || !mix || !flapBuffer) return;
    const now = context.currentTime;
    if (now - lastWingAt < 0.14) return;
    lastWingAt = now;
    const source = context.createBufferSource();
    source.buffer = flapBuffer;
    source.playbackRate.value = 0.78 + Math.random() * 0.16;
    const shape = filter(context, "lowpass", 680, 0.5);
    shape.frequency.setValueAtTime(680, now);
    shape.frequency.exponentialRampToValueAtTime(240, now + 0.28);
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, 0.24 * strength), now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);
    source.connect(shape).connect(gain).connect(mix);
    source.onended = () => gain.disconnect();
    source.start(now);
  };

  const start = async () => {
    paused = false;
    if (!wanted) return false;
    initialize();
    if (!context || !master) return false;
    await context.resume();
    if (!wanted || !context) return false;
    enabled = true;
    if (paused) return true;
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setTargetAtTime(activeGain(), context.currentTime, 0.45);
    startSchedules();
    loadRecordedCalls();
    return true;
  };

  return {
    prepare() {
      // Device discovery can block the very first AudioContext constructor.
      // Keep the graph disconnected until start() resumes it in a gesture.
      if (!wanted || context || pendingContext) return;
      try {
        pendingContext = new AudioContext();
        void pendingContext.suspend().catch(() => {});
      } catch {
        // A browser that requires a gesture can retry directly in start().
      }
    },
    start,
    async toggle() {
      if (!context || !master) {
        wanted = true;
        return start();
      }
      if (context.state === "suspended") await context.resume();
      enabled = !enabled;
      wanted = enabled;
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(enabled ? activeGain() : 0, context.currentTime, 0.18);
      if (enabled) {
        startSchedules();
        loadRecordedCalls();
      } else stopSchedules();
      return enabled;
    },
    pause() {
      paused = true;
      if (!context || !master) return;
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(0, context.currentTime, 0.22);
      // Silencing the master still leaves the schedulers spinning up
      // oscillators nobody can hear, and a queued call would fire the instant
      // the flight resumes.
      stopSchedules();
    },
    resume() {
      paused = false;
      if (!enabled || !context || !master) return;
      void context.resume();
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(activeGain(), context.currentTime, 0.35);
      startSchedules();
    },
    flap() {
      wingSound(0.65);
    },
    wingbeat(strength) {
      wingSound(clamp(strength, 0, 1) * 0.32);
    },
    splash(strength, isEntry = true) {
      if (!enabled || paused || !context || !mix || !flapBuffer) return;
      const now = context.currentTime;
      const power = clamp(strength, 0.25, 1.4);
      const spray = context.createBufferSource();
      spray.buffer = flapBuffer;
      spray.playbackRate.value = isEntry ? 0.54 + power * 0.08 : 0.68 + power * 0.08;
      const shape = filter(context, "bandpass", 2400, 0.55);
      shape.frequency.setValueAtTime(2400, now);
      shape.frequency.exponentialRampToValueAtTime(isEntry ? 300 : 460, now + 0.62);
      const envelope = level(context, 0);
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(Math.max(0.002, 0.62 * power), now + 0.028);
      envelope.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      spray.connect(shape).connect(envelope).connect(mix);
      spray.onended = () => envelope.disconnect();
      spray.start(now);

      // Low-frequency water-cavity plunge body on entry for physical weight.
      if (isEntry) {
        const plunge = context.createOscillator();
        plunge.type = "sine";
        plunge.frequency.setValueAtTime(175 + power * 35, now);
        plunge.frequency.exponentialRampToValueAtTime(52, now + 0.24);
        const plungeGain = context.createGain();
        plungeGain.gain.setValueAtTime(0.0008, now);
        plungeGain.gain.exponentialRampToValueAtTime(0.24 * power, now + 0.018);
        plungeGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
        plunge.connect(plungeGain).connect(mix);
        plunge.onended = () => plungeGain.disconnect();
        plunge.start(now);
        plunge.stop(now + 0.3);
      }
    },
    land() {
      if (!enabled || !context || !mix || !flapBuffer) return;
      const now = context.currentTime;
      // Feet meeting the perch, then the wings shuffling softly shut.
      const thud = context.createBufferSource();
      thud.buffer = flapBuffer;
      thud.playbackRate.value = 0.48;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.28, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      thud.connect(filter(context, "lowpass", 220, 0.7)).connect(gain).connect(mix);
      thud.onended = () => gain.disconnect();
      thud.start(now);
      lastWingAt = 0;
      window.setTimeout(() => wingSound(0.28), 150);
    },
    thunder(strength, delay) {
      if (!enabled || !context || !mix || !thunderRumbleBuffer || !thunderCrackBuffer) return;
      const amount = clamp(strength, 0.15, 0.85);
      const startAt = context.currentTime + Math.max(0, delay);
      const panner = context.createStereoPanner();
      panner.pan.value = (Math.random() - 0.5) * 0.5;
      panner.connect(mix);

      const crack = context.createBufferSource();
      crack.buffer = thunderCrackBuffer;
      crack.playbackRate.value = 0.62 + Math.random() * 0.16;
      const crackGain = context.createGain();
      crackGain.gain.setValueAtTime(0.0001, startAt);
      crackGain.gain.exponentialRampToValueAtTime(0.14 * amount, startAt + 0.28);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 1.1);
      crack.connect(filter(context, "lowpass", 460 + Math.random() * 160, 0.45)).connect(crackGain).connect(panner);
      crack.start(startAt);
      crack.stop(startAt + 1.2);

      const rumble = context.createBufferSource();
      rumble.buffer = thunderRumbleBuffer;
      rumble.playbackRate.value = 0.58 + Math.random() * 0.14;
      const rumbleFilter = filter(context, "lowpass", 210, 0.62);
      rumbleFilter.frequency.setValueAtTime(210, startAt);
      rumbleFilter.frequency.exponentialRampToValueAtTime(82, startAt + 6.4);
      const rumbleGain = context.createGain();
      rumbleGain.gain.setValueAtTime(0.0001, startAt);
      rumbleGain.gain.exponentialRampToValueAtTime(0.48 * amount, startAt + 0.65);
      rumbleGain.gain.exponentialRampToValueAtTime(0.22 * amount, startAt + 2.4);
      rumbleGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 6.6);
      rumble.connect(rumbleFilter).connect(rumbleGain).connect(panner);
      rumble.onended = () => panner.disconnect();
      rumble.start(startAt);
      rumble.stop(startAt + 6.8);
    },
    setSoundscape(next) {
      if (place === next) return;
      place = next;
      if (!paused && enabled && context && next !== "city") scheduleStreetSound(3500 + Math.random() * 4000);
    },
    setFlight(speed, altitude, verticalSpeed, resting = false, waterNearby = 0, wooded = false, submerged = false) {
      // Climbing out of the top of the cloud layer leaves the rain behind.
      // Tracked before the mix exists, so a take-off above the clouds starts
      // with the rain bed already silent; the ends of the fade are always
      // applied exactly so no trace of rain is left over the tops.
      const rainFade = rainBelowClouds(altitude);
      const rainFadeChanged = rainFade !== rainAltitudeFade
        && (rainFade === 0 || rainFade === 1 || Math.abs(rainFade - rainAltitudeFade) > 0.004);
      if (rainFadeChanged) rainAltitudeFade = rainFade;
      if (!context || !windLowGain || !windAirGain || !windAirFilter || !waterGain || !cityGain || !washGain || !natureGain || !streetGain) return;
      const now = context.currentTime;
      submergeFilter?.frequency.setTargetAtTime(submerged ? 420 : 18_000, now, submerged ? 0.055 : 0.09);
      // Standing on a perch there is only a gentle breeze; in open flight the
      // wind stays warm and silky rather than roaring like static.
      const pace = clamp(speed / BOOST_SPEED, 0, 1);
      const diveRush = clamp(-verticalSpeed / 22, 0, 1);
      // Most of the lift comes before cruise. A boosted dive adds a little
      // brightness without stacking two full-volume surges.
      const airflow = 1 - (1 - pace) ** 2;
      windLowGain.gain.setTargetAtTime(submerged ? 0.02 : 0.04 + airflow * 0.19 + diveRush * 0.03, now, submerged ? 0.08 : 0.45);
      windAirGain.gain.setTargetAtTime(submerged ? 0.004 : 0.016 + airflow * 0.13 + diveRush * 0.024, now, submerged ? 0.08 : 0.38);
      windAirFilter.frequency.setTargetAtTime(620 + pace * 520 + diveRush * 220, now, 0.45);
      // Streets are still distinct at the default 130 m cruise altitude.
      // Keep the shorter range for water, trees and local landmarks.
      streetPresence = clamp(1 - altitude / 340, 0, 1);
      nearness = clamp(1 - altitude / 190, 0, 1);
      skyCalm = resting ? 0.88 : clamp(0.45 + (1 - nearness) * 0.48 - diveRush * 0.2, 0.25, 0.92);
      // Crossfade the beds as the bird leaves the roads for parks or water.
      const traffic = 1 - nearness * Math.max(wooded ? 0.55 : 0, waterNearby * 0.42);
      const skimWaterBoost = !resting && altitude < 6 ? clamp(1 - altitude / 6, 0, 1) * waterNearby * 0.055 : 0;
      waterGain.gain.setTargetAtTime(0.004 + nearness * waterNearby * 0.068 + skimWaterBoost + (submerged ? 0.14 : 0), now, submerged ? 0.08 : 0.6);
      cityGain.gain.setTargetAtTime((0.014 + streetPresence * 0.06) * traffic, now, 0.9);
      washGain.gain.setTargetAtTime((0.007 + streetPresence * 0.058) * traffic, now, 0.9);
      natureGain.gain.setTargetAtTime(0.68 + (wooded ? 0.2 * nearness : 0) + (resting ? 0.38 : nearness * 0.34), now, 1.1);
      streetGain.gain.setTargetAtTime(streetPresence * (place === "old" ? 0.95 : 0.8) * traffic, now, 0.9);
      harmonyGain?.gain.setTargetAtTime(radioDucking ? 0 : skyCalm, now, radioDucking ? 0.25 : 1.4);
      // Distance takes the top off a sound before it takes the level, so the
      // city is duller as well as quieter from high up.
      cityFilter?.frequency.setTargetAtTime(190 + streetPresence * 340, now, 0.9);
      washFilter?.frequency.setTargetAtTime(360 + streetPresence * 570, now, 0.9);
      if (rainFadeChanged) rainGain?.gain.setTargetAtTime(weatherRainStrength * 0.36 * rainAltitudeFade, now, 0.6);
    },
    setWeather(mode, precipitation) {
      weatherRainStrength = mode === "storm"
        ? 0.85
        : mode === "rain"
          ? clamp(0.5 + precipitation * 0.1, 0.5, 0.8)
          : mode === "drizzle"
            ? 0.26
            : 0;
      if (!context || !rainGain) return;
      rainGain.gain.setTargetAtTime(weatherRainStrength * 0.36 * rainAltitudeFade, context.currentTime, 1.6);
    },
    setRadioDucking(active) {
      radioDucking = active;
      if (paused || !enabled || !context || !master) return;
      const now = context.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(activeGain(), now, 0.35);
      harmonyGain?.gain.setTargetAtTime(active ? 0 : skyCalm, now, active ? 0.25 : 0.8);
    },
    setBird(id) {
      playerSpecies = id;
    },
    birdCall(species, isOwn = false, distance01 = 0.25) {
      if (!enabled || paused || !context || !natureGain) return;
      const clips = recordedCalls.get(species) ?? recordedCalls.get(playerSpecies) ?? recordedCalls.get("doel");
      if (clips?.length) {
        const buffer = clips[Math.floor(Math.random() * clips.length)];
        const d = clamp(isOwn ? 0.08 : distance01, 0.05, 0.95);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.playbackRate.value = isOwn ? 0.98 + Math.random() * 0.06 : 0.94 + Math.random() * 0.1;
        const air = filter(context, "lowpass", 7_600 - d * 4_400, 0.35);
        const peakGain = (species === "crow" ? 0.65 : 0.95) * (isOwn ? 0.52 : 0.44 - d * 0.24);
        const now = context.currentTime;
        const gain = context.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(Math.max(0.025, peakGain), now + 0.025);
        const panner = context.createStereoPanner();
        panner.pan.value = isOwn ? 0 : Math.random() * 1.2 - 0.6;
        source.connect(air).connect(gain).connect(panner).connect(natureGain);
        source.onended = () => {
          gain.disconnect();
          panner.disconnect();
        };
        source.start();
        lastCall = `${species}${isOwn ? " (signal)" : " (echo)"}`;
      } else {
        // Gentle synthesized chirp fallback before recordings finish decoding.
        const now = context.currentTime;
        const osc = context.createOscillator();
        const gain = context.createGain();
        osc.type = "sine";
        const baseFreq = isOwn ? 1_480 : 1_850 + Math.random() * 400;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.24, now + 0.09);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.92, now + 0.22);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(isOwn ? 0.08 : 0.05, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        osc.connect(gain).connect(natureGain);
        osc.onended = () => {
          osc.disconnect();
          gain.disconnect();
        };
        osc.start(now);
        osc.stop(now + 0.26);
      }
    },
    setWindVolume(next) {
      windVolume = clamp(next, 0, 1);
      if (context && breeze) breeze.gain.setTargetAtTime(WIND_GAIN * windVolume, context.currentTime, 0.15);
    },
    setVolume(next) {
      volume = clamp(next, 0, 1);
      if (paused || !enabled || !context || !master) return;
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setTargetAtTime(activeGain(), context.currentTime, 0.14);
    },
    probe() {
      const clips = [...recordedCalls.values()].reduce((count, list) => count + list.length, 0);
      if (!context || !analyser) return { state: context?.state ?? "none", rms: 0, peak: 0, above250: 0, clips, lastCall };
      const samples = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      let peak = 0;
      for (const sample of samples) {
        sum += sample * sample;
        peak = Math.max(peak, Math.abs(sample));
      }
      // Laptop speakers reproduce very little below about 250 Hz, so the part of
      // the mix above that is what most players will actually hear.
      const spectrum = new Float32Array(analyser.frequencyBinCount);
      analyser.getFloatFrequencyData(spectrum);
      const binWidth = context.sampleRate / analyser.fftSize;
      let power = 0;
      for (let bin = Math.ceil(250 / binWidth); bin < spectrum.length; bin++) power += 10 ** (spectrum[bin] / 10);
      return { state: context.state, rms: Math.sqrt(sum / samples.length), peak, above250: Math.sqrt(power), clips, lastCall };
    },
    dispose() {
      window.clearTimeout(preparation);
      prepared.clear();
      enabled = false;
      stopSchedules();
      pendingContext?.close();
      pendingContext = null;
      context?.close();
      context = null;
    },
  };
}
