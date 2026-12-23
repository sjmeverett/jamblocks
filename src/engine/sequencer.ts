import {
  drumBus,
  duckAt,
  effectsOf,
  instrumentBus,
  resetDuck,
} from "./effects";
import type { Library } from "./library";
import { trackOut } from "./mixer";
import { rowNote } from "./music";
import {
  audibleTracks,
  type Scene,
  type Song,
  sceneSteps,
  stepSeconds,
  stepsPerBar,
  stepsPerBeat,
  swingDelay,
  timeline,
} from "./song";
import {
  click,
  ctx,
  kitHz,
  noteHz,
  onNewContext,
  playSound,
  resume,
  type Stop,
} from "./synth";

// --- playing single sounds, from the keyboard or a click ---

export function playNote(
  library: Library,
  instrumentId: string,
  note: number,
  t = ctx.currentTime,
  // a track's mixer channel (see trackOut); straight to the bus otherwise
  out: AudioNode = instrumentBus(),
): Stop {
  resume();
  const sound = library.instruments.find((i) => i.id === instrumentId);
  return sound ? playSound(sound, noteHz(note), out, t) : () => {};
}

export function playPad(
  library: Library,
  kitId: string,
  padId: string,
  t = ctx.currentTime,
  out: AudioNode = drumBus(),
): Stop {
  resume();
  const pad = library.kits
    .find((k) => k.id === kitId)
    ?.pads.find((p) => p.id === padId);
  const sound = pad && library.instruments.find((i) => i.id === pad.instrument);
  if (!pad || !sound) return () => {};

  const level = new GainNode(ctx, { gain: pad.gain });
  level.connect(out);
  return playSound(sound, kitHz, level, t);
}

// --- one step of a scene: everything that starts on it ---

type Voice = { stop: Stop; until: number };

// plays whatever starts on step `s` of a scene, at `time`, and returns what
// it started so it can be cut short. The player calls this as it goes; an
// export calls it for every step of the song at once
export function playStep(
  song: Song,
  scene: Scene,
  s: number,
  time: number,
): Voice[] {
  const voices: Voice[] = [];
  const dur = stepSeconds(song.bpm);
  const { sidechain } = effectsOf(song);

  for (const track of audibleTracks(scene)) {
    // off-beats sound late on a swung track
    const swung = time + swingDelay(s, track.swing) * dur;
    const out = trackOut(track);
    if (track.type === "instrument") {
      for (const n of track.notes) {
        if (n.step !== s) continue;
        const note = rowNote(song.key, track.octave, n.row);
        const stop = playNote(song.library, track.instrument, note, swung, out);
        const end = swung + n.length * dur;
        stop(end);
        voices.push({ stop, until: end });
      }
    } else {
      // the kit's first pad is its kick, which the sidechain follows
      const kick = song.library.kits.find((k) => k.id === track.kit)?.pads[0]
        ?.id;
      for (const h of track.hits) {
        if (h.step !== s) continue;
        if (sidechain && h.pad === kick) duckAt(swung, song.bpm);
        const stop = playPad(song.library, track.kit, h.pad, swung, out);
        voices.push({ stop, until: swung + 2 });
      }
    }
  }
  return voices;
}

// --- playing a scene on loop, or the whole song ---
//
// The usual Web Audio pattern: a timer wakes up often and schedules any
// steps due in the next little while at exact audio-clock times, so timing
// doesn't depend on when the timer happens to fire.

const lookahead = 0.12; // seconds of audio scheduled ahead
const interval = 25; // ms between scheduling passes

// "scene" loops the open scene; "song" plays the arrangement once
export type PlayMode = "scene" | "song";

type State = {
  song: Song;
  scene: Scene | undefined;
  metronome?: boolean; // click on every beat, louder on each bar
};

export type Position = {
  scene: string; // the scene being heard
  step: number; // within that scene
  songStep: number; // from the start of the song (song mode only)
};

export type Player = {
  // call whenever the song or open scene changes; the next pass picks it up,
  // so edits are heard while it plays
  update: (state: State) => void;
  start: (mode: PlayMode) => void;
  stop: () => void;
  playing: () => boolean;
  mode: () => PlayMode;
  // what's being heard right now, or null when stopped
  position: () => Position | null;
  // exactly where the listener is in the scene at a moment (now, by
  // default), in fractions of a step, allowing for the time sound takes to
  // reach the speakers. For lining up what someone plays with the music
  heardAt: (
    time?: number,
  ) => { scene: string; step: number; steps: number } | null;
  // called when playback stops by itself, at the end of the song
  onEnd: (listener: () => void) => () => void;
};

export function createPlayer(initial: State): Player {
  let state = initial;
  let mode: PlayMode = "scene";
  let timer: ReturnType<typeof setInterval> | undefined;
  let step = 0; // steps since start, not wrapped
  let nextTime = 0;
  let endTime: number | undefined; // set once the song has run out
  const listeners = new Set<() => void>();

  // a new audio context starts its clock from zero: carry on from the step
  // we were up to, on the new clock. What was sounding went with the old one
  onNewContext((temporary) => {
    if (temporary) return;
    voices = [];
    scheduled = [];
    if (timer) nextTime = ctx.currentTime + 0.05;
  });

  // recently scheduled steps, so position() can say which one is sounding
  let scheduled: (Position & { time: number })[] = [];
  // notes that might still be sounding, to cut off on stop
  let voices: { stop: Stop; until: number }[] = [];

  // which scene, and which step of it, plays at this many steps in
  const locate = (absolute: number) => {
    const { song, scene } = state;
    if (mode === "scene") {
      return scene && { scene, step: absolute % sceneSteps(scene) };
    }
    const block = timeline(song).blocks.find(
      (b) => absolute >= b.start && absolute < b.start + b.length,
    );
    return (
      block && {
        scene: block.scene,
        step: (absolute - block.start) % sceneSteps(block.scene),
      }
    );
  };

  const schedule = (absolute: number, time: number) => {
    const { song } = state;
    const at = locate(absolute);
    if (!at) return false;

    const { scene, step: s } = at;
    scheduled.push({ scene: scene.id, step: s, songStep: absolute, time });
    if (state.metronome && s % stepsPerBeat === 0) {
      click(time, s % stepsPerBar === 0);
    }
    voices.push(...playStep(song, scene, s, time));
    return true;
  };

  const halt = () => {
    clearInterval(timer);
    timer = undefined;
    scheduled = [];
  };

  const tick = () => {
    const now = ctx.currentTime;

    if (endTime === undefined) {
      while (nextTime < now + lookahead) {
        if (!schedule(step, nextTime)) {
          endTime = nextTime; // the song has run out
          break;
        }
        nextTime += stepSeconds(state.song.bpm);
        step++;
      }
    } else if (now >= endTime) {
      // the last notes are left to ring out
      halt();
      for (const listener of listeners) listener();
      return;
    }

    scheduled = scheduled.filter((s) => s.time > now - 0.5);
    voices = voices.filter((v) => v.until > now);
  };

  return {
    update(next) {
      state = next;
    },
    start(next) {
      if (timer) return;
      resume();
      mode = next;
      step = 0;
      endTime = undefined;
      nextTime = ctx.currentTime + 0.05;
      scheduled = [];
      timer = setInterval(tick, interval);
      tick();
    },
    stop() {
      halt();
      resetDuck();
      const now = ctx.currentTime;
      for (const v of voices) v.stop(now);
      voices = [];
    },
    playing: () => timer !== undefined,
    mode: () => mode,
    heardAt(time = ctx.currentTime) {
      if (!timer) return null;
      const latency = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
      const heard = time - latency;
      let last: (Position & { time: number }) | undefined;
      for (const s of scheduled) if (s.time <= heard) last = s;
      const scene = last && state.song.scenes.find((x) => x.id === last.scene);
      if (!last || !scene) return null;
      const fraction = (heard - last.time) / stepSeconds(state.song.bpm);
      return {
        scene: scene.id,
        step: last.step + fraction,
        steps: sceneSteps(scene),
      };
    },
    position() {
      if (!timer) return null;
      const now = ctx.currentTime;
      let heard: Position | null = null;
      for (const s of scheduled) if (s.time <= now) heard = s;
      return heard;
    },
    onEnd(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
