import { applyEffects, effectsOf } from "./effects";
import { playStep } from "./sequencer";
import { type Song, sceneSteps, stepSeconds, timeline } from "./song";
import { withContext } from "./synth";

// --- exporting: the whole song, rendered to audio ---
//
// An offline audio context plays the song as fast as the computer can,
// into memory rather than the speakers. Everything is scheduled up front,
// the same way the player does it a step at a time, so the file sounds just
// like pressing Play: the same mutes and solos, swing, echo and sidechain.

const sampleRate = 44100;
// seconds after the last step for notes, echoes and the reverb to ring out;
// the silence left over is trimmed
const tail = 6;

export async function renderSong(song: Song): Promise<AudioBuffer | null> {
  const { blocks, length } = timeline(song);
  if (!length) return null;
  const dur = stepSeconds(song.bpm);
  const end = length * dur;
  const offline = new OfflineAudioContext(
    2,
    Math.ceil((end + tail) * sampleRate),
    sampleRate,
  );

  withContext(offline, () => {
    applyEffects(effectsOf(song), song.bpm);
    for (const block of blocks) {
      const steps = sceneSteps(block.scene);
      for (let i = 0; i < block.length; i++) {
        playStep(song, block.scene, i % steps, (block.start + i) * dur);
      }
    }
  });

  return trimTail(await offline.startRendering(), end);
}

// cuts the silence after the last sound, but never before the music ends
function trimTail(buffer: AudioBuffer, end: number) {
  const channels = [...Array(buffer.numberOfChannels)].map((_, c) =>
    buffer.getChannelData(c),
  );
  let last = Math.ceil(end * buffer.sampleRate);
  for (const data of channels) {
    for (let i = data.length - 1; i > last; i--) {
      if (Math.abs(data[i]) > 0.0005) {
        last = i;
        break;
      }
    }
  }
  const length = Math.min(buffer.length, last + Math.round(0.05 * sampleRate));
  const out = new AudioBuffer({
    length,
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: buffer.sampleRate,
  });
  channels.forEach((data, c) => {
    out.copyToChannel(data.subarray(0, length), c);
  });
  return out;
}

// a 16-bit WAV file. Turned down a little first if it would clip, never up
export function encodeWav(buffer: AudioBuffer): Uint8Array {
  const channels = [...Array(buffer.numberOfChannels)].map((_, c) =>
    buffer.getChannelData(c),
  );
  let peak = 0;
  for (const data of channels) {
    for (const v of data) peak = Math.max(peak, Math.abs(v));
  }
  const gain = peak > 0.98 ? 0.98 / peak : 1;

  const frames = buffer.length;
  const count = channels.length;
  const bytes = new Uint8Array(44 + frames * count * 2);
  const view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i));
  };

  text(0, "RIFF");
  view.setUint32(4, 36 + frames * count * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true); // format chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, count, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * count * 2, true); // bytes a second
  view.setUint16(32, count * 2, true); // bytes a frame
  view.setUint16(34, 16, true); // bits a sample
  text(36, "data");
  view.setUint32(40, frames * count * 2, true);

  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (const data of channels) {
      const v = Math.max(-1, Math.min(1, data[i] * gain));
      view.setInt16(at, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      at += 2;
    }
  }
  return bytes;
}
