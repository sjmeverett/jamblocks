import { ctx, master } from "./synth";

// --- output effects: the song's echo and sidechain ---
//
// Everything played goes into one of two buses on its way to the speakers:
//
//   instruments ─┬───────────────────┬─ duck ─┐
//                └─ echo (repeats) ──┘        ├─ master
//   drums ────────────────────────────────────┘
//
// The echo is on the instruments only, so the drums stay tight and the
// kick doesn't turn to mush. The duck is the sidechain: on every kick it
// dips the instruments (and their echo) and lets them swell back, the
// pumping sound of a lot of dance music.

export type Effects = {
  echo: {
    on: boolean;
    steps: number; // the gap between repeats, in sixteenths
    feedback: number; // how much of each repeat comes back, 0 to 0.9
    mix: number; // how loud the repeats are, 0 to 1
  };
  sidechain: boolean;
};

export const defaultEffects: Effects = {
  echo: { on: false, steps: 3, feedback: 0.4, mix: 0.35 },
  sidechain: false,
};

// the effects a song has, filling in anything it doesn't (older songs)
export const effectsOf = (song: { effects?: Partial<Effects> }): Effects => ({
  ...defaultEffects,
  ...song.effects,
  echo: { ...defaultEffects.echo, ...song.effects?.echo },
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
  };
  // a little darker each time round, like a tape echo
  const tone = new BiquadFilterNode(ctx, {
    type: "lowpass",
    frequency: 3500,
  });

  g.instruments.connect(g.duck);
  g.instruments.connect(g.echoSend).connect(g.delay).connect(tone);
  tone.connect(g.duck);
  tone.connect(g.feedback).connect(g.delay);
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
