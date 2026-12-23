import { useEffect, useRef, useState } from "react";
import { inApp } from "./platform";
import type { useSongFile } from "./useSongFile";

type MenuProps = ReturnType<typeof useSongFile>;

const mod = navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl+";

export function FileMenu({ file, dirty, newSong, open, save }: MenuProps) {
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

  const item = (label: string, keys: string, action: () => unknown) => (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        setShown(false);
        void action();
      }}
    >
      {label}
      <kbd>{keys}</kbd>
    </button>
  );

  return (
    <div className="file" ref={root}>
      <button
        type="button"
        className="file-button"
        aria-haspopup="menu"
        aria-expanded={shown}
        title={file.path ?? "Not saved to a file yet"}
        onClick={() => setShown((s) => !s)}
      >
        <span className="song-name">{file.name}</span>
        {dirty && (
          <span className="dirty" title="Unsaved changes">
            ●
          </span>
        )}
        <span className="muted">▾</span>
      </button>
      {shown && (
        <div className="menu" role="menu">
          {item("New song", `${mod}N`, newSong)}
          {item("Open…", `${mod}O`, open)}
          {item(inApp ? "Save" : "Save a copy", `${mod}S`, () => save())}
          {inApp && item("Save as…", `⇧${mod}S`, () => save(true))}
        </div>
      )}
    </div>
  );
}
