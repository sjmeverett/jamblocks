export type Pitch =
  { tuned: true; ratio: number } | { tuned: false; hz: number };

// starts this many semitones away from the pitch, and arrives after `time`
export type Slide = { semitones: number; time: number };

// wobbles the pitch this far either side, this many times a second. A
// singer or violinist starts a note steady and eases into vibrato, so it can
// fade in over `delay` seconds
export type Vibrato = { hz: number; cents: number; delay?: number };

export type SynthSource =
  | { wave: "noise" }
  | { wave: OscillatorType; pitch: Pitch; slide?: Slide; vibrato?: Vibrato };

export type SynthLayer = {
  source: SynthSource;
  level: number;
  delay?: number;
  filter?: {
    type: BiquadFilterType;
    hz: number;
    q?: number;
    sweep?: { octaves: number; time: number }; // starts this far from hz
    lfo?: { hz: number; cents: number }; // swings this far either side
  };
  envelope: { attack: number; decay: number; sustain: number; release: number };
};

export type SynthSound = {
  name: string;
  oneShot: boolean;
  layers: SynthLayer[];
};

export const ctx = new AudioContext();
const noise = makeNoise();

export const master = new GainNode(ctx, { gain: 0.8 });
master.connect(ctx.destination);

export function playLayer(
  layer: SynthLayer,
  frequency: number,
  time: number,
  oneShot: boolean,
  out: AudioNode,
) {
  const at = time + (layer.delay ?? 0);

  const source = makeSource(layer.source, frequency, at);
  const envelope = new GainNode(ctx, { gain: 0 });
  const release = new GainNode(ctx);

  let node: AudioNode = source;

  if (layer.filter) {
    const { type, hz, q = 1, sweep, lfo } = layer.filter;
    const filter = new BiquadFilterNode(ctx, { type, frequency: hz, Q: q });

    if (sweep) {
      filter.frequency.setValueAtTime(hz * 2 ** sweep.octaves, at);
      filter.frequency.setTargetAtTime(hz, at, sweep.time / 3);
    }

    if (lfo) {
      const wobble = new OscillatorNode(ctx, { frequency: lfo.hz });
      const depth = new GainNode(ctx, { gain: lfo.cents });
      wobble.connect(depth).connect(filter.detune);
      wobble.start(at);
      source.addEventListener("ended", () => wobble.stop());
    }

    node = node.connect(filter);
  }

  node.connect(envelope).connect(release).connect(out);

  envelope.gain.setValueAtTime(0, at);

  envelope.gain.linearRampToValueAtTime(
    layer.level,
    at + layer.envelope.attack,
  );

  envelope.gain.setTargetAtTime(
    layer.level * layer.envelope.sustain,
    at + layer.envelope.attack,
    layer.envelope.decay / 3,
  );

  source.start(at);

  if (oneShot) {
    source.stop(at + layer.envelope.attack + layer.envelope.decay * 2);
  }

  // releases now, or at a scheduled time (for sequenced notes)
  return (end = ctx.currentTime) => {
    if (oneShot) return;
    const until = Math.max(end, at);
    // a later release (like a sequenced note's end) gives way to this one
    release.gain.cancelScheduledValues(until);
    release.gain.setValueAtTime(1, until);
    release.gain.setTargetAtTime(0, until, layer.envelope.release / 3);
    source.stop(until + layer.envelope.release * 2);
  };
}

function makeSource(source: SynthSource, frequency: number, at: number) {
  if (source.wave === "noise") {
    return new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
  }

  const { wave, pitch, slide, vibrato } = source;
  const hz = pitch.tuned ? frequency * pitch.ratio : pitch.hz;
  const oscillator = new OscillatorNode(ctx, { type: wave, frequency: hz });

  if (slide) {
    oscillator.frequency.setValueAtTime(hz * 2 ** (slide.semitones / 12), at);
    oscillator.frequency.exponentialRampToValueAtTime(hz, at + slide.time);
  }

  if (vibrato) {
    const wobble = new OscillatorNode(ctx, { frequency: vibrato.hz });
    const depth = new GainNode(ctx, { gain: vibrato.cents });
    if (vibrato.delay) {
      depth.gain.setValueAtTime(0, at);
      depth.gain.linearRampToValueAtTime(vibrato.cents, at + vibrato.delay);
    }
    wobble.connect(depth).connect(oscillator.detune);
    wobble.start(at);
    oscillator.addEventListener("ended", () => wobble.stop());
  }

  return oscillator;
}

// starts or restarts audio. Browsers only allow it during a key press or
// click; WebKit can also leave it "interrupted" (after sleep, or when the
// output device changes), which resume() recovers from too
// a metronome tick, higher and louder on the first beat of a bar
export function click(t: number, accent: boolean) {
  const tone = new OscillatorNode(ctx, { frequency: accent ? 1600 : 1000 });
  const level = new GainNode(ctx, { gain: 0 });
  level.gain.setValueAtTime(accent ? 0.25 : 0.12, t);
  level.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
  tone.connect(level).connect(master);
  tone.start(t);
  tone.stop(t + 0.06);
}

export function resume() {
  if (ctx.state !== "running" && ctx.state !== "closed") {
    ctx.resume().catch(() => {});
  }
}

export function playSound(
  sound: SynthSound,
  frequency: number,
  out: AudioNode,
  t = ctx.currentTime,
) {
  const stops = sound.layers.map((l) =>
    playLayer(l, frequency, t, sound.oneShot, out),
  );

  return (end?: number) =>
    stops.forEach((stop) => {
      stop(end);
    });
}

export function noteHz(semitones: number) {
  return 440 * 2 ** ((semitones - 69) / 12);
}

export type Stop = (end?: number) => void;
export type PlayFn = (out: AudioNode, t?: number) => Stop;

export function makeVoice(
  keys: string[],
  sound: SynthSound,
  startNote: number,
  scale: readonly number[],
): Record<string, PlayFn> {
  return Object.fromEntries(
    keys.map((key, i) => [
      key,
      (out, t = ctx.currentTime) => {
        const octave = Math.floor(i / scale.length);
        const note = scale[i % scale.length];
        const frequency = noteHz(startNote + octave * 12 + note);

        return playSound(sound, frequency, out, t);
      },
    ]),
  );
}

// untuned sounds still get a note, so any layer that follows the note
// (a ratio rather than fixed hz) sounds sensible: middle C
export const kitHz = noteHz(60);

export function makeKit(
  keys: string[],
  pads: { sound: SynthSound; gain?: number }[],
): Record<string, PlayFn> {
  return Object.fromEntries(
    pads.slice(0, keys.length).map(({ sound, gain = 1 }, i) => [
      keys[i],
      (out, t = ctx.currentTime) => {
        const level = new GainNode(ctx, { gain });
        level.connect(out);
        return playSound(sound, kitHz, level, t);
      },
    ]),
  );
}

function makeNoise() {
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return noise;
}

import.meta.hot?.dispose(() => void ctx.close());
