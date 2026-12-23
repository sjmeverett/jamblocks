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
