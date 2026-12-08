const preferenceKey = "tripsplit:sfx-enabled";
const preferenceEvent = "tripsplit:sfx-preference-change";

type AudioContextWindow = Window & {
  webkitAudioContext?: typeof AudioContext;
};

let enabled = true;
let preferenceLoaded = false;
let audioContext: AudioContext | null = null;
let masterGain: GainNode | null = null;
let resumePromise: Promise<void> | null = null;

function readPreference() {
  if (typeof window === "undefined") return true;
  if (preferenceLoaded) return enabled;

  try {
    enabled = window.localStorage.getItem(preferenceKey) !== "false";
  } catch {
    enabled = true;
  }
  preferenceLoaded = true;
  return enabled;
}

function getMasterGain(context: AudioContext) {
  if (!masterGain || masterGain.context !== context) {
    masterGain = context.createGain();
    masterGain.gain.value = readPreference() ? 1 : 0;
    masterGain.connect(context.destination);
  }
  return masterGain;
}

export function isRetroSfxEnabled() {
  return enabled;
}

export function initializeRetroSfxPreference() {
  readPreference();
  if (typeof window !== "undefined") window.dispatchEvent(new Event(preferenceEvent));
}

export function setRetroSfxEnabled(value: boolean) {
  enabled = value;
  preferenceLoaded = true;

  let persisted = true;
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(preferenceKey, String(value));
    } catch {
      persisted = false;
    }
    if (audioContext && audioContext.state !== "closed" && masterGain) {
      masterGain.gain.setTargetAtTime(value ? 1 : 0, audioContext.currentTime, 0.008);
    }
    window.dispatchEvent(new Event(preferenceEvent));
  }
  return persisted;
}

export function subscribeRetroSfx(listener: () => void) {
  if (typeof window === "undefined") return () => {};

  const onStorage = (event: StorageEvent) => {
    if (event.key !== preferenceKey && event.key !== null) return;
    preferenceLoaded = false;
    readPreference();
    if (audioContext && audioContext.state !== "closed" && masterGain) {
      masterGain.gain.setTargetAtTime(enabled ? 1 : 0, audioContext.currentTime, 0.008);
    }
    listener();
  };
  window.addEventListener(preferenceEvent, listener);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(preferenceEvent, listener);
    window.removeEventListener("storage", onStorage);
  };
}

function getAudioContext() {
  if (typeof window === "undefined") return null;
  if (audioContext && audioContext.state !== "closed") return audioContext;

  const AudioContextConstructor = window.AudioContext
    ?? (window as AudioContextWindow).webkitAudioContext;
  if (!AudioContextConstructor) return null;

  try {
    audioContext = new AudioContextConstructor();
    masterGain = null;
    return audioContext;
  } catch {
    return null;
  }
}

function withAudioContext(play: (context: AudioContext, startAt: number) => void) {
  if (!readPreference()) return;
  const context = getAudioContext();
  if (!context) return;

  const playWhenReady = () => {
    if (readPreference() && context.state === "running") {
      play(context, context.currentTime);
    }
  };

  if (context.state === "running") {
    playWhenReady();
    return;
  }

  if (!resumePromise) {
    resumePromise = context.resume().then(
      () => undefined,
      () => undefined,
    ).finally(() => {
      resumePromise = null;
    });
  }
  void resumePromise.then(playWhenReady);
}

export function prepareRetroSfx() {
  if (!readPreference()) return;
  const context = getAudioContext();
  if (!context || context.state === "running" || resumePromise) return;
  resumePromise = context.resume().then(
    () => undefined,
    () => undefined,
  ).finally(() => {
    resumePromise = null;
  });
}

function playTone(
  context: AudioContext,
  {
    frequency,
    endFrequency = frequency,
    startAt,
    duration,
    volume,
    type = "sine",
  }: {
    frequency: number;
    endFrequency?: number;
    startAt: number;
    duration: number;
    volume: number;
    type?: OscillatorType;
  },
) {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, startAt);
  if (endFrequency !== frequency) {
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, startAt + duration);
  }
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  oscillator.connect(gain);
  gain.connect(getMasterGain(context));
  oscillator.start(startAt);
  oscillator.stop(startAt + duration + 0.01);
}

function playNoise(
  context: AudioContext,
  {
    startAt,
    duration,
    volume,
    filterType,
    frequency,
  }: {
    startAt: number;
    duration: number;
    volume: number;
    filterType: BiquadFilterType;
    frequency: number;
  },
) {
  const sampleCount = Math.max(1, Math.ceil(context.sampleRate * duration));
  const buffer = context.createBuffer(1, sampleCount, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let index = 0; index < sampleCount; index += 1) {
    samples[index] = Math.random() * 2 - 1;
  }

  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const gain = context.createGain();
  source.buffer = buffer;
  filter.type = filterType;
  filter.frequency.setValueAtTime(frequency, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(getMasterGain(context));
  source.start(startAt);
  source.stop(startAt + duration + 0.01);
}

export function playMechanicalClick() {
  withAudioContext((context, startAt) => {
    playNoise(context, {
      startAt,
      duration: 0.018,
      volume: 0.024,
      filterType: "bandpass",
      frequency: 1900,
    });
  });
}

export function playTypewriterClack() {
  withAudioContext((context, startAt) => {
    playNoise(context, {
      startAt,
      duration: 0.032,
      volume: 0.018,
      filterType: "lowpass",
      frequency: 2100,
    });
    playTone(context, {
      frequency: 210,
      endFrequency: 145,
      startAt,
      duration: 0.035,
      volume: 0.012,
      type: "triangle",
    });
  });
}

export function playRubberStamp() {
  withAudioContext((context, startAt) => {
    playNoise(context, {
      startAt,
      duration: 0.06,
      volume: 0.035,
      filterType: "lowpass",
      frequency: 720,
    });
    playTone(context, {
      frequency: 112,
      endFrequency: 74,
      startAt,
      duration: 0.09,
      volume: 0.045,
      type: "sine",
    });
  });
}

export function playStationChime() {
  withAudioContext((context, startAt) => {
    playTone(context, {
      frequency: 523.25,
      startAt,
      duration: 0.2,
      volume: 0.032,
      type: "triangle",
    });
    playTone(context, {
      frequency: 659.25,
      startAt: startAt + 0.19,
      duration: 0.28,
      volume: 0.03,
      type: "triangle",
    });
  });
}

export function playSplitFlapCascade(steps = 5) {
  const count = Math.max(1, Math.min(steps, 10));
  withAudioContext((context, startAt) => {
    for (let index = 0; index < count; index += 1) {
      const offset = index * 0.042;
      playNoise(context, {
        startAt: startAt + offset,
        duration: 0.014,
        volume: 0.017,
        filterType: "bandpass",
        frequency: 1700 + (index % 3) * 260,
      });
      playTone(context, {
        frequency: 155 + (index % 4) * 18,
        endFrequency: 96,
        startAt: startAt + offset,
        duration: 0.022,
        volume: 0.011,
        type: "triangle",
      });
    }
  });
}

export function playTelegraphPing() {
  withAudioContext((context, startAt) => {
    playNoise(context, {
      startAt,
      duration: 0.014,
      volume: 0.014,
      filterType: "bandpass",
      frequency: 2400,
    });
    playTone(context, {
      frequency: 1046.5,
      startAt: startAt + 0.012,
      duration: 0.11,
      volume: 0.022,
      type: "sine",
    });
    playTone(context, {
      frequency: 1318.5,
      startAt: startAt + 0.085,
      duration: 0.15,
      volume: 0.02,
      type: "triangle",
    });
  });
}

export function playCashRegisterBell() {
  withAudioContext((context, startAt) => {
    playNoise(context, {
      startAt,
      duration: 0.028,
      volume: 0.022,
      filterType: "lowpass",
      frequency: 1650,
    });
    playTone(context, {
      frequency: 1567.98,
      startAt: startAt + 0.03,
      duration: 0.18,
      volume: 0.026,
      type: "sine",
    });
    playTone(context, {
      frequency: 2093,
      startAt: startAt + 0.07,
      duration: 0.28,
      volume: 0.024,
      type: "sine",
    });
  });
}

export function playTrainWhistle() {
  withAudioContext((context, startAt) => {
    for (const [offset, duration, volume] of [
      [0, 0.2, 0.022],
      [0.24, 0.34, 0.025],
    ] as const) {
      for (const frequency of [311.13, 392, 466.16]) {
        playTone(context, {
          frequency,
          endFrequency: frequency * 0.985,
          startAt: startAt + offset,
          duration,
          volume: volume / 2.2,
          type: "triangle",
        });
      }
    }
  });
}

export function playReelTick() {
  withAudioContext((context, startAt) => {
    playNoise(context, {
      startAt,
      duration: 0.011,
      volume: 0.015,
      filterType: "highpass",
      frequency: 2600,
    });
    playTone(context, {
      frequency: 340,
      endFrequency: 240,
      startAt,
      duration: 0.018,
      volume: 0.008,
      type: "square",
    });
  });
}
