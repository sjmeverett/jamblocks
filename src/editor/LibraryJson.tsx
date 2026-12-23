import { useState } from "react";
import { type Library, parseLibrary } from "../engine/library";
import { ask } from "../platform";

type Props = {
  library: Library;
  onReplace: (library: Library) => void;
  onReset: () => void;
};

// the whole library as one chunk of JSON: what a song file will embed
export function LibraryJson({ library, onReplace, onReset }: Props) {
  const json = JSON.stringify(library, null, 2);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const apply = (text: string) => {
    try {
      onReplace(parseLibrary(text));
      setDraft(null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([json], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "jamblocks-library.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="editor json">
      <header className="editor-header">
        <h2>Library JSON</h2>
        <div className="meta">
          <span className="muted">
            {library.instruments.length} instruments · {library.kits.length}{" "}
            kits · {(json.length / 1024).toFixed(1)} KB
          </span>
          <span className="spacer" />
          <button type="button" onClick={download}>
            Download
          </button>
          <label className="button">
            Import file…
            <input
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) apply(await file.text());
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            className="danger"
            onClick={async () => {
              if (
                await ask(
                  "Replace the library with the built-in sounds?",
                  "Reset",
                )
              ) {
                onReset();
              }
            }}
          >
            Reset to defaults
          </button>
        </div>
      </header>

      {error && <p className="error">{error}</p>}

      <textarea
        spellCheck={false}
        value={draft ?? json}
        onChange={(e) => setDraft(e.target.value)}
      />

      {draft !== null && (
        <div className="add-layer">
          <button
            type="button"
            className="primary"
            onClick={() => apply(draft)}
          >
            Apply edits
          </button>
          <button
            type="button"
            onClick={() => {
              setDraft(null);
              setError(null);
            }}
          >
            Discard
          </button>
        </div>
      )}
    </div>
  );
}
