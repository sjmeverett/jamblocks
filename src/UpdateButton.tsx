import type { Update } from "@tauri-apps/plugin-updater";
import { useEffect, useState } from "react";
import { inApp } from "./platform";

type State =
  | { status: "idle" }
  | { status: "available"; update: Update }
  | { status: "installing"; progress: number | null }
  | { status: "failed"; message: string };

// checks GitHub Releases once on launch; if there's a newer version, offers
// a button that downloads it, installs it and restarts the app
export function UpdateButton() {
  const [state, setState] = useState<State>({ status: "idle" });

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
  return (
    <button
      type="button"
      className="update"
      title={update.body || `Version ${update.version} is ready`}
      onClick={async () => {
        setState({ status: "installing", progress: null });
        try {
          let total = 0;
          let done = 0;
          await update.downloadAndInstall((event) => {
            if (event.event === "Started")
              total = event.data.contentLength ?? 0;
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
      }}
    >
      ✨ Update to {update.version}
    </button>
  );
}
