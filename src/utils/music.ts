import type { CollectionEntry } from "astro:content";

export interface AlbumAccent {
  /** Subtle tint that bleeds gently through the translucent spine & shelf inlay */
  spineTint: string;
  /** Accent bar color used on the physical CD shelf spine */
  spineBar: string;
  /** Subtle disc label accent ring color */
  discAccent: string;
}

export interface EnrichedAlbum {
  entry: CollectionEntry<"music">;
  catalogNo: string;
  year: number;
  formattedDate: string;
  trackCount: number;
  totalDuration: string;
  coverSrc: string;
  accent: AlbumAccent;
}

const ALBUM_ACCENTS: Record<string, AlbumAccent> = {
  mephistophilus: {
    spineTint: "rgba(185, 58, 62, 0.22)",
    spineBar: "#b93a3e",
    discAccent: "rgba(210, 76, 80, 0.55)",
  },
  ephemeral: {
    spineTint: "rgba(232, 74, 118, 0.24)",
    spineBar: "#e84a76",
    discAccent: "rgba(244, 114, 182, 0.55)",
  },
  frescade: {
    spineTint: "rgba(122, 152, 184, 0.22)",
    spineBar: "#7a98b8",
    discAccent: "rgba(148, 178, 210, 0.5)",
  },
  sem21: {
    spineTint: "rgba(162, 182, 172, 0.2)",
    spineBar: "#d4d8d6",
    discAccent: "rgba(196, 214, 206, 0.5)",
  },
  "ode-to-messier": {
    spineTint: "rgba(214, 132, 74, 0.24)",
    spineBar: "#d6844a",
    discAccent: "rgba(226, 150, 92, 0.55)",
  },
  moodbender: {
    spineTint: "rgba(195, 195, 195, 0.18)",
    spineBar: "#d4d4d8",
    discAccent: "rgba(212, 212, 216, 0.45)",
  },
  "music-for-sewers": {
    spineTint: "rgba(116, 154, 188, 0.24)",
    spineBar: "#749abc",
    discAccent: "rgba(134, 172, 206, 0.55)",
  },
  "as-the-day-goes-on": {
    spineTint: "rgba(198, 72, 146, 0.24)",
    spineBar: "#c64892",
    discAccent: "rgba(216, 94, 166, 0.55)",
  },
};

const DEFAULT_ACCENT: AlbumAccent = {
  spineTint: "rgba(161, 161, 170, 0.2)",
  spineBar: "#a1a1aa",
  discAccent: "rgba(161, 161, 170, 0.45)",
};

function parseDurationToSeconds(length: string): number {
  const parts = length.split(":").map((part) => Number.parseInt(part, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function formatTotalDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}m ${secs.toString().padStart(2, "0")}s`;
}

export function enrichMusicCollection(
  entries: CollectionEntry<"music">[]
): EnrichedAlbum[] {
  const sortedNewestFirst = [...entries].sort((a, b) => {
    const aDate = new Date(a.data.date).getTime();
    const bDate = new Date(b.data.date).getTime();
    return bDate - aDate;
  });

  const total = sortedNewestFirst.length;

  return sortedNewestFirst.map((entry, idx) => {
    const chronoIndex = total - idx;
    const catalogNo = `AH-${String(chronoIndex).padStart(2, "0")}`;
    const parsedDate = new Date(entry.data.date);
    const totalSeconds = entry.data.tracklist.reduce(
      (sum, track) => sum + parseDurationToSeconds(track.length),
      0
    );

    return {
      entry,
      catalogNo,
      year: parsedDate.getFullYear(),
      formattedDate: parsedDate.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      }),
      trackCount: entry.data.tracklist.length,
      totalDuration: formatTotalDuration(totalSeconds),
      coverSrc: `/assets/music/${entry.id}.webp`,
      accent: ALBUM_ACCENTS[entry.id] ?? DEFAULT_ACCENT,
    };
  });
}
