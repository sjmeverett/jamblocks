import { useEffect, useRef, useState } from "react";
import { encodeWav, renderSong } from "../engine/render";
import type { Player } from "../engine/sequencer";
import {
  type ArrangementEntry,
  mergeRepeats,
  type Song,
  stepSeconds,
  stepsPerBar,
  timeline,
  uid,
} from "../engine/song";
import { saveBinaryFile, tell, wavFiles } from "../platform";
import { sceneColor } from "./colors";

type Props = {
  song: Song;
  setSong: (update: (song: Song) => Song) => void;
  player: Player;
  playing: boolean;
  openScene: (id: string) => void; // edit it in Compose
};

// what's being dragged: a block already in the song, or a scene to add
type Dragging = { block: string } | { scene: string };

const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, "0")}`;

export function ArrangeView({
  song,
  setSong,
  player,
  playing,
  openScene,
}: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [barWidth, setBarWidth] = useState(96);
  const [dragging, setDragging] = useState<Dragging | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const { blocks, length } = timeline(song);
  const bars = Math.ceil(length / stepsPerBar);
  const selected = song.arrangement.find((e) => e.id === selectedId);
  const colorOf = (sceneId: string) =>
    sceneColor(song.scenes.findIndex((s) => s.id === sceneId));

  // --- song playhead: a CSS variable, updated every frame ---

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (!playing) {
      el.classList.remove("song-live");
      return;
    }
    let frame = requestAnimationFrame(function update() {
      const at = player.position();
      const songStep = at && player.mode() === "song" ? at.songStep : -1;
      el.style.setProperty("--song-step", String(songStep));
      el.classList.toggle("song-live", songStep >= 0);
      frame = requestAnimationFrame(update);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, player]);

  // --- export: the whole song, as it sounds, to a file ---

  const [exporting, setExporting] = useState(false);
  const exportSong = async () => {
    setExporting(true);
    try {
      const audio = await renderSong(song);
      if (audio) await saveBinaryFile(encodeWav(audio), wavFiles, song.name);
    } catch (e) {
      await tell(
        `Couldn't export the song.\n\n${e instanceof Error ? e.message : e}`,
      );
    } finally {
      setExporting(false);
    }
  };

  // --- edits ---

  // every edit ends with neighbouring copies of a scene merged into one
  // block, so two blocks side by side look and act just like one repeated.
  // `keep` is the block that should stay selected if it's merged
  const setArrangement = (
    update: (arrangement: ArrangementEntry[]) => ArrangementEntry[],
    keep = selectedId,
  ) =>
    setSong((s) => ({
      ...s,
      arrangement: mergeRepeats(update(s.arrangement), keep),
    }));

  const updateEntry = (id: string, patch: Partial<ArrangementEntry>) =>
    setArrangement((a) => a.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  const insert = (scene: string, at = song.arrangement.length) => {
    const entry = { id: uid("block"), scene, repeats: 1 };
    setArrangement((a) => a.toSpliced(at, 0, entry), entry.id);
    setSelectedId(entry.id);
  };

  const move = (id: string, to: number) =>
    setArrangement((a) => {
      const from = a.findIndex((e) => e.id === id);
      if (from < 0) return a;
      const entry = a[from];
      const without = a.toSpliced(from, 1);
      // `to` counts positions in the list before the block was taken out
      return without.toSpliced(to > from ? to - 1 : to, 0, entry);
    }, id);

  const remove = (id: string) => {
    setArrangement((a) => a.filter((e) => e.id !== id));
    setSelectedId(null);
  };

  // --- drag and drop: where would it land? ---

  const dropIndex = (e: React.DragEvent, index: number) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX < r.left + r.width / 2 ? index : index + 1;
  };

  const drop = () => {
    if (dragging && dropAt !== null) {
      if ("block" in dragging) move(dragging.block, dropAt);
      else insert(dragging.scene, dropAt);
    }
    setDragging(null);
    setDropAt(null);
  };

  return (
    <div
      className="arrange"
      ref={root}
      style={{ "--bar": `${barWidth}px` } as React.CSSProperties}
    >
      <header className="arrange-header">
        <h2>Song</h2>
        <span className="muted">
          {bars} bar{bars === 1 ? "" : "s"} ·{" "}
          {formatTime(length * stepSeconds(song.bpm))}
        </span>
        <button
          type="button"
          className="export"
          disabled={exporting || !length}
          title="Save the whole song as a WAV file"
          onClick={exportSong}
        >
          {exporting ? "Exporting…" : "Export WAV"}
        </button>
        <span className="spacer" />
        <span className="muted">Zoom</span>
        <button
          type="button"
          disabled={barWidth <= 16}
          onClick={() => setBarWidth((w) => w / 1.5)}
        >
          −
        </button>
        <button
          type="button"
          disabled={barWidth >= 160}
          onClick={() => setBarWidth((w) => w * 1.5)}
        >
          +
        </button>
      </header>

      <section className="palette">
        <span className="muted">Scenes</span>
        {song.scenes.map((s) => (
          <button
            key={s.id}
            type="button"
            className="chip"
            draggable
            style={{ "--scene": colorOf(s.id) } as React.CSSProperties}
            title="Click to add to the end, or drag into place"
            onClick={() => insert(s.id)}
            onDragStart={() => setDragging({ scene: s.id })}
            onDragEnd={() => {
              setDragging(null);
              setDropAt(null);
            }}
          >
            + {s.name}
            <span className="muted">
              {s.bars} bar{s.bars === 1 ? "" : "s"}
            </span>
          </button>
        ))}
      </section>

      <div className="timeline-scroll">
        <div className="timeline">
          <div className="ruler">
            {Array.from({ length: Math.max(bars, 1) }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: bar numbers
              <span key={i}>{i + 1}</span>
            ))}
          </div>

          {/* biome-ignore lint/a11y/noStaticElementInteractions: a drop target for drags */}
          <div
            className="blocks"
            onDragOver={(e) => {
              // past the last block: drop at the end
              if (e.target === e.currentTarget && dragging) {
                e.preventDefault();
                setDropAt(song.arrangement.length);
              }
            }}
            onDrop={drop}
          >
            {blocks.map(({ entry, scene, length: steps }, i) => (
              <button
                key={entry.id}
                type="button"
                draggable
                className={[
                  "block",
                  entry.id === selectedId && "selected",
                  dropAt === i && "drop-before",
                  dropAt === i + 1 && i === blocks.length - 1 && "drop-after",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={
                  {
                    "--scene": colorOf(scene.id),
                    width: `calc(${steps / stepsPerBar} * var(--bar))`,
                    // a faint line where each repeat starts
                    "--repeat": `calc(${scene.bars} * var(--bar))`,
                  } as React.CSSProperties
                }
                title={`${scene.name} × ${entry.repeats}. Double-click to edit the scene`}
                onClick={() => setSelectedId(entry.id)}
                onDoubleClick={() => openScene(scene.id)}
                onDragStart={() => {
                  setDragging({ block: entry.id });
                  setSelectedId(entry.id);
                }}
                onDragEnd={() => {
                  setDragging(null);
                  setDropAt(null);
                }}
                onDragOver={(e) => {
                  if (!dragging) return;
                  e.preventDefault();
                  setDropAt(dropIndex(e, i));
                }}
                onDrop={(e) => {
                  e.stopPropagation();
                  drop();
                }}
              >
                <span className="name">{scene.name}</span>
                {entry.repeats > 1 && (
                  <span className="repeats">×{entry.repeats}</span>
                )}
              </button>
            ))}
            {blocks.length === 0 && (
              <span className="empty muted">
                Click or drag a scene above to start the song.
              </span>
            )}
          </div>

          <div className="song-playhead" />
        </div>
      </div>

      {selected ? (
        <section className="block-details">
          <select
            aria-label="Scene"
            value={selected.scene}
            onChange={(e) =>
              updateEntry(selected.id, { scene: e.target.value })
            }
          >
            {song.scenes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <span className="muted">Repeats</span>
          <button
            type="button"
            disabled={selected.repeats <= 1}
            onClick={() =>
              updateEntry(selected.id, { repeats: selected.repeats - 1 })
            }
          >
            −
          </button>
          <span className="count">×{selected.repeats}</span>
          <button
            type="button"
            disabled={selected.repeats >= 64}
            onClick={() =>
              updateEntry(selected.id, { repeats: selected.repeats + 1 })
            }
          >
            +
          </button>
          <span className="spacer" />
          <button
            type="button"
            title="Move earlier"
            disabled={song.arrangement[0]?.id === selected.id}
            onClick={() =>
              move(
                selected.id,
                song.arrangement.findIndex((e) => e.id === selected.id) - 1,
              )
            }
          >
            ←
          </button>
          <button
            type="button"
            title="Move later"
            disabled={song.arrangement.at(-1)?.id === selected.id}
            onClick={() =>
              move(
                selected.id,
                song.arrangement.findIndex((e) => e.id === selected.id) + 2,
              )
            }
          >
            →
          </button>
          <button
            type="button"
            onClick={() =>
              insert(
                selected.scene,
                song.arrangement.findIndex((e) => e.id === selected.id) + 1,
              )
            }
          >
            Duplicate
          </button>
          <button type="button" onClick={() => openScene(selected.scene)}>
            Edit scene
          </button>
          <button
            type="button"
            className="danger"
            onClick={() => remove(selected.id)}
          >
            Remove
          </button>
        </section>
      ) : (
        <p className="block-details muted">
          Select a block to change its repeats, or double-click it to edit the
          scene. Drag blocks to reorder them.
        </p>
      )}
    </div>
  );
}
