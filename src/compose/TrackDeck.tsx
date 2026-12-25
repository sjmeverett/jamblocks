import { useState } from "react";
import { surpriseBass } from "../engine/bass";
import { surpriseBeat } from "../engine/groove";
import type { Library } from "../engine/library";
import { type Mix, mixOf } from "../engine/mixer";
import type { SongKey } from "../engine/music";
import { stepsPerBar, switchKit, type Track } from "../engine/song";
import {
  maxOctave,
  minOctave,
  octaveRange,
  trackRowList,
  useKeyLabel,
} from "../keyboard";
import { DrumGrid } from "./DrumGrid";
import { PianoRoll } from "./PianoRoll";

type Props = {
  track: Track;
  library: Library;
  steps: number;
  active: boolean;
  playing: boolean;
  songKey: SongKey;
  padKeys: string[]; // keyboard codes for a kit's pads, in order
  kick: number[]; // the steps the scene's kick plays on, for bass to follow
  onActivate: () => void;
  onChange: (track: Track) => void;
  onRemove: () => void;
  playNote: (instrument: string, note: number) => void;
  playPad: (kit: string, pad: string) => void;
};

export function TrackDeck({
  track,
  library,
  steps,
  active,
  playing,
  songKey,
  padKeys,
  kick,
  onActivate,
  onChange,
  onRemove,
  playNote,
  playPad,
}: Props) {
  const keyLabel = useKeyLabel();
  const kit =
    track.type === "kit"
      ? library.kits.find((k) => k.id === track.kit)
      : undefined;
  const instrument =
    track.type === "instrument"
      ? library.instruments.find((i) => i.id === track.instrument)
      : undefined;
  const name = (kit ?? instrument)?.name;

  // the last surprise, so its style can be shown while it's untouched, and
  // the next one can be a different style. Untouched means the very same
  // list of notes: any edit makes a new one
  const [surprise, setSurprise] = useState<{
    style: string;
    items: unknown[];
  }>();
  const surprised =
    surprise?.items === (track.type === "kit" ? track.hits : track.notes);

  const count = track.type === "kit" ? track.hits.length : track.notes.length;

  // no questions: Undo brings it back
  const clear = () =>
    onChange(
      track.type === "kit" ? { ...track, hits: [] } : { ...track, notes: [] },
    );

  const bars = Math.max(1, Math.round(steps / stepsPerBar));
  const canSurprise = track.type === "instrument" || !!kit?.pads.length;

  const roll = () => {
    const avoid = surprise?.style;
    if (track.type === "kit") {
      if (!kit) return;
      const { style, hits } = surpriseBeat(kit, bars, { avoid });
      setSurprise({ style, items: hits });
      onChange({ ...track, hits });
    } else {
      const { style, notes } = surpriseBass(songKey, bars, { kick, avoid });
      setSurprise({ style, items: notes });
      onChange({ ...track, notes });
    }
  };

  const pads =
    kit?.pads.map((p, i) => ({
      id: p.id,
      name: library.instruments.find((x) => x.id === p.instrument)?.name ?? "?",
      key: padKeys[i],
    })) ?? [];

  // the rows the piano roll shows: what each plays, and its key
  const rows =
    track.type === "instrument" ? trackRowList(songKey, track.octave) : [];

  const options =
    track.type === "kit"
      ? library.kits
      : library.instruments.filter((i) => i.kind === "tuned");

  return (
    <section
      className={[
        "deck",
        track.type,
        active && "active",
        track.muted && "muted",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a big click target; keyboard users activate the deck by focusing its sound picker */}
      <header onClick={onActivate}>
        <button
          type="button"
          className={track.muted ? "toggle on" : "toggle"}
          title={track.muted ? "Unmute" : "Mute"}
          onClick={(e) => {
            e.stopPropagation();
            onChange({ ...track, muted: !track.muted });
          }}
        >
          <SpeakerIcon muted={track.muted} />
        </button>
        <button
          type="button"
          className={track.solo ? "toggle solo on" : "toggle solo"}
          title={track.solo ? "Unsolo" : "Solo"}
          onClick={(e) => {
            e.stopPropagation();
            onChange({ ...track, solo: !track.solo });
          }}
        >
          S
        </button>

        <span className="kind">{track.type === "kit" ? "Kit" : "Inst"}</span>
        <select
          aria-label="Sound"
          value={track.type === "kit" ? track.kit : track.instrument}
          onClick={(e) => e.stopPropagation()}
          onFocus={onActivate}
          onChange={(e) =>
            onChange(
              track.type === "kit"
                ? // the beat stays on its lanes, played by the new kit
                  switchKit(track, library, e.target.value)
                : { ...track, instrument: e.target.value },
            )
          }
        >
          {!name && <option value="">Missing sound</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>

        {track.type === "instrument" && (
          // biome-ignore lint/a11y/noStaticElementInteractions: only stops clicks reaching the header
          // biome-ignore lint/a11y/useKeyWithClickEvents: only stops clicks reaching the header
          <span className="octaves" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              title={`Down an octave (${keyLabel("KeyZ")})`}
              disabled={track.octave <= minOctave}
              onClick={() => onChange({ ...track, octave: track.octave - 1 })}
            >
              ‹
            </button>
            <span title="What the rows play. The notes stay on their rows">
              {octaveRange(songKey, track.octave)}
            </span>
            <button
              type="button"
              title={`Up an octave (${keyLabel("KeyX")})`}
              disabled={track.octave >= maxOctave}
              onClick={() => onChange({ ...track, octave: track.octave + 1 })}
            >
              ›
            </button>
          </span>
        )}

        {!active && (
          <Overview
            track={track}
            steps={steps}
            padIds={pads.map((p) => p.id)}
          />
        )}
        {active && canSurprise && (
          <span className="surprise">
            <button
              type="button"
              className="dice"
              title={
                track.type === "kit"
                  ? "Make up a new beat"
                  : "Make up a new bass line"
              }
              onClick={(e) => {
                e.stopPropagation();
                roll();
              }}
            >
              🎲 Surprise me
            </button>
          </span>
        )}
        {active && (
          <button
            type="button"
            className="clear"
            title="Clear the whole track"
            disabled={!count}
            onClick={(e) => {
              e.stopPropagation();
              clear();
            }}
          >
            Clear
          </button>
        )}
        {active && surprised && (
          <span className="surprise-style">{surprise.style}</span>
        )}
        {active && <span className="spacer" />}

        <button
          type="button"
          className="remove"
          title="Remove track"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          ✕
        </button>
        <svg className="chevron" viewBox="0 0 12 12" aria-hidden>
          <path d={active ? "M2 4l4 4 4-4" : "M4 2l4 4-4 4"} />
        </svg>
      </header>

      {active && <MixStrip track={track} onChange={onChange} />}

      {active && track.type === "instrument" && (
        <PianoRoll
          notes={track.notes}
          steps={steps}
          rows={rows}
          songKey={songKey}
          onChange={(notes) => onChange({ ...track, notes })}
          audition={(note) => playNote(track.instrument, note)}
          // while the scene plays, new notes are heard when the playhead
          // reaches them rather than on click
          preview={(note) => {
            if (!playing) playNote(track.instrument, note);
          }}
        />
      )}
      {active && track.type === "kit" && (
        <DrumGrid
          hits={track.hits}
          pads={pads}
          steps={steps}
          onChange={(hits) => onChange({ ...track, hits })}
          audition={(pad) => playPad(track.kit, pad)}
          preview={(pad) => {
            if (!playing) playPad(track.kit, pad);
          }}
        />
      )}
      {active && track.type === "kit" && pads.length === 0 && (
        <p className="empty muted">
          This kit has no pads yet. Add some in Sounds.
        </p>
      )}
    </section>
  );
}

// the open track's feel and sound: swing, then its channel on the mixer.
// Double-click a slider to put it back to the middle
function MixStrip({
  track,
  onChange,
}: {
  track: Track;
  onChange: (track: Track) => void;
}) {
  const mix = mixOf(track);
  const setMix = (patch: Partial<Mix>) =>
    onChange({ ...track, mix: { ...mix, ...patch } });

  const slider = (
    label: string,
    title: string,
    value: number,
    min: number,
    max: number,
    reset: number,
    show: (v: number) => string,
    set: (v: number) => void,
  ) => (
    <label className="mix-control" title={title}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
        onDoubleClick={() => set(reset)}
      />
      <span className="amount">{show(value)}</span>
    </label>
  );

  const keyLabel = useKeyLabel();
  const keys = (down: string, up: string) =>
    `${keyLabel(down)} and ${keyLabel(up)}`;
  const db = (v: number) => (v > 0 ? `+${v}` : `${v}`);

  return (
    <div className="mix-strip">
      {slider(
        "Swing",
        `Plays every other sixteenth a little late, for a shuffle (${keys("Period", "Slash")})`,
        Math.round((track.swing ?? 0) * 100),
        0,
        100,
        0,
        (v) => `${v}%`,
        (v) => onChange({ ...track, swing: v / 100 }),
      )}
      <span className="mix-gap" />
      {slider(
        "Gain",
        `How loud this track is, in decibels (${keys("BracketLeft", "BracketRight")})`,
        mix.gain,
        -24,
        6,
        0,
        db,
        (gain) => setMix({ gain }),
      )}
      {slider(
        "Low",
        `Bass: the boom and thump, under 200 Hz (${keys("KeyC", "KeyV")})`,
        mix.low,
        -12,
        12,
        0,
        db,
        (low) => setMix({ low }),
      )}
      {slider(
        "Mid",
        `The middle, around 1 kHz (${keys("KeyB", "KeyN")})`,
        mix.mid,
        -12,
        12,
        0,
        db,
        (mid) => setMix({ mid }),
      )}
      {slider(
        "High",
        `Treble: the fizz and sparkle, over 3 kHz (${keys("KeyM", "Comma")})`,
        mix.high,
        -12,
        12,
        0,
        db,
        (high) => setMix({ high }),
      )}
    </div>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
      <path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor" stroke="none" />
      {muted ? (
        <path d="M11 6l4 4M15 6l-4 4" />
      ) : (
        <path d="M11 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6 6 0 0 1 0 9" />
      )}
    </svg>
  );
}

// a tiny picture of the pattern, for collapsed decks
function Overview({
  track,
  steps,
  padIds,
}: {
  track: Track;
  steps: number;
  padIds: string[];
}) {
  const marks =
    track.type === "instrument"
      ? (() => {
          const rows = track.notes.map((n) => n.row);
          const lo = Math.min(...rows);
          const span = Math.max(Math.max(...rows) - lo, 1);
          return track.notes.map((n) => ({
            step: n.step,
            length: n.length,
            y: 1 - (n.row - lo) / span,
          }));
        })()
      : track.hits.map((h) => ({
          step: h.step,
          length: 1,
          y:
            Math.max(padIds.indexOf(h.pad), 0) / Math.max(padIds.length - 1, 1),
        }));

  return (
    <div
      className="overview"
      style={{ "--steps": steps } as React.CSSProperties}
    >
      {marks
        .filter((m) => m.step < steps)
        .map((m, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: a static picture
            key={i}
            style={{
              left: `${(m.step / steps) * 100}%`,
              width: `${(Math.min(m.length, steps - m.step) / steps) * 100}%`,
              top: `calc(${m.y} * (100% - 4px))`,
            }}
          />
        ))}
      <div className="playhead" />
    </div>
  );
}
