import type { SynthLayer, SynthSound } from "./synth";

// one oscillator: a multiple of the note, nudged by some cents
const osc = (
  wave: OscillatorType,
  ratio: number,
  level: number,
  cents = 0,
) => ({ wave, ratio: ratio * 2 ** (cents / 1200), level });

// every oscillator in these sounds shares one filter and envelope setting
const instrument = (
  name: string,
  shared: Pick<SynthLayer, "filter" | "envelope">,
  ...oscs: ReturnType<typeof osc>[]
): SynthSound => ({
  name,
  oneShot: false,
  layers: oscs.map(({ wave, ratio, level }) => ({
    source: { wave, pitch: { tuned: true, ratio } },
    level,
    ...shared,
  })),
});

// --- bass ---

export const buzzy = instrument(
  "Buzzy",
  {
    filter: { type: "lowpass", hz: 900, sweep: { octaves: 1.6, time: 0.36 } },
    envelope: { attack: 0.005, decay: 0.54, sustain: 0.5, release: 0.08 },
  },
  osc("sawtooth", 1, 0.275),
  osc("square", 1, 0.1375, -6),
);

export const round = instrument(
  "Round",
  {
    filter: { type: "lowpass", hz: 2400 },
    envelope: { attack: 0.008, decay: 0.9, sustain: 0.7, release: 0.1 },
  },
  osc("triangle", 1, 0.63),
  osc("sine", 2, 0.175),
);

export const wobble = instrument(
  "Wobble",
  {
    // 3.47 Hz is twice per beat at 104 bpm: (bpm / 60) * 2
    filter: { type: "lowpass", hz: 500, lfo: { hz: 3.47, cents: 1488 } },
    envelope: { attack: 0.01, decay: 0.9, sustain: 0.9, release: 0.1 },
  },
  osc("sawtooth", 1, 0.275, -7),
  osc("sawtooth", 1, 0.275, 7),
);

// --- lead ---

export const bells = instrument(
  "Bells",
  {
    filter: { type: "lowpass", hz: 9000 },
    envelope: { attack: 0.003, decay: 0.9, sustain: 0.12, release: 0.5 },
  },
  osc("sine", 1, 0.385),
  osc("sine", 4, 0.11),
  osc("sine", 2, 0.11, 3),
);

export const arcade = instrument(
  "Arcade",
  {
    filter: { type: "lowpass", hz: 4000 },
    envelope: { attack: 0.004, decay: 0.6, sustain: 0.6, release: 0.05 },
  },
  osc("square", 1, 0.16),
);

export const space = instrument(
  "Space",
  {
    filter: { type: "lowpass", hz: 2600 },
    envelope: { attack: 0.06, decay: 1.2, sustain: 0.8, release: 0.45 },
  },
  osc("sawtooth", 1, 0.14, -9),
  osc("sawtooth", 1, 0.14, 9),
  osc("sine", 0.5, 0.12),
);

export const organ = instrument(
  "Organ",
  {
    filter: { type: "lowpass", hz: 8000 },
    envelope: { attack: 0.01, decay: 0.3, sustain: 0.95, release: 0.06 },
  },
  osc("sine", 1, 0.25),
  osc("sine", 2, 0.15),
  osc("sine", 3, 0.1),
);
