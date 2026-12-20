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
