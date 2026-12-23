// keyboard layouts, by KeyboardEvent.code so they work on any keyboard layout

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

export const noteNames = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
];

export const noteName = (n: number) =>
  `${noteNames[n % 12]}${Math.floor(n / 12) - 1}`;

export const isBlackKey = (n: number) => noteNames[n % 12].length > 1;

// --- keys and scales: semitones above the root ---

export const scales = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  "major-pentatonic": [0, 2, 4, 7, 9],
  "minor-pentatonic": [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
} as const;

export type ScaleName = keyof typeof scales;

export const scaleLabel = (scale: ScaleName) => scale.replace("-", " ");

// a song's key, e.g. { root: 0, scale: "minor" } is C minor
export type SongKey = { root: number; scale: ScaleName };

const degree = (n: number, key: SongKey) => (((n - key.root) % 12) + 12) % 12;

export const inKey = (n: number, key: SongKey) =>
  (scales[key.scale] as readonly number[]).includes(degree(n, key));

export const isRoot = (n: number, key: SongKey) => degree(n, key) === 0;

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
