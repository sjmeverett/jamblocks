import type { Update } from "@tauri-apps/plugin-updater";
import { useEffect, useRef, useState } from "react";
import { inApp } from "./platform";

type State =
  | { status: "idle" }
  | { status: "available"; update: Update }
  | { status: "installing"; progress: number | null }
  | { status: "failed"; message: string };

// what releases without notes of their own say (see release.yml): nothing
// worth showing as "what's new"
const placeholder = "Download the .dmg below";

// checks GitHub Releases once on launch; if there's a newer version, offers
// a button that shows what's new, then downloads it, installs it and
// restarts the app
export function UpdateButton() {
  const [state, setState] = useState<State>({ status: "idle" });
  const [shown, setShown] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // close when clicking elsewhere or pressing escape
  useEffect(() => {
    if (!shown) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setShown(false);
    };
    const onEscape = (e: KeyboardEvent) =>
      e.key === "Escape" && setShown(false);
    addEventListener("pointerdown", away);
    addEventListener("keydown", onEscape);
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("keydown", onEscape);
    };
  }, [shown]);

  useEffect(() => {
    if (!inApp) return;
    let cancelled = false;
    import("@tauri-apps/plugin-updater")
      .then(({ check }) => check())
      .then((update) => {
        if (update && !cancelled) setState({ status: "available", update });
      })
      // offline, or no release yet: just carry on with this version
      .catch((e) => console.warn("Couldn't check for updates", e));
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.status === "idle") return null;

  if (state.status === "failed") {
    return (
      <span className="update failed" title={state.message}>
        Update failed
      </span>
    );
  }

  if (state.status === "installing") {
    return (
      <span className="update">
        Updating
        {state.progress !== null && ` ${Math.round(state.progress * 100)}%`}…
      </span>
    );
  }

  const { update } = state;
  const notes = update.body?.trim();
  const hasNotes = !!notes && !notes.startsWith(placeholder);

  const install = async () => {
    setShown(false);
    setState({ status: "installing", progress: null });
    try {
      let total = 0;
      let done = 0;
      await update.downloadAndInstall((event) => {
        if (event.event === "Started") total = event.data.contentLength ?? 0;
        if (event.event === "Progress" && total) {
          done += event.data.chunkLength;
          setState({ status: "installing", progress: done / total });
        }
      });
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (e) {
      setState({ status: "failed", message: String(e) });
    }
  };

  return (
    <div className="update-wrap" ref={root}>
      <button
        type="button"
        className="update"
        aria-haspopup="dialog"
        aria-expanded={shown}
        onClick={() => setShown((s) => !s)}
      >
        ✨ Update to {update.version}
      </button>
      {shown && (
        <div className="update-panel" role="dialog" aria-label="What's new">
          <h3>What's new in {update.version}</h3>
          {hasNotes ? (
            <p className="notes">{notes}</p>
          ) : (
            <p className="muted">A new version of jamblocks is ready.</p>
          )}
          <div className="buttons">
            <button type="button" onClick={() => setShown(false)}>
              Later
            </button>
            <button type="button" className="primary" onClick={install}>
              Update now
            </button>
          </div>
          <p className="muted small">
            jamblocks restarts to finish. Save your song first.
          </p>
        </div>
      )}
    </div>
  );
}
