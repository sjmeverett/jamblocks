import { useEffect, useRef, useState } from "react";
import { sceneColor } from "../arrange/colors";
import { type Mix, mixOf, trackOut } from "../engine/mixer";
import { type Player, playNote, playPad } from "../engine/sequencer";
import {
  lengthenScene,
  mergeRepeats,
  type Note,
  nearestStep,
  newScene,
  newTrack,
  type Scene,
  type Song,
  sceneSteps,
  type Track,
  uid,
} from "../engine/song";
import { ctx, type PlayFn } from "../engine/synth";
import {
  connectToKeyboard,
  homeRow,
  maxOctave,
  minOctave,
  octaveRange,
  topRow,
  trackRowList,
  useKeyLabel,
} from "../keyboard";
import { TrackDeck } from "./TrackDeck";

// kit pads go on the home row first, then the row above
const padKeys = [...homeRow, ...topRow];

// how far one press of a mix key moves its slider
const mixStep = 2; // decibels
const swingStep = 0.1;

type Props = {
  song: Song;
  setSong: (update: (song: Song) => Song) => void;
  sceneId: string;
  setSceneId: (id: string) => void;
  player: Player;
  playing: boolean;
  recording: boolean; // keys write into the active track as well as playing
};

export function ComposeView({
  song,
  setSong,
  sceneId,
  setSceneId,
  player,
  playing,
  recording,
}: Props) {
  const keyLabel = useKeyLabel();
  const scene = song.scenes.find((s) => s.id === sceneId) ?? song.scenes[0];
  const [activeId, setActiveId] = useState(scene?.tracks[0]?.id ?? "");
  const [renaming, setRenaming] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // the active track, or the scene's first if it's in another scene
  const active =
    scene?.tracks.find((t) => t.id === activeId) ?? scene?.tracks[0];

  // --- playhead: one CSS variable, updated every frame while playing. It
  // only shows when the scene being heard is the one open here; the tab of
  // whichever scene is playing gets a marker, for when the song plays ---

  const openId = scene?.id;
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const show = (heard: string | undefined, step: number) => {
      el.style.setProperty("--step", String(heard === openId ? step : -1));
      for (const tab of el.querySelectorAll<HTMLElement>(".tab[data-scene]")) {
        tab.classList.toggle("live", tab.dataset.scene === heard);
      }
    };
    if (!playing) {
      show(undefined, -1);
      return;
    }
    let frame = requestAnimationFrame(function update() {
      const at = player.position();
      show(at?.scene, at?.step ?? -1);
      frame = requestAnimationFrame(update);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, player, openId]);

  // --- edits ---

  const updateScene = (update: (scene: Scene) => Scene) =>
    setSong((s) => ({
      ...s,
      scenes: s.scenes.map((x) => (x.id === scene.id ? update(x) : x)),
    }));

  const updateTrack = (track: Track) =>
    updateScene((s) => ({
      ...s,
      tracks: s.tracks.map((t) => (t.id === track.id ? track : t)),
    }));

  // --- recording: while the scene loops, keys also write to the nearest
  // step. Changes go through setSong's update form, so quick presses between
  // renders don't overwrite each other ---

  const editTrack = (
    sceneId: string,
    trackId: string,
    update: (track: Track) => Track,
  ) =>
    setSong((s) => ({
      ...s,
      scenes: s.scenes.map((sc) =>
        sc.id === sceneId
          ? {
              ...sc,
              tracks: sc.tracks.map((t) => (t.id === trackId ? update(t) : t)),
            }
          : sc,
      ),
    }));

  // wraps a key's sound so that, while recording, pressing it writes at the
  // nearest step, and (for notes) releasing it sets how long it lasts
  const recordable =
    (
      play: PlayFn,
      write: (step: number, steps: number) => ((held: number) => void) | void,
    ): PlayFn =>
    (out, t) => {
      const stop = play(out, t);
      const at = recording ? player.heardAt() : null;
      // only into the scene that's playing, which is the open one
      if (!at || at.scene !== scene?.id) return stop;
      // the nearest step, allowing for the track's swing
      const step = nearestStep(at.step, active?.swing ?? 0, at.steps);
      const release = write(step, at.steps);
      return (end) => {
        stop(end);
        const now = release && player.heardAt();
        if (!release || !now) return;
        const held = (now.step - at.step + at.steps) % at.steps;
        // up to the end of the scene, so a note never spans the loop point
        release(Math.min(Math.max(1, Math.round(held)), at.steps - step));
      };
    };

  // --- keyboard: plays the active track, and records into it ---

  const voice = useRef<Record<string, PlayFn>>({});
  useEffect(() => {
    const lib = song.library;
    const sceneId = scene?.id ?? "";

    // the bottom row nudges the open track's mix strip, a pair of keys for
    // each slider: the left one down, the right one up (like Z/X for octaves)
    const nudge =
      (change: (track: Track) => Track): PlayFn =>
      () => {
        if (active) updateTrack(change(active));
        return () => {};
      };
    const clamp = (v: number, lo: number, hi: number) =>
      Math.min(hi, Math.max(lo, v));
    const mixKey = (band: keyof Mix, by: number, lo: number, hi: number) =>
      nudge((t) => {
        const mix = mixOf(t);
        return { ...t, mix: { ...mix, [band]: clamp(mix[band] + by, lo, hi) } };
      });
    const swingKey = (by: number) =>
      nudge((t) => ({
        ...t,
        swing: clamp(Math.round(((t.swing ?? 0) + by) * 100) / 100, 0, 1),
      }));
    const mixKeys: Record<string, PlayFn> = active
      ? {
          KeyC: mixKey("low", -mixStep, -12, 12),
          KeyV: mixKey("low", mixStep, -12, 12),
          KeyB: mixKey("mid", -mixStep, -12, 12),
          KeyN: mixKey("mid", mixStep, -12, 12),
          KeyM: mixKey("high", -mixStep, -12, 12),
          Comma: mixKey("high", mixStep, -12, 12),
          Period: swingKey(-swingStep),
          Slash: swingKey(swingStep),
          BracketLeft: mixKey("gain", -mixStep, -24, 6),
          BracketRight: mixKey("gain", mixStep, -24, 6),
        }
      : {};
    if (active?.type === "instrument") {
      // the same notes the piano roll shows, so the keys match its rows
      const octave =
        (by: number): PlayFn =>
        () => {
          const next = active.octave + by;
          if (next >= minOctave && next <= maxOctave) {
            updateTrack({ ...active, octave: next });
          }
          return () => {};
        };
      voice.current = {
        ...Object.fromEntries(
          trackRowList(song.key, active.octave).flatMap(
            ({ row, note, code }) =>
              code
                ? [
                    [
                      code,
                      recordable(
                        (_out, t) =>
                          playNote(
                            lib,
                            active.instrument,
                            note,
                            t,
                            trackOut(active),
                          ),
                        (step) => {
                          const same = (n: Note) =>
                            n.step === step && n.row === row;
                          editTrack(sceneId, active.id, (tr) =>
                            tr.type !== "instrument" || tr.notes.some(same)
                              ? tr
                              : {
                                  ...tr,
                                  notes: [
                                    ...tr.notes,
                                    { step, row, length: 1 },
                                  ],
                                },
                          );
                          return (length) =>
                            editTrack(sceneId, active.id, (tr) =>
                              tr.type !== "instrument"
                                ? tr
                                : {
                                    ...tr,
                                    notes: tr.notes.map((n) =>
                                      same(n) ? { ...n, length } : n,
                                    ),
                                  },
                            );
                        },
                      ),
                    ],
                  ]
                : [],
          ),
        ),
        KeyZ: octave(-1),
        KeyX: octave(1),
        ...mixKeys,
      };
    } else if (active?.type === "kit") {
      const pads = lib.kits.find((k) => k.id === active.kit)?.pads ?? [];
      voice.current = {
        ...mixKeys,
        ...Object.fromEntries(
          pads.slice(0, padKeys.length).map((p, i) => [
            padKeys[i],
            recordable(
              (_out, t) => playPad(lib, active.kit, p.id, t, trackOut(active)),
              (step) =>
                editTrack(sceneId, active.id, (tr) =>
                  tr.type !== "kit" ||
                  tr.hits.some((h) => h.step === step && h.pad === p.id)
                    ? tr
                    : { ...tr, hits: [...tr.hits, { step, pad: p.id }] },
                ),
            ),
          ]),
        ),
      };
    } else {
      voice.current = {};
    }
  });

  useEffect(() => connectToKeyboard(() => voice.current), []);

  const addTrack = (type: Track["type"]) => {
    const sound =
      type === "kit"
        ? song.library.kits[0]
        : song.library.instruments.find((i) => i.kind === "tuned");
    if (!sound) return;
    const track = newTrack(type, sound.id);
    updateScene((s) => ({ ...s, tracks: [...s.tracks, track] }));
    setActiveId(track.id);
  };

  const addScene = (from?: Scene) => {
    const fresh: Scene = from
      ? {
          ...structuredClone(from),
          id: uid("scene"),
          name: `${from.name} copy`,
          tracks: from.tracks.map((t) => ({
            ...structuredClone(t),
            id: uid("track"),
          })),
        }
      : newScene(`Scene ${song.scenes.length + 1}`);
    setSong((s) => {
      const at = s.scenes.findIndex((x) => x.id === scene?.id);
      return { ...s, scenes: s.scenes.toSpliced(at + 1, 0, fresh) };
    });
    setSceneId(fresh.id);
  };

  // no question: Undo brings it back, with its place in the song
  const deleteScene = () => {
    if (song.scenes.length < 2) return;
    const index = song.scenes.indexOf(scene);
    const rest = song.scenes.filter((s) => s.id !== scene.id);
    setSong((s) => ({
      ...s,
      scenes: s.scenes.filter((x) => x.id !== scene.id),
      // the blocks either side of a removed one may now be the same scene
      arrangement: mergeRepeats(
        s.arrangement.filter((e) => e.scene !== scene.id),
      ),
    }));
    setSceneId(rest[Math.max(0, index - 1)].id);
  };

  if (!scene) {
    return (
      <div className="compose empty">
        <button type="button" onClick={() => addScene()}>
          + New scene
        </button>
      </div>
    );
  }

  const steps = sceneSteps(scene);

  // where the kick plays: the first pad of the scene's first playing kit,
  // which is the kick in all the starter kits
  const kick = (() => {
    for (const t of scene.tracks) {
      if (t.type !== "kit" || t.muted) continue;
      const pad = song.library.kits.find((k) => k.id === t.kit)?.pads[0]?.id;
      if (pad) return t.hits.filter((h) => h.pad === pad).map((h) => h.step);
    }
    return [];
  })();

  return (
    <div
      className={["compose", playing && "playing", recording && "recording"]
        .filter(Boolean)
        .join(" ")}
      ref={root}
    >
      <nav className="scenes">
        <div className="tabs" role="tablist">
          {song.scenes.map((s) =>
            s.id === scene.id && renaming ? (
              <input
                key={s.id}
                className="tab"
                aria-label="Scene name"
                // biome-ignore lint/a11y/noAutofocus: appears in answer to a double-click
                autoFocus
                defaultValue={s.name}
                onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  const name = e.target.value.trim() || s.name;
                  updateScene((x) => ({ ...x, name }));
                  setRenaming(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") setRenaming(false);
                }}
              />
            ) : (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={s.id === scene.id}
                className={s.id === scene.id ? "tab selected" : "tab"}
                data-scene={s.id}
                style={
                  {
                    "--scene": sceneColor(song.scenes.indexOf(s)),
                  } as React.CSSProperties
                }
                title="Double-click to rename"
                onClick={() => setSceneId(s.id)}
                onDoubleClick={() => setRenaming(true)}
              >
                {s.name}
              </button>
            ),
          )}
          <button
            type="button"
            className="tab add"
            title="New scene"
            onClick={() => addScene()}
          >
            +
          </button>
        </div>

        <div className="scene-tools">
          <span className="muted">Length</span>
          <button
            type="button"
            disabled={scene.bars <= 1}
            onClick={() => updateScene((s) => ({ ...s, bars: s.bars - 1 }))}
          >
            −
          </button>
          <span className="bars">
            {scene.bars} bar{scene.bars === 1 ? "" : "s"}
          </span>
          <button
            type="button"
            disabled={scene.bars >= 16}
            onClick={() => updateScene((s) => lengthenScene(s, s.bars + 1))}
          >
            +
          </button>
          <button type="button" onClick={() => addScene(scene)}>
            Duplicate
          </button>
          <button
            type="button"
            className="danger"
            disabled={song.scenes.length < 2}
            onClick={deleteScene}
          >
            Delete
          </button>
        </div>
      </nav>

      <div className="tracks">
        {scene.tracks.map((track) => (
          <TrackDeck
            key={track.id}
            playing={playing}
            track={track}
            library={song.library}
            steps={steps}
            active={track.id === active?.id}
            songKey={song.key}
            padKeys={padKeys}
            kick={kick}
            onActivate={() => setActiveId(track.id)}
            onChange={updateTrack}
            onRemove={() =>
              updateScene((s) => ({
                ...s,
                tracks: s.tracks.filter((t) => t.id !== track.id),
              }))
            }
            // through the track's own channel, so its mix is heard
            playNote={(instrument, note) =>
              // a short blip, released straight away
              playNote(
                song.library,
                instrument,
                note,
                undefined,
                trackOut(track),
              )(ctx.currentTime + 0.25)
            }
            playPad={(kit, pad) =>
              playPad(song.library, kit, pad, undefined, trackOut(track))
            }
          />
        ))}

        {scene.tracks.length === 0 && (
          <p className="empty muted">
            This scene is empty. Add a kit or an instrument.
          </p>
        )}

        <div className="add-tracks">
          <button
            type="button"
            onClick={() => addTrack("kit")}
            disabled={!song.library.kits.length}
          >
            + Kit
          </button>
          <button type="button" onClick={() => addTrack("instrument")}>
            + Instrument
          </button>
        </div>
      </div>

      <footer className="keys">
        {recording && (
          <div className="keys-row recording-note">
            ● Recording into the outlined track. Play along: notes land on the
            nearest step of the grid. Press Rec again to stop recording.
          </div>
        )}
        <div className="keys-row">
          {active?.type === "instrument" && (
            <>
              <span className="muted">Keys</span>
              <span>
                <kbd>{keyLabel("KeyA")}</kbd>–<kbd>{keyLabel("KeyJ")}</kbd> play
                the bottom seven rows, <kbd>{keyLabel("KeyQ")}</kbd>–
                <kbd>{keyLabel("KeyU")}</kbd> the top seven:{" "}
                <strong>{octaveRange(song.key, active.octave)}</strong>
              </span>
              <span className="muted">
                <kbd>{keyLabel("KeyZ")}</kbd>/<kbd>{keyLabel("KeyX")}</kbd> move
                octaves
              </span>
              <MixKeys />
            </>
          )}
          {active?.type === "kit" && (
            <>
              <span className="muted">Keys</span>
              <span>
                <kbd>{keyLabel("KeyA")}</kbd>–<kbd>{keyLabel("Semicolon")}</kbd>{" "}
                then <kbd>{keyLabel("KeyQ")}</kbd>–<kbd>{keyLabel("KeyP")}</kbd>{" "}
                play the pads
              </span>
              <MixKeys />
            </>
          )}
          {!active && (
            <span className="muted">
              Add a track to play it from the keyboard.
            </span>
          )}
          <span className="spacer" />
          <span className="muted">
            Click the grid to add notes · drag to lengthen or move · click a
            note to remove it
          </span>
        </div>
      </footer>
    </div>
  );
}

// the mix keys, for the footer: each pair turns a slider down and up
function MixKeys() {
  const keyLabel = useKeyLabel();
  const pair = (down: string, up: string, what: string) => (
    <span>
      <kbd>{keyLabel(down)}</kbd>/<kbd>{keyLabel(up)}</kbd> {what}
    </span>
  );
  return (
    <span className="muted mix-keys">
      {pair("KeyC", "KeyV", "low")}
      {pair("KeyB", "KeyN", "mid")}
      {pair("KeyM", "Comma", "high")}
      {pair("Period", "Slash", "swing")}
      {pair("BracketLeft", "BracketRight", "gain")}
    </span>
  );
}
