import { ctx, master } from "./synth";

// --- output effects: the song's echo, reverb and sidechain ---
//
// Everything played goes into one of two buses on its way to the speakers:
//
//   instruments ─┬──────────────────┬─ wet ─┬──────────────┬─ duck ─┐
//                └─ echo (repeats) ─┘       └─ reverb ─────┘        │
//   drums ──────────────────────────────────────────────────────────┴─ master
//
// The echo and reverb are on the instruments only, so the drums stay tight
// and the kick doesn't turn to mush. The reverb comes after the echo, so
// the repeats get the room too. The duck is the sidechain: on every kick it
// dips the instruments (echo and reverb included) and lets them swell back,
// the pumping sound of a lot of dance music.

export type Effects = {
  echo: {
    on: boolean;
    steps: number; // the gap between repeats, in sixteenths
    feedback: number; // how much of each repeat comes back, 0 to 0.9
    mix: number; // how loud the repeats are, 0 to 1
  };
  reverb: {
    on: boolean;
    size: number; // how long the room rings, in seconds
    mix: number; // how loud the room is, 0 to 1
  };
  sidechain: boolean;
};

export const defaultEffects: Effects = {
  echo: { on: false, steps: 3, feedback: 0.4, mix: 0.35 },
  reverb: { on: false, size: 1.8, mix: 0.3 },
  sidechain: false,
};

// the effects a song has, filling in anything it doesn't (older songs)
export const effectsOf = (song: { effects?: Partial<Effects> }): Effects => ({
  ...defaultEffects,
  ...song.effects,
  echo: { ...defaultEffects.echo, ...song.effects?.echo },
  reverb: { ...defaultEffects.reverb, ...song.effects?.reverb },
});

// Each audio context gets its own set of buses, made the first time
// anything plays on it: the speakers' context, a fresh one after a restart
// (see restartAudio), or an offline one for an export. So whichever context
// is current, sounds find the buses that belong to it

type Graph = {
  instruments: GainNode;
  drums: GainNode;
  duck: GainNode;
  echoSend: GainNode;
  delay: DelayNode;
  feedback: GainNode;
  reverbSend: GainNode;
  room: ConvolverNode;
  roomSize?: number; // the size its echo is made for, to remake it on change
};

const graphs = new WeakMap<BaseAudioContext, Graph>();

let ducking = false;
let last: { effects: Effects; bpm: number } | undefined;

function graph(): Graph {
  let g = graphs.get(ctx);
  if (!g) {
    g = build();
    graphs.set(ctx, g);
    if (last) set(g, last.effects, last.bpm);
  }
  return g;
}

function build(): Graph {
  const g = {
    instruments: new GainNode(ctx),
    drums: new GainNode(ctx),
    duck: new GainNode(ctx),
    echoSend: new GainNode(ctx, { gain: 0 }),
    delay: new DelayNode(ctx, { maxDelayTime: 2 }),
    feedback: new GainNode(ctx, { gain: 0 }),
    reverbSend: new GainNode(ctx, { gain: 0 }),
    room: new ConvolverNode(ctx),
  };
  // the dry sound and its echoes together, so the reverb gets both
  const wet = new GainNode(ctx);
  // a little darker each time round, like a tape echo
  const tone = new BiquadFilterNode(ctx, {
    type: "lowpass",
    frequency: 3500,
  });

  g.instruments.connect(wet);
  g.instruments.connect(g.echoSend).connect(g.delay).connect(tone);
  tone.connect(wet);
  tone.connect(g.feedback).connect(g.delay);
  wet.connect(g.duck);
  // the room comes out quiet (a long echo is scaled down to keep it from
  // overloading), so it's brought back up: at full amount it's about as
  // loud as the dry sound
  const roomLevel = new GainNode(ctx, { gain: 3 });
  wet.connect(g.reverbSend).connect(g.room).connect(roomLevel).connect(g.duck);
  g.duck.connect(master);
  g.drums.connect(master);
  return g;
}

// where instrument tracks and kit tracks play into
export const instrumentBus = () => graph().instruments;
export const drumBus = () => graph().drums;

function set(g: Graph, effects: Effects, bpm: number) {
  const now = ctx.currentTime;
  const { echo } = effects;
  const step = 60 / bpm / 4;
  g.echoSend.gain.setTargetAtTime(echo.on ? echo.mix : 0, now, 0.02);
  g.delay.delayTime.setTargetAtTime(Math.min(echo.steps * step, 2), now, 0.02);
  g.feedback.gain.setTargetAtTime(Math.min(echo.feedback, 0.9), now, 0.02);

  const { reverb } = effects;
  g.reverbSend.gain.setTargetAtTime(reverb.on ? reverb.mix : 0, now, 0.02);
  // the room is only made once it's wanted, and again when its size changes
  if (reverb.on && g.roomSize !== reverb.size) {
    g.room.buffer = makeRoom(reverb.size);
    g.roomSize = reverb.size;
  }
}

// a made-up room's echo: noise dying away over `seconds`, a little
// differently in each ear so it sounds wide, and duller as it fades, the
// way real rooms swallow the high notes first
function makeRoom(seconds: number) {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.round(seconds * rate));
  const room = ctx.createBuffer(2, length, rate);
  for (let c = 0; c < 2; c++) {
    const data = room.getChannelData(c);
    let smooth = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // down 60 dB by the end
      const level = Math.exp(-6.9 * t);
      // smoothing that grows over time: the tail loses its fizz
      const dull = 0.1 + 0.85 * t;
      smooth = smooth * dull + (Math.random() * 2 - 1) * (1 - dull);
      data[i] = smooth * level;
    }
  }
  return room;
}

// call when the song's effects or tempo change
export function applyEffects(effects: Effects, bpm: number) {
  last = { effects, bpm };
  set(graph(), effects, bpm);
  ducking = effects.sidechain;
  if (!ducking) resetDuck();
}

// a kick at `time`: the instruments dip straight away and come back over
// about half a beat
export function duckAt(time: number, bpm: number) {
  if (!ducking) return;
  const recover = (60 / bpm) * 0.5;
  const { duck } = graph();
  duck.gain.cancelScheduledValues(time);
  duck.gain.setTargetAtTime(0.2, time, 0.004);
  duck.gain.setTargetAtTime(1, time + 0.02, recover / 3);
}

// back to full straight away, for when playback stops mid-dip
export function resetDuck() {
  const now = ctx.currentTime;
  const { duck } = graph();
  duck.gain.cancelScheduledValues(now);
  duck.gain.setTargetAtTime(1, now, 0.01);
}
