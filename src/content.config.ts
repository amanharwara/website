import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const musicCollection = defineCollection({
  loader: glob({
    pattern: "**/*.{yaml,yml}",
    base: "./src/content/music",
    generateId: ({ entry }) => entry.replace(/\.ya?ml$/, ""),
  }),
  schema: z.object({
    title: z.string(),
    date: z.string(),
    genre: z.array(z.string()),
    accent: z.string().regex(/^#[0-9a-f]{6}$/i).optional(),
    description: z.string(),
    tracklist: z.array(
      z.object({
        name: z.string(),
        link: z.string(),
        length: z.string(),
        waveform: z.string().regex(/^[0-9a-z]{96}$/).optional(),
      })
    ),
    links: z.object({
      bandcamp: z.string(),
      spotify: z.string().optional(),
      apple: z.string().optional(),
      magnet: z.string().optional(),
    }),
  }),
});

export const collections = {
  music: musicCollection,
};
