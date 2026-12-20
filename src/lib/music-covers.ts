import type { ImageMetadata } from "astro";
import type { CollectionEntry } from "astro:content";
import sharp from "sharp";

const covers = import.meta.glob<{ default: ImageMetadata }>(
  "../assets/music/*.webp",
  { eager: true },
);

export function musicCover(id: string): ImageMetadata {
  const cover = covers[`../assets/music/${id}.webp`]?.default;
  if (!cover) throw new Error(`Missing cover for ${id}`);
  return cover;
}

async function extractAccent(id: string): Promise<string> {
  const pixels = await sharp(`src/assets/music/${id}.webp`)
    .resize(64, 64)
    .removeAlpha()
    .toColourspace("hsv")
    .raw()
    .toBuffer();

  // Group nearby hues, weighting by chroma so dark or gray backgrounds
  // don't drown out the artwork. Sharp encodes all three HSV channels as bytes.
  const bins = Array.from({ length: 24 }, () => ({ weight: 0, saturation: 0 }));
  for (let i = 0; i < pixels.length; i += 3) {
    const hue = pixels[i] / 255;
    const saturation = pixels[i + 1] / 255;
    const weight = saturation * pixels[i + 2];
    const bin = bins[Math.round(hue * bins.length) % bins.length];
    bin.weight += weight;
    bin.saturation += saturation * weight;
  }

  const dominant = bins.reduce((a, b) => a.weight >= b.weight ? a : b);
  if (!dominant.weight) return "#dedede";

  // Preserve the winning hue at a lightness suitable for text on the dark page.
  const hue = bins.indexOf(dominant) * 360 / bins.length;
  const saturation = Math.round(100 * dominant.saturation / dominant.weight);
  return `hsl(${hue} ${saturation}% 78%)`;
}

// The carousel and release page can request the same cover concurrently.
const accents = new Map<string, Promise<string>>();

export async function musicAccent({ id, data }: CollectionEntry<"music">): Promise<string> {
  if (data.accent) return data.accent;
  if (!accents.has(id)) accents.set(id, extractAccent(id));
  return accents.get(id)!;
}
