import { type ReactNode, useId, useRef } from "react";
import { master, playSound, resume, type SynthSound } from "../engine/synth";

type SliderProps = {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  log?: boolean; // for frequencies and times, where small values matter most
  unit?: string;
  onChange: (value: number) => void;
};

const steps = 1000;

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.001,
  log,
  unit,
  onChange,
}: SliderProps) {
  const id = useId();

  const toPosition = (v: number) =>
    log
      ? (Math.log(Math.max(v, min) / min) / Math.log(max / min)) * steps
      : ((v - min) / (max - min)) * steps;

  const fromPosition = (p: number) => {
    const v = log
      ? min * (max / min) ** (p / steps)
      : min + (p / steps) * (max - min);
    return round(v, step);
  };

  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={0}
        max={steps}
        value={toPosition(value)}
        onChange={(e) => onChange(fromPosition(Number(e.target.value)))}
      />
      <span className="readout">
        <input
          type="number"
          aria-label={`${label} value`}
          value={value}
          step={step}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) onChange(v);
          }}
        />
        <span className="unit">{unit}</span>
      </span>
    </div>
  );
}

// keep the JSON tidy: round to the step's precision, but keep a few
// significant figures for small values on log sliders
function round(v: number, step: number) {
  const decimals = Math.max(
    Math.ceil(-Math.log10(step)),
    v > 0 && v < 1 ? Math.ceil(-Math.log10(v)) + 2 : 0,
  );
  return Number(v.toFixed(Math.min(decimals, 6)));
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[] | { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className="select">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {options.map((o) => {
          const { value, label } =
            typeof o === "string" ? { value: o, label: o } : o;
          return (
            <option key={value} value={value}>
              {label}
            </option>
          );
        })}
      </select>
    </div>
  );
}

// a checkbox that reveals its settings when on
export function Section({
  label,
  on,
  onToggle,
  children,
}: {
  label: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <fieldset className={on ? "section on" : "section"}>
      <legend>
        <label>
          <input
            type="checkbox"
            checked={on}
            onChange={(e) => onToggle(e.target.checked)}
          />
          {label}
        </label>
      </legend>
      {on && <div className="section-body">{children}</div>}
    </fieldset>
  );
}

// plays while held, so sustained sounds can be heard releasing
export function PlayButton({
  sound,
  frequency,
  gain = 1,
  label = "▶",
  title = "Play (hold)",
}: {
  sound: SynthSound;
  frequency: number;
  gain?: number;
  label?: string;
  title?: string;
}) {
  const stop = useRef<(() => void) | null>(null);

  const release = () => {
    stop.current?.();
    stop.current = null;
  };

  return (
    <button
      type="button"
      className="play"
      title={title}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        resume();
        release();
        const out = new GainNode(master.context, { gain });
        out.connect(master);
        stop.current = playSound(sound, frequency, out);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {label}
    </button>
  );
}
