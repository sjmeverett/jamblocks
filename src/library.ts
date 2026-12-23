import {
  arcade,
  bells,
  buzzy,
  organ,
  round,
  space,
  wobble,
} from "./instruments";
import { percussion } from "./percussion";
import type { SynthLayer, SynthSound } from "./synth";

// --- data model ---
//
// The library is the one chunk of JSON that holds every sound. A song file
// will embed a whole library, so a song is self-contained:
//
//   { version: 1, library: Library, ...tracks, patterns, etc. }
//
// Everything that refers to an instrument (kit pads now, song tracks later)
// does so by id, never by name, so instruments can be renamed freely.

// tuned instruments follow the note you play; percussion ignores it
export type InstrumentKind = "tuned" | "percussion";

export type Instrument = SynthSound & {
  id: string;
  kind: InstrumentKind;
};

export type KitPad = {
  id: string;
  instrument: string; // an Instrument id
  gain: number; // per-pad level, so one sound can sit differently in two kits
};

// a collection of untuned sounds, laid out on keys in pad order
export type Kit = {
  id: string;
  name: string;
  pads: KitPad[];
};

export type Library = {
  version: 1;
  instruments: Instrument[];
  kits: Kit[];
};

// --- ids ---

const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "item";

// readable in a song file, and unique within `taken`
export function makeId(name: string, taken: Iterable<string> = []) {
  const used = new Set(taken);
  const base = slug(name);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) {
    const id = `${base}-${n}`;
    if (!used.has(id)) return id;
  }
}

export const allIds = (library: Library) => [
  ...library.instruments.map((i) => i.id),
  ...library.kits.map((k) => k.id),
  ...library.kits.flatMap((k) => k.pads.map((p) => p.id)),
];

// --- factories ---

export const defaultEnvelope = (
  kind: InstrumentKind,
): SynthLayer["envelope"] =>
  kind === "tuned"
    ? { attack: 0.01, decay: 0.5, sustain: 0.6, release: 0.2 }
    : { attack: 0.001, decay: 0.15, sustain: 0, release: 0.01 };

export function newOscillatorLayer(kind: InstrumentKind): SynthLayer {
  return {
    source: {
      wave: kind === "tuned" ? "sawtooth" : "sine",
      pitch:
        kind === "tuned"
          ? { tuned: true, ratio: 1 }
          : { tuned: false, hz: 200 },
    },
    level: 0.3,
    filter: { type: "lowpass", hz: 4000 },
    envelope: defaultEnvelope(kind),
  };
}

export function newNoiseLayer(): SynthLayer {
  return {
    source: { wave: "noise" },
    level: 0.3,
    filter: { type: "highpass", hz: 3000 },
    envelope: defaultEnvelope("percussion"),
  };
}

export function newInstrument(
  kind: InstrumentKind,
  library: Library,
): Instrument {
  const name = kind === "tuned" ? "New instrument" : "New drum";
  return {
    id: makeId(name, allIds(library)),
    name,
    kind,
    oneShot: kind === "percussion",
    layers: [kind === "tuned" ? newOscillatorLayer(kind) : newNoiseLayer()],
  };
}

export function newKit(library: Library): Kit {
  return { id: makeId("New kit", allIds(library)), name: "New kit", pads: [] };
}

// --- defaults, seeded from the hand-written sounds ---

const pluckBass: SynthSound = {
  name: "Pluck bass",
  oneShot: false,
  layers: [
    {
      source: { wave: "sawtooth", pitch: { tuned: true, ratio: 1 } },
      level: 0.3,
      filter: { type: "lowpass", hz: 900 },
      envelope: { attack: 0.005, decay: 0.4, sustain: 0.5, release: 0.1 },
    },
    {
      source: { wave: "noise" },
      level: 0.2,
      filter: { type: "highpass", hz: 4000 },
      envelope: { attack: 0.001, decay: 0.03, sustain: 0, release: 0.01 },
    },
  ],
};

export function defaultLibrary(): Library {
  const tuned = [pluckBass, buzzy, round, wobble, bells, arcade, space, organ];

  const instruments: Instrument[] = [
    ...tuned.map((s) => ({ ...s, kind: "tuned" as const })),
    ...percussion.map((s) => ({ ...s, kind: "percussion" as const })),
  ].map((s) => ({ id: slug(s.name), ...structuredClone(s) }));

  const pad = (instrument: string): KitPad => ({
    id: `${instrument}-pad`,
    instrument,
    gain: 1,
  });

  return {
    version: 1,
    instruments,
    kits: [
      {
        id: "standard",
        name: "Standard",
        pads: percussion.map((s) => pad(slug(s.name))),
      },
    ],
  };
}

// --- persistence ---

const storageKey = "jamblocks.library";

export function loadLibrary(): Library {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return parseLibrary(saved);
  } catch (e) {
    console.warn("Couldn't load saved library, using defaults", e);
  }
  return defaultLibrary();
}

export function saveLibrary(library: Library) {
  localStorage.setItem(storageKey, JSON.stringify(library));
}

// accepts a bare library, or anything that embeds one (like a song file)
export function parseLibrary(json: string): Library {
  const data = JSON.parse(json);
  const library = data?.library ?? data;

  if (
    library?.version !== 1 ||
    !Array.isArray(library.instruments) ||
    !Array.isArray(library.kits)
  ) {
    throw new Error("That doesn't look like a jamblocks library (version 1)");
  }

  for (const i of library.instruments) {
    if (typeof i?.id !== "string" || !Array.isArray(i.layers)) {
      throw new Error(`Instrument ${JSON.stringify(i?.name)} is malformed`);
    }
  }

  return library as Library;
}
