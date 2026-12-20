// Run locally with FFmpeg installed: node scripts/track-waveform.mjs "track.wav"
// Paste the output into the track's YAML entry. The site only needs the levels.
import { execFileSync } from "node:child_process";

const file = process.argv[2];
if (!file) throw new Error("Expected the path to a track");

const pcm = execFileSync("ffmpeg", [
  "-v", "error", "-nostdin", "-i", file, "-map", "0:a:0",
  "-ac", "2", "-ar", "22050", "-f", "s16le", "pipe:1",
], { maxBuffer: 128 * 1024 * 1024 });

// Measure RMS across both channels so out-of-phase stereo audio stays visible.
const bars = 96;
const frames = pcm.length / 4;
if (frames < bars) throw new Error("Track is too short");
const levels = Array.from({ length: bars }, (_, i) => {
  const start = Math.floor(i * frames / bars) * 4;
  const end = Math.floor((i + 1) * frames / bars) * 4;
  let energy = 0;
  for (let j = start; j < end; j += 2) energy += pcm.readInt16LE(j) ** 2;
  return Math.sqrt(energy / ((end - start) / 2));
});

// One base-36 digit per bar, normalized to the loudest section of this track.
const peak = Math.max(...levels) || 1;
const waveform = levels.map(level => Math.round(35 * level / peak).toString(36)).join("");
console.log(`waveform: "${waveform}"`);
