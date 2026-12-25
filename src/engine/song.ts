import type { Effects } from "./effects";
import { type Library, parseLibrary } from "./library";
import type { Mix } from "./mixer";
import { nearestRow, type SongKey } from "./music";
import starter from "./starter.json";

// --- data model ---
//
// A song is one self-contained JSON file: its sounds (the library) travel
// with it, and everything else refers to them by id.
//
//   Song
//   ├─ library: { instruments, kits }
//   ├─ scenes[]               the tabs; one loops at a time
//      └─ tracks[]            each plays one instrument or one kit
//         ├─ notes[]          instrument tracks: pitch + length
//         └─ hits[]           kit tracks: which pad, when
//   └─ arrangement[]          the song: scenes in order, each repeated
//
// Time is counted in steps: sixteenth notes, 16 to a bar.

export const stepsPerBeat = 4;
export const stepsPerBar = 16;

export type Note = {
  step: number; // where it starts, from the start of the scene
  length: number; // in steps
  row: number; // 0 is the bottom row; what it plays comes from the key
};

export type Hit = {
  step: number;
  pad: string; // a KitPad id, so reordering pads keeps the beat intact
};

type TrackBase = {
  id: string;
  muted: boolean;
  solo: boolean;
  // 0 plays straight; up to 1 pushes every other sixteenth late, by up to
  // half a step, for a shuffle. Missing in older songs, which play straight
  swing?: number;
  // the track's channel on the mixer: gain and three-band EQ, in decibels.
  // Missing means flat
  mix?: Mix;
};

export type InstrumentTrack = TrackBase & {
  type: "instrument";
  instrument: string; // an Instrument id (a tuned one)
  octave: number; // the lower of the two octaves shown and on the keyboard
  notes: Note[];
};

export type KitTrack = TrackBase & {
  type: "kit";
  kit: string; // a Kit id
  hits: Hit[];
};

export type Track = InstrumentTrack | KitTrack;

export type Scene = {
  id: string;
  name: string;
  bars: number;
  tracks: Track[];
};

// one block in the song. The same scene can appear any number of times,
// so each block has an id of its own
export type ArrangementEntry = {
  id: string;
  scene: string; // a Scene id
  repeats: number;
};

export type Song = {
  version: 1;
  name: string;
  bpm: number;
  key: SongKey;
  library: Library;
  scenes: Scene[];
  arrangement: ArrangementEntry[];
  // echo and sidechain; missing in older songs, which play dry
  effects?: Effects;
};

// --- helpers ---

// the arrangement laid out in time: where each block starts and how long it
// runs, in steps. Blocks whose scene has gone are skipped
export function timeline(song: Song) {
  let start = 0;
  const blocks = song.arrangement.flatMap((entry) => {
    const scene = song.scenes.find((s) => s.id === entry.scene);
    if (!scene) return [];
    const length = sceneSteps(scene) * entry.repeats;
    const block = { entry, scene, start, length };
    start += length;
    return [block];
  });
  return { blocks, length: start };
}

export const sceneSteps = (scene: Scene) => scene.bars * stepsPerBar;

export const stepSeconds = (bpm: number) => 60 / bpm / stepsPerBeat;

// --- swing ---
//
// Swing plays the off-beat sixteenths (steps 1, 3, 5...) late, so pairs of
// sixteenths go long-short, like a shuffle. At full swing an off-beat lands
// half a step late, three quarters of the way to the next step, the classic
// heavy drum machine swing. The notes stay on their steps: only when they
// sound moves

export const maxSwingDelay = 0.5; // in steps

// how late a step sounds, in steps
export const swingDelay = (step: number, swing = 0) =>
  step % 2 === 1 ? swing * maxSwingDelay : 0;

// the step a moment in the scene (in fractional steps, straight time)
// belongs to, allowing for swing: a press right on a late off-beat lands on
// that off-beat, not the step after it
export function nearestStep(at: number, swing: number, steps: number) {
  let best = Math.round(at);
  for (let k = Math.floor(at) - 1; k <= Math.floor(at) + 1; k++) {
    const d = Math.abs(
      k + swingDelay(((k % steps) + steps) % steps, swing) - at,
    );
    const b = Math.abs(
      best + swingDelay(((best % steps) + steps) % steps, swing) - at,
    );
    if (d < b) best = k;
  }
  return ((best % steps) + steps) % steps;
}

// tracks and scenes aren't referred to by anything yet, so short random ids
export const uid = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

export function newTrack(
  type: Track["type"],
  soundId: string,
  octave = 3,
): Track {
  const base = { id: uid("track"), muted: false, solo: false };
  return type === "kit"
    ? { ...base, type, kit: soundId, hits: [] }
    : { ...base, type, instrument: soundId, octave, notes: [] };
}

// a longer scene repeats what's already there: the new bars are copies of
// the old ones, over and over. Anything left past the old end (from when
// the scene was shortened) makes way for the copies
export function lengthenScene(scene: Scene, bars: number): Scene {
  const old = scene.bars * stepsPerBar;
  const steps = bars * stepsPerBar;
  if (steps <= old) return { ...scene, bars };
  const repeat = <T extends { step: number }>(items: T[]) => {
    const kept = items.filter((x) => x.step < old);
    const copies: T[] = [];
    for (let start = old; start < steps; start += old) {
      for (const x of kept) {
        if (start + x.step < steps) copies.push({ ...x, step: start + x.step });
      }
    }
    return [...kept, ...copies];
  };
  return {
    ...scene,
    bars,
    tracks: scene.tracks.map((t) =>
      t.type === "kit"
        ? { ...t, hits: repeat(t.hits) }
        : { ...t, notes: repeat(t.notes) },
    ),
  };
}

// the same scene twice in a row is the same as one block repeated, so it
// becomes one: blocks next to each other that play the same scene merge,
// adding up their repeats. The merged block keeps the id of `keep` if it's
// one of them (the selected block, say), otherwise the first one's
export function mergeRepeats(
  arrangement: ArrangementEntry[],
  keep?: string | null,
): ArrangementEntry[] {
  const merged: ArrangementEntry[] = [];
  for (const entry of arrangement) {
    const last = merged.at(-1);
    if (last?.scene === entry.scene) {
      merged[merged.length - 1] = {
        ...last,
        id: entry.id === keep ? entry.id : last.id,
        repeats: last.repeats + entry.repeats,
      };
    } else {
      merged.push(entry);
    }
  }
  return merged.length === arrangement.length ? arrangement : merged;
}

export function newScene(name: string): Scene {
  return { id: uid("scene"), name, bars: 1, tracks: [] };
}

// which tracks to hear: any soloed ones, otherwise every unmuted one
export function audibleTracks(scene: Scene) {
  const soloed = scene.tracks.filter((t) => t.solo);
  return soloed.length ? soloed : scene.tracks.filter((t) => !t.muted);
}

// --- changes that keep the song on its lanes ---

// plays a track with a different kit: each hit moves to the pad in the same
// lane. Hits on lanes the new kit doesn't have are kept as they are, so
// switching back to a bigger kit brings them back
export function switchKit(
  track: KitTrack,
  library: Library,
  kitId: string,
): KitTrack {
  const target = library.kits.find((k) => k.id === kitId);
  const laneOf = new Map(
    library.kits.flatMap((k) => k.pads.map((p, lane) => [p.id, lane] as const)),
  );
  return {
    ...track,
    kit: kitId,
    hits: track.hits.map((h) => {
      const lane = laneOf.get(h.pad);
      const pad = lane === undefined ? undefined : target?.pads[lane];
      return pad ? { ...h, pad: pad.id } : h;
    }),
  };
}

// --- the starter song: what a new song begins as ---
//
// It's an ordinary song file (starter.json), so it can be opened, changed
// and saved back over itself to change what new songs start with

export function starterSong(): Song {
  // parsing gives a fresh copy each time, checked like any file
  return parseSong(JSON.stringify(starter));
}

// --- persistence ---

const storageKey = "jamblocks.song";

// the song from last time, or `fallback` when there isn't one
export function loadSong(fallback: () => Song = starterSong): Song {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return parseSong(saved);
  } catch (e) {
    console.warn("Couldn't load saved song, starting fresh", e);
  }
  return fallback();
}

export function saveSong(song: Song, json = JSON.stringify(song)) {
  localStorage.setItem(storageKey, json);
}

export function parseSong(json: string): Song {
  const data = JSON.parse(json);
  if (data?.version !== 1 || !Array.isArray(data.scenes)) {
    throw new Error("That doesn't look like a jamblocks song (version 1)");
  }
  // validates the embedded library
  parseLibrary(JSON.stringify(data.library));
  // songs saved before arrangements: each scene once, in tab order
  data.arrangement ??= data.scenes.map((s: Scene) => ({
    id: uid("block"),
    scene: s.id,
    repeats: 1,
  }));
  data.arrangement = mergeRepeats(data.arrangement);
  // songs saved before keys existed
  data.key ??= { root: 0, scale: "major" };
  for (const track of data.scenes.flatMap((s: Scene) => s.tracks)) {
    if (track.type !== "instrument") continue;
    // older songs stored notes by pitch (a MIDI number), not by row
    type Old = Note & { note?: number };
    const pitches = (track.notes as Old[]).flatMap((n) =>
      n.note === undefined ? [] : [n.note],
    );
    // ...and before that, tracks had no octave: start from the lowest note
    if (track.octave === undefined) {
      const lowest = Math.min(...pitches);
      track.octave = Number.isFinite(lowest)
        ? Math.max(0, Math.floor(lowest / 12) - 1)
        : 3;
    }
    track.notes = (track.notes as Old[]).map(({ note, ...n }) =>
      note === undefined
        ? n
        : { ...n, row: nearestRow(data.key, track.octave, note) },
    );
  }
  return data as Song;
}
