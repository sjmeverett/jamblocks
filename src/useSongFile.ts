import { useCallback, useEffect, useRef, useState } from "react";
import { surpriseSong } from "./engine/fresh";
import { encodeWav, renderSong } from "./engine/render";
import { parseSong, type Song, saveSong } from "./engine/song";
import {
  ask,
  type OpenedFile,
  onFileToOpen,
  openTextFile,
  readTextFile,
  saveBinaryFile,
  saveTextFile,
  songFiles,
  tell,
  wavFiles,
} from "./platform";

// which file the song came from, and what it looked like when last opened
// or saved, so we know if there are unsaved changes. Kept with the working
// copy of the song, so it survives a restart
type FileState = { name: string; path?: string; saved: string };

const storageKey = "jamblocks.file";

const fresh = (song: Song): FileState => ({
  name: "Untitled",
  saved: JSON.stringify(song),
});

function loadFileState(song: Song): FileState {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) return JSON.parse(saved);
  } catch {}
  return fresh(song);
}

export function useSongFile(
  song: Song,
  set: {
    // a different song: starts a fresh undo history
    replace: (song: Song) => void;
    // the same song under its file's name
    rename: (song: Song) => void;
  },
  // called when a different song replaces this one
  onReplaced: (song: Song) => void,
) {
  const [file, setFile] = useState(() => loadFileState(song));
  useEffect(
    () => localStorage.setItem(storageKey, JSON.stringify(file)),
    [file],
  );

  // serialize once shortly after edits pause, updating both localStorage and
  // the dirty dot without re-serializing on every frame of a drag; flush on
  // hide/close so a pending edit is never lost
  const [dirtyState, setDirtyState] = useState(() => ({
    saved: file.saved,
    dirty: JSON.stringify(song) !== file.saved,
  }));
  const dirty = dirtyState.dirty;
  const latestSong = useRef(song);
  const pendingSave = useRef(false);
  useEffect(() => {
    latestSong.current = song;
    pendingSave.current = true;
    const timer = setTimeout(() => {
      if (!pendingSave.current) return;
      pendingSave.current = false;
      const json = JSON.stringify(song);
      saveSong(song, json);
      const nextDirty = json !== file.saved;
      setDirtyState((prev) =>
        prev.saved === file.saved && prev.dirty === nextDirty
          ? prev
          : { saved: file.saved, dirty: nextDirty },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [song, file.saved]);
  useEffect(() => {
    const flush = () => {
      if (!pendingSave.current) return;
      pendingSave.current = false;
      saveSong(latestSong.current);
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
      flush();
    };
  }, []);

  const replace = useCallback(
    (next: Song, state: FileState) => {
      set.replace(next);
      setFile(state);
      setDirtyState({ saved: state.saved, dirty: false });
      onReplaced(next);
    },
    [set, onReplaced],
  );

  const okToDiscard = useCallback(
    async () =>
      JSON.stringify(song) === file.saved ||
      ask(`Discard your unsaved changes to “${file.name}”?`, "Discard"),
    [song, file.name, file.saved],
  );

  const newSong = useCallback(async () => {
    if (!(await okToDiscard())) return;
    // a different beat and bass line every time
    const next = surpriseSong();
    replace(next, fresh(next));
  }, [okToDiscard, replace]);

  const openFrom = useCallback(
    async (read: () => Promise<OpenedFile | null>) => {
      if (!(await okToDiscard())) return;
      try {
        const opened = await read();
        if (!opened) return;
        const next = parseSong(opened.text);
        replace(next, {
          name: opened.name,
          path: opened.path,
          saved: JSON.stringify(next),
        });
      } catch (e) {
        await tell(
          `Couldn't open that file.\n\n${e instanceof Error ? e.message : e}`,
        );
      }
    },
    [okToDiscard, replace],
  );
  const open = useCallback(
    () => openFrom(() => openTextFile(songFiles)),
    [openFrom],
  );

  // songs double-clicked in Finder. openFrom changes with every edit, so it
  // goes through a ref rather than listening afresh each time
  const latestOpenFrom = useRef(openFrom);
  useEffect(() => {
    latestOpenFrom.current = openFrom;
  }, [openFrom]);
  useEffect(
    () =>
      onFileToOpen((path) => latestOpenFrom.current(() => readTextFile(path))),
    [],
  );

  // in a browser there's no file to write back to, so every save downloads
  const save = useCallback(
    async (as = false) => {
      try {
        const saved = await saveTextFile(
          JSON.stringify(song, null, 2),
          songFiles,
          file.name,
          as ? undefined : file.path,
        );
        if (!saved) return;
        // the song carries its name, so it matches the file
        const named = { ...song, name: saved.name };
        if (named.name !== song.name) set.rename(named);
        const savedJson = JSON.stringify(named);
        setFile({ ...saved, saved: savedJson });
        setDirtyState({ saved: savedJson, dirty: false });
      } catch (e) {
        await tell(`Couldn't save.\n\n${e instanceof Error ? e.message : e}`);
      }
    },
    [song, file, set],
  );

  // the whole song as it sounds, as a WAV file, named after the song
  const [exporting, setExporting] = useState(false);
  const exportWav = useCallback(async () => {
    setExporting(true);
    try {
      const audio = await renderSong(song);
      if (!audio) {
        await tell("There's nothing to export: the song has no blocks yet.");
        return;
      }
      await saveBinaryFile(encodeWav(audio), wavFiles, file.name);
    } catch (e) {
      await tell(
        `Couldn't export the song.\n\n${e instanceof Error ? e.message : e}`,
      );
    } finally {
      setExporting(false);
    }
  }, [song, file.name]);

  // ⌘N new, ⌘O open, ⌘S save, ⇧⌘S save as (Ctrl elsewhere)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const action = {
        KeyN: newSong,
        KeyO: open,
        KeyS: () => save(e.shiftKey),
      }[e.code];
      if (!action) return;
      e.preventDefault();
      void action();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [newSong, open, save]);

  return { file, dirty, newSong, open, save, exportWav, exporting };
}
