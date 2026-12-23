import { noteName, type SongKey, scales } from "./engine/music";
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

const keyNames: Record<string, string> = {
  Semicolon: ";",
  Quote: "'",
  Enter: "⏎",
  BracketLeft: "[",
  BracketRight: "]",
};

export const keyLabel = (code: string) =>
  keyNames[code] ?? code.replace(/^Key|^Digit/, "");

// --- the keyboard, tied to the key ---
//
// An instrument track shows and plays two octaves of the song's key. The
// home row plays the lower octave and the row above plays the upper one,
// each starting on the root, so every key is in key. Twelve keys a row, so
// even the chromatic scale fits.

const lowerKeys = [...homeRow, "Quote", "Enter"];
const upperKeys = [...topRow, "BracketLeft", "BracketRight"];

export const minOctave = 0;
export const maxOctave = 6;

// low to high
export function keyboardNotes(key: SongKey, octave: number) {
  const start = (octave + 1) * 12 + key.root;
  return [lowerKeys, upperKeys].flatMap((codes, o) =>
    scales[key.scale].map((degree, i) => ({
      note: start + o * 12 + degree,
      code: codes[i],
    })),
  );
}

export function octaveRange(key: SongKey, octave: number) {
  const notes = keyboardNotes(key, octave);
  return `${noteName(notes[0].note)}–${noteName(notes[notes.length - 1].note)}`;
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
