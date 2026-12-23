import {
  rowNote,
  type ScaleName,
  type SongKey,
  scales,
  trackRows,
} from "./music";
import { type Note, stepsPerBar } from "./song";

// --- surprise bass lines ---
//
// A bass line is a chord progression played in a rhythm. Both are picked
// at random from lists of ones that sound right, and everything is worked
// out in rows, which are always in the song's key, so it can't play a
// wrong note.
//
// The rhythms are written like the drum patterns, one character per
// sixteenth, naming which note of the chord to play:
//
//   R  the chord's root      O  the root an octave up
//   5  its fifth             3  its third
//   a  a note leading into the next chord
//   =  hold the note before  .  rest

type Random = () => number;

const pick = <T>(list: readonly T[], random: Random): T =>
  list[Math.floor(random() * list.length)];

// chord progressions, as the rows their roots sit on. Rows count up the
// scale, so in a seven-note scale row 0 is I, row 4 is V, row 5 is vi...
const progressions: Record<ScaleName, number[][]> = {
  major: [
    [0, 4, 5, 3], // I V vi IV
    [0, 3, 4, 3], // I IV V IV
    [0, 5, 3, 4], // I vi IV V
    [0, 0, 3, 4], // I I IV V
    [5, 3, 0, 4], // vi IV I V
  ],
  mixolydian: [
    [0, 6, 3, 0], // I ♭VII IV I
    [0, 3, 6, 3],
    [0, 0, 6, 3],
  ],
  minor: [
    [0, 5, 2, 6], // i VI III VII
    [0, 3, 4, 0], // i iv v i
    [0, 6, 5, 6], // i VII VI VII
    [0, 3, 0, 4],
    [0, 5, 3, 4],
  ],
  dorian: [
    [0, 3, 0, 3], // i IV i IV
    [0, 6, 3, 0],
    [0, 2, 3, 6],
  ],
  // in a pentatonic scale the rows are I II III V VI (major) or
  // i III iv v VII (minor)
  "major-pentatonic": [
    [0, 3, 4, 0],
    [0, 4, 3, 1],
    [0, 0, 3, 4],
  ],
  "minor-pentatonic": [
    [0, 4, 2, 0],
    [0, 2, 3, 0],
    [0, 1, 4, 2],
  ],
  // I I IV I, the start of a twelve-bar blues
  blues: [
    [0, 0, 2, 0],
    [0, 2, 0, 4],
    [0, 2, 4, 2],
  ],
  // in the chromatic scale a row is a semitone: I V vi IV and friends
  chromatic: [
    [0, 7, 9, 5],
    [0, 5, 7, 5],
    [0, 8, 3, 10],
  ],
};

type Style = {
  name: string;
  // one chord's worth (a bar); the first half is used when chords change
  // every half bar
  rhythms: string[];
};

const styles: Style[] = [
  {
    name: "Steady",
    rhythms: ["R.R.R.R.R.R.R.R.", "R=.RR=.RR=.RR=.5"],
  },
  {
    name: "Octaves",
    rhythms: ["R.O.R.O.R.O.R.O.", "R.O.R.O.R.O.5.O."],
  },
  {
    name: "Pumping",
    rhythms: ["..R...R...R...R.", "R.R...R...R...Ra"],
  },
  {
    name: "Walking",
    rhythms: ["R===3===5===a===", "R===5===O===a==="],
  },
  {
    name: "Funky",
    rhythms: ["R=.R..O.R.....5a", "R..R..R.O=.5..R.", "R=..RO..R...5=a."],
  },
  {
    name: "Long",
    rhythms: ["R===============", "R=======5=======", "R===========a==="],
  },
  {
    name: "Bouncy",
    rhythms: ["R..R..R.R..R..R.", "R..5..O.R..5..O."],
  },
];

// the row a number of semitones above another, or the nearest one in key
function rowAbove(key: SongKey, row: number, semitones: number) {
  const target = rowNote(key, 0, row) + semitones;
  let best = row;
  for (let r = 0; r < trackRows; r++) {
    const d = Math.abs(rowNote(key, 0, r) - target);
    if (d < Math.abs(rowNote(key, 0, best) - target)) best = r;
  }
  return best;
}

export type BassSurprise = { style: string; notes: Note[] };

// a fresh bass line for a scene. With the steps the scene's kick drum plays
// on, it can lock to the kick, which is what makes a groove feel tight
export function surpriseBass(
  key: SongKey,
  bars: number,
  {
    kick = [],
    avoid,
    random = Math.random,
  }: { kick?: number[]; avoid?: string; random?: Random } = {},
): BassSurprise {
  const steps = bars * stepsPerBar;
  const octave = scales[key.scale].length;
  const progression = pick(progressions[key.scale], random);

  // one chord a bar; a short scene changes chord every half bar instead, so
  // there's still some movement
  const chordSteps = bars >= 4 ? stepsPerBar : stepsPerBar / 2;
  const chordAt = (step: number) =>
    progression[Math.floor(step / chordSteps) % progression.length];

  const tone = (symbol: string, step: number) => {
    const root = chordAt(step);
    switch (symbol) {
      case "O":
        return root + octave < trackRows ? root + octave : root;
      case "5":
        return rowAbove(key, root, 7);
      case "3": {
        // major or minor, whichever the scale has above this root
        const major = rowAbove(key, root, 4);
        return rowNote(key, 0, major) - rowNote(key, 0, root) === 4
          ? major
          : rowAbove(key, root, 3);
      }
      case "a": {
        // a step below the next chord's root, or above it at the bottom
        const next = chordAt(step + chordSteps - (step % chordSteps));
        return next > 0 ? next - 1 : next + 1;
      }
      default:
        return root;
    }
  };

  const kickSteps = [...new Set(kick)]
    .filter((s) => s >= 0 && s < steps)
    .sort((a, b) => a - b);
  const choices = [
    ...styles,
    // locking to the kick, twice as likely when there's a kick to lock to
    ...(kickSteps.length >= 2
      ? [
          { name: "Kick lock", rhythms: [] },
          { name: "Kick lock", rhythms: [] },
        ]
      : []),
  ].filter((s) => s.name !== avoid);
  const style = pick(choices.length ? choices : styles, random);

  const notes: Note[] = [];
  if (style.name === "Kick lock") {
    // a note on every kick, held until the next, sometimes up an octave
    kickSteps.forEach((step, i) => {
      const next = kickSteps[i + 1] ?? steps;
      const up = i % 2 === 1 && random() < 0.35;
      notes.push({
        step,
        length: Math.max(1, Math.min(next - step, 4)),
        row: tone(up ? "O" : "R", step),
      });
    });
  } else {
    const rhythm = pick(style.rhythms, random);
    for (let start = 0; start < steps; start += chordSteps) {
      const part = rhythm.slice(0, chordSteps);
      for (let i = 0; i < part.length; i++) {
        const symbol = part[i];
        if (symbol === "." || symbol === "=") continue;
        let length = 1;
        while (part[i + length] === "=") length++;
        notes.push({
          step: start + i,
          length: Math.min(length, steps - start - i),
          row: tone(symbol, start + i),
        });
      }
    }
  }

  return { style: style.name, notes };
}
