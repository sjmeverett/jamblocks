import { useRef } from "react";
import { isRoot, noteName, type SongKey } from "../engine/music";
import type { Note } from "../engine/song";
import { keyLabel } from "../keyboard";

const rowHeight = 22;

type Props = {
  notes: Note[];
  steps: number;
  // the notes that get a row, low to high, with the key that plays each
  rows: { note: number; code: string }[];
  songKey: SongKey;
  onChange: (notes: Note[]) => void;
  audition: (note: number) => void; // clicking a row's name
  preview: (note: number) => void; // placing or moving a note
};

type Drag = {
  mode: "create" | "resize" | "move";
  index: number;
  base: Note[]; // the notes as they were when the drag began
  from: { step: number; row: number };
  moved: boolean;
};

export function PianoRoll({
  notes,
  steps,
  rows: ascending,
  songKey,
  onChange,
  audition,
  preview,
}: Props) {
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const lastLength = useRef(1); // new notes copy the last length you drew

  // highest at the top
  const rows = ascending.toReversed();
  const rowOf = new Map(rows.map((r, i) => [r.note, i]));

  const cellAt = (e: React.PointerEvent) => {
    const r = grid.current?.getBoundingClientRect();
    if (!r) return { step: 0, row: 0 };
    const step = Math.floor(((e.clientX - r.left) / r.width) * steps);
    const row = Math.floor((e.clientY - r.top) / rowHeight);
    return {
      step: Math.min(Math.max(step, 0), steps - 1),
      row: Math.min(Math.max(row, 0), rows.length - 1),
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const from = cellAt(e);
    const target = (e.target as HTMLElement).closest<HTMLElement>(
      "[data-index]",
    );

    if (target) {
      const index = Number(target.dataset.index);
      const resize = (e.target as HTMLElement).classList.contains("resize");
      drag.current = {
        mode: resize ? "resize" : "move",
        index,
        base: notes,
        from,
        moved: false,
      };
      if (!resize) preview(notes[index].note);
      return;
    }

    const note = rows[from.row].note;
    const base = [
      ...notes,
      { step: from.step, length: lastLength.current, note },
    ];
    drag.current = {
      mode: "create",
      index: notes.length,
      base,
      from,
      moved: false,
    };
    onChange(base);
    preview(note);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = cellAt(e);
    const orig = d.base[d.index];
    let next: Note;

    if (d.mode === "move") {
      // up and down move by steps of the scale, so notes stay in key
      const row = (rowOf.get(orig.note) ?? 0) + at.row - d.from.row;
      next = {
        ...orig,
        step: Math.min(
          Math.max(orig.step + at.step - d.from.step, 0),
          steps - 1,
        ),
        note: rows[Math.min(Math.max(row, 0), rows.length - 1)].note,
      };
    } else {
      next = { ...orig, length: Math.max(1, at.step - orig.step + 1) };
    }

    const current = notes[d.index];
    if (
      current &&
      current.step === next.step &&
      current.note === next.note &&
      current.length === next.length
    ) {
      return;
    }
    if (d.mode === "move" && current && next.note !== current.note) {
      preview(next.note);
    }
    d.moved = true;
    onChange(d.base.with(d.index, next));
  };

  const onPointerUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    // a click on a note, without dragging it, removes it
    if (d.mode === "move" && !d.moved) {
      onChange(d.base.filter((_, i) => i !== d.index));
      return;
    }
    if (d.mode !== "move") lastLength.current = notes[d.index]?.length ?? 1;
  };

  return (
    <div className="roll">
      <div className="roll-inner" style={{ height: rows.length * rowHeight }}>
        <div className="row-heads">
          {rows.map(({ note, code }) => (
            <button
              type="button"
              key={note}
              tabIndex={-1}
              className="row-head"
              style={{ height: rowHeight }}
              onPointerDown={() => audition(note)}
            >
              <span className={isRoot(note, songKey) ? "root" : undefined}>
                {noteName(note)}
              </span>
              {code && <kbd>{keyLabel(code)}</kbd>}
            </button>
          ))}
        </div>

        <div
          className="grid"
          ref={grid}
          style={{ "--steps": steps } as React.CSSProperties}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {rows.map(({ note }) => (
            <div
              key={note}
              className={isRoot(note, songKey) ? "stripe root" : "stripe"}
              style={{ height: rowHeight }}
            />
          ))}
          {notes.map((n, i) => {
            const row = rowOf.get(n.note);
            // notes outside the key or these octaves still play; the deck
            // header says how many are hidden
            if (row === undefined || n.step >= steps) return null;
            return (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: notes have no ids; index is how drags address them
                key={i}
                data-index={i}
                className="note"
                title={noteName(n.note)}
                style={{
                  left: `${(n.step / steps) * 100}%`,
                  width: `${(Math.min(n.length, steps - n.step) / steps) * 100}%`,
                  top: row * rowHeight,
                  height: rowHeight,
                }}
              >
                <span className="resize" />
              </div>
            );
          })}
          <div className="playhead" />
        </div>
      </div>
    </div>
  );
}
