import type { SynthLayer, SynthSound } from "./synth";

const hitEnvelope = (decay: number) => ({
  attack: 0.001,
  decay,
  sustain: 0,
  release: 0.01, // unused by one-shots
});

// a pitched layer, optionally falling onto its pitch
const tone = (
  wave: OscillatorType,
  hz: number,
  level: number,
  decay: number,
  slide?: { semitones: number; time: number },
): SynthLayer => ({
  source: { wave, pitch: { tuned: false, hz }, slide },
  level,
  envelope: hitEnvelope(decay),
});

// a filtered noise layer
const hiss = (
  type: BiquadFilterType,
  hz: number,
  level: number,
  decay: number,
  delay = 0,
): SynthLayer => ({
  source: { wave: "noise" },
  level,
  delay,
  filter: { type, hz },
  envelope: hitEnvelope(decay),
});

const drum = (name: string, ...layers: SynthLayer[]): SynthSound => ({
  name,
  oneShot: true,
  layers,
});

export const percussion: SynthSound[] = [
  drum(
    "Kick",
    tone("sine", 45, 0.9, 0.15, { semitones: 22, time: 0.19 }),
    hiss("lowpass", 1200, 0.3, 0.01),
  ),
  drum(
    "Snare",
    tone("triangle", 140, 0.35, 0.06, { semitones: 8, time: 0.07 }),
    hiss("highpass", 1500, 0.4, 0.08),
  ),
  drum("Hat", hiss("highpass", 8000, 0.35, 0.025)),
  drum("Open hat", hiss("highpass", 7000, 0.3, 0.16)),
  drum(
    "Clap",
    hiss("bandpass", 1500, 0.6, 0.013),
    hiss("bandpass", 1500, 0.6, 0.013, 0.02),
    hiss("bandpass", 1500, 0.7, 0.07, 0.04),
  ),
  drum("Low tom", tone("sine", 70, 0.7, 0.15, { semitones: 12, time: 0.21 })),
  drum("High tom", tone("sine", 140, 0.6, 0.12, { semitones: 11, time: 0.17 })),
  drum(
    "Cowbell",
    tone("square", 540, 0.12, 0.1),
    tone("square", 800, 0.12, 0.1),
  ),
  drum(
    "Stick",
    tone("triangle", 1500, 0.45, 0.018, { semitones: 2, time: 0.02 }),
  ),
  drum("Crash", hiss("highpass", 4500, 0.3, 0.6)),
];
