import { checkAudio } from "./engine/synth";

// true inside the desktop app, false in a browser
export const inApp = "__TAURI_INTERNALS__" in window;

// The desktop app's webview lets audio start without a key press, but
// doesn't reliably start it from one, and can lose it after sitting idle.
// So in the app, audio starts straight away and gets checked every couple of
// seconds, and fixed if it's stuck (see checkAudio). Everywhere, every key
// press and click checks it too, so the first note after a long break plays.
// (Browsers only start audio on a key press or click, so there's no point
// checking on a timer before then)
export function keepAudioRunning() {
  addEventListener("pointerdown", checkAudio, true);
  addEventListener("keydown", checkAudio, true);
  if (!inApp) return;
  checkAudio();
  setInterval(checkAudio, 2000);
}

// asks a yes/no question. The desktop app's webview has no window.confirm
// (it quietly answers no), so there it shows a native dialog instead
export async function ask(message: string, ok = "OK"): Promise<boolean> {
  if (!inApp) return window.confirm(message);
  const { confirm } = await import("@tauri-apps/plugin-dialog");
  return confirm(message, {
    title: "jamblocks",
    kind: "warning",
    okLabel: ok,
    cancelLabel: "Cancel",
  });
}

// tells the user something, like an error. window.alert is silent in the
// desktop app too
export async function tell(message: string) {
  if (!inApp) return window.alert(message);
  const { message: show } = await import("@tauri-apps/plugin-dialog");
  await show(message, { title: "jamblocks", kind: "error" });
}

// --- files ---
//
// In the app: native open and save dialogs, and Save writes back to the same
// path. In a browser: a file picker to open, and saving downloads a copy

export type FileFilter = { name: string; extensions: string[] };

export const songFiles: FileFilter = {
  name: "jamblocks song",
  extensions: ["jamblocks"],
};

// a file's name without its folder or extension
const baseName = (path: string) =>
  path
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.[^.]+$/, "") ?? path;

export type OpenedFile = { name: string; path?: string; text: string };

// reads a file at a known path (in the app only)
export async function readTextFile(path: string): Promise<OpenedFile> {
  const { invoke } = await import("@tauri-apps/api/core");
  const text = await invoke<string>("read_text_file", { path });
  return { name: baseName(path), path, text };
}

// calls back with the path of each file the system asks the app to open, like
// a song double-clicked in Finder, including one that launched the app.
// Files that arrive while the last is still being dealt with wait their turn
// (only the newest is kept). Returns a function to stop
export function onFileToOpen(open: (path: string) => Promise<void>) {
  if (!inApp) return () => {};
  let stopped = false;
  let busy = false;
  let unlisten: (() => void) | undefined;

  const check = async () => {
    if (busy || stopped) return;
    busy = true;
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      while (!stopped) {
        const path = await invoke<string | null>("take_file_to_open");
        if (!path) break;
        await open(path);
      }
    } finally {
      busy = false;
    }
  };

  void (async () => {
    const { listen } = await import("@tauri-apps/api/event");
    if (stopped) return;
    unlisten = await listen("file-to-open", check);
    if (stopped) return unlisten();
    // one may have arrived before we were listening
    await check();
  })();

  return () => {
    stopped = true;
    unlisten?.();
  };
}

export async function openTextFile(
  filter: FileFilter,
): Promise<OpenedFile | null> {
  if (inApp) {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({
      filters: [{ ...filter, extensions: [...filter.extensions, "json"] }],
      multiple: false,
      directory: false,
    });
    if (typeof path !== "string") return null;
    return readTextFile(path);
  }

  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = [...filter.extensions, "json"].map((e) => `.${e}`).join(",");
    input.addEventListener("change", async () => {
      const file = input.files?.[0];
      resolve(
        file ? { name: baseName(file.name), text: await file.text() } : null,
      );
    });
    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}

export type SavedFile = { name: string; path?: string };

// writes to `path` if given (Save); otherwise asks where (Save As)
export async function saveTextFile(
  text: string,
  filter: FileFilter,
  suggestedName: string,
  path?: string,
): Promise<SavedFile | null> {
  const extension = filter.extensions[0];

  if (inApp) {
    let target = path;
    if (!target) {
      const { save } = await import("@tauri-apps/plugin-dialog");
      target =
        (await save({
          defaultPath: `${suggestedName}.${extension}`,
          filters: [filter],
        })) ?? undefined;
      if (!target) return null;
      if (!target.endsWith(`.${extension}`)) target += `.${extension}`;
    }
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("write_text_file", { path: target, contents: text });
    return { name: baseName(target), path: target };
  }

  const url = URL.createObjectURL(
    new Blob([text], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${suggestedName}.${extension}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { name: suggestedName };
}

export const wavFiles: FileFilter = { name: "WAV audio", extensions: ["wav"] };

// asks where to save, then writes the bytes there (in the app); downloads
// them in a browser. Null if the save was cancelled
export async function saveBinaryFile(
  bytes: Uint8Array,
  filter: FileFilter,
  suggestedName: string,
): Promise<SavedFile | null> {
  const extension = filter.extensions[0];

  if (inApp) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    let target = await save({
      defaultPath: `${suggestedName}.${extension}`,
      filters: [filter],
    });
    if (!target) return null;
    if (!target.endsWith(`.${extension}`)) target += `.${extension}`;
    const { invoke } = await import("@tauri-apps/api/core");
    // the bytes go as they are, not as JSON; the path rides in a header,
    // which only carries plain text, so it's encoded
    await invoke("write_binary_file", bytes, {
      headers: { path: encodeURIComponent(target) },
    });
    return { name: baseName(target), path: target };
  }

  const url = URL.createObjectURL(
    new Blob([bytes as BlobPart], { type: `audio/${extension}` }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = `${suggestedName}.${extension}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { name: suggestedName };
}
