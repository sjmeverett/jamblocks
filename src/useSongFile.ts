import { useCallback, useEffect, useMemo, useState } from "react";
import { surpriseSong } from "./engine/fresh";
import { encodeWav, renderSong } from "./engine/render";
import { parseSong, type Song } from "./engine/song";
import {
  ask,
  openTextFile,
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

  const dirty = useMemo(
    () => JSON.stringify(song) !== file.saved,
    [song, file],
  );

  const replace = useCallback(
    (next: Song, state: FileState) => {
      set.replace(next);
      setFile(state);
      onReplaced(next);
    },
    [set, onReplaced],
  );

  const okToDiscard = useCallback(
    async () =>
      !dirty ||
      ask(`Discard your unsaved changes to “${file.name}”?`, "Discard"),
    [dirty, file.name],
  );

  const newSong = useCallback(async () => {
    if (!(await okToDiscard())) return;
    // a different beat and bass line every time
    const next = surpriseSong();
    replace(next, fresh(next));
  }, [okToDiscard, replace]);

  const open = useCallback(async () => {
    if (!(await okToDiscard())) return;
    try {
      const opened = await openTextFile(songFiles);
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
  }, [okToDiscard, replace]);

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
        setFile({ ...saved, saved: JSON.stringify(named) });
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
