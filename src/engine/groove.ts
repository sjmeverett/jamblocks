import type { Kit } from "./library";
import { type Hit, stepsPerBar } from "./song";

// --- surprise beats ---
//
// Made-up drum patterns, for the "Surprise me" button. Each style is a set
// of one-bar patterns per lane, written the way drum tabs are, one
// character per sixteenth:
//
//   x  always    o  half the time    -  now and then    .  never
//
// The lanes are kit positions, not sounds: the starter kits all line up
// (kick, snare, hat, open hat, clap, low tom, high tom, bell, rim, crash),
// so one beat works in any of them, and a kit with fewer pads just skips
// the lanes it doesn't have.

const lane = {
  kick: 0,
  snare: 1,
  hat: 2,
  openHat: 3,
  clap: 4,
  lowTom: 5,
  highTom: 6,
  bell: 7,
  rim: 8,
  crash: 9,
} as const;

type Lane = keyof typeof lane;

// each lane picks one of its patterns
type Style = {
  name: string;
  lanes: Partial<Record<Lane, string[]>>;
  // extras that join in some of the time, for a bit of colour
  extras?: Partial<Record<Lane, string[]>>;
  fills?: boolean; // whether every fourth bar ends with a fill
};

export const styles: Style[] = [
  {
    name: "Rock",
    lanes: {
      kick: ["x.......x.o.....", "x......ox.x.....", "x.......x.....o."],
      snare: ["....x.......x...", "....x.......x..-"],
      hat: ["x.x.x.x.x.x.x.x."],
    },
    extras: { openHat: ["..............x."] },
    fills: true,
  },
  {
    name: "Disco",
    lanes: {
      kick: ["x...x...x...x..."],
      clap: ["....x.......x..."],
      hat: ["x...x...x...x...", "x.x.x.x.x.x.x.x."],
      openHat: ["..x...x...x...x."],
    },
    extras: { bell: ["x..x..x...x.x..."] },
    fills: true,
  },
  {
    name: "Hip hop",
    lanes: {
      kick: ["x.....x...x.....", "x..x......x..o..", "x.....x.o.x....."],
      snare: ["....x.......x..."],
      hat: ["x.x.x.x.x.x.x.x.", "x.x.x-x.x.x.x-xo"],
    },
    extras: { rim: ["...-......-...-."] },
  },
  {
    name: "Funk",
    lanes: {
      kick: ["x..x..x...x..x..", "x.x...x..x...x.."],
      snare: ["....x..-.-..x..-", "....x..o....x.o."],
      hat: ["xxxxxxxxxxxxxxxx", "x.xxx.xxx.xxx.xx"],
    },
    extras: { openHat: ["......x.......x."], bell: ["x..x..x...x.x..."] },
    fills: true,
  },
  {
    name: "Half time",
    lanes: {
      kick: ["x.........x.....", "x.....o...x....."],
      snare: ["........x......."],
      hat: ["x.x.x.x.x.x.x.x."],
    },
    extras: { rim: ["....-.......-..."] },
    fills: true,
  },
  {
    name: "Bounce",
    lanes: {
      kick: ["x...x...x...x..."],
      snare: ["...x..x....x..x."],
      hat: ["x.x.x.x.x.x.x.x.", "x...x...x...x..."],
    },
    extras: { rim: ["...x..x....x..x."] },
  },
  {
    name: "Gallop",
    lanes: {
      kick: ["x.xxx.xxx.xxx.xx", "x...x...x...x..."],
      snare: ["....x.......x..."],
      hat: ["x.x.x.x.x.x.x.x."],
    },
    fills: true,
  },
  {
    name: "Party",
    lanes: {
      kick: ["x...x...x...x...", "x..x..x.x..x..x."],
      clap: ["....x.......x...", "....x..x....x..."],
      bell: ["x.x.xx.x.x.xx.x.", "x..x..x...x.x..."],
      openHat: ["..x...x...x...x."],
    },
    extras: { highTom: ["...........-..-."] },
  },
  {
    name: "Tumble",
    lanes: {
      kick: ["x.......x......."],
      lowTom: ["x..x..x...x..x..", "x.x..x.x..x..x.."],
      highTom: ["..x...x.o...x..."],
      hat: ["x...x...x...x..."],
    },
    extras: { snare: ["............x..."] },
  },
];

// the last beat of the bar, for a fill
const fills: Partial<Record<Lane, string>>[] = [
  { snare: "xxxx" },
  { snare: "x.xx", kick: "x..." },
  { highTom: "xx..", lowTom: "..xx" },
  { snare: "x...", highTom: ".x..", lowTom: "..xx" },
  { highTom: "x.x.", lowTom: ".x.x" },
];

type Random = () => number;

const pick = <T>(list: readonly T[], random: Random): T =>
  list[Math.floor(random() * list.length)];

// a pattern string, rolled into the steps that play
function roll(pattern: string, random: Random): number[] {
  const odds: Record<string, number> = { x: 1, o: 0.5, "-": 0.25 };
  return [...pattern].flatMap((c, step) =>
    random() < (odds[c] ?? 0) ? [step] : [],
  );
}

export type Surprise = { style: string; hits: Hit[] };

// a fresh beat for a kit, filling the scene. `avoid` is a style name to
// skip, so pressing the button twice always changes something big
export function surpriseBeat(
  kit: Kit,
  bars: number,
  { avoid, random = Math.random }: { avoid?: string; random?: Random } = {},
): Surprise {
  const choices = styles.filter((s) => s.name !== avoid);
  const style = pick(choices.length ? choices : styles, random);
  const pad = (l: Lane) => kit.pads[lane[l]]?.id;

  // the patterns this beat uses, chosen once so every bar is the same groove
  const chosen: [Lane, string][] = [];
  for (const [l, options] of Object.entries(style.lanes)) {
    chosen.push([l as Lane, pick(options, random)]);
  }
  for (const [l, options] of Object.entries(style.extras ?? {})) {
    if (random() < 0.5) chosen.push([l as Lane, pick(options, random)]);
  }

  // roll each bar's chances once too, so the groove repeats rather than
  // wandering. Bars alternate between two takes, which keeps it alive
  const takes = [0, 1].map(() =>
    chosen.map(([l, p]) => [l, roll(p, random)] as const),
  );

  const hits: Hit[] = [];
  const add = (l: Lane, step: number) => {
    const id = pad(l);
    if (id && !hits.some((h) => h.step === step && h.pad === id)) {
      hits.push({ step, pad: id });
    }
  };

  const fill = pick(fills, random);
  for (let bar = 0; bar < bars; bar++) {
    const start = bar * stepsPerBar;
    // a fill ends every fourth bar, and the last bar of a two-bar loop
    const filled =
      style.fills && bars > 1 && ((bar + 1) % 4 === 0 || bar === bars - 1);
    const fillFrom = stepsPerBar - 4;
    for (const [l, steps] of takes[bar % 2]) {
      for (const step of steps) {
        // the fill takes over the last beat, apart from the kick
        if (filled && step >= fillFrom && l !== "kick") continue;
        add(l, start + step);
      }
    }
    if (filled) {
      for (const [l, p] of Object.entries(fill)) {
        for (const step of roll(p, random)) {
          add(l as Lane, start + fillFrom + step);
        }
      }
    }
  }

  // the first bar after a fill lands on a crash, when the style fills
  if (style.fills && bars > 1 && random() < 0.6) add("crash", 0);

  hits.sort((a, b) => a.step - b.step);
  return { style: style.name, hits };
}
