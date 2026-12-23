import { ctx, resume } from "./engine/synth";

// true inside the desktop app, false in a browser
export const inApp = "__TAURI_INTERNALS__" in window;

// The desktop app's webview lets audio start without a key press, but
// doesn't reliably start it from one, so start it straight away and restart
// it whenever it stops. Browsers start it on the first key press or click
export function keepAudioRunning() {
  if (!inApp) return;
  resume();
  ctx.addEventListener("statechange", resume);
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
    const { invoke } = await import("@tauri-apps/api/core");
    const text = await invoke<string>("read_text_file", { path });
    return { name: baseName(path), path, text };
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
