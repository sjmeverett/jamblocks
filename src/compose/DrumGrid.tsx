import { useRef } from "react";
import type { Hit } from "../engine/song";
import { useKeyLabel } from "../keyboard";

const rowHeight = 30;

type Props = {
  hits: Hit[];
  pads: { id: string; name: string; key?: string }[];
  steps: number;
  onChange: (hits: Hit[]) => void;
  audition: (pad: string) => void; // clicking a pad's name
  preview: (pad: string) => void; // painting a hit
};

export function DrumGrid({
  hits,
  pads,
  steps,
  onChange,
  audition,
  preview,
}: Props) {
  const keyLabel = useKeyLabel();
  const grid = useRef<HTMLDivElement>(null);
  // drag across cells to paint them all on, or all off, like the first one
  const paint = useRef<{
    on: boolean;
    hits: Hit[];
    seen: Set<string>;
    last: Hit;
  } | null>(null);

  const cellAt = (e: React.PointerEvent) => {
    const r = grid.current?.getBoundingClientRect();
    if (!r) return null;
    const step = Math.floor(((e.clientX - r.left) / r.width) * steps);
    const row = Math.floor((e.clientY - r.top) / rowHeight);
    const pad = pads[row];
    if (!pad || step < 0 || step >= steps) return null;
    return { step, pad: pad.id };
  };

  const apply = (cell: Hit) => {
    const p = paint.current;
    if (!p) return;
    const key = `${cell.pad}@${cell.step}`;
    if (p.seen.has(key)) return;
    p.seen.add(key);

    const has = p.hits.some((h) => h.pad === cell.pad && h.step === cell.step);
    if (p.on && !has) {
      p.hits = [...p.hits, cell];
      preview(cell.pad);
    } else if (!p.on && has) {
      p.hits = p.hits.filter(
        (h) => !(h.pad === cell.pad && h.step === cell.step),
      );
    } else {
      return;
    }
    onChange(p.hits);
  };

  return (
    <div className="roll drums">
      <div className="roll-inner">
        <div className="row-heads">
          {pads.map((p) => (
            <button
              type="button"
              key={p.id}
              tabIndex={-1}
              className="row-head"
              style={{ height: rowHeight }}
              onPointerDown={() => audition(p.id)}
            >
              <span>{p.name}</span>
              {p.key && <kbd>{keyLabel(p.key)}</kbd>}
            </button>
          ))}
        </div>

        <div
          className="grid"
          ref={grid}
          style={{ "--steps": steps } as React.CSSProperties}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            const cell = cellAt(e);
            if (!cell) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            const on = !hits.some(
              (h) => h.pad === cell.pad && h.step === cell.step,
            );
            paint.current = { on, hits, seen: new Set(), last: cell };
            apply(cell);
          }}
          onPointerMove={(e) => {
            const p = paint.current;
            const cell = p && cellAt(e);
            if (!p || !cell) return;
            // a quick drag can skip cells between pointer events: fill them in
            if (cell.pad === p.last.pad) {
              const dir = Math.sign(cell.step - p.last.step);
              for (let s = p.last.step; s !== cell.step; s += dir) {
                apply({ step: s, pad: cell.pad });
              }
            }
            apply(cell);
            p.last = cell;
          }}
          onPointerUp={() => {
            paint.current = null;
          }}
          onPointerCancel={() => {
            paint.current = null;
          }}
        >
          {pads.map((p) => (
            <div key={p.id} className="stripe" style={{ height: rowHeight }} />
          ))}
          {hits.map((h) => {
            const row = pads.findIndex((p) => p.id === h.pad);
            if (row < 0 || h.step >= steps) return null;
            return (
              <div
                key={`${h.pad}@${h.step}`}
                className="hit"
                // inset a little within its cell
                style={{
                  left: `calc(${(h.step / steps) * 100}% + 2px)`,
                  width: `calc(${100 / steps}% - 4px)`,
                  top: row * rowHeight + 3,
                  height: rowHeight - 6,
                }}
              />
            );
          })}
          <div className="playhead" />
        </div>
      </div>
    </div>
  );
}
