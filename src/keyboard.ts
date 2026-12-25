import { useSyncExternalStore } from "react";
import { noteName, rowNote, type SongKey, trackRows } from "./engine/music";
import { master, type PlayFn, resume, type Stop } from "./engine/synth";

// playing from the computer keyboard. Keys are named by KeyboardEvent.code,
// so they sit in the same places whatever the keyboard's language

export const homeRow = [
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyF",
  "KeyG",
  "KeyH",
  "KeyJ",
  "KeyK",
  "KeyL",
  "Semicolon",
];

export const topRow = [
  "KeyQ",
  "KeyW",
  "KeyE",
  "KeyR",
  "KeyT",
  "KeyY",
  "KeyU",
  "KeyI",
  "KeyO",
  "KeyP",
];

export const numberRow = [
  "Digit1",
  "Digit2",
  "Digit3",
  "Digit4",
  "Digit5",
  "Digit6",
  "Digit7",
  "Digit8",
  "Digit9",
  "Digit0",
];

// --- the keyboard's layout ---
//
// Only changes what's printed on the keys: the names shown on screen, and
// which key is Z for undo. Kept between visits and restarts, like the zoom:
// it belongs to your keyboard, not to any one song

export type KeyboardLayout = "qwerty" | "qwertz";

// the keys whose print isn't just their code's last letter
const keyNames: Record<KeyboardLayout, Record<string, string>> = {
  qwerty: {
    Semicolon: ";",
    Quote: "'",
    Enter: "⏎",
    BracketLeft: "[",
    BracketRight: "]",
    Comma: ",",
    Period: ".",
    Slash: "/",
  },
  qwertz: {
    KeyY: "Z",
    KeyZ: "Y",
    Semicolon: "Ö",
    Quote: "Ä",
    Enter: "⏎",
    BracketLeft: "Ü",
    BracketRight: "+",
    Comma: ",",
    Period: ".",
    Slash: "-",
  },
};

const layoutKey = "jamblocks.keyboardLayout";

let layout: KeyboardLayout =
  localStorage.getItem(layoutKey) === "qwertz" ? "qwertz" : "qwerty";
const layoutListeners = new Set<() => void>();

export function setKeyboardLayout(next: KeyboardLayout) {
  layout = next;
  localStorage.setItem(layoutKey, next);
  layoutListeners.forEach((changed) => {
    changed();
  });
}

function onLayoutChange(changed: () => void) {
  layoutListeners.add(changed);
  return () => {
    layoutListeners.delete(changed);
  };
}

export const useKeyboardLayout = () =>
  useSyncExternalStore(onLayoutChange, () => layout);

const labelIn = (layout: KeyboardLayout) => (code: string) =>
  keyNames[layout][code] ?? code.replace(/^Key|^Digit/, "");

// names keys as they're printed on the chosen layout
export const useKeyLabel = () => labelIn(useKeyboardLayout());

// --- an instrument track's rows, and the keys that play them ---
//
// Rows 1–7 are on the home row and 8–14 on the row above, whatever the key

const rowKeys = [...homeRow.slice(0, 7), ...topRow.slice(0, 7)];

export const minOctave = 0;
export const maxOctave = 6;

// low to high: each row, the note it plays, and the key that plays it
export function trackRowList(key: SongKey, octave: number) {
  return Array.from({ length: trackRows }, (_, row) => ({
    row,
    note: rowNote(key, octave, row),
    code: rowKeys[row] as string | undefined,
  }));
}

export function octaveRange(key: SongKey, octave: number) {
  return `${noteName(rowNote(key, octave, 0))}–${noteName(rowNote(key, octave, trackRows - 1))}`;
}

// --- listening to the keyboard ---

// typing a name shouldn't play notes
function isTyping(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement) {
    return true;
  }
  return (
    target instanceof HTMLInputElement &&
    !["range", "checkbox", "radio", "button"].includes(target.type)
  );
}

// pass a function to look up the voice on every key press, so edits to the
// sound are heard straight away without reconnecting
export function connectToKeyboard(
  voice: Record<string, PlayFn> | (() => Record<string, PlayFn>),
) {
  const held = new Map<string, Stop>();

  const keydown = (e: KeyboardEvent) => {
    if (isTyping(e.target)) return;
    resume();
    const play = (typeof voice === "function" ? voice() : voice)[e.code];

    if (
      !play ||
      e.repeat ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      held.has(e.code)
    ) {
      return;
    }

    held.set(e.code, play(master));
  };

  const keyup = (e: KeyboardEvent) => {
    held.get(e.code)?.();
    held.delete(e.code);
  };

  const blur = () => {
    held.forEach((stop) => {
      stop();
    });

    held.clear();
  };

  addEventListener("keydown", keydown);
  addEventListener("keyup", keyup);

  // don't leave notes hanging when the window loses focus
  addEventListener("blur", blur);

  return () => {
    removeEventListener("keydown", keydown);
    removeEventListener("keyup", keyup);
    removeEventListener("blur", blur);
    blur();
  };
}
