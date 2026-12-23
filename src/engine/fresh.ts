import { surpriseBass } from "./bass";
import { surpriseBeat } from "./groove";
import { type Scene, type Song, starterSong } from "./song";

// A new song: the starter's sounds and layout, but its drums and bass made
// up fresh each time, as if Surprise me had been pressed on every track.
// Kept apart from song.ts, which the generators themselves build on

export function surpriseSong(): Song {
  const song = starterSong();
  return {
    ...song,
    scenes: song.scenes.map((scene) => surpriseScene(song, scene)),
  };
}

function surpriseScene(song: Song, scene: Scene): Scene {
  // drums first, so the bass can lock to the kick
  const tracks = scene.tracks.map((track) => {
    if (track.type !== "kit") return track;
    const kit = song.library.kits.find((k) => k.id === track.kit);
    return kit ? { ...track, hits: surpriseBeat(kit, scene.bars).hits } : track;
  });

  let kick: number[] = [];
  for (const t of tracks) {
    if (t.type !== "kit") continue;
    const pad = song.library.kits.find((k) => k.id === t.kit)?.pads[0]?.id;
    if (pad) {
      kick = t.hits.filter((h) => h.pad === pad).map((h) => h.step);
      break;
    }
  }

  return {
    ...scene,
    tracks: tracks.map((track) =>
      track.type === "instrument"
        ? {
            ...track,
            notes: surpriseBass(song.key, scene.bars, { kick }).notes,
          }
        : track,
    ),
  };
}
