import {
  type Instrument,
  type Kit,
  type KitPad,
  makeId,
} from "../engine/library";
import { noteHz } from "../engine/synth";
import { PlayButton, Slider } from "./controls";

type Props = {
  kit: Kit;
  instruments: Instrument[];
  keyLabels: string[]; // what each pad position is played with
  onChange: (kit: Kit) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onEditInstrument: (id: string) => void;
  takenIds: string[];
};

export function KitEditor({
  kit,
  instruments,
  keyLabels,
  onChange,
  onDelete,
  onDuplicate,
  onEditInstrument,
  takenIds,
}: Props) {
  const drums = instruments.filter((i) => i.kind === "percussion");
  const byId = new Map(instruments.map((i) => [i.id, i]));
  const setPads = (pads: KitPad[]) => onChange({ ...kit, pads });

  const addPad = () => {
    const used = new Set(kit.pads.map((p) => p.instrument));
    const instrument = (drums.find((d) => !used.has(d.id)) ?? drums[0])?.id;
    if (!instrument) return;
    setPads([
      ...kit.pads,
      { id: makeId(`${kit.id}-pad`, takenIds), instrument, gain: 1 },
    ]);
  };

  return (
    <div className="editor">
      <header className="editor-header">
        <div className="title-row">
          <input
            className="name"
            aria-label="Kit name"
            value={kit.name}
            onChange={(e) => onChange({ ...kit, name: e.target.value })}
          />
        </div>
        <div className="meta">
          <span className="tag">Kit</span>
          <span className="muted">
            {kit.pads.length} pad{kit.pads.length === 1 ? "" : "s"}
          </span>
          <code className="muted">id: {kit.id}</code>
          <span className="spacer" />
          <button type="button" onClick={onDuplicate}>
            Duplicate
          </button>
          <button type="button" className="danger" onClick={onDelete}>
            Delete
          </button>
        </div>
      </header>

      <ol className="pads">
        {kit.pads.map((pad, i) => {
          const sound = byId.get(pad.instrument);
          const update = (patch: Partial<KitPad>) =>
            setPads(
              kit.pads.map((p) => (p.id === pad.id ? { ...p, ...patch } : p)),
            );

          return (
            <li key={pad.id} className="pad">
              <kbd title="Keyboard key">{keyLabels[i] ?? "—"}</kbd>
              {sound ? (
                <PlayButton
                  sound={sound}
                  frequency={noteHz(60)}
                  gain={pad.gain}
                />
              ) : (
                <span className="play missing" title="Missing instrument">
                  !
                </span>
              )}
              <select
                aria-label="Sound"
                value={pad.instrument}
                onChange={(e) => update({ instrument: e.target.value })}
              >
                {!sound && (
                  <option value={pad.instrument}>
                    Missing: {pad.instrument}
                  </option>
                )}
                {drums.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <Slider
                label="Gain"
                value={pad.gain}
                min={0}
                max={2}
                step={0.01}
                onChange={(gain) => update({ gain })}
              />
              <div className="buttons">
                <button
                  type="button"
                  disabled={!sound}
                  onClick={() => onEditInstrument(pad.instrument)}
                >
                  Edit sound
                </button>
                <button
                  type="button"
                  title="Move up"
                  disabled={i === 0}
                  onClick={() => {
                    const next = [...kit.pads];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    setPads(next);
                  }}
                >
                  ↑
                </button>
                <button
                  type="button"
                  title="Move down"
                  disabled={i === kit.pads.length - 1}
                  onClick={() => {
                    const next = [...kit.pads];
                    [next[i + 1], next[i]] = [next[i], next[i + 1]];
                    setPads(next);
                  }}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="danger"
                  title="Remove pad"
                  onClick={() =>
                    setPads(kit.pads.filter((p) => p.id !== pad.id))
                  }
                >
                  ✕
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      {kit.pads.length > keyLabels.length && (
        <p className="muted">
          Only the first {keyLabels.length} pads have keys.
        </p>
      )}

      <div className="add-layer">
        <button type="button" onClick={addPad} disabled={drums.length === 0}>
          + Pad
        </button>
        {drums.length === 0 && (
          <span className="muted">Add a percussion instrument first.</span>
        )}
      </div>
    </div>
  );
}
