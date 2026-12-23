import type { InstrumentKind } from "../engine/library";
import type { SynthLayer, SynthSound } from "../engine/synth";
import { PlayButton, Section, Select, Slider } from "./controls";

const waves = ["sine", "triangle", "square", "sawtooth", "noise"] as const;
type Wave = (typeof waves)[number];

const filterTypes: BiquadFilterType[] = [
  "lowpass",
  "highpass",
  "bandpass",
  "notch",
  "peaking",
  "lowshelf",
  "highshelf",
  "allpass",
];

type Props = {
  layer: SynthLayer;
  index: number;
  count: number;
  kind: InstrumentKind;
  oneShot: boolean;
  frequency: number;
  onChange: (layer: SynthLayer) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  onMove: (by: -1 | 1) => void;
};

export function LayerEditor({
  layer,
  index,
  count,
  kind,
  oneShot,
  frequency,
  onChange,
  onRemove,
  onDuplicate,
  onMove,
}: Props) {
  const { source, envelope, filter } = layer;
  const slide = source.wave === "noise" ? undefined : source.slide;
  const vibrato = source.wave === "noise" ? undefined : source.vibrato;
  const sweep = filter?.sweep;
  const lfo = filter?.lfo;
  const set = (patch: Partial<SynthLayer>) => onChange({ ...layer, ...patch });
  const setEnvelope = (patch: Partial<SynthLayer["envelope"]>) =>
    set({ envelope: { ...envelope, ...patch } });

  const setWave = (wave: Wave) => {
    if (wave === "noise") return set({ source: { wave } });
    if (source.wave === "noise") {
      // coming from noise: give it a pitch that suits the instrument
      return set({
        source: {
          wave,
          pitch:
            kind === "tuned"
              ? { tuned: true, ratio: 1 }
              : { tuned: false, hz: 200 },
        },
      });
    }
    set({ source: { ...source, wave } });
  };

  // a solo preview of just this layer
  const solo: SynthSound = { name: "", oneShot, layers: [layer] };

  return (
    <article className="layer">
      <header>
        <h3>
          Layer {index + 1} <span className="muted">· {source.wave}</span>
        </h3>
        <div className="buttons">
          <PlayButton
            sound={solo}
            frequency={frequency}
            title="Solo this layer (hold)"
          />
          <button
            type="button"
            title="Move up"
            disabled={index === 0}
            onClick={() => onMove(-1)}
          >
            ↑
          </button>
          <button
            type="button"
            title="Move down"
            disabled={index === count - 1}
            onClick={() => onMove(1)}
          >
            ↓
          </button>
          <button type="button" title="Duplicate layer" onClick={onDuplicate}>
            Duplicate
          </button>
          <button
            type="button"
            className="danger"
            title="Remove layer"
            disabled={count === 1}
            onClick={onRemove}
          >
            Remove
          </button>
        </div>
      </header>

      <div className="layer-grid">
        <div className="group">
          <h4>Source</h4>
          <Select
            label="Wave"
            value={source.wave as Wave}
            options={waves}
            onChange={setWave}
          />

          {source.wave !== "noise" && (
            <>
              <Select
                label="Pitch"
                value={source.pitch.tuned ? "note" : "fixed"}
                options={[
                  { value: "note", label: "Follows note" },
                  { value: "fixed", label: "Fixed hz" },
                ]}
                onChange={(mode) =>
                  set({
                    source: {
                      ...source,
                      pitch:
                        mode === "note"
                          ? { tuned: true, ratio: 1 }
                          : { tuned: false, hz: 200 },
                    },
                  })
                }
              />
              {source.pitch.tuned ? (
                <Slider
                  label="Ratio"
                  value={source.pitch.ratio}
                  min={0.125}
                  max={16}
                  log
                  unit="×"
                  onChange={(ratio) =>
                    set({
                      source: { ...source, pitch: { tuned: true, ratio } },
                    })
                  }
                />
              ) : (
                <Slider
                  label="Pitch"
                  value={source.pitch.hz}
                  min={20}
                  max={16000}
                  step={0.1}
                  log
                  unit="hz"
                  onChange={(hz) =>
                    set({ source: { ...source, pitch: { tuned: false, hz } } })
                  }
                />
              )}
            </>
          )}

          <Slider
            label="Level"
            value={layer.level}
            min={0}
            max={1}
            onChange={(level) => set({ level })}
          />
          <Slider
            label="Delay"
            value={layer.delay ?? 0}
            min={0}
            max={1}
            unit="s"
            onChange={(delay) => set({ delay: delay || undefined })}
          />

          {source.wave !== "noise" && (
            <Section
              label="Pitch slide"
              on={!!source.slide}
              onToggle={(on) =>
                set({
                  source: {
                    ...source,
                    slide: on ? { semitones: 12, time: 0.1 } : undefined,
                  },
                })
              }
            >
              {slide && (
                <>
                  <Slider
                    label="From"
                    value={slide.semitones}
                    min={-48}
                    max={48}
                    step={0.1}
                    unit="st"
                    onChange={(semitones) =>
                      set({
                        source: {
                          ...source,
                          slide: { ...slide, semitones },
                        },
                      })
                    }
                  />
                  <Slider
                    label="Time"
                    value={slide.time}
                    min={0.001}
                    max={4}
                    log
                    unit="s"
                    onChange={(time) =>
                      set({
                        source: {
                          ...source,
                          slide: { ...slide, time },
                        },
                      })
                    }
                  />
                </>
              )}
            </Section>
          )}

          {source.wave !== "noise" && (
            <Section
              label="Vibrato"
              on={!!source.vibrato}
              onToggle={(on) =>
                set({
                  source: {
                    ...source,
                    vibrato: on
                      ? { hz: 5.5, cents: 25, delay: 0.2 }
                      : undefined,
                  },
                })
              }
            >
              {vibrato && (
                <>
                  <Slider
                    label="Rate"
                    value={vibrato.hz}
                    min={0.5}
                    max={12}
                    step={0.1}
                    unit="hz"
                    onChange={(hz) =>
                      set({
                        source: { ...source, vibrato: { ...vibrato, hz } },
                      })
                    }
                  />
                  <Slider
                    label="Depth"
                    value={vibrato.cents}
                    min={0}
                    max={200}
                    step={1}
                    unit="¢"
                    onChange={(cents) =>
                      set({
                        source: { ...source, vibrato: { ...vibrato, cents } },
                      })
                    }
                  />
                  <Slider
                    label="Fade in"
                    value={vibrato.delay ?? 0}
                    min={0}
                    max={2}
                    unit="s"
                    onChange={(delay) =>
                      set({
                        source: {
                          ...source,
                          vibrato: { ...vibrato, delay: delay || undefined },
                        },
                      })
                    }
                  />
                </>
              )}
            </Section>
          )}
        </div>

        <div className="group">
          <h4>Envelope</h4>
          <EnvelopeGraph envelope={envelope} oneShot={oneShot} />
          <Slider
            label="Attack"
            value={envelope.attack}
            min={0.001}
            max={4}
            log
            unit="s"
            onChange={(attack) => setEnvelope({ attack })}
          />
          <Slider
            label="Decay"
            value={envelope.decay}
            min={0.001}
            max={4}
            log
            unit="s"
            onChange={(decay) => setEnvelope({ decay })}
          />
          <Slider
            label="Sustain"
            value={envelope.sustain}
            min={0}
            max={1}
            onChange={(sustain) => setEnvelope({ sustain })}
          />
          {!oneShot && (
            <Slider
              label="Release"
              value={envelope.release}
              min={0.001}
              max={4}
              log
              unit="s"
              onChange={(release) => setEnvelope({ release })}
            />
          )}
        </div>

        <div className="group">
          <Section
            label="Filter"
            on={!!filter}
            onToggle={(on) =>
              set({ filter: on ? { type: "lowpass", hz: 2000 } : undefined })
            }
          >
            {filter && (
              <>
                <Select
                  label="Type"
                  value={filter.type}
                  options={filterTypes}
                  onChange={(type) => set({ filter: { ...filter, type } })}
                />
                <Slider
                  label="Cutoff"
                  value={filter.hz}
                  min={20}
                  max={20000}
                  step={1}
                  log
                  unit="hz"
                  onChange={(hz) => set({ filter: { ...filter, hz } })}
                />
                <Slider
                  label="Q"
                  value={filter.q ?? 1}
                  min={0.1}
                  max={30}
                  log
                  onChange={(q) => set({ filter: { ...filter, q } })}
                />
                <Section
                  label="Sweep"
                  on={!!filter.sweep}
                  onToggle={(on) =>
                    set({
                      filter: {
                        ...filter,
                        sweep: on ? { octaves: 2, time: 0.3 } : undefined,
                      },
                    })
                  }
                >
                  {sweep && (
                    <>
                      <Slider
                        label="From"
                        value={sweep.octaves}
                        min={-6}
                        max={6}
                        step={0.01}
                        unit="oct"
                        onChange={(octaves) =>
                          set({
                            filter: {
                              ...filter,
                              sweep: { ...sweep, octaves },
                            },
                          })
                        }
                      />
                      <Slider
                        label="Time"
                        value={sweep.time}
                        min={0.001}
                        max={4}
                        log
                        unit="s"
                        onChange={(time) =>
                          set({
                            filter: {
                              ...filter,
                              sweep: { ...sweep, time },
                            },
                          })
                        }
                      />
                    </>
                  )}
                </Section>
                <Section
                  label="LFO"
                  on={!!filter.lfo}
                  onToggle={(on) =>
                    set({
                      filter: {
                        ...filter,
                        lfo: on ? { hz: 4, cents: 1200 } : undefined,
                      },
                    })
                  }
                >
                  {lfo && (
                    <>
                      <Slider
                        label="Rate"
                        value={lfo.hz}
                        min={0.05}
                        max={30}
                        step={0.01}
                        log
                        unit="hz"
                        onChange={(hz) =>
                          set({
                            filter: { ...filter, lfo: { ...lfo, hz } },
                          })
                        }
                      />
                      <Slider
                        label="Depth"
                        value={lfo.cents}
                        min={0}
                        max={4800}
                        step={1}
                        unit="¢"
                        onChange={(cents) =>
                          set({
                            filter: {
                              ...filter,
                              lfo: { ...lfo, cents },
                            },
                          })
                        }
                      />
                    </>
                  )}
                </Section>
              </>
            )}
          </Section>
        </div>
      </div>
    </article>
  );
}

// a little picture of the envelope's shape, so the numbers mean something
function EnvelopeGraph({
  envelope: { attack, decay, sustain, release },
  oneShot,
}: {
  envelope: SynthLayer["envelope"];
  oneShot: boolean;
}) {
  const w = 240;
  const h = 56;
  const hold = oneShot ? 0 : Math.max(0.15, (attack + decay) * 0.4);
  const tail = oneShot ? 0 : release * 2;
  const end = attack + decay * 2 + hold + tail;
  const x = (t: number) => (t / end) * w;
  const y = (level: number) => h - 2 - level * (h - 4);

  // setTargetAtTime approaches the target, it never quite lands
  const curve = (from: number, to: number, t0: number, dur: number) =>
    Array.from({ length: 12 }, (_, i) => {
      const t = ((i + 1) / 12) * dur;
      const v = to + (from - to) * Math.exp(-t / (dur / 6));
      return `L${x(t0 + t).toFixed(1)},${y(v).toFixed(1)}`;
    }).join(" ");

  const decayEnd = attack + decay * 2;
  const sustained = sustain + (1 - sustain) * Math.exp(-6);
  const path = [
    `M0,${y(0)}`,
    `L${x(attack)},${y(1)}`,
    curve(1, sustain, attack, decay * 2),
    oneShot
      ? `L${x(decayEnd)},${y(0)}`
      : `L${x(decayEnd + hold)},${y(sustained)}`,
    oneShot ? "" : curve(sustained, 0, decayEnd + hold, tail),
  ].join(" ");

  return (
    <svg
      className="envelope"
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      aria-hidden
    >
      <path d={path} />
    </svg>
  );
}
