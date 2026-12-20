import type { ImageMetadata } from "astro";

const covers = import.meta.glob<{ default: ImageMetadata }>(
  "../assets/music/*.webp",
  { eager: true },
);

export function musicCover(id: string): ImageMetadata {
  const cover = covers[`../assets/music/${id}.webp`]?.default;
  if (!cover) throw new Error(`Missing cover for ${id}`);
  return cover;
}

// Hand-picked from the artwork so even monochrome releases have a readable accent.
const accents: Record<string, string> = {
  "as-the-day-goes-on": "#ffaccc",
  ephemeral: "#ee4845",
  frescade: "#bbddf2",
  mephistophilus: "#eab5ab",
  moodbender: "#e2ded7",
  "music-for-sewers": "#eac897",
  "ode-to-messier": "#839caa",
  sem21: "#cbd9a7",
};

export function musicAccent(id: string): string {
  return accents[id] ?? "#bbddf2";
}
