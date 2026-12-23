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

// --- reading ---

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
