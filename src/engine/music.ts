// notes, scales and keys: plain music theory, nothing to do with sound or
// screens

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

// --- rows: how instrument tracks lay out notes ---
//
// A track has a fixed number of rows, whatever the key: counting up the
// song's scale from the root at the start of the track's octave. Notes are
// stored by row, so changing the key or octave changes what the rows play
// and never moves a note off them. Two octaves of a seven-note scale; a
// pentatonic scale reaches higher, a chromatic one not as high

export const trackRows = 14;

export function rowNote(key: SongKey, octave: number, row: number) {
  const scale = scales[key.scale] as readonly number[];
  const up = Math.floor(row / scale.length);
  return (
    (octave + 1) * 12 + key.root + up * 12 + scale[row - up * scale.length]
  );
}

// the row nearest a pitch, for songs saved when notes were stored by pitch
export function nearestRow(key: SongKey, octave: number, note: number) {
  let best = 0;
  for (let row = 1; row < trackRows; row++) {
    const d = Math.abs(rowNote(key, octave, row) - note);
    if (d < Math.abs(rowNote(key, octave, best) - note)) best = row;
  }
  return best;
}
