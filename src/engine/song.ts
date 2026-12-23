import {
  defaultLibrary,
  type Library,
  loadLibrary,
  parseLibrary,
} from "./library";
import type { SongKey } from "./music";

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
  note: number; // MIDI note number: 60 is middle C
};

export type Hit = {
  step: number;
  pad: string; // a KitPad id, so reordering pads keeps the beat intact
};

type TrackBase = {
  id: string;
  muted: boolean;
  solo: boolean;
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

export function newScene(name: string): Scene {
  return { id: uid("scene"), name, bars: 1, tracks: [] };
}

// which tracks to hear: any soloed ones, otherwise every unmuted one
export function audibleTracks(scene: Scene) {
  const soloed = scene.tracks.filter((t) => t.solo);
  return soloed.length ? soloed : scene.tracks.filter((t) => !t.muted);
}

// --- default song: a little groove to start from ---

export function defaultSong(library = defaultLibrary()): Song {
  const kit = library.kits[0];
  const padFor = (instrument: string) =>
    kit?.pads.find((p) => p.instrument === instrument)?.id;

  const beat = (instrument: string, steps: number[]) => {
    const pad = padFor(instrument);
    return pad ? steps.map((step) => ({ step, pad })) : [];
  };

  const tracks: Track[] = [];

  if (kit) {
    tracks.push({
      ...(newTrack("kit", kit.id) as KitTrack),
      hits: [
        ...beat("kick", [0, 6, 8]),
        ...beat("snare", [4, 12]),
        ...beat("hat", [0, 2, 4, 6, 8, 10, 12, 14]),
      ],
    });
  }

  const bass = library.instruments.find((i) => i.kind === "tuned");
  if (bass) {
    const n = (step: number, note: number, length = 2): Note => ({
      step,
      note,
      length,
    });
    tracks.push({
      ...(newTrack("instrument", bass.id, 2) as InstrumentTrack),
      notes: [
        n(0, 36, 3),
        n(3, 36),
        n(6, 43),
        n(8, 41, 3),
        n(12, 39),
        n(14, 38),
      ],
    });
  }

  return {
    version: 1,
    name: "Untitled",
    bpm: 104,
    key: { root: 0, scale: "minor" }, // the starter bass line is in C minor
    library,
    scenes: [{ id: "intro", name: "Intro", bars: 1, tracks }],
    arrangement: [{ id: uid("block"), scene: "intro", repeats: 4 }],
  };
}

// --- persistence ---

const storageKey = "jamblocks.song";

export function loadSong(): Song {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return parseSong(saved);
  } catch (e) {
    console.warn("Couldn't load saved song, starting fresh", e);
  }
  // carry over a library edited before songs existed
  return defaultSong(loadLibrary());
}

export function saveSong(song: Song) {
  localStorage.setItem(storageKey, JSON.stringify(song));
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
  // songs saved before keys existed
  data.key ??= { root: 0, scale: "major" };
  // ...or before instrument tracks had octaves: start from the lowest note
  for (const track of data.scenes.flatMap((s: Scene) => s.tracks)) {
    if (track.type === "instrument" && track.octave === undefined) {
      const lowest = Math.min(...track.notes.map((n: Note) => n.note));
      track.octave = Number.isFinite(lowest)
        ? Math.max(0, Math.floor(lowest / 12) - 1)
        : 3;
    }
  }
  return data as Song;
}
