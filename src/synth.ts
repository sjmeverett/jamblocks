export type Pitch =
  { tuned: true; ratio: number } | { tuned: false; hz: number };

// starts this many semitones away from the pitch, and arrives after `time`
export type Slide = { semitones: number; time: number };

export type SynthSource =
  { wave: "noise" } | { wave: OscillatorType; pitch: Pitch; slide?: Slide };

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

  const { wave, pitch, slide } = source;
  const hz = pitch.tuned ? frequency * pitch.ratio : pitch.hz;
  const oscillator = new OscillatorNode(ctx, { type: wave, frequency: hz });

  if (slide) {
    oscillator.frequency.setValueAtTime(hz * 2 ** (slide.semitones / 12), at);
    oscillator.frequency.exponentialRampToValueAtTime(hz, at + slide.time);
  }

  return oscillator;
}

export function resume() {
  if (ctx.state === "suspended") void ctx.resume();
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

export const pentatonic = [0, 2, 4, 7, 9];
export const major = [0, 2, 4, 5, 7, 9, 11];
export const minor = [0, 2, 3, 5, 7, 8, 10];

export function noteHz(semitones: number) {
  return 440 * 2 ** ((semitones - 69) / 12);
}

export type Stop = (end?: number) => void;
export type PlayFn = (out: AudioNode, t?: number) => Stop;

export function makeVoice(
  keys: string[],
  sound: SynthSound,
  startNote: number,
  scale: number[],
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

// typing a name shouldn't play notes
function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) {
    return true;
  }
  return (
    target instanceof HTMLInputElement &&
    !["range", "checkbox", "radio", "button"].includes(target.type)
  );
}

// pass a function to look up the voice on every key press, so edits to the
// sound are heard straight away without reconnecting
export function connectToKeyboard(
  voice: Record<string, PlayFn> | (() => Record<string, PlayFn>),
) {
  const held = new Map<string, Stop>();

  const keydown = (e: KeyboardEvent) => {
    if (isTyping(e.target)) return;
    resume();
    const play = (typeof voice === "function" ? voice() : voice)[e.code];

    if (
      !play ||
      e.repeat ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      held.has(e.code)
    ) {
      return;
    }

    held.set(e.code, play(master));
  };

  const keyup = (e: KeyboardEvent) => {
    held.get(e.code)?.();
    held.delete(e.code);
  };

  const blur = () => {
    held.forEach((stop) => {
      stop();
    });

    held.clear();
  };

  addEventListener("keydown", keydown);
  addEventListener("keyup", keyup);

  // don't leave notes hanging when the window loses focus
  addEventListener("blur", blur);

  return () => {
    removeEventListener("keydown", keydown);
    removeEventListener("keyup", keyup);
    removeEventListener("blur", blur);
    blur();
  };
}

import.meta.hot?.dispose(() => void ctx.close());
