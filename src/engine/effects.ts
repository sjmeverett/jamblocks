import { ctx, master, onNewContext } from "./synth";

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

// the buses are rebuilt along with the audio context (see restartAudio),
// so they're `let` and read whenever something plays
export let instrumentBus: GainNode;
export let drumBus: GainNode;
let duck: GainNode;
let echoSend: GainNode;
let delay: DelayNode;
let feedback: GainNode;

let ducking = false;
let last: { effects: Effects; bpm: number } | undefined;

function build() {
  instrumentBus = new GainNode(ctx);
  drumBus = new GainNode(ctx);
  duck = new GainNode(ctx);
  echoSend = new GainNode(ctx, { gain: 0 });
  delay = new DelayNode(ctx, { maxDelayTime: 2 });
  feedback = new GainNode(ctx, { gain: 0 });
  // a little darker each time round, like a tape echo
  const tone = new BiquadFilterNode(ctx, {
    type: "lowpass",
    frequency: 3500,
  });

  instrumentBus.connect(duck);
  instrumentBus.connect(echoSend).connect(delay).connect(tone).connect(duck);
  tone.connect(feedback).connect(delay);
  duck.connect(master);
  drumBus.connect(master);

  if (last) applyEffects(last.effects, last.bpm);
}

build();
onNewContext(build);

// call when the song's effects or tempo change
export function applyEffects(effects: Effects, bpm: number) {
  last = { effects, bpm };
  const now = ctx.currentTime;
  const { echo } = effects;
  const step = 60 / bpm / 4;
  echoSend.gain.setTargetAtTime(echo.on ? echo.mix : 0, now, 0.02);
  delay.delayTime.setTargetAtTime(Math.min(echo.steps * step, 2), now, 0.02);
  feedback.gain.setTargetAtTime(Math.min(echo.feedback, 0.9), now, 0.02);
  ducking = effects.sidechain;
  if (!ducking) resetDuck();
}

// a kick at `time`: the instruments dip straight away and come back over
// about half a beat
export function duckAt(time: number, bpm: number) {
  if (!ducking) return;
  const recover = (60 / bpm) * 0.5;
  duck.gain.cancelScheduledValues(time);
  duck.gain.setTargetAtTime(0.2, time, 0.004);
  duck.gain.setTargetAtTime(1, time + 0.02, recover / 3);
}

// back to full straight away, for when playback stops mid-dip
export function resetDuck() {
  const now = ctx.currentTime;
  duck.gain.cancelScheduledValues(now);
  duck.gain.setTargetAtTime(1, now, 0.01);
}
