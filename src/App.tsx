import { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";
import "./arrange/arrange.css";
import "./compose/compose.css";
import { ArrangeView } from "./arrange/ArrangeView";
import { ComposeView } from "./compose/ComposeView";
import { applyEffects, effectsOf } from "./engine/effects";
import { surpriseSong } from "./engine/fresh";
import type { Library } from "./engine/library";
import { noteNames, type ScaleName, scaleLabel, scales } from "./engine/music";
import { createPlayer, type PlayMode } from "./engine/sequencer";
import { loadSong, type Song, saveSong } from "./engine/song";
import { FileMenu } from "./FileMenu";
import { useKeyboardLayout } from "./keyboard";
import { OutputMenu } from "./OutputMenu";
import { SoundsView } from "./sounds/SoundsView";
import { UpdateButton } from "./UpdateButton";
import { useHistory } from "./useHistory";
import { useSongFile } from "./useSongFile";

type View = "compose" | "arrange" | "sounds";

const viewNames: Record<View, string> = {
  compose: "Compose",
  arrange: "Arrange",
  sounds: "Sounds",
};

function App() {
  // keys write into the open track while the scene loops (Compose only)
  const [recording, setRecording] = useState(false);
  // a whole recording take undoes in one go
  // a first run starts with a made-up beat and bass line
  const history = useHistory<Song>(() => loadSong(surpriseSong), recording);
  const { value: song, set: setSong, undo, redo } = history;
  const [view, setView] = useState<View>("compose");
  const [sceneId, setSceneId] = useState(() => song.scenes[0]?.id ?? "");
  const [playing, setPlaying] = useState(false);
  // Compose loops the open scene; Arrange plays the song. Sounds keeps
  // whichever you came from, so you can tweak sounds while either plays
  const [playMode, setPlayMode] = useState<PlayMode>("scene");

  useEffect(() => saveSong(song), [song]);
  // the song's echo and sidechain, following its tempo
  useEffect(() => applyEffects(effectsOf(song), song.bpm), [song]);

  const scene = song.scenes.find((s) => s.id === sceneId) ?? song.scenes[0];

  // the player loops whichever scene is open, and hears edits as you make
  // them, including sound edits over in the Sounds view
  const [player] = useState(() => createPlayer({ song, scene }));
  useEffect(
    () => player.update({ song, scene, metronome: recording }),
    [player, song, scene, recording],
  );
  useEffect(() => () => player.stop(), [player]);
  useEffect(
    () =>
      player.onEnd(() => {
        setPlaying(false);
        setRecording(false);
      }),
    [player],
  );

  const toggle = useCallback(() => {
    if (player.playing()) player.stop();
    else player.start(playMode);
    setPlaying(player.playing());
    setRecording(false);
  }, [player, playMode]);

  // starts the scene looping if it isn't already, and records into it
  const toggleRecording = () => {
    if (recording) return setRecording(false);
    if (!player.playing() || player.mode() !== "scene") {
      player.stop();
      player.start("scene");
      setPlaying(true);
    }
    setRecording(true);
  };

  // opening a file or starting a new song: stop, and show its first scene
  const onReplaced = useCallback(
    (next: Song) => {
      player.stop();
      setPlaying(false);
      setRecording(false);
      setSceneId(next.scenes[0]?.id ?? "");
    },
    [player],
  );
  const { reset, setQuietly } = history;
  const songFileSet = useMemo(
    () => ({ replace: reset, rename: setQuietly }),
    [reset, setQuietly],
  );
  const songFile = useSongFile(song, songFileSet, onReplaced);

  // ⌘Z undo, ⇧⌘Z or ⌘Y redo (Ctrl elsewhere). In a text box they're left
  // to the box, which has its own undo. Z and Y go by what's printed on the
  // keys, as they swap places on a German keyboard
  const layout = useKeyboardLayout();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const [z, y] = layout === "qwertz" ? ["KeyY", "KeyZ"] : ["KeyZ", "KeyY"];
      const action =
        e.code === z
          ? e.shiftKey
            ? redo
            : undo
          : e.code === y
            ? redo
            : undefined;
      if (!action) return;
      if ((e.target as HTMLElement)?.closest?.("input, textarea")) return;
      e.preventDefault();
      action();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [undo, redo, layout]);

  const show = (next: View) => {
    setView(next);
    if (next !== "compose") setRecording(false);
    if (next === "compose") setPlayMode("scene");
    if (next === "arrange") setPlayMode("song");
  };

  // a dropdown lets go once you've picked from it, so the keys go back to
  // playing notes rather than changing the choice
  useEffect(() => {
    const letGo = (e: Event) => {
      if (e.target instanceof HTMLSelectElement) e.target.blur();
    };
    addEventListener("change", letGo, true);
    return () => removeEventListener("change", letGo, true);
  }, []);

  // space plays and stops, unless you're typing or on a control
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      if (
        (e.target as HTMLElement)?.closest?.("input, textarea, select, button")
      ) {
        return;
      }
      e.preventDefault();
      toggle();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [toggle]);

  const setLibrary = (update: (library: Library) => Library) =>
    setSong((s) => ({ ...s, library: update(s.library) }));

  const tracksUsing = (id: string) =>
    song.scenes
      .flatMap((s) => s.tracks)
      .filter((t) => (t.type === "kit" ? t.kit : t.instrument) === id).length;

  return (
    <div className="app">
      <header className="topbar">
        <h1>jamblocks</h1>
        <FileMenu {...songFile} />
        <nav className="views">
          {(Object.keys(viewNames) as View[]).map((v) => (
            <button
              key={v}
              type="button"
              className={view === v ? "selected" : ""}
              onClick={() => show(v)}
            >
              {viewNames[v]}
            </button>
          ))}
        </nav>
        <div className="undo">
          <button
            type="button"
            className="undo-button"
            title="Undo (⌘Z)"
            aria-label="Undo"
            disabled={!history.canUndo}
            onClick={undo}
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="undo-button"
            title="Redo (⇧⌘Z)"
            aria-label="Redo"
            disabled={!history.canRedo}
            onClick={redo}
          >
            <UndoIcon redo />
          </button>
        </div>
        <span className="spacer" />
        <UpdateButton />
        {view === "compose" && (
          <button
            type="button"
            className={recording ? "record on" : "record"}
            title="Record into the open track while the scene loops"
            onClick={toggleRecording}
          >
            ● Rec
          </button>
        )}
        <button
          type="button"
          className={playing ? "transport playing" : "transport"}
          title="Play / stop (space)"
          onClick={toggle}
        >
          {playing
            ? "■ Stop"
            : playMode === "song"
              ? "▶ Play song"
              : "▶ Play scene"}
        </button>
        <label className="bpm">
          <input
            type="number"
            min={40}
            max={240}
            value={song.bpm}
            onChange={(e) => {
              const bpm = Number(e.target.value);
              if (bpm >= 20 && bpm <= 300) setSong((s) => ({ ...s, bpm }));
            }}
          />
          <span className="muted">bpm</span>
        </label>
        <OutputMenu
          song={song}
          setEffects={(effects) => setSong((s) => ({ ...s, effects }))}
        />
        <div className="song-key" title="Song key">
          <select
            aria-label="Key root"
            value={song.key.root}
            onChange={(e) => {
              const root = Number(e.target.value);
              // notes stay on their rows, which now play the new key
              setSong((s) => ({ ...s, key: { ...s.key, root } }));
            }}
          >
            {noteNames.map((name, i) => (
              <option key={name} value={i}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Key scale"
            value={song.key.scale}
            onChange={(e) => {
              const scale = e.target.value as ScaleName;
              setSong((s) => ({ ...s, key: { ...s.key, scale } }));
            }}
          >
            {(Object.keys(scales) as ScaleName[]).map((s) => (
              <option key={s} value={s}>
                {scaleLabel(s)}
              </option>
            ))}
          </select>
        </div>
      </header>

      {view === "arrange" && (
        <ArrangeView
          song={song}
          setSong={setSong}
          player={player}
          playing={playing}
          openScene={(id) => {
            setSceneId(id);
            show("compose");
          }}
        />
      )}
      {view === "compose" && (
        <ComposeView
          recording={recording}
          song={song}
          setSong={setSong}
          sceneId={sceneId}
          setSceneId={setSceneId}
          player={player}
          playing={playing}
        />
      )}
      {view === "sounds" && (
        <SoundsView
          library={song.library}
          setLibrary={setLibrary}
          tracksUsing={tracksUsing}
        />
      )}
    </div>
  );
}

function UndoIcon({ redo = false }: { redo?: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden
      style={redo ? { transform: "scaleX(-1)" } : undefined}
    >
      <path d="M5 3L2 6l3 3M2 6h7.5a4 4 0 0 1 0 8H7" />
    </svg>
  );
}

export default App;
