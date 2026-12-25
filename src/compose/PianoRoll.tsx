import { useRef } from "react";
import { isRoot, noteName, type SongKey } from "../engine/music";
import type { Note } from "../engine/song";
import { useKeyLabel } from "../keyboard";

const rowHeight = 22;

type Props = {
  notes: Note[];
  steps: number;
  // the track's rows, low to high: the note each plays and its key
  rows: { row: number; note: number; code?: string }[];
  songKey: SongKey;
  onChange: (notes: Note[]) => void;
  audition: (note: number) => void; // clicking a row's name
  preview: (note: number) => void; // placing or moving a note
};

type Drag = {
  mode: "create" | "resize" | "move";
  index: number;
  base: Note[]; // the notes as they were when the drag began
  from: { step: number; line: number };
  moved: boolean;
};

export function PianoRoll({
  notes,
  steps,
  rows,
  songKey,
  onChange,
  audition,
  preview,
}: Props) {
  const keyLabel = useKeyLabel();
  const grid = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const lastLength = useRef(1); // new notes copy the last length you drew

  // drawn highest first: a row's line on screen counts down from the top
  const top = rows.length - 1;
  const lineOf = (row: number) => top - row;
  const clampRow = (row: number) => Math.min(Math.max(row, 0), top);
  const pitch = (row: number) => rows[clampRow(row)].note;

  const cellAt = (e: React.PointerEvent) => {
    const r = grid.current?.getBoundingClientRect();
    if (!r) return { step: 0, line: 0 };
    const step = Math.floor(((e.clientX - r.left) / r.width) * steps);
    const line = Math.floor((e.clientY - r.top) / rowHeight);
    return {
      step: Math.min(Math.max(step, 0), steps - 1),
      line: Math.min(Math.max(line, 0), top),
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
      if (!resize) preview(pitch(notes[index].row));
      return;
    }

    const row = lineOf(from.line);
    const base = [
      ...notes,
      { step: from.step, length: lastLength.current, row },
    ];
    drag.current = {
      mode: "create",
      index: notes.length,
      base,
      from,
      moved: false,
    };
    onChange(base);
    preview(pitch(row));
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const at = cellAt(e);
    const orig = d.base[d.index];
    let next: Note;

    if (d.mode === "move") {
      // dragging down the screen means a lower row
      next = {
        ...orig,
        step: Math.min(
          Math.max(orig.step + at.step - d.from.step, 0),
          steps - 1,
        ),
        row: clampRow(orig.row - (at.line - d.from.line)),
      };
    } else {
      next = { ...orig, length: Math.max(1, at.step - orig.step + 1) };
    }

    const current = notes[d.index];
    if (
      current &&
      current.step === next.step &&
      current.row === next.row &&
      current.length === next.length
    ) {
      return;
    }
    if (d.mode === "move" && current && next.row !== current.row) {
      preview(pitch(next.row));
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

  const highestFirst = rows.toReversed();

  return (
    <div className="roll">
      <div className="roll-inner" style={{ height: rows.length * rowHeight }}>
        <div className="row-heads">
          {highestFirst.map(({ row, note, code }) => (
            <button
              type="button"
              key={row}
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
          {highestFirst.map(({ row, note }) => (
            <div
              key={row}
              className={isRoot(note, songKey) ? "stripe root" : "stripe"}
              style={{ height: rowHeight }}
            />
          ))}
          {notes.map((n, i) =>
            n.step < steps ? (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: notes have no ids; index is how drags address them
                key={i}
                data-index={i}
                className="note"
                title={noteName(pitch(n.row))}
                style={{
                  left: `${(n.step / steps) * 100}%`,
                  width: `${(Math.min(n.length, steps - n.step) / steps) * 100}%`,
                  top: lineOf(clampRow(n.row)) * rowHeight,
                  height: rowHeight,
                }}
              >
                <span className="resize" />
              </div>
            ) : null,
          )}
          <div className="playhead" />
        </div>
      </div>
    </div>
  );
}
