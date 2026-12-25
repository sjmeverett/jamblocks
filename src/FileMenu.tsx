import { useEffect, useRef, useState } from "react";
import {
  type ColorScheme,
  loadColorScheme,
  saveColorScheme,
} from "./appearance";
import { setKeyboardLayout, useKeyboardLayout } from "./keyboard";
import { inApp } from "./platform";
import type { useSongFile } from "./useSongFile";

type MenuProps = ReturnType<typeof useSongFile>;

const mod = navigator.platform.startsWith("Mac") ? "⌘" : "Ctrl+";

const schemeNames: Record<ColorScheme, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

export function FileMenu({
  file,
  dirty,
  newSong,
  open,
  save,
  exportWav,
  exporting,
}: MenuProps) {
  const [shown, setShown] = useState(false);
  const [scheme, setScheme] = useState(loadColorScheme);
  const german = useKeyboardLayout() === "qwertz";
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

  const item = (
    label: string,
    keys: string,
    action: () => unknown,
    disabled = false,
  ) => (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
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
          {item(
            exporting ? "Exporting…" : "Export WAV…",
            "",
            exportWav,
            exporting,
          )}
          <hr />
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={german}
            title="Names the keys as they're printed on a German keyboard"
            onClick={() => {
              setShown(false);
              setKeyboardLayout(german ? "qwerty" : "qwertz");
            }}
          >
            German keyboard (QWERTZ)
            <kbd>{german && "✓"}</kbd>
          </button>
          {/* stays open when you pick one, so you can try them */}
          {/* biome-ignore lint/a11y/useSemanticElements: a fieldset isn't allowed in a menu */}
          <div className="schemes" role="group" aria-label="Appearance">
            <span>Appearance</span>
            <div className="views">
              {(Object.keys(schemeNames) as ColorScheme[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="menuitemradio"
                  aria-checked={scheme === s}
                  className={scheme === s ? "selected" : ""}
                  onClick={() => {
                    setScheme(s);
                    saveColorScheme(s);
                  }}
                >
                  {schemeNames[s]}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
