import { useCallback, useEffect, useRef, useState } from "react";

// Undo and redo for a value that's replaced as a whole on every change.
//
// What counts as one step: everything that happens after one press, so a
// drag that moves a note through twenty positions undoes in one go. A new
// step starts with the next pointer press or key press. While `grouping` is
// on (a recording take), every change joins one step, however many keys are
// pressed, so a whole take undoes at once.

type History<T> = { past: T[]; present: T; future: T[] };

const limit = 200;

export function useHistory<T>(initial: () => T, grouping = false) {
  const [history, setHistory] = useState<History<T>>(() => ({
    past: [],
    present: initial(),
    future: [],
  }));

  // whether the next change starts a new step
  const fresh = useRef(true);
  useEffect(() => {
    const press = () => {
      fresh.current = true;
    };
    // capture, so the flag is set before the press's own handlers change
    // anything
    addEventListener("pointerdown", press, true);
    addEventListener("keydown", press, true);
    return () => {
      removeEventListener("pointerdown", press, true);
      removeEventListener("keydown", press, true);
    };
  }, []);

  // a take is one step: it starts fresh, then everything joins it
  const groupStarted = useRef(false);
  useEffect(() => {
    if (!grouping) groupStarted.current = false;
  }, [grouping]);

  const set = useCallback(
    (next: T | ((value: T) => T)) => {
      // decided out here, so the updater has no side effects of its own
      const step = grouping ? !groupStarted.current : fresh.current;
      fresh.current = false;
      if (grouping) groupStarted.current = true;

      setHistory((h) => {
        const value =
          typeof next === "function"
            ? (next as (value: T) => T)(h.present)
            : next;
        if (value === h.present) return h;
        return step
          ? {
              past: [...h.past, h.present].slice(-limit),
              present: value,
              future: [],
            }
          : { ...h, present: value };
      });
    },
    [grouping],
  );

  const undo = useCallback(
    () =>
      setHistory((h) =>
        h.past.length
          ? {
              past: h.past.slice(0, -1),
              present: h.past[h.past.length - 1],
              future: [h.present, ...h.future],
            }
          : h,
      ),
    [],
  );

  const redo = useCallback(
    () =>
      setHistory((h) =>
        h.future.length
          ? {
              past: [...h.past, h.present],
              present: h.future[0],
              future: h.future.slice(1),
            }
          : h,
      ),
    [],
  );

  // a different value altogether (opening a file): nothing to undo into
  const reset = useCallback(
    (value: T) => setHistory({ past: [], present: value, future: [] }),
    [],
  );

  // a change that isn't an edit (the song taking its file's name on save):
  // kept, but not a step of its own
  const setQuietly = useCallback(
    (value: T) => setHistory((h) => ({ ...h, present: value })),
    [],
  );

  return {
    value: history.present,
    set,
    undo,
    redo,
    reset,
    setQuietly,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}
