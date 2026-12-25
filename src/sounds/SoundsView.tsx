import { useEffect, useRef, useState } from "react";
import { InstrumentEditor } from "../editor/InstrumentEditor";
import { KitEditor } from "../editor/KitEditor";
import {
  allIds,
  type Instrument,
  type InstrumentKind,
  type Kit,
  type Library,
  makeId,
  newInstrument,
  newKit,
} from "../engine/library";
import { scales as allScales, noteName } from "../engine/music";
import { starterSong } from "../engine/song";
import { makeKit, makeVoice, noteHz, type PlayFn } from "../engine/synth";
import { connectToKeyboard, homeRow, topRow, useKeyLabel } from "../keyboard";
import { ask } from "../platform";

// kit pads sit on the same keys as in Compose: the home row, then the top
const kitKeys = [...homeRow, ...topRow];

const scales = {
  major: allScales.major,
  minor: allScales.minor,
  pentatonic: allScales["major-pentatonic"],
};
type ScaleName = keyof typeof scales;

type Selection =
  | { type: "instrument"; id: string }
  | { type: "kit"; id: string }
  | { type: "none" };

type Props = {
  library: Library;
  setLibrary: (update: (library: Library) => Library) => void;
  // how many song tracks play this sound, to warn before deleting it
  tracksUsing: (id: string) => number;
};

// the sound library: browse, edit and audition instruments and kits
export function SoundsView({ library, setLibrary, tracksUsing }: Props) {
  const keyLabel = useKeyLabel();
  const [selection, setSelection] = useState<Selection>(() =>
    library.instruments[0]
      ? { type: "instrument", id: library.instruments[0].id }
      : { type: "none" },
  );

  // the starter's sounds, for adding any this song doesn't have yet
  const [builtIn] = useState(() => starterSong().library);

  // how a tuned instrument is laid out on the keys
  const [baseNote, setBaseNote] = useState(48);
  const [scale, setScale] = useState<ScaleName>("major");

  const tuned = library.instruments.filter((i) => i.kind === "tuned");
  const drums = library.instruments.filter((i) => i.kind === "percussion");
  const byId = new Map(library.instruments.map((i) => [i.id, i]));
  // the keyboard plays whatever is selected: an instrument up the scale, a
  // percussion sound on every key, or a kit's pads
  const playing =
    selection.type === "instrument" ? byId.get(selection.id) : undefined;
  const kit =
    selection.type === "kit"
      ? library.kits.find((k) => k.id === selection.id)
      : undefined;

  // rebuilt every render; the keyboard reads the latest on each key press
  const voice = useRef<Record<string, PlayFn>>({});
  const keys: Record<string, PlayFn> = playing
    ? playing.kind === "tuned"
      ? makeVoice(homeRow, playing, baseNote, scales[scale])
      : // the same hit on every key, at its own pitch
        makeKit(
          homeRow,
          homeRow.map(() => ({ sound: playing })),
        )
    : kit
      ? makeKit(
          kitKeys,
          kit.pads.flatMap((p) => {
            const sound = byId.get(p.instrument);
            return sound ? [{ sound, gain: p.gain }] : [];
          }),
        )
      : {};

  useEffect(() => {
    voice.current = keys;
  });

  useEffect(() => connectToKeyboard(() => voice.current), []);

  // --- edits ---

  const select = (s: Selection) => setSelection(s);

  const updateInstrument = (next: Instrument) =>
    setLibrary((lib) => ({
      ...lib,
      instruments: lib.instruments.map((i) => (i.id === next.id ? next : i)),
    }));

  const updateKit = (next: Kit) =>
    setLibrary((lib) => ({
      ...lib,
      kits: lib.kits.map((k) => (k.id === next.id ? next : k)),
    }));

  const addInstrument = (kind: InstrumentKind, from?: Instrument) => {
    const fresh = from
      ? {
          ...structuredClone(from),
          id: makeId(`${from.name} copy`, allIds(library)),
          name: `${from.name} copy`,
        }
      : newInstrument(kind, library);
    setLibrary((lib) => ({ ...lib, instruments: [...lib.instruments, fresh] }));
    select({ type: "instrument", id: fresh.id });
  };

  const deleteInstrument = async (instrument: Instrument) => {
    const usedIn = library.kits.filter((k) =>
      k.pads.some((p) => p.instrument === instrument.id),
    );
    const tracks = tracksUsing(instrument.id);
    const warning =
      (usedIn.length
        ? `\n\nIt will also be removed from: ${usedIn.map((k) => k.name).join(", ")}.`
        : "") +
      (tracks ? `\n\n${tracks} song track(s) use it and will go silent.` : "");
    if (!(await ask(`Delete “${instrument.name}”?${warning}`, "Delete"))) {
      return;
    }

    const rest = library.instruments.filter((i) => i.id !== instrument.id);
    setLibrary((lib) => ({
      ...lib,
      instruments: lib.instruments.filter((i) => i.id !== instrument.id),
      kits: lib.kits.map((k) => ({
        ...k,
        pads: k.pads.filter((p) => p.instrument !== instrument.id),
      })),
    }));
    const next = rest.find((i) => i.kind === instrument.kind) ?? rest[0];
    setSelection(next ? { type: "instrument", id: next.id } : { type: "none" });
  };

  const addKit = (from?: Kit) => {
    const taken = allIds(library);
    let fresh: Kit;
    if (from) {
      const id = makeId(`${from.name} copy`, taken);
      fresh = {
        id,
        name: `${from.name} copy`,
        pads: from.pads.map((p, i) => ({ ...p, id: `${id}-pad-${i + 1}` })),
      };
    } else {
      fresh = newKit(library);
    }
    setLibrary((lib) => ({ ...lib, kits: [...lib.kits, fresh] }));
    select({ type: "kit", id: fresh.id });
  };

  const deleteKit = async (k: Kit) => {
    const tracks = tracksUsing(k.id);
    const warning = tracks
      ? `\n\n${tracks} song track(s) use it and will go silent.`
      : "";
    if (
      !(await ask(
        `Delete the kit “${k.name}”? Its sounds stay in the library.${warning}`,
        "Delete",
      ))
    ) {
      return;
    }
    const rest = library.kits.filter((x) => x.id !== k.id);
    setLibrary((lib) => ({
      ...lib,
      kits: lib.kits.filter((x) => x.id !== k.id),
    }));
    setSelection(rest[0] ? { type: "kit", id: rest[0].id } : { type: "none" });
  };

  // --- built-in sounds this song doesn't have yet ---
  //
  // Songs carry their own sounds, so improvements to the starter don't reach
  // songs made earlier. These can be added in, matched by id: a sound the
  // song already has (even one you've changed) is kept as it is

  const haveSounds = new Set(library.instruments.map((i) => i.id));
  const missingKits = builtIn.kits.filter(
    (k) => !library.kits.some((x) => x.id === k.id),
  );
  // sounds that come with a missing kit are added with it, so aren't listed
  const comingWithKits = new Set(
    missingKits.flatMap((k) => k.pads.map((p) => p.instrument)),
  );
  const missingSounds = builtIn.instruments.filter(
    (i) => !haveSounds.has(i.id) && !comingWithKits.has(i.id),
  );

  const addBuiltInKit = (kit: Kit) => {
    setLibrary((lib) => {
      const have = new Set(lib.instruments.map((i) => i.id));
      const needed = new Set(kit.pads.map((p) => p.instrument));
      const sounds = builtIn.instruments.filter(
        (i) => needed.has(i.id) && !have.has(i.id),
      );
      return {
        ...lib,
        instruments: [...lib.instruments, ...structuredClone(sounds)],
        kits: [...lib.kits, structuredClone(kit)],
      };
    });
    select({ type: "kit", id: kit.id });
  };

  const offer = <T extends { id: string; name: string }>(
    items: T[],
    add: (item: T) => void,
  ) =>
    items.map((item) => ({
      id: item.id,
      name: item.name,
      add: () => add(item),
    }));

  const addBuiltInSound = (sound: Instrument) => {
    setLibrary((lib) => ({
      ...lib,
      instruments: [...lib.instruments, structuredClone(sound)],
    }));
    select({ type: "instrument", id: sound.id });
  };

  // --- view ---

  const selectedInstrument =
    selection.type === "instrument" ? byId.get(selection.id) : undefined;
  const selectedKit =
    selection.type === "kit"
      ? library.kits.find((k) => k.id === selection.id)
      : undefined;

  const isSelected = (type: Selection["type"], id?: string) =>
    selection.type === type &&
    (!id || ("id" in selection && selection.id === id));

  const list = (
    title: string,
    items: { id: string; name: string }[],
    type: "instrument" | "kit",
    onAdd: () => void,
    // built-in ones the song doesn't have, offered at the end
    builtIns: { id: string; name: string; add: () => void }[] = [],
  ) => (
    <section className="list">
      <header>
        <h2>{title}</h2>
        <button
          type="button"
          title={`Add to ${title.toLowerCase()}`}
          onClick={onAdd}
        >
          +
        </button>
      </header>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={isSelected(type, item.id) ? "selected" : ""}
              onClick={() => select({ type, id: item.id })}
            >
              {item.name || <span className="muted">Untitled</span>}
            </button>
          </li>
        ))}
        {builtIns.map((b) => (
          <li key={`built-in-${b.id}`}>
            <button
              type="button"
              className="built-in"
              title="A built-in sound this song doesn't have yet. Click to add it"
              onClick={b.add}
            >
              + {b.name}
              <span className="tag">built in</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div className="sounds-view">
      <aside className="sidebar">
        {list(
          "Instruments",
          tuned,
          "instrument",
          () => addInstrument("tuned"),
          offer(
            missingSounds.filter((i) => i.kind === "tuned"),
            addBuiltInSound,
          ),
        )}
        {list(
          "Percussion",
          drums,
          "instrument",
          () => addInstrument("percussion"),
          offer(
            missingSounds.filter((i) => i.kind === "percussion"),
            addBuiltInSound,
          ),
        )}
        {list(
          "Kits",
          library.kits,
          "kit",
          () => addKit(),
          offer(missingKits, addBuiltInKit),
        )}
      </aside>

      <main>
        {selectedInstrument && (
          <InstrumentEditor
            key={selectedInstrument.id}
            instrument={selectedInstrument}
            kits={library.kits}
            frequency={
              selectedInstrument.kind === "tuned"
                ? noteHz(baseNote + 12)
                : noteHz(60)
            }
            onChange={updateInstrument}
            onDelete={() => deleteInstrument(selectedInstrument)}
            onDuplicate={() =>
              addInstrument(selectedInstrument.kind, selectedInstrument)
            }
          />
        )}
        {selectedKit && (
          <KitEditor
            key={selectedKit.id}
            kit={selectedKit}
            instruments={library.instruments}
            keyLabels={kitKeys.map(keyLabel)}
            takenIds={allIds(library)}
            onChange={updateKit}
            onDelete={() => deleteKit(selectedKit)}
            onDuplicate={() => addKit(selectedKit)}
            onEditInstrument={(id) => select({ type: "instrument", id })}
          />
        )}
        {!selectedInstrument && !selectedKit && (
          <p className="muted nothing-selected">
            Pick a sound or kit on the left, or add one with +.
          </p>
        )}
      </main>

      <footer className="keys">
        {playing?.kind === "tuned" && (
          <div className="keys-row">
            <span className="muted">
              {keyLabel(homeRow[0])}–{keyLabel(homeRow.at(-1) ?? "")} play{" "}
              <strong>{playing.name}</strong>
            </span>
            <select
              aria-label="Scale"
              value={scale}
              onChange={(e) => setScale(e.target.value as ScaleName)}
            >
              {Object.keys(scales).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <select
              aria-label="Starting note"
              value={baseNote}
              onChange={(e) => setBaseNote(Number(e.target.value))}
            >
              {[24, 36, 48, 60, 72].map((n) => (
                <option key={n} value={n}>
                  from {noteName(n)}
                </option>
              ))}
            </select>
          </div>
        )}
        {playing?.kind === "percussion" && (
          <div className="keys-row">
            <span className="muted">
              {keyLabel(homeRow[0])}–{keyLabel(homeRow.at(-1) ?? "")} play{" "}
              <strong>{playing.name}</strong>
            </span>
          </div>
        )}
        {kit && (
          <div className="keys-row">
            <span className="pad-keys">
              {kit.pads.slice(0, kitKeys.length).map((p, i) => (
                <span key={p.id}>
                  <kbd>{keyLabel(kitKeys[i])}</kbd>
                  {byId.get(p.instrument)?.name ?? "?"}
                </span>
              ))}
            </span>
          </div>
        )}
        {!playing && !kit && (
          <div className="keys-row muted">
            Pick a sound to play it on the keyboard.
          </div>
        )}
      </footer>
    </div>
  );
}
