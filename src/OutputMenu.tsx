import { useEffect, useRef, useState } from "react";
import { type Effects, effectsOf } from "./engine/effects";
import type { Song } from "./engine/song";

type Props = {
  song: Song;
  setEffects: (effects: Effects) => void;
};

// echo gaps, in sixteenths
const gaps = [
  { steps: 2, label: "Eighth" },
  { steps: 3, label: "Dotted eighth" },
  { steps: 4, label: "Quarter" },
  { steps: 6, label: "Dotted quarter" },
];

export function OutputMenu({ song, setEffects }: Props) {
  const [shown, setShown] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const effects = effectsOf(song);
  const { echo } = effects;
  const setEcho = (patch: Partial<Effects["echo"]>) =>
    setEffects({ ...effects, echo: { ...echo, ...patch } });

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

  const active = echo.on || effects.sidechain;

  return (
    <div className="output" ref={root}>
      <button
        type="button"
        className={active ? "output-button on" : "output-button"}
        aria-haspopup="dialog"
        aria-expanded={shown}
        title="Echo and sidechain, for the whole song"
        onClick={() => setShown((s) => !s)}
      >
        FX
        {active && <span className="dot" />}
      </button>
      {shown && (
        <div className="output-panel" role="dialog" aria-label="Output">
          <label className="check">
            <input
              type="checkbox"
              checked={echo.on}
              onChange={(e) => setEcho({ on: e.target.checked })}
            />
            <span>
              Echo <span className="muted">on instruments</span>
            </span>
          </label>
          <fieldset disabled={!echo.on}>
            <label>
              <span>Gap</span>
              <select
                value={echo.steps}
                onChange={(e) => setEcho({ steps: Number(e.target.value) })}
              >
                {gaps.map((g) => (
                  <option key={g.steps} value={g.steps}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Repeats</span>
              <input
                type="range"
                min={0}
                max={0.85}
                step={0.05}
                value={echo.feedback}
                onChange={(e) => setEcho({ feedback: Number(e.target.value) })}
              />
            </label>
            <label>
              <span>Amount</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={echo.mix}
                onChange={(e) => setEcho({ mix: Number(e.target.value) })}
              />
            </label>
          </fieldset>

          <label className="check">
            <input
              type="checkbox"
              checked={effects.sidechain}
              onChange={(e) =>
                setEffects({ ...effects, sidechain: e.target.checked })
              }
            />
            <span>
              Sidechain{" "}
              <span className="muted">instruments duck on each kick</span>
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
