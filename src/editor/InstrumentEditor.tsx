import {
  type Instrument,
  type Kit,
  newNoiseLayer,
  newOscillatorLayer,
} from "../engine/library";
import type { SynthLayer } from "../engine/synth";
import { PlayButton } from "./controls";
import { LayerEditor } from "./LayerEditor";

type Props = {
  instrument: Instrument;
  kits: Kit[]; // to show where a drum is used
  frequency: number;
  onChange: (instrument: Instrument) => void;
  onDelete: () => void;
  onDuplicate: () => void;
};

export function InstrumentEditor({
  instrument,
  kits,
  frequency,
  onChange,
  onDelete,
  onDuplicate,
}: Props) {
  const { layers, kind } = instrument;
  const setLayers = (layers: SynthLayer[]) =>
    onChange({ ...instrument, layers });

  const usedIn = kits.filter((k) =>
    k.pads.some((p) => p.instrument === instrument.id),
  );

  return (
    <div className="editor">
      <header className="editor-header">
        <div className="title-row">
          <input
            className="name"
            aria-label="Instrument name"
            value={instrument.name}
            onChange={(e) => onChange({ ...instrument, name: e.target.value })}
          />
          <PlayButton sound={instrument} frequency={frequency} label="▶ Play" />
        </div>

        <div className="meta">
          <span className="tag">
            {kind === "tuned" ? "Tuned" : "Percussion"}
          </span>
          <label>
            <input
              type="checkbox"
              checked={instrument.oneShot}
              onChange={(e) =>
                onChange({ ...instrument, oneShot: e.target.checked })
              }
            />
            One-shot <span className="muted">(ignores key release)</span>
          </label>
          <code className="muted">id: {instrument.id}</code>
          {usedIn.length > 0 && (
            <span className="muted">
              In kits: {usedIn.map((k) => k.name).join(", ")}
            </span>
          )}
          <span className="spacer" />
          <button type="button" onClick={onDuplicate}>
            Duplicate
          </button>
          <button type="button" className="danger" onClick={onDelete}>
            Delete
          </button>
        </div>
      </header>

      {layers.map((layer, i) => (
        <LayerEditor
          // biome-ignore lint/suspicious/noArrayIndexKey: layers have no ids, and the editor keeps no state of its own
          key={i}
          layer={layer}
          index={i}
          count={layers.length}
          kind={kind}
          oneShot={instrument.oneShot}
          frequency={frequency}
          onChange={(l) =>
            setLayers(layers.map((old, j) => (j === i ? l : old)))
          }
          onRemove={() => setLayers(layers.filter((_, j) => j !== i))}
          onDuplicate={() =>
            setLayers(layers.toSpliced(i + 1, 0, structuredClone(layer)))
          }
          onMove={(by) => {
            const next = [...layers];
            [next[i], next[i + by]] = [next[i + by], next[i]];
            setLayers(next);
          }}
        />
      ))}

      <div className="add-layer">
        <button
          type="button"
          onClick={() => setLayers([...layers, newOscillatorLayer(kind)])}
        >
          + Oscillator layer
        </button>
        <button
          type="button"
          onClick={() => setLayers([...layers, newNoiseLayer()])}
        >
          + Noise layer
        </button>
      </div>
    </div>
  );
}
