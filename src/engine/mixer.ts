import { drumBus, instrumentBus } from "./effects";
import type { Track } from "./song";
import { ctx } from "./synth";

// --- the mixer: a channel for every track ---
//
// Each track plays through its own channel, like a strip on a DJ mixer:
//
//   gain → low (a shelf under 200 Hz) → mid (a bump around 1 kHz)
//        → high (a shelf over 3 kHz) → the instrument or drum bus
//
// All four are in decibels, 0 meaning untouched. Channels are made the
// first time a track plays on a context (see effects.ts for why each
// context has its own), and follow the track's settings every time it
// plays, so moving a slider is heard within a step.

export type Mix = { gain: number; low: number; mid: number; high: number };

export const flatMix: Mix = { gain: 0, low: 0, mid: 0, high: 0 };

export const mixOf = (track: { mix?: Partial<Mix> }): Mix => ({
  ...flatMix,
  ...track.mix,
});

type Channel = {
  input: GainNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
};

const channels = new WeakMap<BaseAudioContext, Map<string, Channel>>();

const toGain = (db: number) => 10 ** (db / 20);

// the node a track's sounds should play into, set to the track's mix
export function trackOut(track: Track): AudioNode {
  let mixer = channels.get(ctx);
  if (!mixer) {
    mixer = new Map();
    channels.set(ctx, mixer);
  }
  const mix = mixOf(track);
  let channel = mixer.get(track.id);

  if (!channel) {
    // made at the right settings, so the first note is already right
    channel = {
      input: new GainNode(ctx, { gain: toGain(mix.gain) }),
      low: new BiquadFilterNode(ctx, {
        type: "lowshelf",
        frequency: 200,
        gain: mix.low,
      }),
      mid: new BiquadFilterNode(ctx, {
        type: "peaking",
        frequency: 1000,
        Q: 0.7,
        gain: mix.mid,
      }),
      high: new BiquadFilterNode(ctx, {
        type: "highshelf",
        frequency: 3000,
        gain: mix.high,
      }),
    };
    channel.input
      .connect(channel.low)
      .connect(channel.mid)
      .connect(channel.high)
      .connect(track.type === "kit" ? drumBus() : instrumentBus());
    mixer.set(track.id, channel);
    return channel.input;
  }

  // glide to any new settings, so a slider moving doesn't click
  const glide = (param: AudioParam, value: number) => {
    if (Math.abs(param.value - value) > 1e-4) {
      param.setTargetAtTime(value, ctx.currentTime, 0.02);
    }
  };
  glide(channel.input.gain, toGain(mix.gain));
  glide(channel.low.gain, mix.low);
  glide(channel.mid.gain, mix.mid);
  glide(channel.high.gain, mix.high);
  return channel.input;
}
