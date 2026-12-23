import type { Library } from "../engine/library";
import type { SongKey } from "../engine/music";
import type { Track } from "../engine/song";
import { keyboardNotes, maxOctave, minOctave, octaveRange } from "../keyboard";
import { ask } from "../platform";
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
  onActivate,
  onChange,
  onRemove,
  playNote,
  playPad,
}: Props) {
  const kit =
    track.type === "kit"
      ? library.kits.find((k) => k.id === track.kit)
      : undefined;
  const instrument =
    track.type === "instrument"
      ? library.instruments.find((i) => i.id === track.instrument)
      : undefined;
  const name = (kit ?? instrument)?.name;

  const pads =
    kit?.pads.map((p, i) => ({
      id: p.id,
      name: library.instruments.find((x) => x.id === p.instrument)?.name ?? "?",
      key: padKeys[i],
    })) ?? [];

  // the rows the piano roll shows, and the notes that fall outside them
  const rows =
    track.type === "instrument" ? keyboardNotes(songKey, track.octave) : [];
  const shown = new Set(rows.map((r) => r.note));
  const hidden =
    track.type === "instrument"
      ? track.notes.filter((n) => !shown.has(n.note)).length
      : 0;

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
                ? // pads belong to a kit, so a different kit starts empty
                  { ...track, kit: e.target.value, hits: [] }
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
              title="Down an octave (Z)"
              disabled={track.octave <= minOctave}
              onClick={() => onChange({ ...track, octave: track.octave - 1 })}
            >
              ‹
            </button>
            <span title="The notes shown, and played by the A and Q rows">
              {octaveRange(songKey, track.octave)}
            </span>
            <button
              type="button"
              title="Up an octave (X)"
              disabled={track.octave >= maxOctave}
              onClick={() => onChange({ ...track, octave: track.octave + 1 })}
            >
              ›
            </button>
          </span>
        )}
        {hidden > 0 && (
          <span
            className="hidden-notes"
            title="Notes outside the key or these octaves still play, but aren't shown. Move the octaves to find them."
          >
            {hidden} hidden
          </span>
        )}

        {!active && (
          <Overview
            track={track}
            steps={steps}
            padIds={pads.map((p) => p.id)}
          />
        )}
        {active && <span className="spacer" />}

        <button
          type="button"
          className="remove"
          title="Remove track"
          onClick={async (e) => {
            e.stopPropagation();
            const count =
              track.type === "kit" ? track.hits.length : track.notes.length;
            if (
              !count ||
              (await ask(
                `Remove the ${name ?? "missing"} track and its ${count} notes?`,
                "Remove",
              ))
            ) {
              onRemove();
            }
          }}
        >
          ✕
        </button>
        <svg className="chevron" viewBox="0 0 12 12" aria-hidden>
          <path d={active ? "M2 4l4 4 4-4" : "M4 2l4 4-4 4"} />
        </svg>
      </header>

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
          const ns = track.notes.map((n) => n.note);
          const lo = Math.min(...ns);
          const span = Math.max(Math.max(...ns) - lo, 1);
          return track.notes.map((n) => ({
            step: n.step,
            length: n.length,
            y: 1 - (n.note - lo) / span,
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
